// node scripts/sierra-check.mjs (Node 24). Offline data, geometry and GPS
// checks only. An input-driven browser run lives in sierra-drive.mjs.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { PlaneGeometry } from 'three'
import { connectCorridor } from '../src/corridor.ts'
import { Terrain, distance } from '../src/map.ts'
import { RoadIndex } from '../src/navigation.ts'

const home = resolve(import.meta.dirname, '..')
const out = resolve(home, '../verification')
const baked = 'public/data/'
const file = baked + 'regions/sierra-loop'
const inputs = '../inputs/roads/'
const hash = value => createHash('sha256').update(value).digest('hex')
const bytes = path => readFileSync(resolve(home, path))
const json = path => JSON.parse(bytes(path))
const words = path => {
  const b = gunzipSync(bytes(path))
  return new Uint16Array(b.buffer, b.byteOffset, b.byteLength / 2)
}
const round = (v, n = 5) => Number(v.toFixed(n))
const stats = nums => {
  assert(nums.length && nums.every(Number.isFinite))
  const values = [...nums].sort((a, b) => a - b)
  return { n: values.length, p50: round(values[Math.floor(values.length/2)]),
    p95: round(values[Math.ceil(values.length * .95) - 1]), max: round(values.at(-1)) }
}
const project = ([x, z]) => [(x - city.origin[0]) * city.mx, (city.origin[1] - z) * city.mz]
const unique = list => list.filter((v, i) => !i || list[i - 1] !== v)
const city = json(baked + 'streets.json')
const grid = words(baked + 'surface.bin')
for (let i = 1; i < grid.length; i++) grid[i] += grid[i-1]
const region = json(file + '.json')
const patch = words(file + '.bin')
const manifest = json(file + '.manifest.json')
const osm = json(inputs + 'source.json')
const checks = json('../inputs/dem/checks.json')
const report = {
  region: region.id, method: 'Offline Node check of production connectCorridor, Terrain and RoadIndex with parking. GPS paths and physics surface queries only. No browser or driving simulation.',
  sha256: Object.fromEntries([file + '.json', file + '.bin', baked + 'streets.json', baked + 'surface.bin',
    baked + 'parking.json', '../inputs/dem/checks.json', inputs + 'source.json'].map(f => [f, hash(bytes(f))])),
}
assert.equal(region.id, manifest.region)
assert.deepEqual(region.origin, city.origin)
assert.equal(osm.pbfSha256, manifest.pbfSha256)
assert.equal(osm.pbfSha256, json(baked + 'roads.manifest.json').pbfSha256)
for (const name of ['source.json', 'route.geojson', 'loop.geojson', 'piedmont-south.geojson']) {
  assert.equal(hash(bytes(inputs + name)), manifest.sha256[name], 'Source digest ' + name)
}

