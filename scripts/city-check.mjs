// City-wide QA against the bundled, filtered OSM source. No network, DOM,
// WebGL, or elevation grid is needed to exercise the actual navigation code.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { Terrain, distance } from '../src/map.ts'
import { RoadIndex, atHit } from '../src/navigation.ts'

const read = (file) => JSON.parse(readFileSync(file, 'utf8'))
const roads = read('src/generated/roads.json')
const meta = read('data/roads-manifest.json')
const boundary = read('data/roads-city.json')[0]
const city = meta.coverage
const data = read('public/data/streets.json')
const { points, profiles, origin, mx, mz } = data
const map = new Terrain(data, new Uint16Array())
const nav = new RoadIndex(map)
const round = (n) => Math.round(n * 100) / 100
const project = ([lon, lat]) => [round((lon - origin[0]) * mx), round((origin[1] - lat) * mz)]
const pair = (a, b) => a + '/' + b
const first = (r) => points[r.chain[0]][3]
const last = (r) => points[r.chain.at(-1)][3]
const spawnId = meta.component_seed

// Compare *all* original OSM IDs, not just the recommended itinerary. Check
// both ways: a fabricated segment and a missing segment must both fail.
assert.deepEqual(meta, read('public/data/roads.manifest.json'))
assert.deepEqual(origin, roads.origin)
assert.deepEqual(roads.boundary, boundary.geojson.coordinates[0])
assert.deepEqual(roads.boundaryHoles, boundary.geojson.coordinates.slice(1))
assert.deepEqual(data.boundary, roads.boundary.map(project))
assert.deepEqual(data.boundsCuts, roads.boundsCuts)
assert.equal(city.inCityMissingSegments, 0)
const nodeIds = new Set()
for (const [x, z, , id] of points) {
  if (!id) continue
  assert(!nodeIds.has(id), 'Duplicate graph vertex ' + id)
  nodeIds.add(id)
  assert.deepEqual([x, z], project(roads.nodes[id]), 'Moved OSM node ' + id)
}
assert.deepEqual(nodeIds, new Set(Object.keys(roads.nodes).map(Number)))
assert.equal(nodeIds.size, meta.nodes)
assert.equal(points[data.routes.start[0]][3], spawnId)

// Recompute municipal membership independently from the stored polygon,
// including holes and edges with both endpoints outside the city.
const rings = boundary.geojson.coordinates
function inRing([x, y], ring) {
  let inside = false
  for (let i = 1; i < ring.length; ++i) {
    const [a, b] = ring[i - 1],
      [c, d] = ring[i]
    if (b > y !== d > y && x < a + ((y - b) * (c - a)) / (d - b)) inside = !inside
  }
  return inside
}
const inside = new Set(
  [...nodeIds].filter((id) => rings.reduce((flag, ring) => flag !== inRing(roads.nodes[id], ring), false)),
)
const orient = ([x, y], [u, v], [a, b]) => (u - x) * (b - y) - (v - y) * (a - x)
const overlaps = (a, b, c, d) => Math.min(a, b) <= Math.max(c, d) && Math.min(c, d) <= Math.max(a, b)
function touchesCity(a, b) {
  if (inside.has(a) || inside.has(b)) return true
  const p = roads.nodes[a],
    q = roads.nodes[b]
  for (const ring of rings)
    for (let i = 1; i < ring.length; i++) {
      const r = ring[i - 1],
        s = ring[i]
      if (!overlaps(p[0], q[0], r[0], s[0]) || !overlaps(p[1], q[1], r[1], s[1])) continue
      if (orient(p, q, r) * orient(p, q, s) <= 0 && orient(r, s, p) * orient(r, s, q) <= 0) return true
    }
  return false
}

function link(graph, a, b) {
  if (!graph.has(a)) graph.set(a, new Set())
  graph.get(a).add(b)
}
function explore(graph, start) {
  const reached = new Set([start])
  for (const id of reached) for (const next of graph.get(id) ?? []) reached.add(next)
  return reached
}
const expected = new Map(),
  sourceNames = new Set()
const municipalNames = new Set(),
  municipalWays = new Set()
let municipalEdges = 0
const weak = new Map(),
  directed = new Map(),
  reversed = new Map()
