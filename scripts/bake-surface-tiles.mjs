// Offline 2D terrain tile baker.
// Generates public/data/surface/{manifest.json, seed.bin, t_<cx>_<cz>.bin}
// from public/data/surface.bin (KEPT untouched as offline source-of-truth for Node tests).
//
// Usage: node scripts/bake-surface-tiles.mjs
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, resolve } from 'node:path'
import { gunzipSync, gzipSync } from 'node:zlib'
import { chromium } from 'playwright'
import { build } from 'vite'

const ROOT = resolve(import.meta.dirname, '..')
const DATA = resolve(ROOT, 'public/data')
const OUT = resolve(DATA, 'surface')
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex')

const MACRO_CELLS = 4 // 4x4 ground tiles = 768m x 768m = 385x385 uint16 with 1-sample shared edges

const surfaceGz = readFileSync(resolve(DATA, 'surface.bin'))
const streetsBuf = readFileSync(resolve(DATA, 'streets.json'))
const streets = JSON.parse(streetsBuf.toString('utf8'))
const { bounds } = streets
assert.equal(bounds.step, 2)
assert.equal(bounds.size, 192)
const samplesPerCell = bounds.size / bounds.step // 96
const width = bounds.nx * samplesPerCell + 1 // 4993
const height = bounds.nz * samplesPerCell + 1 // 5089
const length = width * height // 25409377
const macroStep = MACRO_CELLS * samplesPerCell // 384
const macroSize = MACRO_CELLS * bounds.size // 768
const cols = Math.ceil(bounds.nx / MACRO_CELLS) // 13
const rows = Math.ceil(bounds.nz / MACRO_CELLS) // 14

const raw = gunzipSync(surfaceGz)
const grid = new Uint16Array(raw.buffer, raw.byteOffset, raw.byteLength / 2)
assert.equal(grid.length, length, 'Unexpected surface.bin sample count')
for (let i = 1; i < grid.length; i++) grid[i] = (grid[i] + grid[i - 1]) & 0xffff

const SEED_ONLY = process.argv.includes('--seed-only')

