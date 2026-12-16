import './sandbox.mjs'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { PlaneGeometry } from 'three'
import { Terrain, distance } from '../src/map.ts'

const read = (file) => JSON.parse(readFileSync(file, 'utf8'))
const sha256 = (file) => createHash('sha256').update(readFileSync(file)).digest('hex')
const raw = (name) => read('src/generated/' + name + '.json')
const baked = (name) => read('public/data/' + name + '.json')
const round = (n, places = 2) => Number(n.toFixed(places))
const roads = raw('roads'),
  dem = raw('elevation'),
  streets = baked('streets')
const { points, profiles, origin, mx, mz, routes, bounds, pad } = streets
const coverage = baked('roads.manifest').coverage
const surface = gunzipSync(readFileSync('public/data/surface.bin'))
const grid = new Uint16Array(surface.buffer, surface.byteOffset, surface.byteLength / 2)
for (let i = 1; i < grid.length; ++i) grid[i] += grid[i - 1]
assert.equal(streets.heightOffset, 16)
const terrain = new Terrain(streets, grid)
const game = ([x, z]) => terrain.height(x, z)
const { step, nx, nz, size } = bounds
assert.equal(grid.length, ((nx * size) / step + 1) * ((nz * size) / step + 1))
assert(
  grid.every((h) => h > 0 && h < 60000),
  'Missing surface data',
)
const { gridSHA256, heightRangeM, gridSampleCenters } = baked('elevation.manifest')
assert.equal(sha256('src/generated/elevation.json'), gridSHA256)
for (const [key, value] of Object.entries(gridSampleCenters)) assert.equal(dem[key], value)
assert.equal(dem.heights.length, dem.rows * dem.cols)
assert(
  dem.heights.every((h) => Number.isFinite(h) && h >= heightRangeM[0] && h <= heightRangeM[1]),
  'Missing or out-of-range DEM elevations',
)

// Independent reference at the original OSM coordinates. The DEM limits are
// sample centers and rows progress southward. Never use smoothed Y as the baseline.
function source(id) {
  const [lon, lat] = roads.nodes[id]
  const { west, east, north, south, rows, cols, heights } = dem
  const x = ((lon - west) * (cols - 1)) / (east - west),
    y = ((north - lat) * (rows - 1)) / (north - south)
  assert(x >= 0 && x < cols - 1 && y >= 0 && y < rows - 1, 'Outside DEM')
  const col = Math.floor(x),
    row = Math.floor(y)
  const interpolate = (j) => {
    const i = j * cols + col
    return heights[i] + (heights[i + 1] - heights[i]) * (x - col)
  }
  return interpolate(row) * (1 - (y - row)) + interpolate(row + 1) * (y - row)
}

// Check the metre grid, sign convention, and preservation of the original node IDs.
assert.deepEqual(origin, roads.origin)
assert(Math.abs(mx - 88501.4) < 1 && Math.abs(mz - 110985.8) < 1, 'WGS84 scale at Park Victoria')
const project = ([lon, lat]) => [round((lon - origin[0]) * mx), round((origin[1] - lat) * mz)]
// Use Three's actual index order as an independent check on Terrain.height.
// The height of a triangle centroid must be the average of its three vertices.
const cell = new PlaneGeometry(step, step, 1, 1).rotateX(-Math.PI / 2)
function checkMesh(x, z) {
  const col = Math.floor((x - bounds.x) / step),
    row = Math.floor((z - bounds.z) / step)
  const cx = bounds.x + (col + 0.5) * step,
    cz = bounds.z + (row + 0.5) * step
  for (const start of [0, 3]) {
    let sx = 0,
      sz = 0,
      sy = 0
    for (let k = start; k < start + 3; k++) {
      const i = cell.index.getX(k)
      sx += cell.attributes.position.getX(i)
      sz += cell.attributes.position.getZ(i)
      sy += grid[col + (i % 2) + (row + Math.floor(i / 2)) * terrain.width] * 0.02 - 16
    }
    assert(
      Math.abs(terrain.height(cx + sx / 3, cz + sz / 3) - sy / 3) < 1e-7,
      'Mesh/physics triangle mismatch',
    )
  }
}
const indexed = new Map(),
  bridges = new Map()
for (const road of profiles) {
  if (!road.bridge || road.bridge === 'no') continue
  for (const i of road.chain) if (!bridges.has(i) || road.deck) bridges.set(i, road)
}
// Bare earth records the ground beneath a bridge. Keep reconstructed
// bridge nodes separate so their clearance is not treated as a DEM error.
const groundDeltas = [],
  bridgeDeltas = []
