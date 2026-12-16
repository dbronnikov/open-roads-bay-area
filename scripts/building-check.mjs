import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { gunzipSync } from 'node:zlib'
import { viewpoint } from '../src/viewpoint.ts'
import { Terrain } from '../src/map.ts'
import { decodeRoof } from '../src/roof.ts'

const read = (path) => JSON.parse(readFileSync(path, 'utf8'))
const digest = (path) => createHash('sha256').update(readFileSync(path)).digest('hex')
const raw = (name) => read('src/generated/' + name + '.json')
const baked = (name) => read('public/data/' + name + '.json')
const { models } = baked('manifest')
const { buildings, trees } = baked('lots')
const lidar = raw('lidar').buildings,
  colors = raw('roof-colors'),
  shapes = raw('roof-shapes').buildings
const compressed = readFileSync('public/data/roofs.bin')
const data = gunzipSync(compressed)
const mesh = new Uint16Array(data.buffer, data.byteOffset, data.length / 2)
const map = new Terrain(baked('streets'), new Uint16Array())
for (const file of models.details) {
  const layer = file.split('.')[0]
  const meta = read('data/' + layer + '-manifest.json')
  assert.deepEqual(meta, read('public/data/' + file))
  const hash = meta.outputSha256 ?? meta.summariesSHA256 ?? meta.outputSHA256
  assert.equal(digest('src/generated/' + layer + '.json'), hash, layer + ' checksum')
}
const boundaries = read('data/roads-city.json')[0].geojson.coordinates
function inside([x, y]) {
  let odd = false
  for (const ring of boundaries)
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [a, b] = ring[i],
        [u, v] = ring[j]
      if (b > y != v > y && x < a + ((u - a) * (y - b)) / (v - b)) odd = !odd
    }
  return odd
}
const city = new Set(
  raw('buildings')
    .buildings.filter((b) => b.ring.some(inside))
    .map((b) => b.osmId),
)
assert.equal(city.size, baked('buildings.manifest').counts.intersectCity)
assert.equal(buildings.length, models.total)
assert.equal(trees.length, models.canopySamples)
for (const [x, z, h] of trees) {
  assert(h >= 3 && h <= 30)
  assert(map.closest(x, z).margin >= 2.15)
}
function coverage(lots) {
  const rendered = lots.filter((b) => !b.omitted)
  const count = (fn) => rendered.filter(fn).length
  return {
    footprints: lots.length,
    modeled: rendered.length,
    omitted: lots.length - rendered.length,
    custom: count((b) => b.custom),
    adjusted: count((b) => b.plan),
    measuredHeights: count((b) => b.survey != null),
    fittedRoofs: count((b) => b.roof != null),
    estimatedRoofGeometry: count((b) => b.fallback != null),
    measuredColors: count((b) => b.rgb != null),
    fittedWithColor: count((b) => b.rgb != null && b.roof != null),
    mapPreviews: count((b) => {
      const x = b.ring.reduce((s, p) => s + p[0], 0) / b.ring.length,
        z = b.ring.reduce((s, p) => s + p[1], 0) / b.ring.length
      return map.closest(x, z, 0).d < 45
    }),
  }
}
const all = coverage(buildings),
  inCity = coverage(buildings.filter((b) => city.has(b.osmId)))
for (const key of ['modeled', 'adjusted', 'measuredHeights', 'fittedRoofs', 'measuredColors'])
  assert.equal(all[key], models[key], key)
assert(inCity.fittedRoofs > 12000 && inCity.measuredHeights > 13500 && inCity.measuredColors > 13900)
let at = 0,
  faces = 0,
  minMargin = Infinity,
  peakAreaError = 0,
  risers = 0
const sample = []
const area = (ring) =>
  Math.abs(
    ring.reduce((sum, [x, z], i) => {
      const [a, b] = ring[(i + 1) % ring.length]
      return sum + x * b - z * a
    }, 0),
  ) * 0.5