const arcs = new Set()
function arc(a, b) {
  link(directed, a, b)
  link(reversed, b, a)
  arcs.add(pair(a, b))
}
for (const { id, nodes, tags } of roads.ways) {
  if (tags.name) sourceNames.add(tags.name)
  assert([undefined, 'no', 'yes', '1'].includes(tags.oneway), 'Unsupported direction tag on way ' + id)
  const dir =
    tags.oneway === 'yes' || tags.oneway === '1' || (tags.junction === 'roundabout' && tags.oneway !== 'no')
  for (let i = 1; i < nodes.length; ++i) {
    const a = nodes[i - 1],
      b = nodes[i]
    if (touchesCity(a, b)) {
      if (tags.name) municipalNames.add(tags.name)
      municipalWays.add(id)
      municipalEdges++
    }
    assert(!expected.has(pair(a, b)) && !expected.has(pair(b, a)), 'Duplicate edge on ' + id)
    expected.set(pair(a, b), { id, tags, dir })
    link(weak, a, b)
    link(weak, b, a)
    arc(a, b)
    if (!dir) arc(b, a)
  }
}
assert.equal(expected.size, city.bufferedEdgeCount)
assert.equal(municipalEdges, city.inCityEligibleSegments)
assert.equal(municipalWays.size, city.inCityEligibleWays)
assert.deepEqual(municipalNames, new Set(city.inCityNames))
const lengths = new Map()
let length = 0
for (const road of profiles) {
  const key = pair(first(road), last(road)),
    source = expected.get(key)
  assert(source, 'Extra or duplicate segment ' + key)
  const { id, tags, dir } = source
  assert.equal(road.way, id)
  assert.equal(road.dir, dir)
  assert.equal(road.unnamed ? '' : road.name, tags.name)
  assert.equal(road.bridge, tags.bridge)
  assert.equal(road.tunnel, tags.tunnel)
  assert.equal(road.layer, tags.layer == null ? undefined : Number(tags.layer))
  expected.delete(key)
  const [a, b] = nav.endpoints(road)
  const d = distance(a, b)
  assert(d > 0 && road.width > 0 && Number.isFinite(road.width))
  length += d
  if (!road.unnamed) lengths.set(road.name, (lengths.get(road.name) ?? 0) + d)
  // Ramp samples may deviate up to one metre across the source chord,
  // never along it. Every other road retains linear subdivisions.
  for (let i = 1; i < road.chain.length - 1; ++i) {
    const q = points[road.chain[i]],
      t = i / (road.chain.length - 1)
    assert(!q[3])
    const dx = b[0] - a[0],
      dz = b[1] - a[1]
    const u = q[0] - a[0] - t * dx,
      v = q[1] - a[1] - t * dz
    assert(Math.abs(u * dx + v * dz) / d < 0.0071)
    if (tags.highway === 'motorway_link') assert(Math.hypot(u, v) <= 1.008)
    else assert(Math.max(Math.abs(u), Math.abs(v)) < 0.005001)
  }
}
assert.equal(expected.size, 0, 'Missing OSM edges')
assert(Math.abs(city.bufferedCenterlineKm * 1000 - length) < 2)
const arcCount = arcs.size
for (const [from, links] of nav.links)
  for (const { to, road, cost } of links) {
    assert(arcs.delete(pair(points[from][3], points[to][3])), 'Invented or repeated navigation link')
    assert.equal(cost, distance(points[from], points[to]))
    assert(road.way > 0)
  }
assert.equal(arcs.size, 0, 'Missing navigation links')

const connected = explore(weak, spawnId)
const forward = explore(directed, spawnId),
  backward = explore(reversed, spawnId)
