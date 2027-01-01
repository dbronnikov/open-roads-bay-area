// Full-city 2D macro-tile terrain streamer.
// Replaces the monolithic 14 MB surface.bin browser fetch with:
//   - manifest.json (grid metadata, SHA-256 per tile + seed)
//   - seed.bin (compact sparse startup samples for city-init reads)
//   - t_<cx>_<cz>.bin (4x4 ground tiles = 768m x 768m = 385x385 uint16 with 1-sample shared edges)
// Supports arbitrary driving anywhere in Milpitas with directional prefetch,
// LRU caching, fail-closed SHA-256 verification, seam verification, and safe teleports.

export type SurfaceAsset = {
  name: string
  bytes: number
  words: number
  sha256: string
}

export type SurfaceTileMeta = SurfaceAsset & {
  cx: number
  cz: number
  ix0: number
  iz0: number
  w: number
  h: number
}

export type SurfaceSeedMeta = SurfaceAsset & {
  pages: number
  values: number
}

export type SurfaceManifest = {
  format: 'open-roads-surface-tiles-v1'
  bounds: { x: number; z: number; nx: number; nz: number; size: number; step: number }
  width: number
  height: number
  length: number
  macroCells: number
  macroStep: number
  macroSize: number
  cols: number
  rows: number
  source: { surface: string; streets: string }
  seed: SurfaceSeedMeta
  tiles: SurfaceTileMeta[]
}

export type TerrainStream = {
  grid: Uint16Array
  manifest: SurfaceManifest
  move: (x: number, z: number, yaw: number, speed: number) => boolean
  ensure: (x: number, z: number, radius?: number) => Promise<void>
  hasCoverage: (x: number, z: number, radius?: number) => boolean
  prefetch: (x: number, z: number, radius?: number) => void
  report: () => {
    tiles: number[]
    maxTiles: number
    pending: number
    highWater: number
    evictions: number
    fetches: number
    peakTransfers: number
    tileHits: number
    seedHits: number
    editHits: number
    misses: number
    waits: number
    editCount: number
    fixedBytes: number
    cachedBytes: number
    error: string
  }
}

const ROOT = './data/surface/'
const DEFAULT_REACH = 928 // 790 m ground tile radius + 136 m half-tile diagonal + 2 m guard
const EVICT_GUARD = 192
const MAX_TILES = 32 // 32 * ~296 KB = ~9.2 MiB max; holds full I-880 & city round-trips with 0 evictions
const MAX_CONCURRENT = 6