for (const b of buildings) {
  const id = b.osmId
  const view = viewpoint(map, b)
  if (view) {
    assert(map.closest(view.cx, view.cz, 0).margin <= -0.21)
    assert(map.closest(view.pose.x, view.pose.z, 0).margin <= -0.97)
  }
  if (b.rgb != null) {
    const [r, g, blue, quality] = colors[id]
    assert(quality >= 0.35)
    assert.equal(r * 65536 + g * 256 + blue, b.rgb)
  }
  if (b.custom || b.omitted) continue
  assert.notEqual(b.roof != null, b.fallback != null)
  assert.equal(b.roof ?? b.fallback, at)
  if (b.survey != null) {
    const [ground, , , , p99, coverage, n] = lidar[id]
    assert(coverage >= 0.35 && n >= 15 && Math.abs(p99 - ground - b.survey) < 0.011)
  }
  const { points, perimeter, indices } = decodeRoof(b, mesh)
  assert(points.length >= perimeter && perimeter >= 3 && indices.length >= 3)
  if (b.roof != null) {
    assert(b.survey != null)
    assert.equal(shapes[id][0], perimeter)
    assert.equal(shapes[id][1].length, points.length * 3)
  }
  at += 3 + points.length * 3 + indices.length
  let footprint = 0
  for (const p of points) assert(p.every(Number.isFinite) && p[1] > b.base && p[1] < b.base + 80)
  for (let j = 0; j < indices.length; j += 3) {
    const [a, p, q] = [points[indices[j]], points[indices[j + 1]], points[indices[j + 2]]]
    const normal = (p[2] - a[2]) * (q[0] - a[0]) - (p[0] - a[0]) * (q[2] - a[2])
    footprint += Math.abs(normal) / 2
    if (Math.abs(normal) < 1e-7) risers++
    faces++
  }
  const plan = area(b.plan ?? b.ring)
  const error = Math.abs(footprint / plan - 1)
  assert(error < 0.035, 'Roof area mismatch ' + id + ' ' + error)
  peakAreaError = Math.max(peakAreaError, error)
  for (let i = 0; i < perimeter; i++) {
    const [x, , z] = points[i],
      [u, , v] = points[(i + 1) % perimeter]
    const n = Math.ceil(Math.hypot(u - x, v - z) / 0.8)
    for (let j = 0; j < n; j++) {
      const gap = map.closest(x + ((u - x) * j) / n, z + ((v - z) * j) / n, 0).margin
      minMargin = Math.min(minMargin, gap)
      assert(gap > 0.28, 'Pavement conflict at ' + id)
    }
  }
  if (sample.length < 3 && b.roof != null && b.rgb != null) {
    assert(b.roof != null && b.rgb != null)
    const heights = points.map((p) => p[1] - b.base)
    sample.push({
      osmId: id,
      relativeP99: b.survey,
      roofRange: [Math.min(...heights), Math.max(...heights)].map((x) => +x.toFixed(2)),
      color: '#' + b.rgb.toString(16).padStart(6, '0'),
      triangles: indices.length / 3,
    })
  }
}
assert.equal(at, mesh.length)
assert.equal(sample.length, 3)
const report = {
  inCity,
  includingBuffer: all,
  roofBytes: compressed.length,
  faces,
  nearVerticalOrZeroPlanArea: risers,
  maximumRelativeAreaError: peakAreaError,
  minimumWallToPavementM: minMargin,
  canopyCandidates: trees.length,
  sample,
  omittedIds: buildings.filter((b) => b.omitted).map((b) => b.osmId),
  notes:
    'The in-city count uses the OSM boundary with its interior holes, verified against the original import. Relative roof height is p99 minus ground. Frontages, fixtures and trees are approximations. Road edge tests sample the packed wall outlines, excluding custom landmarks.',
}
writeFileSync('data/building-check.json', JSON.stringify(report, null, 2) + '\n')
console.log('Buildings in Milpitas', inCity, 'packed triangles', faces, 'smallest road gap', minMargin)