const remaining = new Set([...nodeIds].filter((n) => !connected.has(n)))
const detached = []
while (remaining.size) {
  const group = explore(weak, remaining.values().next().value)
  const part = profiles.filter((r) => group.has(first(r)))
  const names = [...new Set(part.filter((r) => !r.unnamed).map((r) => r.name))].sort()
  detached.push({ names, nodeIds: [...group], wayIds: [...new Set(part.map((r) => r.way))] })
  for (const id of group) remaining.delete(id)
}
assert.equal(connected.size, city.fromSpawnNodes)
assert.equal(detached.length + 1, city.componentCount)
assert.deepEqual(
  detached.flatMap((g) => g.names).sort(),
  city.outsideSpawnComponents.flatMap((g) => g.streets).sort(),
)
assert.deepEqual(new Set(nav.names), sourceNames)
assert.equal(nav.names.length, meta.uniqueNames)
assert.equal(new Set(city.inCityNames).size, city.inCityEligibleNames)
for (const name of city.inCityNames) assert(sourceNames.has(name), 'Omitted street ' + name)

// Confirm every search result and every distance against a separate traversal
// of the source edges. A directed link can be used only from its start node.
const spawn = map.spawn(),
  fromSpawn = atHit(map.closest(spawn.x, spawn.z))
assert.equal(fromSpawn.road.name, 'Ayer Street')
const canVisit = (r) => forward.has(first(r)) || (!r.dir && forward.has(last(r)))
const canReturn = (r) => backward.has(last(r)) || (!r.dir && backward.has(first(r)))
function inspectPath(from, to, path) {
  const p = path.points
  assert.equal(p.length, path.names.length + 1)
  assert.deepEqual(p[0].slice(0, 2), [from.x, from.z])
  assert.deepEqual(p.at(-1).slice(0, 2), [to.x, to.z])
  assert.equal(path.names[0], from.road.name)
  if (p.length === 2) {
    assert.equal(from.road, to.road)
    assert(
      !from.road.dir ||
        distance(p[0], nav.endpoints(from.road)[1]) >= distance(p[1], nav.endpoints(to.road)[1]),
    )
  } else {
    assert.equal(path.names.at(-1), to.road.name)
    assert(p[1][3] === last(from.road) || (p[1][3] === first(from.road) && !from.road.dir))
    assert(p.at(-2)[3] === first(to.road) || (p.at(-2)[3] === last(to.road) && !to.road.dir))
  }
  let total = 0
  for (let i = 1; i < p.length; ++i) {
    total += distance(p[i - 1], p[i])
    if (i > 1 && i < p.length - 1)
      assert(directed.get(p[i - 1][3])?.has(p[i][3]), 'Route invented a turn or drove against a one-way')
  }
  assert(Math.abs(path.length - total) < 1e-5)
}
const search = new Map()
let minClearance = Infinity,
  tightestStreet = ''
for (const name of nav.names) {
  const hit = nav.find(name),
    roads = nav.named.get(name)
  assert.equal(hit.road.name, name)
  assert.equal(nav.lengths.get(name), lengths.get(name))
  if (roads.some(canVisit)) assert(canVisit(hit.road), 'Missed an outbound route to ' + name)
  if (roads.some((r) => canVisit(r) && canReturn(r)))
    assert(canReturn(hit.road), 'Missed a round trip to ' + name)
  // Follow the same initial road assignment as the game's Start here
  // button, including the bridge level of the selected carriageway.
  const pose = nav.pose(hit)
  const initial = map.driveHit(pose.x, pose.z, hit.road)
  assert.equal(initial.seg.road.name, name, 'Landed on another street at ' + name)
  assert.equal(initial.seg.road, hit.road, 'Landed on another segment at ' + name)
  const clearance = Math.min(-initial.margin, hit.road.width / 2 - initial.d)
  assert(Number.isFinite(pose.yaw) && clearance >= 1, 'Unsafe pose ' + name)
  if (clearance < minClearance) {
    minClearance = clearance
    tightestStreet = name
  }
  const chosen = nav.pick(hit.x, hit.z, roads)
  assert(Math.hypot(chosen.x - hit.x, chosen.z - hit.z) < 1e-5)
  const path = nav.route(fromSpawn, hit)
  assert.equal(Boolean(path), canVisit(hit.road), 'Search route disagrees with directed graph for ' + name)
  if (path) inspectPath(fromSpawn, hit, path)
  const back = nav.route(hit, fromSpawn)
  assert.equal(Boolean(back), canReturn(hit.road), 'Return route disagrees with directed graph for ' + name)
  if (back) inspectPath(hit, fromSpawn, back)
  search.set(name, {
    connected: roads.some((r) => connected.has(first(r))),
    any: roads.some(canVisit),
    route: Boolean(path),
    return: canReturn(hit.road),
  })
}
function summarize(names) {
  const missing = (key) => names.filter((n) => !search.get(n)[key]).sort()
  return {
    searchable: names.length,
    connectedIgnoringOneWays: names.length - missing('connected').length,
    reachableOnAnySegment: names.length - missing('any').length,
    reachableAtSearchResult: names.length - missing('route').length,
    disconnected: missing('connected'),
    connectedButNotReachable: missing('any').filter((n) => search.get(n).connected),
    searchResultNotReachableButOtherSegmentIs: missing('route').filter((n) => search.get(n).any),
    reachableButNoReturnAtSearchResult: names.filter((n) => search.get(n).route && !search.get(n).return),
  }
}
const inCity = summarize(city.inCityNames),
  all = summarize(nav.names)