// Read the unprojected path independently, preserving every original pair
// and street name. Never infer a junction from spatial proximity.
function edges(name) {
  const result = []
  for (const f of json(inputs + name + '.geojson').features) {
    const { id, tags, nodes, reversed } = f.properties
    const source = osm.ways[id]
    assert.deepEqual(tags, source.tags)
    assert(['secondary', 'tertiary'].includes(tags.highway))
    assert(!osm.excludedWitnesses[id])
    const start = source.nodes.indexOf(nodes[0])
    for (const [i, node] of nodes.entries()) {
      assert.equal(source.nodes[start + (reversed ? -i : i)], node)
      assert.deepEqual(f.geometry.coordinates[i], osm.nodes[node].slice(0, 2))
      for (const t of [tags, osm.nodes[node][2]]) {
        assert(!t.barrier && !t.construction)
        for (const k of ['access','vehicle','motor_vehicle','motorcar'])
          assert(!t[k] || ['yes','designated'].includes(t[k]))
      }
      if (!i) continue
      const a = nodes[i-1], b = node
      if (result.length) assert.equal(result.at(-1).b, a)
      const dir = tags.oneway === 'yes'
      assert(!dir || !reversed)
      result.push({a,b,way:id,dir,name:tags.name})
    }
  }
  return result
}
const extension = edges('route'), loop = edges('loop'), south = edges('piedmont-south')
const nodeList = list => [list[0].a, ...list.map(e => e.b)]
const pair = (a,b) => a + '/' + b
const key = (a,b) => pair(Math.min(a,b), Math.max(a,b))
const expected = new Map()
for (const e of [...extension, ...south]) {
  const k = key(e.a,e.b)
  if (!expected.has(k)) expected.set(k, e)
  else {
    const prior = expected.get(k)
    assert(!e.dir && !prior.dir && prior.way === e.way && e.a === prior.b)
  }
}
assert.deepEqual(region.loop, nodeList(loop))
assert.deepEqual(region.tie, [extension[0].a,extension.at(-1).b])
assert.equal(loop[0].a,loop.at(-1).b)
assert.deepEqual(unique(loop.map(e => e.name)), [
  'East Calaveras Boulevard','Calaveras Road','Felter Road','Sierra Road','Piedmont Road',
])
const [exit, entry] = region.tie
const oldCuts = city.boundsCuts.slice()
const original = { points: city.points.length, roads: city.profiles.length }
const before = hash(JSON.stringify([city.points, city.profiles, city.routes, city.boundary]))
const oldTies = new Map(region.tie.map(id => [id, city.points.find(p => p[3] === id)]))
assert(region.tie.every(id => oldCuts.includes(id)))
assert(city.padRadius > 0 && city.pad[3] === exit)

// A failed connection may never retire the original turnaround or bounds.
for (const failure of ['seam','edge']) {
  const probe = { ...city, points:city.points.slice(), profiles:city.profiles.slice() }
  const broken = failure === 'seam'
    ? { ...region, nodes:{ ...region.nodes, [exit]:[0,0,0] } }
    : { ...region, roads:region.roads.filter(([a]) => a !== exit) }
  assert.throws(() => connectCorridor(probe, grid, broken, patch), failure === 'seam' ? /seam/ : /Incomplete/)
  assert(probe.padRadius === city.padRadius && !probe.corridor)
  assert.deepEqual(probe.boundsCuts,oldCuts)
}

connectCorridor(city,grid,region,patch)
assert.equal(hash(JSON.stringify([city.points.slice(0,original.points),city.profiles.slice(0,original.roads),
  city.routes, city.boundary])), before)
