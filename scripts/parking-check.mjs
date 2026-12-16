// The street coverage audit is independent of this additional parking layer.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { Terrain, distance } from '../src/map.ts'
import { RoadIndex, atHit } from '../src/navigation.ts'
import { places } from '../src/places.ts'
import { vehicles } from '../src/vehicles.ts'
import { garageColumns, garageCenter } from '../src/mallGarage.ts'

const load = (name) => JSON.parse(readFileSync('public/data/' + name + '.json'))
const plan = load('parking'),
  base = load('streets')
assert.deepEqual(plan, JSON.parse(readFileSync('src/generated/parking-plan.json')), 'Run npm run bake')
const bin = gunzipSync(readFileSync('public/data/surface.bin'))
const grid = new Uint16Array(bin.buffer, bin.byteOffset, bin.byteLength / 2)
for (let i = 1; i < grid.length; i++) grid[i] += grid[i - 1]
const map = new Terrain(base, grid, plan),
  roads = new RoadIndex(map)
const { points } = map.data,
  layer = map.parking
const anchors = new Set(),
  nodes = new Set(),
  incoming = new Map(),
  outgoing = new Map()
const connect = (links, a, b) => {
  if (!links.has(a)) links.set(a, [])
  links.get(a).push(b)
}
const widest = Math.max(...vehicles.map((v) => v.width))
const grades = []
let samples = 0,
  painted = 0,
  stalls = 0,
  oneWay = 0
assert.equal(layer.roads.length, plan.stats.driveEdges)
for (const [i, r] of layer.roads.entries()) {
  const [a, b] = r.chain
  for (const v of [a, b]) {
    nodes.add(v)
    if (v < base.points.length) anchors.add(v)
    assert.deepEqual(points[v].slice(0, 2), plan.nodes[points[v][3]])
  }
  assert.deepEqual(
    [points[a][3], points[b][3], r.way, Number(r.parking === 'aisle') + 2 * Number(r.dir)],
    plan.edges[i],
  )
  assert.equal(r.mouth, Number(a < base.points.length) + 2 * Number(b < base.points.length))
  if (r.dir) oneWay++
  assert(roads.links.get(a).some((e) => e.road === r && e.to === b))
  assert.equal(!!roads.links.get(b)?.some((e) => e.road === r && e.to === a), !r.dir)
  connect(outgoing, a, b)
  connect(incoming, b, a)
  if (!r.dir) {
    connect(outgoing, b, a)
    connect(incoming, a, b)
  }
  const p = points[a],
    q = points[b],
    len = distance(p, q)
  const dx = (q[0] - p[0]) / len,
    dz = (q[1] - p[1]) / len
  // Sample every service lane and check that the full vehicle width fits.
  for (let d = 0; d < len; d += 3) {
    const x = p[0] + d * dx,
      z = p[1] + d * dz
    const hit = map.driveHit(x, z, r)
    assert(!hit.seg.road.deck && hit.margin <= -widest / 2)
    const rise = map.height(x + dx * 1.25, z + dz * 1.25) - map.height(x - dx * 1.25, z - dz * 1.25)
    grades.push(Math.abs(rise / 0.025))
    samples++
  }
}
assert.equal(anchors.size, plan.stats.entrances)
for (const links of [incoming, outgoing]) {
  const reached = new Set(anchors)
  for (const p of reached) for (const q of links.get(p) ?? []) reached.add(q)
  assert.equal(reached.size, nodes.size, 'Parking routes must have an entrance and an exit')
}
for (const [a, b, yaw, n] of plan.rows)
  for (let i = 0; i < n; i++) {
    const x = a + Math.cos(yaw) * plan.pitch * i,
      z = b + Math.sin(yaw) * plan.pitch * i
    assert(layer.contains(x, z))
    const hit = map.driveHit(x, z)
    assert(hit.margin < 0 && Number.isFinite(hit.d))
    if (map.closest(x, z, 0).margin > 0) painted++
    stalls++
  }
assert.equal(stalls, plan.stats.bays)
assert(painted > stalls * 0.98)
assert(layer.contains(...garageCenter))
for (const [x, z] of garageColumns) assert(map.closest(x, z, 0).d > widest / 2 + 0.6)
for (const [x, z] of [
  [116, 39],
  [-1530, 249],
  [-1209, 38],
  [-1155, 2255],
])
  assert(!layer.contains(x, z))
const start = map.spawn(),
  home = atHit(map.closest(start.x, start.z))
assert.equal(home.road.name, 'Ayer Street')
const destinations = []
for (const { name, x, z, yaw } of places.filter((p) => p.yaw != null)) {
  const target = { ...roads.pick(x, z, layer.roads), yaw }
  const pose = roads.pose(target)
  assert(Math.hypot(pose.x - x, pose.z - z) < 1 && Math.cos(pose.yaw - yaw) > 0.95, name)
  const arrival = map.driveHit(pose.x, pose.z, target.road)
  assert(arrival.seg.road.parking && arrival.margin < -widest / 2, name)
  const reset = map.safe(pose.x, pose.z, pose.yaw, target.road)
  assert(Math.hypot(reset.x - x, reset.z - z) < 1 && Math.cos(reset.yaw - yaw) > 0.95, name)
  const out = roads.route(home, target),
    back = roads.route(target, home)
  for (const trip of [out, back]) {
    assert(trip && trip.roads.some((r) => r.parking && r.mouth), name)
    for (const [i, r] of trip.roads.entries()) {
      const [p, q] = roads.endpoints(r),
        a = trip.points[i],
        b = trip.points[i + 1]
      if (r.dir) assert((q[0] - p[0]) * (b[0] - a[0]) + (q[1] - p[1]) * (b[1] - a[1]) >= -0.001, name)
    }
  }
  destinations.push({
    name,
    way: target.road.way,
    fromAyerM: Math.round(out.length),
    toAyerM: Math.round(back.length),
  })
}
for (const name of ['Great Mall', 'Great Mall Garage', 'Safeway', 'Ocean Supermarket', 'Marina Grocery'])
  assert(destinations.some((p) => p.name === name))
assert(!roads.route(home, roads.find('Great Mall Drive')).roads.some((p) => p.parking))
grades.sort((a, b) => a - b)
const result = {
  ...plan.stats,
  oneWay,
  nodes: nodes.size,
  stallsOutsideLane: painted,
  samples,
  gradeP99Pct: +grades[Math.floor(grades.length * 0.99)].toFixed(2),
  maxGradePct: +grades.at(-1).toFixed(2),
  widestVehicleM: widest,
  destinations,
}
writeFileSync('data/parking-check.json', JSON.stringify(result, null, 2) + '\n')
console.log(result)