let maxProfileDelta = 0
for (const [i, p] of points.entries()) {
  const [x, z, y, id] = p
  assert(x > bounds.x && x < bounds.x + nx * size && z > bounds.z && z < bounds.z + nz * size)
  checkMesh(x, z)
  const bridge = bridges.get(i)
  const height = bridge ? terrain.roadHeight(x, z, bridge) : game(p)
  maxProfileDelta = Math.max(maxProfileDelta, Math.abs(y - height))
  if (!id) continue
  assert(!indexed.has(id), 'Split OSM node ' + id)
  indexed.set(id, i)
  assert.deepEqual([x, z], project(roads.nodes[id]))
  const deltas = bridge ? bridgeDeltas : groundDeltas
  deltas.push(Math.abs(source(id) - height))
}
assert(maxProfileDelta < 0.08, 'Street profile and collision mesh disagree')
function distribution(arr) {
  arr.sort((a, b) => a - b)
  const midpoint = (arr.length - 1) / 2
  return {
    count: arr.length,
    median: round((arr[Math.floor(midpoint)] + arr[Math.ceil(midpoint)]) / 2, 3),
    p95: round(arr[Math.ceil(0.95 * arr.length) - 1], 3),
    max: round(arr.at(-1), 3),
  }
}
const ground = distribution(groundDeltas),
  bridgesVsBareEarth = distribution(bridgeDeltas)
assert(ground.p95 < 0.15 && ground.max < 1.5, 'Unexpected divergence from ground elevations')
const lots = baked('lots'),
  originals = raw('buildings')
assert.equal(sha256('src/generated/buildings.json'), baked('buildings.manifest').outputSha256)
assert.equal(baked('roads.manifest').sha256, baked('buildings.manifest').sourceSha256)
for (const layer of ['buildings', 'grounds']) {
  const byId = new Map(originals[layer].map((b) => [b.osmId, b]))
  assert(lots[layer].length > 0)
  for (const b of lots[layer]) assert.deepEqual(b.ring, byId.get(b.osmId).ring.map(project))
}

// An edge must be an adjacent pair in a single source way. The only places
// where two profiles can meet are original OSM endpoints. The city inventory
// checks the inverse against all OSM ways, including name and direction tags.
const directed = new Map(),
  adjacent = new Map(),
  used = new Set(),
  spans = []
const edge = (a, b) => a + ',' + b
const originalsByPair = new Map()
for (const w of roads.ways)
  for (let i = 1; i < w.nodes.length; i++) originalsByPair.set(edge(w.nodes[i - 1], w.nodes[i]), w)
for (const profile of profiles) {
  const { chain, way, dir, name } = profile
  const a = chain[0],
    b = chain.at(-1),
    p = points[a],
    q = points[b]
  const original = originalsByPair.get(edge(p[3], q[3]))
  assert.equal(original?.id, way, 'Synthetic or misordered edge in way ' + way)
  if (profile.deck) assert(original.tags.bridge === 'yes' && Number(original.tags.layer) > 0)
  assert(!directed.has(edge(a, b)) && !directed.has(edge(b, a)), 'Duplicate edge')
  directed.set(edge(a, b), profile)
  if (!dir) directed.set(edge(b, a), profile)
  for (const [u, v] of [
    [a, b],
    [b, a],
  ]) {
    if (!adjacent.has(u)) adjacent.set(u, [])
    adjacent.get(u).push(v)
    used.add(u)
  }
  for (const i of chain.slice(1, -1)) {
    assert(!points[i][3] && !used.has(i), 'Synthetic join on ' + name)
    used.add(i)
    if (profile.freeway !== 'ramp')
      assert(distance(p, points[i]) + distance(points[i], q) - distance(p, q) < 0.001)
  }
  const path = profile.freeway === 'ramp' ? chain : [a, b]
  for (let i = 1; i < path.length; i++) {
    const u = points[path[i - 1]],
      v = points[path[i]]
    spans.push({ a: u, b: v, profile, lo: Math.min(u[0], v[0]), hi: Math.max(u[0], v[0]) })
  }
}
assert.equal(used.size, points.length)
const cross = ([x, z], [u, v], [a, b]) => (u - x) * (b - z) - (v - z) * (a - x)
const overlaps = (a, b, c, d) => Math.min(a, b) <= Math.max(c, d) && Math.min(c, d) <= Math.max(a, b)
// Sweep the segments west to east. Check every unjoined intersection
// against the source pairs, then exercise both runtime surfaces and resets.
const crossings = []
const pair = (a, b) => [Math.min(a, b), Math.max(a, b)]
spans.sort((a, b) => a.lo - b.lo)
for (const [i, { a, b, profile: p, hi }] of spans.entries())
  for (let j = i + 1; j < spans.length && spans[j].lo <= hi; j++) {
    const { a: c, b: d, profile: q } = spans[j]
    if (a === c || a === d || b === c || b === d) continue
    if (!overlaps(a[1], b[1], c[1], d[1])) continue
    if (cross(a, b, c) * cross(a, b, d) > 0 || cross(c, d, a) * cross(c, d, b) > 0) continue
    const [upper, lower] = p.deck ? [p, q] : [q, p]
    assert(
      upper.deck && !lower.deck && upper.layer > (lower.layer ?? 0),
      'Unresolved crossing between ' + p.way + ' and ' + q.way,
    )
    const t = cross(c, d, a) / (cross(c, d, a) - cross(c, d, b))
    const x = a[0] + (b[0] - a[0]) * t,
      z = a[1] + (b[1] - a[1]) * t
    for (const r of [upper, lower]) {
      const { seg, d } = terrain.driveHit(x, z, r)
      assert.equal(seg.road.way, r.way, 'Changed level at crossing')
      assert(d < 0.02)
      const reset = terrain.safe(x, z, seg.heading, r)
      assert.equal(terrain.driveHit(reset.x, reset.z, r).seg.road.way, r.way, 'Reset switched decks')
    }
    const separation = terrain.roadHeight(x, z, upper) - terrain.roadHeight(x, z, lower)
    assert(separation > 6, 'Insufficient road separation on ' + upper.name)
    crossings.push({
      above: upper.name,
      below: lower.name,
      ways: pair(p.way, q.way),
      separationM: round(separation),
    })
  }