assert.deepEqual(city.boundsCuts,oldCuts.filter(id => !region.tie.includes(id)))
assert.equal(city.padRadius,0)
const map = new Terrain(city,grid,json(baked + 'parking.json'))
const nav = new RoadIndex(map)
const { points, corridor } = map.data
const ids = new Map()
points.forEach((p, i) => {
  if (p[3] == null) return
  assert(!ids.has(p[3]), 'Duplicate node ' + p[3])
  ids.set(p[3],i)
})
const point = id => points[ids.get(id)]
assert.deepEqual(corridor.loop.map(i => points[i][3]),region.loop)
const roads = nav.streets.filter(r => r.region === region.id)
assert.equal(roads.length, expected.size)
const connected = new Set()
const osmErrors = [], chordErrors = [], profileErrors = []
const links = (a,b) => (nav.links.get(ids.get(a)) || []).filter(l => l.to === ids.get(b))
const actual = new Set()
for (const road of roads) {
  const chain = road.chain.map(i => points[i])
  const a = chain[0][3], b = chain.at(-1)[3]
  const k = key(a,b), edge = expected.get(k)
  assert(edge && !actual.has(k), 'Unverified or duplicate segment ' + k)
  actual.add(k)
  assert.equal(road.name, edge.name)
  assert.equal(road.way, edge.way)
  assert.equal(road.dir,edge.dir)
  if (edge.dir) assert.equal(a,edge.a)
  assert(!road.parking && !road.freeway && !road.deck)
  assert.equal(links(a,b).length,1)
  assert.equal(links(b,a).length,road.dir ? 0 : 1)
  const start = project(osm.nodes[a]), end = project(osm.nodes[b])
  const length = distance(start,end)
  let prev = -Infinity
  for (const [i,p] of chain.entries()) {
    if (i === 0 || i === chain.length - 1) connected.add(p[3])
    else assert.equal(p[3],undefined)
    const t = ((p[0]-start[0])*(end[0]-start[0]) + (p[1]-start[1])*(end[1]-start[1])) / length**2
    assert(t > prev)
    prev = t
    if (i) assert(distance(p,chain[i-1]) <= 4.02)
    const u = Math.max(0, Math.min(1,t))
    chordErrors.push(distance(p,[start[0]+u*(end[0]-start[0]),start[1]+u*(end[1]-start[1])]))
    profileErrors.push(Math.abs(map.roadHeight(p[0],p[1],road)-p[2]))
    const hit = map.driveHit(p[0],p[1],road)
    assert(hit.d < 1e-6 && hit.margin < 0 && !map.freewayReturn(p[0],p[1],road))
    assert(map.roadsNear(p[0],p[1],1).includes(road))
  }
}
assert.deepEqual(connected, new Set(Object.keys(region.nodes).map(Number)))
assert.deepEqual(new Set([...connected].filter(id => ids.get(id) < original.points)),new Set(region.tie))
assert(!map.ends.some(e => connected.has(e.p[3]) || e.arm.road.region === region.id))
for (const id of new Set([...connected, ...region.loop])) {
  osmErrors.push(distance(point(id),project(osm.nodes[id])))
  assert(!city.boundsCuts.includes(id))
}
for (const e of loop) assert(links(e.a,e.b).some(l => l.road.way === e.way && l.road.name === e.name))
report.geometry = {
  sourceEdges: loop.length, newDirectedItineraryEdges: extension.length,
  newProfiles: roads.length, oneWayProfiles: roads.filter(r => r.dir).length,
  unchangedBaseGraph: true, rejectedBrokenJoinAndMissingEdge:true, residualCutOrEndCount:0,
  nodeAlignmentMetres:stats(osmErrors), interpolatedAlignmentMetres:stats(chordErrors),
  profileToPhysicsMetres:stats(profileErrors),
}
assert(report.geometry.nodeAlignmentMetres.max < .008)
assert(report.geometry.interpolatedAlignmentMetres.max < .016)
assert(report.geometry.profileToPhysicsMetres.max < .08)

report.joins = manifest.joins.map(j => {
  const p = point(j.node)
  const index = region.loop.indexOf(j.node)
  assert(index >= 0)
  const incoming = loop[(index + loop.length - 1) % loop.length], outgoing = loop[index]
  assert.deepEqual(j.incoming,[incoming.name,incoming.way])
  assert.deepEqual(j.outgoing,[outgoing.name,outgoing.way])
  assert.deepEqual(j.lonlat,osm.nodes[j.node].slice(0,2))
  const hit = map.driveHit(p[0],p[1])
  assert(hit.d < 1e-6 && hit.margin < 0)
  const tie = region.tie.includes(j.node)
  if (tie) {
    assert.equal(p, oldTies.get(j.node))
    assert.equal(nav.links.get(ids.get(j.node)).length,2)
    for (const id of [incoming.a,outgoing.b]) {
      const q = point(id), yaw = Math.atan2(q[0]-p[0],p[1]-q[1])
      const safe = map.safe(p[0],p[1],yaw)
      assert(Math.hypot(safe.x-p[0],safe.z-p[1]) <= 2.2 && Math.cos(safe.yaw-yaw) > 0)
    }
  }
  return { ...j, tie, gameXYZ:p.slice(0,3), terrainM:round(map.height(...p)) }
})
// Check around the retired apron. Only actual road widths may count as pavement.
let grass = 0
const oldPad = point(exit)
for (let i = 0; i < 72; ++i) {
  const angle = i * Math.PI/36
  const x = oldPad[0] + 13 * Math.cos(angle), z = oldPad[1] + 13 * Math.sin(angle)
  const hit = map.driveHit(x,z)
  if (hit.margin > 0) grass++
}
assert(grass > 36, 'A circular apron still affects the old cut')
report.geometry.unpavedAt13mFromOldPad = { samples:72, unpaved:grass }

