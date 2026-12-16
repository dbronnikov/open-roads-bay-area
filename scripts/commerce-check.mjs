import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { Terrain } from '../src/map.ts'
import { RoadIndex, atHit } from '../src/navigation.ts'
import { destinations, approach } from '../src/commerce.ts'
import { stations, fleetStations, fuelBuildings } from '../src/stations.ts'
const load = (name) => JSON.parse(readFileSync('public/data/' + name + '.json'))
const source = load('directory')
const bytes = gunzipSync(readFileSync('public/data/surface.bin'))
const grid = new Uint16Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 2)
for (let i = 1; i < grid.length; i++) grid[i] += grid[i - 1]
const map = new Terrain(load('streets'), grid, load('parking'))
const graph = new RoadIndex(map)
const spawn = map.spawn(),
  home = atHit(map.closest(spawn.x, spawn.z))
const distinct = new Set(),
  all = destinations(source)
const failed = [],
  far = [],
  badSurface = [],
  gas = []
const counts = {
  centers: source.centers.length,
  venues: source.businesses.length,
  greatMallTenants: source.businesses.filter((b) => b.door).length,
  facades: source.businesses.filter((b) => b.front).length,
  monuments: source.centers.filter((b) => b.board).length,
  publicStations: stations.length,
  fleetStations: fleetStations.length,
}
assert(counts.venues > 1100 && counts.centers >= 75 && counts.publicStations === 18 && counts.facades > 730)
for (const name of [
  'The Home Depot',
  'Safeway',
  'Hashi Market',
  'Ocean Supermarket',
  'Koi Palace',
  'Seasons Marketplace',
  'McCarthy Ranch Marketplace',
  'City Square Center',
  'Ulferts Center',
  'Victorian Square Shopping Center',
  'Park Victoria Shopping Center',
  'Foothill Square',
  'Northwood Plaza',
  'Serra Center',
  'Park Town Plaza',
  'Abel Plaza',
  'Liberty Plaza',
  'Fiesta Shopping Center',
  'Crescent Square Shopping Center',
  'Milpitas Square',
  'Great Mall',
  'The Fields',
]) {
  assert(
    all.some((p) => p.name === name),
    name,
  )
}
for (let i = 1; i <= 6; i++) assert(source.businesses.some((b) => b.door === i && !b.approx))
for (const station of [...stations, ...fleetStations]) {
  const { x, z, yaw, name } = station
  assert.equal(map.parking.stationAt(x, z)?.name, name)
  for (let i = -5; i <= 5; i++) {
    assert(map.driveHit(x + i * Math.sin(yaw), z - i * Math.cos(yaw)).margin < 0, name)
  }
  assert.deepEqual(map.safe(x, z, yaw), { x, z, yaw })
}
// Test real one-way reachability of every destination in both directions.
// Two graph traversals avoid repeating a full Dijkstra for each suite.
const links = [new Map(), new Map()]
for (const { chain, dir } of map.data.profiles) {
  const a = chain[0],
    b = chain.at(-1)
  for (const [j, m] of links.entries()) {
    const u = j ? b : a,
      v = j ? a : b
    if (!m.has(u)) m.set(u, [])
    m.get(u).push(v)
    if (!dir) {
      if (!m.has(v)) m.set(v, [])
      m.get(v).push(u)
    }
  }
}
const reached = links.map((m) => {
  const seen = new Set([home.road.chain[0]])
  for (const v of seen) for (const n of m.get(v) ?? []) seen.add(n)
  return seen
})
for (const d of all) {
  assert(!distinct.has(d.id), d.id)
  distinct.add(d.id)
  if (d.merchant?.front) assert(!fuelBuildings.has(d.merchant.building), d.name)
  const p = approach(graph, d),
    pose = graph.pose(p)
  assert(!p.road.deck && !p.road.freeway, d.name)
  const { chain } = p.road
  if (!reached[0].has(chain[0]) || !reached[1].has(chain.at(-1))) failed.push(d.name)
  const h = map.driveHit(pose.x, pose.z, p.road)
  if (h.margin > 0 || !Number.isFinite(h.d)) badSurface.push([d.name, h.margin])
  const offset = Math.hypot(p.x - d.x, p.z - d.z)
  if (!d.area && !d.merchant?.door && offset > 110) far.push([d.name, Math.round(offset)])
  if (d.category === 'Fuel' || d.area) {
    if (!graph.route(home, p) || !graph.route(p, home)) failed.push(d.name)
    if (d.category === 'Fuel') {
      gas.push({ station: d.name, road: p.road.name, toPumps: Math.round(offset) })
      assert.equal(map.parking.stationAt(pose.x, pose.z)?.name, d.name)
    }
  }
}
const results = { counts, checked: distinct.size, failed, badSurface, far, gas }
console.log(results)
assert.deepEqual(failed, [])
assert.deepEqual(badSurface, [])
writeFileSync('data/commerce-check.json', JSON.stringify(results, null, 2) + '\n')