assert.deepEqual(crossings.map((c) => c.ways).sort(), coverage.gradeSeparatedCrossingWayPairs.slice().sort())

// Enter and exit each bridge at both abutments. Measure the height change
// over 2 cm across the seam at the centerline and near both shoulders.
let abutments = 0,
  centerStep = 0,
  sideStep = 0
for (const [way, segments] of terrain.decks) {
  for (const [s, sign] of [
    [segments[0], 1],
    [segments.at(-1), -1],
  ]) {
    ++abutments
    const end = sign === 1 ? s.a : s.b,
      u = (sign * s.dx) / s.l,
      v = (sign * s.dz) / s.l
    const others = terrain.deckEnds.get(end).filter((o) => o.road.way !== way)
    // A few structures are split into multiple OSM ways, including the
    // forks over I-880. A cropped freeway can also terminate on a bridge.
    if (!others.length) {
      assert(streets.boundsCuts.includes(end[3]))
      continue
    }
    const half = Math.min(s.road.width, Math.max(...others.map((o) => o.road.width))) / 2 - 1.2
    // At a branching joint the shoulder of the diverging exit lies in
    // the through lanes. Its unique path is tested on the exit centre.
    const fork = others.length > 1 && others.every((o) => o.road.deck)
    for (const offset of fork ? [0] : [0, -half, half]) {
      const x = end[0] + v * offset,
        z = end[1] - u * offset
      const { seg: from, margin } = terrain.driveHit(x - u * 0.25, z - v * 0.25, s.road)
      assert(
        others.some((o) => o.road === from.road) && margin < -0.75,
        'Cannot leave deck ' + [way, sign, offset, from.road.way, margin],
      )
      const back = terrain.driveHit(x + u * 0.25, z + v * 0.25, from.road)
      assert.equal(back.seg.road.way, way, 'Cannot enter deck ' + [way, sign, offset, from.road.way])
      const change = Math.abs(
        terrain.roadHeight(x - u * 0.01, z - v * 0.01, from.road) -
          terrain.roadHeight(x + u * 0.01, z + v * 0.01, s.road),
      )
      if (offset) sideStep = Math.max(sideStep, change)
      else centerStep = Math.max(centerStep, change)
    }
  }
}
assert(centerStep < 0.003 && sideStep < 0.16, 'Deck seam exceeds road tolerance ' + [centerStep, sideStep])