// Exercise actual GPS picks, including coincident endpoints where the router
// can emit a zero-length lead-in or lead-out. Split circuits at inner
// waypoints so a shorter route via the other side cannot hide a gap.
const picked = corridor.anchors.map(anchor => {
  const pool = nav.streets.filter(road => road.way === anchor.way)
  const place = nav.pick(anchor.x,anchor.z,pool)
  assert(place && Math.hypot(place.x-anchor.x,place.z-anchor.z) < 1)
  const pose = nav.pose({...place,yaw:anchor.yaw})
  assert(map.driveHit(pose.x,pose.z).margin < 0)
  return {...place, label:anchor.name}
})
const pickByName = pattern => {
  const found = picked.find(p => pattern.test(p.label))
  assert(found, 'Missing destination ' + pattern)
  return found
}
const start = pickByName(/loop/i), summit = pickByName(/summit|crest/i)
const preserve = pickByName(/preserve/i), felter = pickByName(/felter/i)
const split = { ...start, x:point(loop[0].a)[0], z:point(loop[0].a)[1], label:'East Calaveras × Piedmont' }
assert.equal(start.road.name,'East Calaveras Boulevard')
assert.equal(summit.road.name,'Sierra Road')
assert.equal(preserve.road.name,'Sierra Road')
assert(distance([summit.x,summit.z],region.peak) < .02)
assert(osm.excludedWitnesses['309845049'].touches.some(id => distance(point(id),[preserve.x,preserve.z]) < .05))
const origin = map.spawn()
const spawn = {...nav.pick(origin.x,origin.z,nav.streets), label:'City spawn'}
function trip(stops, expectedPairs) {
  const directed = [], parts = []
  for (let i = 1; i < stops.length; ++i) {
    const from = stops[i-1], to = stops[i]
    const path = nav.route(from,to)
    assert(path && Number.isFinite(path.length) && path.length > 0, from.label + ' to ' + to.label)
    assert.equal(path.points.length,path.roads.length + 1)
    const names = []
    for (const [j,road] of path.roads.entries()) {
      const a = path.points[j], b = path.points[j+1]
      if (distance(a,b) < .00001) continue
      assert(!road.parking)
      const [p,q] = nav.endpoints(road)
      const forward = (b[0]-a[0])*(q[0]-p[0]) + (b[1]-a[1])*(q[1]-p[1]) > 0
      assert(forward || !road.dir, 'Reversed one-way ' + road.way)
      const u = forward ? p[3] : q[3], v = forward ? q[3] : p[3]
      assert(links(u,v).some(l => l.road === road))
      directed.push(pair(u,v))
      names.push(road.name)
    }
    parts.push({ from:from.label, to:to.label, metres:round(path.length,3), roads:unique(names) })
  }
  const sequence = unique(directed)
  if (expectedPairs) {
    const first = sequence.indexOf(expectedPairs[0])
    assert(first >= 0)
    assert.deepEqual(sequence.slice(first,first+expectedPairs.length),expectedPairs)
    if (expectedPairs.length === loop.length) assert.equal(sequence.length,loop.length)
  }
  return { lengthM:round(parts.reduce((total,leg) => total+leg.metres,0),3), edges:sequence.length, parts }
}
const reverseHill = extension.slice(0,extension.findIndex(e => e.a === south.at(-1).b)).reverse()
assert(reverseHill.length && reverseHill.every(e => !e.dir))
const reversePairs = [...south.map(e => pair(e.a,e.b)), ...reverseHill.map(e => pair(e.b,e.a))]
report.gps = {
  viaFelter: trip([split,felter,preserve,summit,split],loop.map(e => pair(e.a,e.b))),
  opposite: trip([split,summit,preserve,felter,split],reversePairs),
  cityToSummitAndBack: trip([spawn,summit,spawn]), cityToPreserveAndBack: trip([spawn,preserve,spawn]),
}
assert(Math.abs(report.gps.viaFelter.lengthM - manifest.loopMetres) < 1)

