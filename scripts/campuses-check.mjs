// Run with Node 24+ from a built or source checkout. No browser or generated files.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { extname } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { Box3, Scene } from 'three'
import { Terrain, projection, segDist } from '../src/map.ts'
import { drivewayFlare } from '../src/parking.ts'

// The scene uses Vite's extensionless TS imports. Supply only the canvas calls
// made by the sign and halo textures. Their pixels are tested in the browser.
registerHooks({
  resolve(id, context, next) {
    if (id.startsWith('.') && !extname(id) && context.parentURL?.endsWith('.ts')) id += '.ts'
    return next(id, context)
  },
})
globalThis.document = {
  createElement(tag) {
    assert.equal(tag, 'canvas')
    return {
      getContext: () => ({
        createRadialGradient: () => ({ addColorStop() {} }),
        fillRect() {},
        strokeRect() {},
        fillText() {},
      }),
    }
  },
}
const { Batches } = await import('../src/batch.ts')
const { campuses } = await import('../src/campuses.ts')
const read = (name) => readFileSync(new URL('../public/data/' + name, import.meta.url))
const json = (name) => JSON.parse(read(name + '.json'))
function unpack(name) {
  const bytes = gunzipSync(read(name + '.bin'))
  return new Uint16Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 2)
}
const grid = unpack('surface'),
  roofs = unpack('roofs')
for (let i = 1; i < grid.length; ++i) grid[i] += grid[i - 1]
const map = new Terrain(json('streets'), grid, json('parking'))
const { buildings } = json('lots')
const sites = [
  ['Beresford', -1570, 10, [39041853]],
  ['Great Mall Parkway', -855, 2736, [157809688]],
  ['Milpitas High', -1490, -1800, [1244817798, 1182799131, 1182799130]],
  ['Joseph Weller', -1910, -2460, [886825055]],
  ['St. John', -1940, 990, [1445305788]],
  ['Park Victoria', 580, 1390, [550364983, 550364984]],
]
// Named facades use edge indices. A reordered ring needs a new visual review.
const outlines = {
  39041853: 'a84963c672683f6c',
  157809688: '904e9a7b2e64d7c4',
  550364983: '7aebf6febab85a94',
  550364984: '17ba7ded489ef927',
  886825055: '3494b03089e18e01',
  1182799130: '03c48dc25e8c5b09',
  1182799131: '9d1cc0b616c1f944',
  1244817798: 'abbbd0a410c622eb',
  1445305788: 'eca6bd9860fb6867',
}
for (const [site, , , ids] of sites) {
  for (const id of ids) {
    const lot = buildings.find((b) => b.osmId === id && !b.omitted)
    assert(lot, site + ' missing ' + id)
    const ring = createHash('sha256').update(JSON.stringify(lot.ring)).digest('hex').slice(0, 16)
    assert.equal(ring, outlines[id], site + ' outline changed, review exterior ' + id)
  }
}
function siteOf(x, z) {
  const site = sites.find(([, u, v]) => Math.hypot(x - u, z - v) < 180)
  assert(site, 'Unexpected campus object at ' + x + ', ' + z)
  return site[0]
}
function generate() {
  const batch = new Batches(),
    scene = new Scene(),
    hash = createHash('sha256')
  const blocks = [],
    decor = { lawns: [], shadows: [], lights: [], paving: [] }
  const stats = Object.fromEntries(sites.map(([site]) => [site, { calls: 0, instances: 0, blocks: 0 }]))
  campuses(batch, map, buildings, roofs, decor, (x, z, w, d, yaw = 0) => {
    assert([x, z, w, d, yaw].every(Number.isFinite) && w > 0 && d > 0, 'Invalid collider')
    const site = siteOf(x, z)
    stats[site].blocks++
    blocks.push({ site, x, z, w, d, yaw })
  })
  hash.update(
    JSON.stringify([blocks, decor], (_, value) => {
      if (typeof value === 'number') assert(Number.isFinite(value), 'Nonfinite site detail')
      return value
    }),
  )
  batch.finish(scene)
  scene.traverse((object) => {
    if (!object.isMesh && !object.isSprite) return
    const bounds = new Box3().setFromObject(object)
    assert([...bounds.min, ...bounds.max].every(Number.isFinite), 'Invalid mesh bounds')
    const site = siteOf((bounds.min.x + bounds.max.x) / 2, (bounds.min.z + bounds.max.z) / 2)
    stats[site].calls++
    if (object.isInstancedMesh) stats[site].instances += object.count
    const { geometry, material, instanceMatrix, instanceColor } = object
    for (const attr of [
      ...Object.values(geometry.attributes),
      geometry.index,
      instanceMatrix,
      instanceColor,
    ]) {
      if (!attr) continue
      assert(attr.array.every(Number.isFinite), site + ' invalid vertex or instance attribute')
      hash.update(attr.array)
    }
    const tint = material.color?.toArray() ?? []
    assert(tint.every(Number.isFinite), site + ' invalid material color')
    hash.update(JSON.stringify([object.matrixWorld.elements, tint]))
  })
  for (const [site, row] of Object.entries(stats))
    assert(row.calls && row.blocks, site + ' missing render or collision geometry')
  batch.destroy(scene)
  return { stats, blocks, digest: hash.digest('hex') }
}

// Sample interiors and all four edges in the same local frame as scenery.
// Check every adjacent ground segment, including the widening of lot mouths.
function clearance(box) {
  const { x, z, w, d, yaw } = box,
    c = Math.cos(yaw),
    s = Math.sin(yaw)
  const nx = Math.ceil(w / 0.3),
    nz = Math.ceil(d / 0.3)
  let best = { margin: Infinity }
  for (let i = 0; i <= nx; ++i)
    for (let j = 0; j <= nz; ++j) {
      const u = (i / nx - 0.5) * w,
        v = (j / nz - 0.5) * d
      const a = x + c * u + s * v,
        b = z - s * u + c * v
      for (const seg of map.near(a, b)) {
        const { width, mouth, deck, name, way } = seg.road
        if (deck) continue
        let margin = segDist(seg, a, b) - width / 2
        if (mouth) {
          const t = projection(seg, a, b)
          if (t > 0 && t < 1)
            margin -= drivewayFlare(seg.l * Math.min(mouth & 1 ? t : 1, mouth & 2 ? 1 - t : 1))
        }
        if (margin < best.margin) best = { margin, a, b, name, way }
      }
    }
  return { ...box, ...best }
}
const { stats, blocks, digest } = generate()
assert.equal(generate().digest, digest, 'Campus geometry changed on repeat')
const samples = blocks.map(clearance).sort((a, b) => a.margin - b.margin)
for (const [site, row] of Object.entries(stats)) {
  const edge = samples.find((p) => p.site === site)
  assert(Number.isFinite(edge.margin), site + ' missing road sample')
  row.clearance = +edge.margin.toFixed(3)
  row.nearest = [edge.a, edge.b].map((x) => x.toFixed(2)).join(', ')
  row.way = edge.way
}
console.table(stats)
const conflicts = samples.filter((p) => p.margin < 0)
if (conflicts.length) console.table(conflicts.slice(0, 10))
assert.equal(conflicts.length, 0, 'Campus colliders overlap mapped driving lanes')
console.log('Stable geometry and clear roads across', blocks.length, 'colliders')