const { start, loop, hill } = routes
function component(first) {
  const group = new Set([first])
  for (const i of group) for (const j of adjacent.get(i)) group.add(j)
  return group
}
const connected = component(start[0])
assert.equal(connected.size, coverage.fromSpawnNodes)
const remaining = new Set([...indexed.values()].filter((i) => !connected.has(i)))
for (const { seed, nodeCount } of coverage.outsideSpawnComponents) {
  const group = component(indexed.get(seed))
  assert.equal(group.size, nodeCount)
  for (const i of group) assert(remaining.delete(i), 'Source components were joined')
}
assert.equal(remaining.size, 0, 'Unexpected detached streets')
assert.equal(start.at(-1), loop[0])
assert.equal(loop[0], loop.at(-1))
assert.equal(new Set(loop).size, loop.length - 1, 'Circuit repeats a vertex')
assert(loop.includes(hill[0]))
assert.deepEqual(points[hill.at(-1)], pad)
const lengths = {},
  groups = new Map()
for (const [name, path] of Object.entries(routes)) {
  let length = 0
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1],
      b = path[i],
      profile = directed.get(edge(a, b))
    assert(profile, 'Missing or wrong-way edge in ' + name)
    if (name === 'hill') assert(directed.has(edge(b, a)), 'No return from hill')
    groups.set(profile, name)
    length += distance(points[a], points[b])
  }
  lengths[name] = round(length)
}
assert(lengths.loop > 2500 && lengths.loop < 5000 && lengths.hill > 1000)
const spawn = terrain.spawn()
assert(terrain.closest(spawn.x, spawn.z).margin < -1)
assert.deepEqual(terrain.safe(bounds.x - 1, bounds.z - 1, 0), spawn)
// The turnaround has room for a circle and a continuous connection to the grade.
let endResets = 0
for (const { p, arm } of terrain.ends) {
  if (p[3] === pad[3]) continue
  const retreat = arm.heading + (arm.b === p ? Math.PI : 0)
  const pose = terrain.safe(p[0], p[1], retreat + Math.PI, arm.road)
  assert(Math.cos(pose.yaw - retreat) > 0.99, 'Dead-end reset pointed outward at ' + p[3])
  assert(terrain.driveHit(pose.x, pose.z, arm.road).margin < 0)
  endResets++
}
assert(streets.padRadius >= 10)
let padRelief = 0
for (let dx = -streets.padRadius; dx <= streets.padRadius; dx++) {
  for (let dz = -streets.padRadius; dz <= streets.padRadius; dz++) {
    if (Math.hypot(dx, dz) > streets.padRadius - 1) continue
    const x = pad[0] + dx,
      z = pad[1] + dz
    assert(terrain.closest(x, z).margin <= -1)
    padRelief = Math.max(padRelief, Math.abs(terrain.height(x, z) - game(pad)))
  }
}
assert(padRelief < 1, 'Excessive slope on the turnaround')

// Inspect every mesh triangle crossed by a road centerline. Elevations along
// the line are linear between boundaries of X, Z and the SW–NE diagonals.
const grades = {}
for (const { a, b, l, road, dx, dz } of terrain.segments) {
  assert(l > 0 && l < 5.52)
  const group = road.deck ? 'deck' : groups.get(road) || 'other'
  const g = (grades[group] ??= { profile: 0, mesh: 0 })
  g.profile = Math.max(g.profile, Math.abs(b[2] - a[2]) / l)
  const x = a[0] - bounds.x,
    z = a[1] - bounds.z,
    cuts = [0, 1]
  for (const [v, d] of [
    [x, dx],
    [z, dz],
    [x + z, dx + dz],
  ]) {
    for (let k = Math.ceil(Math.min(v, v + d) / step); k * step < Math.max(v, v + d); k++)
      cuts.push((k * step - v) / d)
  }
  cuts.sort((u, v) => u - v)
  const h = (t) => terrain.roadHeight(a[0] + dx * t, a[1] + dz * t, road)
  for (let i = 1; i < cuts.length; i++) {
    const u = cuts[i - 1],
      v = cuts[i]
    if ((v - u) * l > 1e-6) g.mesh = Math.max(g.mesh, Math.abs(h(v) - h(u)) / ((v - u) * l))
  }
}
for (const [group, g] of Object.entries(grades)) {
  // The steep Old Calaveras Road spur is outside the loop and hill route.
  assert(g.profile < (group === 'other' ? 0.2 : 0.15), 'Excess profile slope on ' + group)
  assert(g.mesh < (group === 'other' ? 0.25 : 0.18), 'Excess mesh slope on ' + group)
  g.profile = round(g.profile * 100)
  g.mesh = round(g.mesh * 100)
}

