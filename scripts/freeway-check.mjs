// Exercise mainline pavement at lane centres, including the shoulders of
// bridges crossing other drivable roads, with the complete parking grid.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { Terrain } from '../src/map.ts'

const data = (name) => JSON.parse(readFileSync('public/data/' + name + '.json', 'utf8'))
const raw = gunzipSync(readFileSync('public/data/surface.bin'))
const grid = new Uint16Array(raw.buffer, raw.byteOffset, raw.length / 2)
for (let i = 1; i < grid.length; i++) grid[i] += grid[i - 1]
const map = new Terrain(data('streets'), grid, data('parking'))
const main = map.segments.filter((s) => s.road.freeway === 'main')
const starts = main.filter((s) => s.road.station === 0 && s.at === 0)
assert.equal(starts.length, 6)
const next = new Map(main.map((s) => [s.a, s]))
const seen = new Set(),
  trips = []
for (const start of starts) {
  const current = []
  let samples = 0,
    length = 0,
    maxStep = 0,
    maxSlope = 0
  const bridges = new Set()
  for (let s = start; s; s = next.get(s.b)) {
    assert(!seen.has(s))
    seen.add(s)
    const { a, l, dx, dz, road } = s
    assert.equal(road.ref, start.road.ref)
    assert(road.dir && road.lanes >= 3 && road.lanes <= 7)
    assert(Math.abs(road.station + s.at - length) < 0.006)
    if (road.deck) bridges.add(road.way)
    length += l
    for (let lane = 0; lane < road.lanes; lane++) {
      const off = (lane + 0.5 - road.lanes * 0.5) * 3.6
      let previous
      const steps = Math.ceil(l * 2)
      for (let j = 0; j <= steps; j++) {
        const t = j / steps,
          x = a[0] + t * dx - (off * dz) / l,
          z = a[1] + t * dz + (off * dx) / l
        const hit = map.driveHit(x, z, current[lane] || road)
        const h = map.roadHeight(x, z, road)
        const error = Math.abs(h - map.roadHeight(x, z, hit.seg.road))
        maxStep = Math.max(maxStep, error)
        if (previous != null) maxSlope = Math.max(maxSlope, (Math.abs(h - previous) * steps) / l)
        previous = h
        assert(hit.margin < -0.5 && error < 0.1, 'Missing lane or level change on ' + road.way)
        if (road.deck) assert(map.height(x, z) - h < 0.05, 'Buried deck on ' + road.way)
        current[lane] = hit.seg.road
        samples++
      }
    }
    current.length = road.lanes
  }
  assert(maxSlope < 0.18)
  trips.push({
    ref: start.road.ref,
    from: start.a[3],
    km: +(length / 1e3).toFixed(3),
    elevatedWays: [...bridges],
    samples,
    maxHeightErrorM: +maxStep.toFixed(4),
    maxHalfMeterGradePercent: +(maxSlope * 100).toFixed(2),
  })
}
assert.equal(main.length, seen.size)
let returns = 0
for (const { p, arm: s } of map.ends) {
  if (s.road.freeway !== 'main' || s.b !== p) continue
  const recovery = map.freewayReturn(p[0], p[1], s.road)
  assert(recovery && recovery.road.ref === s.road.ref)
  const hit = map.driveHit(recovery.x, recovery.z, recovery.road)
  assert(hit.margin < -1 && Math.cos(recovery.yaw - hit.seg.heading) > 0.98)
  assert(Math.cos(s.heading - hit.seg.heading) < -0.9)
  returns++
}
assert.equal(returns, 4)
const report = { trips, returns, lanesSampledAtHalfMeterIntervals: trips.reduce((n, t) => n + t.samples, 0) }
writeFileSync('data/freeway-check.json', JSON.stringify(report, null, 2) + '\n')
console.log(
  'Passed six carriageways,',
  report.lanesSampledAtHalfMeterIntervals,
  'lane samples and',
  returns,
  'map-edge resets.',
)