// Decode and compare *every* sparse corridor vertex, including one-off
// values on city grid corners. Terrain.height must agree with the actual
// two-metre triangle split and the last western column.
const { x, z, size, step, nx } = city.bounds
const seam = x + nx*size
assert.equal(seam,region.extent.x)
const toMetres = v => v*.02 - city.heightOffset
let count = 0, maxVertexError = 0
const rawPatch = words(file + '.bin')
for (let k = 1; k < rawPatch.length; ++k) rawPatch[k] += rawPatch[k-1]
const {w,h} = region.extent
for (let i = w*h; i < rawPatch.length;) {
  const left = region.ribbon[0] + step*rawPatch[i++]
  const row = region.ribbon[1] + step*rawPatch[i++]
  const length = rawPatch[i++]
  for (let j = 0; j < length; ++j) {
    const actual = map.height(left + j*step,row), reference = toMetres(rawPatch[i++])
    maxVertexError = Math.max(maxVertexError,Math.abs(actual-reference))
    count++
  }
}
assert.equal(count,manifest.patchSamples)
assert(maxVertexError < .0001)
let seamRows = 0, maxGridError = 0, maxJump = 0, maxTriangleError = 0
const tile = new PlaneGeometry(step,step,1,1).rotateX(-Math.PI/2)
const vertex = tile.attributes.position
function meshCheck(u,v) {
  for (const base of [0,3]) {
    let sx = 0, sz = 0, sy = 0
    for (let j = 0; j < 3; ++j) {
      const ix = tile.index.getX(base+j)
      const a = u+step/2+vertex.getX(ix), b = v+step/2+vertex.getZ(ix)
      sx += a
      sz += b
      sy += map.height(a,b)
    }
    maxTriangleError = Math.max(maxTriangleError,Math.abs(map.height(sx/3,sz/3) - sy/3))
  }
}
for (let v = corridor.top; v <= corridor.bottom; v += step/2) {
  const y = map.height(seam,v)
  const jump = Math.abs(map.height(seam-1e-6,v)-map.height(seam+1e-6,v))
  maxJump = Math.max(maxJump,jump)
  maxGridError = Math.max(maxGridError,Math.abs(corridor.height(seam,v)-y))
  if ((v-z)%step !== 0) continue
  const edgeValue = toMetres(grid[(v-z)/step*map.width + map.width-1])
  maxGridError = Math.max(maxGridError,Math.abs(edgeValue-y))
  if (v !== corridor.bottom) for (const u of [seam-step,seam]) meshCheck(u,v)
  seamRows++
}
assert(maxGridError < .0001 && maxJump < .0001 && maxTriangleError < .0001)
const crossings = []
for (const {a,b,name} of extension) {
  const p = point(a), q = point(b)
  if ((p[0]-seam)*(q[0]-seam) >= 0) continue
  const v = p[1]+(q[1]-p[1])*(seam-p[0])/(q[0]-p[0])
  const hit = map.driveHit(seam,v)
  assert(hit.d < .02 && hit.margin < 0)
  crossings.push({ name, from:a, to:b, z:round(v), heightM:round(map.height(seam,v)),
    edgeDifferenceM:round(Math.abs(map.height(seam,v)-corridor.height(seam,v)),8) })
}
assert(crossings.length >= 2)
report.surface = { seamX:seam, top:corridor.top, bottom:corridor.bottom, seamRows,
  checkedTriangles:(seamRows-1)*4, maxTriangleErrorM:round(maxTriangleError,9),
  maxGridCornerOrMidpointErrorM:round(maxGridError,9), maxJumpAcrossTwoMicrometresM:round(maxJump,9),
  sparseSamples:count, maxSparseSampleErrorM:round(maxVertexError,9), crossings }