let approachDelta = 0
assert.equal(terrain.junctions.length, [...adjacent.values()].filter((a) => a.length > 2).length)
for (const { p, arms } of terrain.junctions) {
  assert.equal(arms.length, adjacent.get(indexed.get(p[3])).length)
  for (const { a, b, dx, dz, l, road } of arms) {
    assert(a === p || b === p, 'Junction must share a single surface vertex')
    const t = (a === p ? 0.01 : -0.01) / l
    const incoming = terrain.roadHeight(p[0] + dx * t, p[1] + dz * t, road)
    const y = arms.every((a) => a.road.deck) ? p[2] : game(p)
    approachDelta = Math.max(approachDelta, Math.abs(incoming - y))
  }
}
assert(approachDelta < 0.003, 'Height discontinuity within 1 cm of junction')

// The final pad is a fictional widening at a real node.
const landmarks = [
  [5372825612, 'Ayer Street'],
  [5368257873, 'North Park Victoria Drive', 'East Calaveras Boulevard'],
  [1343838915, 'North Park Victoria Drive', 'Kennedy Drive'],
  [65447198, 'Kennedy Drive', 'Evans Road'],
  [65447190, 'Evans Road', 'East Calaveras Boulevard'],
  [65548770, 'Calaveras Road', 'Downing Road'],
  [65548827, 'Calaveras Road'],
]
const cityLandmarks = [
  [1688870663, 'Dixon Landing Road', 'North Milpitas Boulevard'],
  [1700446291, 'East Tasman Drive', 'McCarthy Boulevard'],
  [5334821587, 'Great Mall Drive', 'Great Mall Parkway'],
  [14468401279, 'East Calaveras Boulevard', 'North Milpitas Boulevard'],
]
function sample([id, ...names]) {
  const i = indexed.get(id)
  assert(connected.has(i))
  for (const name of names) {
    assert(
      roads.ways.some((w) => w.tags.name === name && w.nodes.includes(id)),
      name + ' missing from OSM at ' + id,
    )
    assert(profiles.some((p) => p.name === name && p.chain.includes(i)))
  }
  const suffix = id === pad[3] ? ' (fictional turnaround)' : ''
  return {
    osmNode: id,
    landmark: names.join(' × ') + suffix,
    sourceM: round(source(id)),
    gameM: round(game(points[i])),
  }
}
assert.equal(pad[3], 65548827)
for (const [id] of landmarks) assert([start, loop, hill].some((path) => path.includes(indexed.get(id))))
const samples = landmarks.map(sample)
const citySamples = cityLandmarks.map(sample)
function climb(from) {
  const to = pad[3]
  return {
    from,
    to,
    sourceM: round(source(to) - source(from)),
    gameM: round(game(pad) - game(points[indexed.get(from)])),
  }
}
const netClimb = {
  spawnToPad: climb(5372825612),
  anchorToPad: climb(5368257873),
  branchToPad: climb(65447190),
}
for (const { sourceM, gameM } of Object.values(netClimb)) assert(gameM > 180 && Math.abs(sourceM - gameM) < 1)

const report = {
  topology: {
    osmNodes: indexed.size,
    osmEdges: profiles.length,
    connectedFromSpawn: connected.size,
    weakComponents: 1 + coverage.outsideSpawnComponents.length,
    detached: coverage.outsideSpawnComponents,
    directedCircuit: true,
    hillReturn: true,
    endResets,
    unsharedCrossings: crossings.length,
    gradeSeparatedEdges: profiles.filter((p) => p.deck).length,
    gradeSeparatedWays: terrain.decks.size,
    crossings,
    abutments,
    maxCenterlineSeamM: round(centerStep, 6),
    maxOuterLaneSeamM: round(sideStep, 6),
  },
  distancesM: lengths,
  triangleCentroidChecks: points.length * 2,
  turnaround: { radiusM: streets.padRadius, maxHeightChangeFromCenterM: round(padRelief) },
  maxAbsCenterlineGradePercent: grades,
  junctions: { count: terrain.junctions.length, maxDeltaAtOneCentimeterM: round(approachDelta, 6) },
  projectedFootprints: lots.buildings.length,
  elevation:
    'Metres NAVD88. Bilinear 3DEP samples at OSM coordinates versus the runtime road surface. Bridge heights are reconstructed above bare earth. Climb calculated before rounding.',
  demSamples: dem.heights.length,
  maxAbsProfileToRoadSurfaceM: round(maxProfileDelta, 4),
  absoluteDeltaM: { ground, bridgesVsBareEarth },
  maxAbsDeltaAllOsmNodesM: Math.max(ground.max, bridgesVsBareEarth.max),
  samples,
  citySamples,
  netClimb,
}
writeFileSync('data/verification.json', JSON.stringify(report, null, 2) + '\n')
console.log('Passed topology, grade, surface and projection checks.', lengths, 'm')
console.table(samples)
console.table(citySamples)
console.table(netClimb)
