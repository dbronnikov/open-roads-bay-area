// Offline audit of the same graph and approach placements as the renderer.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { Terrain, segDist, bucket } from '../src/map.ts'
import { signalHeads, signalState } from '../src/controls.ts'
import { anchors } from './signal-sites.mjs'

const read = (path) => JSON.parse(readFileSync(path + '.json', 'utf8'))
const streets = read('public/data/streets')
const { controls } = streets
const meta = read('public/data/controls.manifest')
const source = read('src/generated/controls')
const roads = read('src/generated/roads')
assert.equal(meta.cropSha256, read('public/data/roads.manifest').sha256)
assert.equal(meta.cropSha256, source.cropSha256)
const surface = gunzipSync(readFileSync('public/data/surface.bin'))
const grid = new Uint16Array(surface.buffer, surface.byteOffset, surface.byteLength / 2)
for (let i = 1; i < grid.length; i++) grid[i] += grid[i - 1]
const map = new Terrain(streets, grid, read('public/data/parking'))
const incoming = new Map()
for (const road of map.data.profiles) {
  const a = map.data.points[road.chain[0]],
    b = map.data.points[road.chain.at(-1)]
  incoming.set(b[3] + '/' + a[3], road)
  if (!road.dir) incoming.set(a[3] + '/' + b[3], road)
}

function inside(ring, x, z) {
  let odd = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = ring[i],
      [u, v] = ring[j]
    if (b > z !== v > z && x < a + ((u - a) * (z - b)) / (v - b)) odd = !odd
  }
  return odd
}
const inCity = (c) => {
  const [x, z] = c.bar ?? [c.x, c.z]
  const u = streets.origin[0] + x / streets.mx,
    v = streets.origin[1] - z / streets.mz
  return inside(roads.boundary, u, v) && !roads.boundaryHoles.some((h) => inside(h, u, v))
}
const assigned = new Set(),
  seen = new Set(),
  lights = controls.filter((c) => c.kind === 'signal')