assert.deepEqual(inCity.disconnected, detached.flatMap((g) => g.names).sort())
assert.equal(inCity.reachableAtSearchResult, inCity.connectedIgnoringOneWays)

// Also test journeys whose endpoints are both away from spawn.
const examples = []
function example(a, b) {
  const from = a ? nav.find(a) : fromSpawn
  const to = nav.find(b),
    path = nav.route(from, to)
  assert(path, 'No route from ' + (a || 'spawn') + ' to ' + b)
  inspectPath(from, to, path)
  examples.push({
    from: a || 'Ayer Street spawn',
    to: b,
    metres: round(path.length),
    segments: path.names.length,
    streets: path.names.filter((name, i, ns) => name !== ns[i - 1]),
  })
}
for (const name of [
  'Great Mall Drive',
  'Great Mall Parkway',
  'South Milpitas Boulevard',
  'North Milpitas Boulevard',
  'Dixon Landing Road',
  'Montague Expressway',
  'McCarthy Boulevard',
  'North McCarthy Boulevard',
  'Calaveras Road',
  'Downing Road',
])
  example(null, name)
example('Great Mall Drive', 'Dixon Landing Road')
example('McCarthy Boulevard', 'Downing Road')
example('Montague Expressway', 'North Milpitas Boulevard')
example('North McCarthy Boulevard', 'Calaveras Road')
example('East Tasman Drive', 'Barber Lane')
example('West Calaveras Boulevard', 'North Main Street')

const report = {
  scope:
    'Frozen, filtered OSM public street layer. The municipal inventory includes street segments intersecting the city boundary. The full map adds a 300 m buffer.',
  method:
    'Search and graph routing via the game RoadIndex. An independent traversal of source OSM node pairs checks one-way travel and every returned path. These are graph tests only.',
  sourceSnapshot: meta.snapshotDate,
  city: {
    ways: city.inCityEligibleWays,
    edges: city.inCityEligibleSegments,
    centerlineKm: city.inCityCenterlineKm,
    ...inCity,
  },
  fullMap: {
    nodes: nodeIds.size,
    edges: profiles.length,
    centerlineKm: round(length / 1000),
    directedArcs: arcCount,
    missingOrExtraSourceEdges: expected.size,
    missingOrExtraNavigationArcs: arcs.size,
    connectedNodes: connected.size,
    directedReachableNodes: forward.size,
    connectedEdges: profiles.filter((r) => connected.has(first(r))).length,
    directedReachableEdges: profiles.filter(canVisit).length,
    directionsPreventingAccess: profiles
      .filter((r) => connected.has(first(r)) && !canVisit(r))
      .map((r) => ({ street: r.name, way: r.way, from: first(r), to: last(r) })),
    ...all,
  },
  detached,
  outboundSearchRouteAttempts: nav.names.length,
  returnSearchRouteAttempts: nav.names.length,
  searchPoses: {
    checked: search.size,
    wrongStreetOrSegment: 0,
    minimumCenterToEdgeM: round(minClearance),
    tightestStreet,
  },
  sampleJourneys: examples,
}
writeFileSync('data/coverage.json', JSON.stringify(report, null, 2) + '\n')
console.log('All source edges, directions, searches and', examples.length, 'sample journeys matched.')
console.log('Municipal streets', inCity)
console.log('Including buffer', all)
