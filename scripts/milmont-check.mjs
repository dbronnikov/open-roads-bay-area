// Run from the game root with Node supporting TypeScript type stripping.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { gunzipSync } from 'node:zlib'
import { Terrain } from '../src/map.ts'
import { RailPlan } from '../src/railPlan.ts'
import { RoadIndex } from '../src/navigation.ts'
import { places } from '../src/places.ts'
import { vehicles } from '../src/vehicles.ts'
import { milmont, milmontCut, milmontTile, frame, level, point, rim } from '../src/milmontPlan.ts'
import { milmontBlocks } from '../src/milmontBridge.ts'

const read = (file) => readFileSync('public/data/' + file)
const load = (file) => JSON.parse(read(file + '.json'))
const data = load('milmont.manifest')
for (const [file, digest] of Object.entries(data.inputSHA256))
  assert.equal(createHash('sha256').update(read(file)).digest('hex'), digest, file)
const bin = gunzipSync(read('surface.bin'))
const grid = new Uint16Array(bin.buffer, bin.byteOffset, bin.byteLength / 2)
for (let i = 1; i < grid.length; i++) grid[i] += grid[i - 1]
const map = new Terrain(load('streets'), grid, load('parking'))
map.rail = new RailPlan(load('rail'), map)
const index = new RoadIndex(map)
const boxes = []
milmontBlocks((x, z, w, d, yaw = 0) => {
  const { u, v } = frame(x, z)
  assert(Math.abs(u) < 45 && v > -145 && v < 143)
  boxes.push({ x, z, c: Math.cos(yaw), s: Math.sin(yaw), w: w / 2, d: d / 2 })
})
const clearance = (x, z) => {
  let min = Infinity
  for (const b of boxes) {
    const dx = x - b.x,
      dz = z - b.z
    const a = Math.max(0, Math.abs(dx * b.c - dz * b.s) - b.w)
    const t = Math.max(0, Math.abs(dx * b.s + dz * b.c) - b.d)
    min = Math.min(min, a * a + t * t)
  }
  return Math.sqrt(min)
}
const radius = Math.max(...vehicles.map((car) => 0.52 * car.width))
let minGap = Infinity,
  lanePoints = 0,
  closed = 0
for (const dir of [-1, 1]) {
  const way = dir > 0 ? 6403720 : 157811592
  const road = map.closest(...point(0, dir * 3.64), 0).seg.road
  assert(road.way === way && road.dir && road.bridge === 'yes' && !road.deck && !road.freeway)
  assert.equal(road.name, 'Milmont Drive')
  assert.equal(road.width, 5.3)
  for (let i = -187; i <= 187; i++) {
    const u = i * 0.1
    assert(clearance(...point(u, dir * (milmont.edge - 0.21))) < 0.01)
    closed++
  }
  for (const side of [-1, 1]) {
    const v = dir > 0 ? 13.3 : side > 0 ? -13.6 : -16.5
    for (let i = 190; i <= 241; i++) {
      assert(clearance(...point(side * i * 0.1, v)) < 0.01)
      closed++
    }
  }
}
for (let i = -460; i <= 460; i++)
  for (let j = -140; j <= 140; j++) {
    const [x, z] = point(i * 0.1, j * 0.05)
    const hit = map.closest(x, z, 0)
    if (hit.margin > 0) continue
    const gap = clearance(x, z)
    assert(gap > radius)
    minGap = Math.min(minGap, gap)
    lanePoints++
  }