// 1. Offline dependency trace of ALL city-init grid reads — UNION of:
//    (a) cold boot WITHOUT sierra-loop (padRadius=17, deferred corridor)
//    (b) boot WITH sierra-loop + vista (connectCorridor, sierraParking, sierra-summit-descent)
//    so BOTH deferred cold boot AND eager/on-demand corridor loading have 100% coverage.
async function traceInitReads() {
  const cfg = (await import(resolve(ROOT, 'vite.config.js'))).default
  const out = await build({
    ...cfg,
    root: ROOT,
    configFile: false,
    logLevel: 'error',
    plugins: [
      {
        name: 'offline-surface-read-trace',
        enforce: 'pre',
        transform(source, id) {
          if (id.endsWith('/src/load.ts')) {
            // Works both before and after load.ts switches to streaming.
            return `
import { loadVerges } from './sierraData'
import { loadCorridor } from './corridor'
import { classifyHousing } from './multifamily'
import type { ParkingPlan } from './parking'
import type { Lots, Streets } from './map'
import { prepareCalaveras } from './calaveras'

export async function loadCity() {
  const q = new URLSearchParams(location.search)
  const withSierra = q.has('withSierra')
  const get = async (name: string, ext: string) => {
    const r = await fetch('./data/' + name + '.' + ext)
    if (!r.ok || !r.body) throw Error('Missing ' + name)
    return r
  }
  const json = async <T>(name: string): Promise<T> => (await get(name, 'json')).json()
  const bin = async (name: string) => {
    const r = await get(name, 'bin')
    return new Uint16Array(await new Response(r.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
  }
  const [streets, lots, grid, roofs, parking, directory, rail, mount] = await Promise.all([
    json<Streets>('streets'),
    json<Lots>('lots'),
    bin('surface'),
    bin('roofs'),
    json<ParkingPlan>('parking'),
    json<NonNullable<Lots['directory']>>('directory'),
    json<import('./railTypes').RailData>('rail'),
    withSierra ? loadCorridor('sierra-loop') : Promise.resolve(null),
    withSierra ? loadVerges() : Promise.resolve(),
    document.fonts.ready,
  ])
  prepareCalaveras(streets)
  lots.directory = directory
  classifyHousing(lots)
  for (let i = 1; i < grid.length; i++) grid[i] += grid[i - 1]
  const marked = (globalThis as any).__marked = new Uint8Array(Math.ceil(grid.length / 8))
  const trace = new Proxy(grid, {
    get(a, k) {
      if (k === 'length') return a.length
      const i = Number(k)
      if (Number.isInteger(i) && i >= 0 && i < a.length) marked[i >>> 3] |= 1 << (i & 7)
      return a[i]
    },
    set(a, k, v) { a[Number(k)] = v; return true },
  })
  return {
    streets, lots, grid: trace,
    roofs: mount ? mount(streets, trace, lots, roofs) : roofs,
    parking, rail,
    stream: undefined as any,
    corridorLoaded: !!mount,
    loadSierra: async () => { throw Error('Not used in trace') },
  }
}`
          }
          if (id.endsWith('/src/main.ts')) {
            const marker = "const buildingParam = query.get('building')"
            assert(source.includes(marker), 'main.ts trace marker missing')
            return source.replace(marker, `if ((globalThis as any).__marked) {
    const pts: [number, number][] = [
      [-150, -90], [0, 0], [-1226, 332], [-2032, 378], [-2661, 1723],
      [-2400, -2425], [-557, 2898], [720, 2365], [2312, -1106],
      [-1409, 2233], [-999, 2091], [1632, 1286],
    ]
    for (const [px, pz] of pts) {
      await city.preload(px, pz)
    }
    ;(globalThis as any).__traceDone = true
    return
  }
  ` + marker)
          }
        },
      },
      ...(cfg.plugins ?? []),
    ],
    build: { ...cfg.build, write: false, copyPublicDir: false },
  })

  const files = new Map(out.output.map((f) => [f.fileName, Buffer.from(f.type === 'asset' ? f.source : f.code)]))
  const types = {
    '.html': 'text/html',
    '.css': 'text/css',
    '.js': 'text/javascript',
    '.woff2': 'font/woff2',
    '.svg': 'image/svg+xml',
    '.json': 'application/json',
  }
  const server = createServer((req, res) => {
    const file = decodeURIComponent(new URL(req.url, 'http://localhost/').pathname.slice(1)) || 'index.html'
    let body = files.get(file)
    if (!body) {
      const p = resolve(ROOT, 'public', file)
      if (!existsSync(p)) return res.writeHead(404).end()
      body = readFileSync(p)
    }
    const ext = extname(file)
    res.writeHead(200, { 'Content-Type': types[ext] ?? 'application/octet-stream' })
    res.end(body)
  })
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
  const baseUrl = 'http://127.0.0.1:' + server.address().port + '/'

  const browser = await chromium.launch({
    headless: true,
    channel: process.env.CHANNEL || 'chrome',
  })
  const bits = new Uint8Array(Math.ceil(length / 8))
  try {
    for (const q of ['', '?withSierra=1']) {
      console.log('Tracing', q || '(deferred sierra-loop)')
      const page = await browser.newPage({ viewport: { width: 1104, height: 648 } })
      const errors = []
      let failPage
      const pageFailed = new Promise((_, reject) => { failPage = reject })
      page.on('pageerror', (e) => {
        errors.push(e.message)
        failPage(new Error('Trace pageerror: ' + e.message))
      })
      page.on('console', (m) => {
        if (m.type() === 'error') {
          errors.push(m.text())
          failPage(new Error('Trace console error: ' + m.text()))
        }
      })
      await page.goto(baseUrl + q)
      await Promise.race([
        page.waitForFunction(() => globalThis.__traceDone, null, { timeout: 60000 }),
        pageFailed,
      ])
      assert.deepEqual(errors, [], 'Trace page errors: ' + errors.join('; '))
      const chunk = 196608
      for (let i = 0; i < bits.length; i += chunk) {
        const b64 = await page.evaluate(
          ([start, len]) => {
            const m = globalThis.__marked
            const end = Math.min(m.length, start + len)
            let out = ''
            for (let k = start; k < end; k += 16384) {
              out += String.fromCharCode(...m.subarray(k, Math.min(end, k + 16384)))
            }
            return btoa(out)
          },
          [i, chunk],
        )
        const slice = Buffer.from(b64, 'base64')
        for (let j = 0; j < slice.length; j++) bits[i + j] |= slice[j]
      }
      await page.close()
    }
  } finally {
    await browser.close()
    server.close()
    server.closeAllConnections?.()
  }
  return bits
}

console.log('Tracing city-init grid reads...')
const bits = await traceInitReads()