let minClearance = Infinity
assert.equal(map.controlTiles.size > 0, true)
assert.equal([...map.controlTiles.values()].flat().length, controls.length)
for (const c of controls) {
  assert(map.controlTiles.get(bucket(c.x, c.z))?.includes(c))
  assert([c.x, c.z, c.heading, c.reach, c.lanes].every(Number.isFinite))
  assert(c.lanes > 0 && Number.isInteger(c.lanes))
  assert(c.reach > 0)
  for (const id of c.refs ?? []) seen.add(id)
  const gap = Math.min(
    ...map
      .near(c.x, c.z)
      .filter((s) => !s.road.deck)
      .map((s) => segDist(s, c.x, c.z) - s.road.width / 2),
  )
  assert(gap >= 0.24, 'Pole in roadway at ' + JSON.stringify(c))
  minClearance = Math.min(minClearance, gap)
  if (!c.bar) {
    assert(source.nodes[c.node].service && c.kind === 'stop')
    continue
  }
  const id = c.node + '/' + c.from,
    road = incoming.get(id)
  assert(!assigned.has(id), 'Duplicate control ' + id)
  assigned.add(id)
  assert(road && !road.deck && road.freeway !== 'main', 'Incorrect entering direction or level ' + id)
  const [x, z, w] = c.bar
  assert(w > 1.5 && map.closest(x, z).margin < -0.6, 'Stop line outside pavement ' + id)
  const lateral = (c.x - x) * Math.cos(c.heading) + (c.z - z) * Math.sin(c.heading)
  assert(Math.abs(lateral - c.reach) < 0.03 && lateral > w / 2, 'Pole on wrong side ' + id)
  assert(Math.hypot(c.x - x, c.z - z) < 74, 'Paint and hardware out of streaming range ' + id)
  if (c.kind === 'stop') assert(!road.freeway)
}
const cityIds = new Set()
for (const site of meta.sites) {
  const group = lights.filter((c) => c.group === site.group)
  assert.equal(group.length, site.approaches)
  assert(group.length)
  if (site.cityId) {
    cityIds.add(site.cityId)
    const anchor = anchors[site.cityId - 1]
    assert(site.nodes.includes(anchor) || site.refs.includes(anchor))
  }
  for (const id of site.refs) seen.add(id)
  const cycle = group[0].meter ? 6 : 27 * (group[0].phases ?? 2)
  const states = group.map(() => new Set())
  let clearance = 0
  for (let t = 0; t < cycle; t += 0.25) {
    const active = new Set()
    group.forEach((c, i) => {
      const state = signalState(c, t)
      states[i].add(state)
      if (state !== 'red') active.add(c.phase)
      assert.equal(signalState(c, t + cycle + 0.001), signalState(c, t + 0.001))
    })
    assert(active.size <= 1, 'Conflicting movements ' + site.group)
    if (!active.size) clearance += 0.25
  }
  for (const set of states) assert.equal(set.size, group[0].meter ? 2 : 3)
  assert(clearance >= 2)
}
assert.equal(cityIds.size, 72)
assert.deepEqual(
  meta.conflicts.map((c) => c.node),
  [5274707739],
)
for (const { node, approach } of meta.conflicts) {
  assert(lights.some((c) => c.node + '/' + c.from === approach))
  seen.add(node)
}
const records = Object.entries(source.nodes).filter(([, r]) => ['signal', 'meter', 'stop'].includes(r.kind))
for (const [id] of records) assert(seen.has(+id), 'Unresolved source marker ' + id)
assert.equal(records.length, meta.records)
const victoria = lights.filter((c) => c.group === 3707882184)
assert.equal(victoria.length, 4)
assert.equal(victoria.filter((c) => c.phase === 0).length, 2)
assert(victoria.every((c) => c.walk?.[2] > 0))
assert.equal(controls.filter((c) => c.node === 5372825614 && c.kind === 'stop').length, 1)
assert.equal(controls.filter((c) => c.node === 1343838915 && c.allWay).length, 4)
assert.equal(controls.filter((c) => c.group === 1708658985 && c.kind === 'stop').length, 1)
function counts(cs) {
  const tally = (kind) =>
    Object.fromEntries(
      ['osm', 'city', 'crossing', 'aerial', 'estimated'].map((key) => [
        key,
        cs.filter((c) => c.kind === kind && c.source === key).length,
      ]),
    )
  const stops = cs.filter((c) => c.kind === 'stop')
  const signals = cs.filter((c) => c.kind === 'signal' && !c.meter)
  return {
    stopSigns: stops.length,
    stopsBySource: tally('stop'),
    allWayPlates: stops.filter((c) => c.allWay).length,
    signalSites: new Set(signals.map((c) => c.group)).size,
    signalApproaches: signals.length,
    signalHeads: signals.reduce((n, c) => n + signalHeads(c), 0),
    rampMeterSites: new Set(cs.filter((c) => c.meter).map((c) => c.group)).size,
    rampMeterHeads: cs.filter((c) => c.meter).reduce((n, c) => n + signalHeads(c), 0),
    approachesIncludingMetersBySource: tally('signal'),
    serviceDriveSigns: stops.filter((c) => !c.bar).length,
  }
}
const report = {
  insideMilpitas: counts(controls.filter(inCity)),
  withBuffer: counts(controls),
  basis:
    'A site counts once where at least one incoming stop bar falls within the city. Service driveway signs use the pole position.',
  cityListMatches: cityIds.size,
  sourceMarkers: records.length,
  conflicts: meta.conflicts,
  minPoleClearanceMetres: +minClearance.toFixed(2),
  cycleSampleSeconds: 0.25,
}
writeFileSync('data/controls-check.json', JSON.stringify(report, null, 2) + '\n')
console.log(report)