// Interpolate the same two fields used by the discard test on the
// SW-NE diagonal. A crossing of a mobile tile edge retains extra samples,
// so also test the triangle fan used by distantGrid there.
function sampler(step) {
  const cache = new Map()
  function vertex(x, z) {
    const key = x + z * 10000
    if (cache.has(key)) return cache.get(key)
    const f = new Float32Array(3)
    const y = map.rail.terrain(x, z, map.height(x, z), f, 0)
    assert(f[0] >= 0)
    if (milmontTile(Math.floor(x / 192) * 192, Math.floor(z / 192) * 192, 192)) milmontCut(x, z, y, f, 0)
    const out = [f[0], f[1] - y]
    cache.set(key, out)
    return out
  }
  return (x, z) => {
    const a = Math.floor(x / step) * step,
      b = Math.floor(z / step) * step
    const i = (x - a) / step,
      j = (z - b) / step
    const cut = (t, p, q, w, v, k) => {
      const A = vertex(a + t * step, b + p * step),
        B = vertex(a + q * step, b + w * step),
        C = vertex(a + v * step, b + k * step)
      const det = (w - k) * (t - v) + (v - q) * (p - k)
      const r = ((w - k) * (i - v) + (v - q) * (j - k)) / det,
        s = ((k - p) * (i - v) + (t - v) * (j - k)) / det
      if (r < -1e-9 || s < -1e-9 || r + s > 1 + 1e-9) return
      const val = (m) => A[m] * r + B[m] * s + C[m] * (1 - r - s)
      return val(0) < 0 && val(1) > 0
    }
    if (step === 4 && (a % 192 === 0 || (a + 4) % 192 === 0 || b % 192 === 0 || (b + 4) % 192 === 0)) {
      const edge = [[0, 0]]
      if (a % 192 === 0) edge.push([0, 0.5])
      edge.push([0, 1])
      if ((b + 4) % 192 === 0) edge.push([0.5, 1])
      edge.push([1, 1])
      if ((a + 4) % 192 === 0) edge.push([1, 0.5])
      edge.push([1, 0])
      if (b % 192 === 0) edge.push([0.5, 0])
      edge.push([0, 0])
      for (let n = 1; n < edge.length; n++) {
        const r = cut(0.5, 0.5, ...edge[n - 1], ...edge[n])
        if (r !== undefined) return r
      }
      assert.fail('mobile triangle')
    }
    return i + j <= 1 ? cut(0, 0, 1, 0, 0, 1) : cut(1, 1, 1, 0, 0, 1)
  }
}
const surfaces = []
for (const step of [2, 4]) {
  const cut = sampler(step)
  let open = 0,
    pavement = 0,
    margins = 0
  for (let i = -290; i <= 286; i++) {
    const v = i * 0.5
    assert(level(v) > level(v - 0.5))
    for (let j = -180; j <= 180; j++) {
      const u = j * 0.25,
        [x, z] = point(u, v)
      const opening = cut(x, z)
      if (map.closest(x, z, 0).margin <= 0 || map.parking.contains(x, z)) {
        assert.equal(opening, false, JSON.stringify({ step, u, v, x, z }))
        pavement++
      }
      if (Math.abs(v) > 9 && v >= -132 && v <= 131 && u >= rim(-1, v) + 1 && u <= rim(1, v) - 1) {
        assert.equal(opening, true, JSON.stringify({ step, u, v, x, z }))
        open++
      }
      if (opening) {
        assert(u > rim(-1, v) - 1 && u < rim(1, v) + 1 && Math.abs(v) > 8.3)
        assert(!map.rail.occupied(x, z, 2))
        margins++
      }
    }
  }
  assert(pavement > 2000 && open > 70000)
  surfaces.push({ step, open, pavement, margins })
}
const pin = (name) => {
  const p = places.find((p) => p.name === name)
  return index.pick(p.x, p.z, p.way ? index.streets.filter((r) => r.way === p.way) : index.streets)
}
const destinations = [
  'Berryessa Creek at Ames',
  'Berryessa Creek at Yosemite',
  'Milpitas City Hall',
  'Dixon Landing Park',
  'Milpitas Public Library',
  'Great Mall',
]
const trips = destinations.map((name) => {
  const dest = pin(name),
    start = index.find('Milmont Drive')
  const to = index.route(start, dest),
    back = index.route(dest, start)
  assert(to?.length > 0 && back?.length > 0, name)
  return { name, to: Math.round(to.length), back: Math.round(back.length) }
})
console.log(
  JSON.stringify(
    { passed: true, solids: boxes.length, closed, lanePoints, minGap, radius, surfaces, trips },
    null,
    2,
  ),
)