// Also mark a small corridor around Calaveras Climb (and any in-bounds race course)
// so ghost validation (`course.contains` -> `map.roadHeight`) works in seed.bin
// even when called standalone by `scripts/race-records.mjs` without moving there.
function markCorridor(x, z, radius) {
  const step = bounds.step
  const minIx = Math.max(0, Math.floor((x - radius - bounds.x) / step))
  const maxIx = Math.min(width - 1, Math.ceil((x + radius - bounds.x) / step))
  const minIz = Math.max(0, Math.floor((z - radius - bounds.z) / step))
  const maxIz = Math.min(height - 1, Math.ceil((z + radius - bounds.z) / step))
  for (let iz = minIz; iz <= maxIz; iz++) {
    const rowOff = iz * width
    for (let ix = minIx; ix <= maxIx; ix++) {
      const idx = rowOff + ix
      bits[idx >>> 3] |= 1 << (idx & 7)
    }
  }
}
for (let i = 0; i < streets.routes.hill.length; i++) {
  const p = streets.points[streets.routes.hill[i]]
  markCorridor(p[0], p[1], 14)
  if (i > 0) {
    const a = streets.points[streets.routes.hill[i - 1]]
    const dist = Math.hypot(p[0] - a[0], p[1] - a[1])
    const steps = Math.ceil(dist / 8)
    for (let s = 1; s < steps; s++) {
      const t = s / steps
      markCorridor(a[0] + (p[0] - a[0]) * t, a[1] + (p[1] - a[1]) * t, 14)
    }
  }
}
// Mark every point on any road belonging to calaveras-climb or in-bounds courses
{
  const hillSet = new Set(streets.routes.hill)
  for (const road of streets.profiles) {
    if (!hillSet.has(road.chain[0]) && !hillSet.has(road.chain.at(-1))) continue
    const half = road.width / 2 + 8
    for (let k = 1; k < road.chain.length; k++) {
      const a = streets.points[road.chain[k - 1]]
      const b = streets.points[road.chain[k]]
      const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 6))
      for (let s = 0; s <= steps; s++) {
        const t = s / steps
        markCorridor(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, half)
      }
    }
  }
}

// 2. Write clean output directory (unless --seed-only preserves existing verified macro-tiles)
if (!SEED_ONLY) {
  if (existsSync(OUT)) rmSync(OUT, { recursive: true, force: true })
}
mkdirSync(OUT, { recursive: true })

// 3. Encode compact sparse seed.bin
function buildSeed(markBits) {
  const pageIds = []
  const masks = []
  const values = []
  let prevPage = 0
  let prevVal = 0
  const pageCount = Math.ceil(length / 32)
  for (let p = 0; p < pageCount; p++) {
    const base = p << 5
    let mask = 0
    for (let j = 0; j < 32 && base + j < length; j++) {
      const idx = base + j
      if (markBits[idx >>> 3] & (1 << (idx & 7))) {
        mask |= 1 << j
        const v = grid[idx]
        values.push((v - prevVal) & 0xffff)
        prevVal = v
      }
    }
    if (mask) {
      pageIds.push(p - prevPage)
      prevPage = p
      masks.push(mask >>> 0)
    }
  }
  const buf = new ArrayBuffer(16 + pageIds.length * 8 + values.length * 2)
  const hdr = new Uint32Array(buf, 0, 4)
  hdr[0] = 0x53454544 // 'SEED'
  hdr[1] = 1
  hdr[2] = pageIds.length
  hdr[3] = values.length
  new Uint32Array(buf, 16, pageIds.length).set(pageIds)
  new Uint32Array(buf, 16 + pageIds.length * 4, masks.length).set(masks)
  new Uint16Array(buf, 16 + pageIds.length * 8, values.length).set(values)
  const gz = gzipSync(Buffer.from(buf), { level: 9 })
  writeFileSync(resolve(OUT, 'seed.bin'), gz)
  return {
    name: 'seed.bin',
    bytes: gz.length,
    words: buf.byteLength / 2,
    pages: pageIds.length,
    values: values.length,
    sha256: sha256(gz),
  }
}

const seedMeta = buildSeed(bits)
console.log('Seed:', seedMeta)

// Verify seed.bin bit-for-bit against surface.bin
{
  const seedRaw = gunzipSync(readFileSync(resolve(OUT, 'seed.bin')))
  const ab = seedRaw.buffer.slice(seedRaw.byteOffset, seedRaw.byteOffset + seedRaw.byteLength)
  const hdr = new Uint32Array(ab, 0, 4)
  assert.equal(hdr[0], 0x53454544)
  assert.equal(hdr[1], 1)
  const pageCount = hdr[2]
  const valueCount = hdr[3]
  const pageIds = new Uint32Array(ab, 16, pageCount)
  const masks = new Uint32Array(ab, 16 + pageCount * 4, pageCount)
  const values = new Uint16Array(ab, 16 + pageCount * 8, valueCount)
  for (let i = 1; i < pageCount; i++) pageIds[i] = (pageIds[i] + pageIds[i - 1]) >>> 0
  for (let i = 1; i < valueCount; i++) values[i] = (values[i] + values[i - 1]) & 0xffff
  let vi = 0
  for (let p = 0; p < pageCount; p++) {
    const base = pageIds[p] << 5
    const mask = masks[p]
    for (let j = 0; j < 32; j++) {
      if ((mask >>> j) & 1) {
        assert.equal(values[vi++], grid[base + j], `Seed mismatch at ${base + j}`)
      }
    }
  }
  assert.equal(vi, valueCount)
}