function popcount(x: number): number {
  x -= (x >>> 1) & 0x55555555
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333)
  return (((x + (x >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24
}

async function fetchVerifiedBuffer(file: SurfaceAsset, priority: RequestPriority): Promise<ArrayBuffer> {
  const url = `${ROOT}${file.name}?v=${file.sha256.slice(0, 12)}`
  const response = await fetch(url, { priority })
  if (!response.ok) throw Error(`Missing surface asset ${file.name} (${response.status})`)
  const blob = await response.blob()
  if (blob.size !== file.bytes) throw Error(`Short read ${file.name}: got ${blob.size}, expected ${file.bytes}`)
  const compressed = await blob.arrayBuffer()
  const digest = await crypto.subtle.digest('SHA-256', compressed)
  const hex = Array.from(new Uint8Array(digest), (n) => n.toString(16).padStart(2, '0')).join('')
  if (hex !== file.sha256) throw Error(`Digest mismatch for ${file.name}`)
  const data = await new Response(new Blob([compressed]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
  return data
}

function decodeSeed(buf: ArrayBuffer, expectedPages: number, expectedValues: number) {
  const hdr = new Uint32Array(buf, 0, 4)
  if (hdr[0] !== 0x53454544 || hdr[1] !== 1 || hdr[2] !== expectedPages || hdr[3] !== expectedValues) {
    throw Error('Invalid seed.bin header')
  }
  const pageCount = hdr[2]
  const valueCount = hdr[3]
  const expectedBytes = 16 + pageCount * 8 + valueCount * 2
  if (buf.byteLength !== expectedBytes) {
    throw Error(`Invalid seed.bin size: ${buf.byteLength} !== ${expectedBytes}`)
  }
  const pageIds = new Uint32Array(buf.slice(16, 16 + pageCount * 4))
  const masks = new Uint32Array(buf.slice(16 + pageCount * 4, 16 + pageCount * 8))
  const values = new Uint16Array(buf.slice(16 + pageCount * 8, 16 + pageCount * 8 + valueCount * 2))
  for (let i = 1; i < pageCount; i++) pageIds[i] = (pageIds[i] + pageIds[i - 1]) >>> 0
  for (let i = 1; i < valueCount; i++) values[i] = (values[i] + values[i - 1]) & 0xffff
  const offsets = new Uint32Array(pageCount)
  let off = 0
  for (let i = 0; i < pageCount; i++) {
    offsets[i] = off
    off += popcount(masks[i])
  }
  if (off !== valueCount) throw Error('seed.bin popcount mismatch')
  return { pageIds, masks, offsets, values, byteLength: pageIds.byteLength + masks.byteLength + offsets.byteLength + values.byteLength }
}

function tileDistSq(m: SurfaceManifest, cx: number, cz: number, x: number, z: number): number {
  const tx0 = m.bounds.x + cx * m.macroSize
  const tz0 = m.bounds.z + cz * m.macroSize
  const tx1 = Math.min(m.bounds.x + m.bounds.nx * m.bounds.size, tx0 + m.macroSize)
  const tz1 = Math.min(m.bounds.z + m.bounds.nz * m.bounds.size, tz0 + m.macroSize)
  const dx = x < tx0 ? tx0 - x : x > tx1 ? x - tx1 : 0
  const dz = z < tz0 ? tz0 - z : z > tz1 ? z - tz1 : 0
  return dx * dx + dz * dz
}

function tilesForCircle(m: SurfaceManifest, x: number, z: number, radius: number): SurfaceTileMeta[] {
  const { x: x0, z: z0 } = m.bounds
  const minCx = Math.max(0, Math.floor((x - radius - x0) / m.macroSize))
  const maxCx = Math.min(m.cols - 1, Math.floor((x + radius - x0) / m.macroSize))
  const minCz = Math.max(0, Math.floor((z - radius - z0) / m.macroSize))
  const maxCz = Math.min(m.rows - 1, Math.floor((z + radius - z0) / m.macroSize))
  const r2 = radius * radius
  const hits: { meta: SurfaceTileMeta; d2: number }[] = []
  for (let cz = minCz; cz <= maxCz; cz++) {
    for (let cx = minCx; cx <= maxCx; cx++) {
      const d2 = tileDistSq(m, cx, cz, x, z)
      if (d2 <= r2) hits.push({ meta: m.tiles[cz * m.cols + cx], d2 })
    }
  }
  hits.sort((a, b) => a.d2 - b.d2)
  return hits.map((h) => h.meta)
}

export type TerrainStreamHandle = {
  manifestPromise: Promise<SurfaceManifest>
  connect: (spawnX: number, spawnZ: number, onProgress?: (fraction: number) => void) => Promise<TerrainStream>
}

export async function createTerrainStream(
  getSpawn: () => Promise<[number, number]>,
  onProgress?: (fraction: number) => void,
): Promise<TerrainStream> {
  const mResp = await fetch(`${ROOT}manifest.json`, { priority: 'high' })
  if (!mResp.ok) throw Error(`Missing surface manifest (${mResp.status})`)
  const m: SurfaceManifest = await mResp.json()
  if (
    m.format !== 'open-roads-surface-tiles-v1' ||
    m.width !== 4993 ||
    m.height !== 5089 ||
    m.length !== m.width * m.height ||
    m.bounds.step !== 2 ||
    m.bounds.size !== 192 ||
    m.cols < 1 ||
    m.rows < 1 ||
    m.tiles.length !== m.cols * m.rows
  ) {
    throw Error('Invalid surface manifest')
  }
  for (let i = 0; i < m.tiles.length; i++) {
    const t = m.tiles[i]
    const cx = i % m.cols
    const cz = Math.floor(i / m.cols)
    if (t.cx !== cx || t.cz !== cz || t.name !== `t_${cx}_${cz}.bin` || t.words !== t.w * t.h) {
      throw Error(`Invalid tile entry ${i}`)
    }
  }

  onProgress?.(0.05)

  // Start fetching seed.bin immediately in parallel with spawn resolution!
  const seedTask = fetchVerifiedBuffer(m.seed, 'high').then((buf) => decodeSeed(buf, m.seed.pages, m.seed.values))

  const pages = new Map<number, { data: Uint16Array; cx: number; cz: number; ix0: number; iz0: number; w: number; h: number; used: number }>()
  const inFlight = new Map<number, Promise<void>>()
  const edits = new Map<number, number>()
  let editMinK = Infinity
  let editMaxK = -1
  let tick = 0
  let curX = 0
  let curZ = 0
  let highWater = 0
  let evictions = 0
  let fetches = 0
  let peakTransfers = 0
  let tileHits = 0
  let seedHits = 0
  let editHits = 0
  let misses = 0
  let waits = 0
  let error = ''

  // Single-entry cache for sequential reads inside a macro-tile (hot path in ground.ts shape())
  let lastKey = -1
  let lastData: Uint16Array | null = null
  let lastIx0 = 0
  let lastIz0 = 0
  let lastW = 0
  let lastH = 0

  const keyOf = (cx: number, cz: number) => cz * m.cols + cx

  function verifySeams(cx: number, cz: number, data: Uint16Array, w: number, h: number) {
    // West neighbor shared column: neighbor's last col (nw - 1) === our col 0
    if (cx > 0) {
      const west = pages.get(keyOf(cx - 1, cz))
      if (west) {
        const wc = west.w - 1
        for (let r = 0; r < h; r++) {
          if (west.data[r * west.w + wc] !== data[r * w]) throw Error(`West seam mismatch at (${cx},${cz}) row ${r}`)
        }
      }
    }
    // East neighbor shared column: our last col (w - 1) === neighbor's col 0
    if (cx + 1 < m.cols) {
      const east = pages.get(keyOf(cx + 1, cz))
      if (east) {
        const ec = w - 1
        for (let r = 0; r < h; r++) {
          if (data[r * w + ec] !== east.data[r * east.w]) throw Error(`East seam mismatch at (${cx},${cz}) row ${r}`)
        }
      }
    }
    // North neighbor shared row: neighbor's last row === our row 0
    if (cz > 0) {
      const north = pages.get(keyOf(cx, cz - 1))
      if (north) {
        const base = (north.h - 1) * north.w
        for (let c = 0; c < w; c++) {
          if (north.data[base + c] !== data[c]) throw Error(`North seam mismatch at (${cx},${cz}) col ${c}`)
        }
      }
    }
    // South neighbor shared row: our last row === neighbor's row 0
    if (cz + 1 < m.rows) {
      const south = pages.get(keyOf(cx, cz + 1))
      if (south) {
        const base = (h - 1) * w
        for (let c = 0; c < w; c++) {
          if (data[base + c] !== south.data[c]) throw Error(`South seam mismatch at (${cx},${cz}) col ${c}`)
        }
      }
    }
  }

  function evictIfNeeded(protectX: number, protectZ: number, protectR: number) {
    if (pages.size < MAX_TILES) return
    const pr2 = protectR * protectR
    let victimKey = -1
    let victimUsed = Infinity
    for (const [k, entry] of pages) {
      if (tileDistSq(m, entry.cx, entry.cz, protectX, protectZ) <= pr2) continue
      if (entry.used < victimUsed) {
        victimUsed = entry.used
        victimKey = k
      }
    }
    if (victimKey >= 0) {
      pages.delete(victimKey)
      if (lastKey === victimKey) {
        lastKey = -1
        lastData = null
      }
      evictions++
    }
  }

  function requestTile(meta: SurfaceTileMeta, priority: RequestPriority): Promise<void> {
    const k = keyOf(meta.cx, meta.cz)
    const cached = pages.get(k)
    if (cached) {
      cached.used = ++tick
      return Promise.resolve()
    }
    const existing = inFlight.get(k)
    if (existing) return existing
    fetches++
    const task = fetchVerifiedBuffer(meta, priority)
      .then((buf) => {
        if (buf.byteLength !== meta.words * 2) {
          throw Error(`Wrong sample count ${meta.name}: ${buf.byteLength} !== ${meta.words * 2}`)
        }
        const data = new Uint16Array(buf)
        for (let i = 1; i < data.length; i++) data[i] = (data[i] + data[i - 1]) & 0xffff
        verifySeams(meta.cx, meta.cz, data, meta.w, meta.h)
        evictIfNeeded(curX, curZ, DEFAULT_REACH + EVICT_GUARD)
        pages.set(k, {
          data,
          cx: meta.cx,
          cz: meta.cz,
          ix0: meta.ix0,
          iz0: meta.iz0,
          w: meta.w,
          h: meta.h,
          used: ++tick,
        })
        if (pages.size > highWater) highWater = pages.size
      })
      .finally(() => {
        inFlight.delete(k)
      })
    inFlight.set(k, task)
    if (inFlight.size > peakTransfers) peakTransfers = inFlight.size
    return task
  }

  async function ensure(x: number, z: number, radius = DEFAULT_REACH): Promise<void> {
    curX = x
    curZ = z
    const needed = tilesForCircle(m, x, z, radius).filter((t) => !pages.has(keyOf(t.cx, t.cz)))
    for (let i = 0; i < needed.length; i += MAX_CONCURRENT) {
      await Promise.all(needed.slice(i, i + MAX_CONCURRENT).map((t) => requestTile(t, 'high')))
    }
  }

  // Wait for spawn coordinates & seed.bin, then prime spawn macro-tiles.
  const [spawnX, spawnZ] = await getSpawn()
  curX = spawnX
  curZ = spawnZ
  const initialTiles = tilesForCircle(m, spawnX, spawnZ, DEFAULT_REACH)
  let done = 0
  const primeTask = (async () => {
    const run = async (t: SurfaceTileMeta) => {
      await requestTile(t, 'high')
      done++
      onProgress?.(0.15 + 0.85 * (done / Math.max(1, initialTiles.length)))
    }
    for (let i = 0; i < initialTiles.length; i += MAX_CONCURRENT) {
      await Promise.all(initialTiles.slice(i, i + MAX_CONCURRENT).map(run))
    }
  })()

  const [seed] = await Promise.all([seedTask, primeTask])
  onProgress?.(1)

  const width = m.width
  const macroStep = m.macroStep
  const cols = m.cols
  const rows = m.rows

  function lookupSeed(k: number): number {
    const page = k >>> 5
    const ids = seed.pageIds
    let lo = 0
    let hi = ids.length - 1
    while (lo <= hi) {
      const mid = (lo + hi) >>> 1
      const v = ids[mid]
      if (v === page) {
        const bit = k & 31
        const mask = seed.masks[mid]
        if (!((mask >>> bit) & 1)) return -1
        const before = bit === 0 ? 0 : mask & ((1 << bit) - 1)
        return seed.values[seed.offsets[mid] + popcount(before)]
      }
      if (v < page) lo = mid + 1
      else hi = mid - 1
    }
    return -1
  }

  function sampleFromPage(cx: number, cz: number, ix: number, iz: number): number {
    const k = cz * cols + cx
    if (k === lastKey && lastData) {
      tileHits++
      return lastData[(iz - lastIz0) * lastW + (ix - lastIx0)]
    }
    const entry = pages.get(k)
    if (!entry) return -1
    entry.used = ++tick
    lastKey = k
    lastData = entry.data
    lastIx0 = entry.ix0
    lastIz0 = entry.iz0
    lastW = entry.w
    lastH = entry.h
    tileHits++
    return entry.data[(iz - entry.iz0) * entry.w + (ix - entry.ix0)]
  }

  function sample(k: number): number {
    if (k < 0 || k >= m.length || !Number.isInteger(k)) {
      misses++
      throw Error(`Out-of-bounds terrain index ${k}`)
    }
    // Runtime grading edits (Calaveras bridge approaches, Player Bay slab) always win.
    if (k >= editMinK && k <= editMaxK) {
      const edit = edits.get(k)
      if (edit !== undefined) {
        editHits++
        return edit
      }
    }
    const iz = Math.floor(k / width)
    const ix = k - iz * width
    const cx = Math.min(cols - 1, Math.floor(ix / macroStep))
    const cz = Math.min(rows - 1, Math.floor(iz / macroStep))

    // Fast path: check cached tile directly if index lies within its bounds.
    if (lastData && ix >= lastIx0 && ix < lastIx0 + lastW && iz >= lastIz0 && iz < lastIz0 + lastH) {
      tileHits++
      return lastData[(iz - lastIz0) * lastW + (ix - lastIx0)]
    }

    let val = sampleFromPage(cx, cz, ix, iz)
    if (val >= 0) return val

    // Check 1-sample shared edges from adjacent loaded neighbors.
    const onWestEdge = ix % macroStep === 0 && cx > 0
    const onNorthEdge = iz % macroStep === 0 && cz > 0
    if (onWestEdge) {
      val = sampleFromPage(cx - 1, cz, ix, iz)
      if (val >= 0) return val
    }
    if (onNorthEdge) {
      val = sampleFromPage(cx, cz - 1, ix, iz)
      if (val >= 0) return val
    }
    if (onWestEdge && onNorthEdge) {
      val = sampleFromPage(cx - 1, cz - 1, ix, iz)
      if (val >= 0) return val
    }

    const s = lookupSeed(k)
    if (s >= 0) {
      seedHits++
      return s
    }

    misses++
    throw Error(`Terrain sample unavailable at (${m.bounds.x + ix * 2}, ${m.bounds.z + iz * 2})`)
  }

  const grid = new Proxy(new Uint16Array(0), {
    get: (_, prop) => {
      if (prop === 'length') return m.length
      if (typeof prop === 'symbol') return undefined
      return sample(Number(prop))
    },
    set: (_, prop, value) => {
      const k = Number(prop)
      if (!Number.isInteger(k) || k < 0 || k >= m.length) return false
      edits.set(k, value & 0xffff)
      if (k < editMinK) editMinK = k
      if (k > editMaxK) editMaxK = k
      return true
    },
  })

  function hasCoverage(x: number, z: number, radius = DEFAULT_REACH): boolean {
    const needed = tilesForCircle(m, x, z, radius)
    for (const t of needed) {
      if (!pages.has(keyOf(t.cx, t.cz))) return false
    }
    return true
  }

  function prefetch(x: number, z: number, radius = DEFAULT_REACH): void {
    const needed = tilesForCircle(m, x, z, radius)
    for (const t of needed) {
      const k = keyOf(t.cx, t.cz)
      if (pages.has(k) || inFlight.has(k)) continue
      // Speculative lookahead is best-effort; never poison fatal `error` when offline.
      requestTile(t, 'low').catch(() => {})
    }
  }

  function move(x: number, z: number, yaw: number, speed: number): boolean {
    if (error) throw Error(error)
    curX = x
    curZ = z
    const needed = tilesForCircle(m, x, z, DEFAULT_REACH)
    let ready = true
    for (const t of needed) {
      const k = keyOf(t.cx, t.cz)
      const entry = pages.get(k)
      if (entry) {
        entry.used = ++tick
        continue
      }
      ready = false
      if (!inFlight.has(k)) {
        requestTile(t, 'high').catch((e) => {
          error = String(e)
        })
      }
    }
    if (!ready) {
      waits++
      return false
    }
    // Directional lookahead prefetch when moving > 1.5 m/s.
    const absSpeed = Math.abs(speed)
    if (absSpeed > 1.5) {
      const sign = speed >= 0 ? 1 : -1
      const dx = Math.sin(yaw) * sign
      const dz = -Math.cos(yaw) * sign
      const lookahead = Math.min(480, Math.max(220, absSpeed * 4.5))
      prefetch(x + dx * lookahead, z + dz * lookahead, DEFAULT_REACH)
    }
    return true
  }

  const report = () => {
    let cachedBytes = 0
    for (const entry of pages.values()) cachedBytes += entry.data.byteLength
    return {
      tiles: [...pages.keys()],
      maxTiles: MAX_TILES,
      pending: inFlight.size,
      highWater,
      evictions,
      fetches,
      peakTransfers,
      tileHits,
      seedHits,
      editHits,
      misses,
      waits,
      editCount: edits.size,
      fixedBytes: seed.byteLength,
      cachedBytes,
      error,
    }
  }

  return { grid, manifest: m, move, ensure, hasCoverage, prefetch, report }
}