// Source triples are raw DEM samples at s-25 m, s, s+25 m following
// horizontal stationing along the polyline. The first and last spans are
// one-sided. Do not replace the 50 m arc length with a switchback chord.
function grade(heights,span) { return 100*(heights[2]-heights[0])/span }
const records = checks.map(({label,station,xs,zs,sourceM,span}) => {
  const real = xs.map((x,i) => map.height(x,zs[i]))
  const offsets = xs.map((x,i) => map.driveHit(x,zs[i]).d)
  const errors = real.map((value,i) => Math.abs(value-sourceM[i]))
  const game = grade(real,span), source = grade(sourceM,span)
  if (label !== 'station' && label !== 'summit') {
    // The one-metre station interpolator may round off the very tip of a
    // sharp bend. Keep this separate from raw OSM horizontal alignment.
    assert(distance(point(+label),[xs[1],zs[1]]) < .5)
  }
  return { label, station, span, sourceM, gameM:real.map(v => round(v)),
    maxAlignmentM:round(Math.max(...offsets)), maxElevationErrorM:round(Math.max(...errors)),
    sourceGradePct:round(source), gameGradePct:round(game), gradeErrorPoints:round(Math.abs(game-source)) }
})
const byGrade = [...records].sort((a,b) => b.gradeErrorPoints-a.gradeErrorPoints)
const byHeight = [...records].sort((a,b) => b.maxElevationErrorM-a.maxElevationErrorM)
const gradeMax = byGrade[0], heightMax = byHeight[0]
const interior = byGrade.filter(r => r.span === 50)
const crest = records.find(r => r.label === 'summit')
const descent = interior.filter(r => r.station > crest.station &&
  r.station < records.find(t => t.label === '1111269601').station)
assert(crest && crest.maxElevationErrorM < .3 && crest.gradeErrorPoints < .5)
assert(interior.length && descent.length)
assert(records[0].label === String(exit) && records.at(-1).label === String(entry))
assert(records.every((r,i) => (!i || r.station-records[i-1].station <= 101) &&
  (r.span === 50 || ([String(exit),String(entry)].includes(r.label) && r.span === 25))))
assert(Math.abs(records.at(-1).station - manifest.extensionMetres) < 1)
assert(Math.abs(crest.gameM[1]-region.peak[2]) < .1)
assert(Math.abs(crest.sourceM[1]-manifest.summit.rawM) < .01)
const maxElevation = Math.max(...records.map(row => row.gameM[1]))
assert(Math.abs(maxElevation-crest.gameM[1]) < .1)
const alignment = stats(records.map(r => r.maxAlignmentM))
const elevation = stats(records.flatMap(r => r.gameM.map((v,i) => Math.abs(v-r.sourceM[i]))))
const gradeDiff = stats(records.map(r => r.gradeErrorPoints))
assert(alignment.max < .5 && elevation.p95 < .25 && elevation.max < 1)
assert(gradeDiff.p95 < .5 && gradeDiff.max < 2 && interior[0].gradeErrorPoints < 1)
report.dem = {
  method:'NAVD88 metres, raw USGS source and Terrain.height at the identical XY samples every 100 m and at joins. Triples are 25 m before, at and 25 m after the station. Clip the two end spans to 25 m. Grade is 100 times the signed elevation difference divided by along-road horizontal distance. Errors are absolute percentage points.',
  note:'The smoothed roadway meets the pre-existing Calaveras height at the first sample. The 1 m sample path can round a bend. See geometry.nodeAlignmentMetres for the direct comparison to OSM.',
  sampleCount:records.length, alignmentToStationTriplesM:alignment, rawElevationErrorM:elevation,
  gradeErrorPoints:gradeDiff, largestElevationErrorAtM:heightMax.station, largestGradeErrorAtM:gradeMax.station,
  interiorGradeErrorPoints:stats(interior.map(r => r.gradeErrorPoints)),
  descentGradeErrorPoints:stats(descent.map(r => r.gradeErrorPoints)),
  summit:crest, steepestSampledDescent:descent.reduce((a,b) => a.sourceGradePct < b.sourceGradePct ? a : b),
  records,
}
report.passed = true
mkdirSync(out,{recursive:true})
writeFileSync(resolve(out,'graph-and-surface.json'),JSON.stringify(report,null,2)+'\n')
console.log('Offline graph and surface audit passed',report.geometry, report.surface)
console.log('Forward and reverse GPS distances (m)', report.gps.viaFelter.lengthM, report.gps.opposite.lengthM)
console.log('DEM height error (m)',elevation,'grade error (points)',gradeDiff)