// 4. Write 2D macro-tiles with 1-sample shared edges & verify bit-for-bit equality
if (SEED_ONLY) {
  const existing = JSON.parse(readFileSync(resolve(OUT, 'manifest.json'), 'utf8'))
  existing.seed = seedMeta
  writeFileSync(resolve(OUT, 'manifest.json'), JSON.stringify(existing))
  console.log('Updated seed.bin + manifest.json only:', { seedKB: Math.round(seedMeta.bytes / 1024) })
  process.exit(0)
}
const tiles = []
let totalTileBytes = 0
let maxTileBytes = 0
let totalSamplesVerified = 0
let totalEdgesVerified = 0
const rowCache = new Array(cols)

for (let cz = 0; cz < rows; cz++) {
  const iz0 = cz * macroStep
  const h = Math.min(macroStep, height - 1 - iz0) + 1
  const nextRowCache = new Array(cols)
  for (let cx = 0; cx < cols; cx++) {
    const ix0 = cx * macroStep
    const w = Math.min(macroStep, width - 1 - ix0) + 1
    const words = new Uint16Array(w * h)
    for (let r = 0; r < h; r++) {
      const srcOff = (iz0 + r) * width + ix0
      words.set(grid.subarray(srcOff, srcOff + w), r * w)
    }
    for (let k = words.length - 1; k > 0; k--) words[k] = (words[k] - words[k - 1]) & 0xffff
    const gz = gzipSync(Buffer.from(words.buffer), { level: 9 })
    const name = `t_${cx}_${cz}.bin`
    const fullPath = resolve(OUT, name)
    writeFileSync(fullPath, gz)
    const digest = sha256(gz)

    // Independent read-back verification against source surface.bin
    const checkGz = readFileSync(fullPath)
    assert.equal(sha256(checkGz), digest)
    const checkRaw = gunzipSync(checkGz)
    const check = new Uint16Array(checkRaw.buffer, checkRaw.byteOffset, checkRaw.byteLength / 2)
    assert.equal(check.length, w * h)
    for (let k = 1; k < check.length; k++) check[k] = (check[k] + check[k - 1]) & 0xffff
    for (let r = 0; r < h; r++) {
      const srcOff = (iz0 + r) * width + ix0
      assert.deepEqual(check.subarray(r * w, (r + 1) * w), grid.subarray(srcOff, srcOff + w))
      totalSamplesVerified += w
    }
    // Check shared west edge
    if (cx > 0) {
      const west = nextRowCache[cx - 1]
      const wc = west.w - 1
      for (let r = 0; r < h; r++) {
        assert.equal(west.data[r * west.w + wc], check[r * w], `West seam mismatch (${cx},${cz}) row ${r}`)
        totalEdgesVerified++
      }
    }
    // Check shared north edge
    if (cz > 0) {
      const north = rowCache[cx]
      const nb = (north.h - 1) * north.w
      for (let c = 0; c < w; c++) {
        assert.equal(north.data[nb + c], check[c], `North seam mismatch (${cx},${cz}) col ${c}`)
        totalEdgesVerified++
      }
    }
    nextRowCache[cx] = { data: check, w, h }
    totalTileBytes += gz.length
    if (gz.length > maxTileBytes) maxTileBytes = gz.length
    tiles.push({ name, cx, cz, ix0, iz0, w, h, bytes: gz.length, words: w * h, sha256: digest })
  }
  for (let cx = 0; cx < cols; cx++) rowCache[cx] = nextRowCache[cx]
}

const manifest = {
  format: 'open-roads-surface-tiles-v1',
  bounds,
  width,
  height,
  length,
  macroCells: MACRO_CELLS,
  macroStep,
  macroSize,
  cols,
  rows,
  source: {
    surface: sha256(surfaceGz),
    streets: sha256(streetsBuf),
  },
  seed: seedMeta,
  tiles,
}
const manifestText = JSON.stringify(manifest)
writeFileSync(resolve(OUT, 'manifest.json'), manifestText)

console.log({
  tiles: tiles.length,
  grid: `${cols}x${rows}`,
  totalTileMB: +(totalTileBytes / 1048576).toFixed(2),
  avgTileKB: Math.round(totalTileBytes / tiles.length / 1024),
  maxTileKB: Math.round(maxTileBytes / 1024),
  seedKB: Math.round(seedMeta.bytes / 1024),
  manifestKB: Math.round(Buffer.byteLength(manifestText) / 1024),
  totalSamplesVerified,
  totalEdgesVerified,
})
