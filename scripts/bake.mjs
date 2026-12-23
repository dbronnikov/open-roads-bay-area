import { planControls } from './controls.mjs'
import { council } from './signal-sites.mjs'
import {
  deckControl,
  freewayTags,
  stationRoads,
  mergeGrades,
  seatDecks,
  rampCurve,
  trimDecks,
} from './highways.mjs'
import { readFileSync, writeFileSync, copyFileSync, mkdirSync } from 'node:fs'
import { architecture, canopy } from './architecture.mjs'
import { gradeParking } from './parking-grade.mjs'
import assert from 'node:assert/strict'
import { gzipSync } from 'node:zlib'
const load = (name) => JSON.parse(readFileSync('src/generated/' + name + '.json', 'utf8'))
const out = 'public/data/'
const save = (file, data) => writeFileSync(out + file + '.json', JSON.stringify(data))
const roads = load('roads'),
  dem = load('elevation')
const {
  origin: [lon, lat],
} = roads
// First-order local east/north grid on WGS84's ellipsoid at the verified junction
const rad = Math.PI / 180,
  a = 6378137,
  e2 = 0.00669437999014,
  k = 1 - e2 * Math.sin(lat * rad) ** 2
const mx = (rad * a * Math.cos(lat * rad)) / Math.sqrt(k),
  mz = (rad * a * (1 - e2)) / k ** 1.5
const round = (x) => Math.round(x * 100) / 100
const project = ([u, v]) => [round((u - lon) * mx), round((lat - v) * mz)]
const source = (x, z) => {
  const { west, east, north, south, heights: h, cols: w, rows: r } = dem
  const u = ((x / mx + lon - west) * (w - 1)) / (east - west),
    v = ((north - lat + z / mz) * (r - 1)) / (north - south)
  const i = Math.floor(u),
    j = Math.floor(v),
    b = i + j * w
  assert(i >= 0 && j >= 0 && i < w - 1 && j < r - 1, 'DEM coverage')
  const f = u - i,
    g = v - j
  return (1 - g) * ((1 - f) * h[b] + f * h[b + 1]) + g * ((1 - f) * h[b + w] + f * h[b + w + 1])
}
const START = 5372825612,
  ENTRY = 5372825614,
  ANCHOR = 5368257873,
  HILL = 65447190,
  PAD = 65548827
const nodes = new Map(),
  edges = [],
  idx = new Map()
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
function point(id, x, z) {
  if (nodes.has(id)) return nodes.get(id)
  const p = { x, z, id, y: source(x, z), adj: [] }
  nodes.set(id, p)
  return p
}
for (const w of roads.ways) {
  const { name, highway, oneway, bridge, tunnel, layer, junction } = w.tags
  const dir = oneway === 'yes' || oneway === '1' || (junction === 'roundabout' && oneway !== 'no')
  const rank = ['trunk', 'primary', 'secondary'].includes(highway)
    ? 2
    : highway === 'tertiary' || highway.endsWith('_link') || name === 'Kennedy Drive'
      ? 1
      : 0
  const lanes = dir
    ? Math.min(5, +(w.tags.lanes || (rank === 2 ? 2 : 1)))
    : rank === 2
      ? name.includes('Calaveras') || name.includes('South Park') || +w.tags.lanes >= 4
        ? 4
        : 2
      : 2
  const width = dir
    ? Math.max(5.3, lanes * 3.15 + 1)
    : lanes === 4
      ? 16.4
      : rank === 2
        ? 13.4
        : name === 'Calaveras Road'
          ? 9.4
          : highway === 'tertiary'
            ? 12.6
            : name === 'Kennedy Drive'
              ? 12
              : highway === 'service'
                ? 6.2
                : 10
  const freeway = freewayTags(w.tags)
  const road = {
    id: w.id,
    name:
      name ||
      (freeway &&
        (freeway.freeway === 'main'
          ? freeway.ref
          : freeway.destination?.split(';')[0] || freeway.destRef || 'Freeway ramp')) ||
      (highway.endsWith('_link') ? 'Connector' : highway === 'service' ? 'Access road' : 'Unnamed road'),
    unnamed: !name || undefined,
    dir,
    lanes,
    // Dixon Landing's divided bridge centre lines sit about 10 m
    // apart. Fit the parapets inside that envelope.
    width: [156651780, 156651791, 6373304, 416191242, 538912619, 1411600186].includes(w.id) ? 9.5 : width,
    rank,
    layer: layer ? +layer : undefined,
    bridge,
    tunnel,
    deck: deckControl.has(w.id) || undefined,
    ...freeway,
    segments: [],
  }
  for (let i = 1; i < w.nodes.length; i++) {
    const [from, to] = w.nodes.slice(i - 1, i + 1)
    const p = project(roads.nodes[from]),
      q = project(roads.nodes[to])

    const a = point(from, ...p),
      b = point(to, ...q),
      len = dist(a, b)
    const e = { a, b, len, road }
    edges.push(e)
    a.adj.push(e)
    b.adj.push(e)
    road.segments.push(e)
  }
}
const component = new Set([nodes.get(START)])
for (const n of component) for (const e of n.adj) component.add(n === e.a ? e.b : e.a)
const raw = [...component, ...Array.from(nodes.values()).filter((n) => !component.has(n))]
for (let i = 0; i < raw.length; i++) idx.set(raw[i].id, i)
const graph = edges
function route(ids) {
  let path = [ids[0]]
  for (const target of ids.slice(1)) {
    const start = path.at(-1),
      best = new Map([[start, 0]]),
      todo = new Set([start]),
      prev = new Map()
    while (todo.size) {
      let id = [...todo].reduce((a, b) => (best.get(a) < best.get(b) ? a : b))
      if (id === target) break
      todo.delete(id)
      for (const e of nodes.get(id).adj) {
        if (e.road.dir && e.b.id === id) continue
        const next = e.a.id === id ? e.b.id : e.a.id,
          d = best.get(id) + e.len
        if (d < (best.get(next) ?? Infinity)) {
          best.set(next, d)
          prev.set(next, id)
          todo.add(next)
        }
      }
    }
    assert(prev.has(target), 'No directed path to ' + target)
    const stack = []
    for (let n = target; n !== start; n = prev.get(n)) stack.push(n)
    path.push(...stack.reverse())
  }
  return path.map((id) => idx.get(id))
}
const routes = {
  start: route([START, ENTRY]),
  loop: route([ENTRY, 1343838915, 65447198, HILL, ANCHOR, ENTRY]),
  hill: route([HILL, PAD]),
}
// Densify without adding any adjacency between different OSM edges.
const pts = [...raw],
  profiles = [],
  links = []
for (const { a, b, len, road } of graph) {
  const curve = road.freeway === 'ramp' ? rampCurve(a, b, road, len) : null
  const count = Math.ceil(len / (curve ? 5.4 : 5.5)),
    chain = [idx.get(a.id)]
  for (let i = 1; i < count; i++) {
    const t = i / count
    const [x, z] = (curve ? curve(t) : [a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t]).map(round)
    chain.push(pts.length)
    pts.push({ x, z, y: source(x, z) })
  }
  chain.push(idx.get(b.id))
  for (let i = 1; i < chain.length; i++)
    links.push([
      chain[i - 1],
      chain[i],
      len / count,
      road.freeway === 'main' ? 0.047 : road.freeway ? 0.074 : 0.147,
    ])
  const { segments, id, ...props } = road
  profiles.push({ way: id, ...props, chain })
}
stationRoads(profiles, pts, roads.exits)
// Diffuse along the network only. Shared OSM vertices are single height variables.
const heights = Float64Array.from(pts, (p) => p.y)
const bridges = new Map()
for (const r of profiles)
  if (r.bridge && r.bridge !== 'no') {
    if (!bridges.has(r.way)) bridges.set(r.way, [r.chain[0]])
    bridges.get(r.way).push(...r.chain.slice(1))
  }
function interpolateDeck(way, chain) {
  const [start, end, crown] = deckControl.get(way) ?? [heights[chain[0]], heights[chain.at(-1)], 0]
  const d = [0]
  for (let i = 1; i < chain.length; i++) d.push(d[i - 1] + dist(pts[chain[i - 1]], pts[chain[i]]))
  for (let i = 0; i < chain.length; i++) {
    const t = d[i] / d.at(-1)
    heights[chain[i]] = start + (end - start) * t + 4 * t * (1 - t) * crown
  }
}
for (const [way, chain] of bridges) interpolateDeck(way, chain)

const freewayPoints = new Set(profiles.filter((p) => p.freeway).flatMap((p) => p.chain))
for (let iter = 0; iter < 28; iter++) {
  const sum = new Float64Array(pts.length),
    w = new Float64Array(pts.length)
  for (const [a, b, d] of links) {
    const f = 1 / d
    sum[a] += heights[b] * f
    sum[b] += heights[a] * f
    w[a] += f
    w[b] += f
  }
  for (let i = 0; i < pts.length; i++)
    if (iter < 7 || freewayPoints.has(i)) heights[i] += 0.54 * (sum[i] / w[i] - heights[i])
}
mergeGrades(profiles, pts, heights)
for (const [way, chain] of bridges) if (deckControl.has(way)) interpolateDeck(way, chain)
// Limit short spikes from drainage ditches or lidar cells at the toe of a cut.
const held = new Set([...bridges].filter(([way]) => deckControl.has(way)).flatMap(([, ids]) => ids))
for (let iter = 0; iter < 96; iter++)
  for (const [a, b, d, slope] of links) {
    const diff = heights[b] - heights[a],
      fix = (Math.sign(diff) * Math.max(0, Math.abs(diff) - slope * d)) / 2
    if (!held.has(a)) heights[a] += fix * (held.has(b) ? 2 : 1)
    if (!held.has(b)) heights[b] -= fix * (held.has(a) ? 2 : 1)
  }
const points = pts.map(({ x, z, id }, i) => (id ? [x, z, round(heights[i]), id] : [x, z, round(heights[i])]))
const bounds = { x: -5376, z: -4608, nx: 52, nz: 53, size: 192, step: 2 }
const { x: x0, z: z0, nx, nz, size, step } = bounds
const w = (nx * size) / step + 1,
  h = (nz * size) / step + 1
const roadZ = new Float32Array(w * h),
  weight = new Float32Array(w * h),
  blend = new Float32Array(w * h)
const pad = points[idx.get(PAD)]
const before = points[routes.hill.at(-2)]
const padHeading = Math.atan2(pad[0] - before[0], before[1] - pad[1])
const padRadius = 17
function fill(a, b, r, main = false) {
  const [x, z, y] = a,
    dx = b[0] - x,
    dz = b[1] - z,
    dy = b[2] - y,
    l2 = dx * dx + dz * dz || 1
  const guard = r + 10
  for (
    let j = Math.floor((Math.min(z, b[1]) - guard - z0) / step);
    j <= Math.ceil((Math.max(z, b[1]) + guard - z0) / step);
    j++
  ) {
    for (
      let i = Math.floor((Math.min(x, b[0]) - guard - x0) / step);
      i <= Math.ceil((Math.max(x, b[0]) + guard - x0) / step);
      i++
    ) {
      const u = x0 + step * i - x,
        v = z0 + step * j - z,
        t = Math.max(0, Math.min(1, (u * dx + v * dz) / l2))
      const d = Math.hypot(u - t * dx, v - t * dz)
      if (d > guard) continue
      const f = Math.min(1, (guard - d) / 8),
        q = f * f * (3 - 2 * f),
        p = j * w + i,
        // Prevent a nearby embankment from steepening the outer lanes.
        // Preserve the original blend around the shoulder and beyond.
        m = (q / (0.85 + d * d) ** 1.7) * (main ? 1 + 8 * Math.min(1, Math.max(0, (r - d) / 2)) : 1)
      roadZ[p] += m * (y + t * dy)
      weight[p] += m
      blend[p] = Math.max(blend[p], q)
    }
  }
}
for (const r of profiles)
  if (!r.deck)
    for (let k = 1; k < r.chain.length; k++)
      fill(points[r.chain[k - 1]], points[r.chain[k]], r.width / 2, r.freeway === 'main')
fill(pad, pad, padRadius)
const grid = new Uint16Array(w * h),
  heightOffset = 16
for (let j = 0; j < h; j++)
  for (let i = 0; i < w; i++) {
    const p = j * w + i,
      base = source(x0 + i * step, z0 + j * step)
    const v = weight[p] ? base * (1 - blend[p]) + (blend[p] * roadZ[p]) / weight[p] : base
    assert(v >= -heightOffset && v < 1294)
    grid[p] = Math.round((v + heightOffset) * 50)
  }
const parking = load('parking-plan')
gradeParking(parking, grid, blend, bounds, w)
trimDecks(grid, w, bounds, heightOffset, profiles, points, bridges)
seatDecks(grid, w, bounds, heightOffset, profiles, points, pts, bridges)
// Use the same endpoint vertex height as the 2 m terrain triangles.
function heightAt([x, z]) {
  const u = (x - x0) / step,
    v = (z - z0) / step,
    i = Math.floor(u),
    j = Math.floor(v),
    a = u - i,
    b = v - j,
    p = j * w + i
  return (
    (a + b <= 1
      ? grid[p] * (1 - a - b) + grid[p + 1] * a + grid[p + w] * b
      : grid[p + w + 1] * (a + b - 1) + grid[p + 1] * (1 - b) + grid[p + w] * (1 - a)) *
      0.02 -
    heightOffset
  )
}
for (const [way, chain] of bridges)
  if (deckControl.has(way)) {
    for (const i of [chain[0], chain.at(-1)]) {
      if (pts[i].adj.some((e) => !e.road.deck)) points[i][2] = heightAt(points[i])
    }
  }
const boundary = roads.boundary.map(project),
  boundsCuts = roads.boundsCuts
const streets = {
  bounds,
  points,
  profiles,
  routes,
  pad,
  padRadius,
  padHeading,
  boundary,
  boundsCuts,
  exits: roads.exits,
  heightOffset,
  origin: [lon, lat],
  mx,
  mz,
}
const controlLayer = load('controls')
const plan = planControls(streets, grid, parking, roads, controlLayer, load('stop-evidence'))
streets.controls = plan.controls
save('controls.manifest', {
  ...plan.summary,
  cropSha256: controlLayer.cropSha256,
  council,
  basis: 'Milpitas City Council, June 16 2026, Exhibit A, Table 1, pp. 976–979. IDs are table row numbers. Locations are matched to OSM by street or landmark, including approximate matches for driveway names, the repeated Ranch label and the Barber crossing.',
  geometry: 'streets.json controls are individual incoming approaches. x and z locate the pole, heading is clockwise from north in radians, bar is [lane center x, z, width] in metres. Group links phases across divided carriageways. refs links the original OSM control nodes or reviewed junctions.',
  sources: 'osm = mapped control, crossing = signalized crosswalk, city = council list, aerial = visual or computed 2022 USDA NAIP pavement evidence, estimated = road priority or inferred opposing stop. Signal cycles, head count and exact pole locations are simulated.',
  sites: plan.sites,
})
console.log('Traffic controls',plan.summary)
save('streets', streets)
save('parking', parking)
const b = load('buildings')
const filterRing = ({ ring, ...rest }) => ({ ...rest, ring: ring.map(project) })
const close = ({ ring }) =>
  ring.some(([x, z]) => x > x0 && x < x0 + nx * size && z > z0 && z < z0 + nz * size)
const buildings = b.buildings.map(filterRing).filter(close)
const models = architecture(buildings, streets, grid)
const trees = canopy(buildings, streets, grid)
models.canopySamples = trees.length
console.log(
  'Building models',
  models.modeled,
  'heights',
  models.measuredHeights,
  'fitted',
  models.fittedRoofs,
)
// Encode horizontal height differences before DEFLATE. Reversible modulo 65536.
for (let i = grid.length - 1; i > 0; i--) grid[i] -= grid[i - 1]
writeFileSync(out + 'surface.bin', gzipSync(grid, { level: 5 }))

save('lots', {
  buildings,
  trees,
  grounds: b.grounds.map(filterRing).filter(close),
})
for (const [src, to] of [
  ['data/roads-manifest.json', 'roads.manifest.json'],
  ['data/buildings.manifest.json', 'buildings.manifest.json'],
])
  copyFileSync(src, out + to)
mkdirSync('public/licenses', { recursive: true })
for (const name of ['barlow', 'barlow-condensed', 'ibm-plex-mono', 'three'])
  copyFileSync(
    'node_modules/' + (name === 'three' ? '' : '@fontsource/') + name + '/LICENSE',
    'public/licenses/' + name + '.txt',
  )
console.log(points.length, 'samples;', profiles.length, 'OSM edges;', w, h, 'height grid;', pad)
for (const [name, path] of Object.entries(routes))
  console.log(
    name,
    path
      .slice(1)
      .reduce((s, p, i) => s + dist(raw[path[i]], raw[p]), 0)
      .toFixed(1),
    'm',
    path.length,
    'nodes',
  )
// Index the separate data notices and describe exactly how the runtime
// layers are derived. All figures refer to the shipped local selection.
const streetMeta = JSON.parse(readFileSync(out + 'roads.manifest.json', 'utf8'))
const elevationMeta = JSON.parse(readFileSync(out + 'elevation.manifest.json', 'utf8'))
const coords = raw.map((p) => [p.x, p.z])
const range = (axis) => [Math.min(...coords.map((p) => p[axis])), Math.max(...coords.map((p) => p[axis]))]
const manifest = {
  title: 'Open Roads: Bay Area',
  attribution:
    '© OpenStreetMap contributors. Elevation from U.S. Geological Survey, The National Map, 3DEP. ' +
    models.credit,
  models,
  controls: { ...plan.summary, details: 'controls.manifest.json' },
  highways: {
    ...Object.fromEntries(
      ['main', 'ramp'].map((kind) => {
        const roads = profiles.filter((r) => r.freeway === kind)
        const km = roads.reduce((sum, r) => sum + dist(pts[r.chain[0]], pts[r.chain.at(-1)]), 0) / 1000
        return [kind, { sourceEdges: roads.length, centerlineKm: +km.toFixed(3) }]
      }),
    ),
    elevatedWays: new Set(profiles.filter((r) => r.deck).map((r) => r.way)).size,
    crossings: streetMeta.coverage.gradeSeparatedCrossingWayPairs.length,
    note: 'OSM gives direction, carriageways, junctions and signed destinations when present. Travel lanes use nominal 3.6 m widths. Interpolated curves, bridge profiles, barriers, structures, lane paint, signs and traffic are illustrative.',
  },
  parking: {
    ...parking.stats,
    file: 'parking.json',
    geometry:
      'Local meters. Edges are [from, to, OSM way ID, flags] using shared OSM nodes. Bit 0 is an aisle, bit 1 one-way. Surface polygons have outer ring followed by holes. Rows are [first bay x, z, yaw, count] at pitch spacing.',
    method:
      'Ground-level OSM service roads and customer parking with street access. Surface outlines supplemented around aisles and selected retail centers using 2022 USDA NAIP via California Department of Fish and Wildlife. Bay layout, vehicles, lamps and markings are illustrative.',
  },
  directory: {
    file: 'directory.json',
    geometry: 'Local metres. Each entry has x and z. A fitted front stores the facade midpoint, outward rotation in radians and usable width. Indoor tenants use a numbered entrance for driving.',
    method: 'OpenStreetMap venues and shopping areas, with selected updates from Santa Clara County food facilities, mall directories and business listings. Locations and illustrated signs are approximate.',
  },
  osm: {
    source: streetMeta.url,
    acquired: streetMeta.acquired,
    extractBboxWSEN: streetMeta.bbox_wsen,
    license: streetMeta.license,
    licenseUrl: streetMeta.license_url,
    notice: streetMeta.copyright,
    sources: [
      'src/generated/roads.json',
      'src/generated/controls.json',
      'src/generated/stop-evidence.json',
      'src/generated/buildings.json',
      'src/generated/businesses.json',
      'src/generated/parking.json',
      'src/generated/parking-plan.json',
    ],
    derivatives: ['directory.json', 'streets.json', 'parking.json', 'lots.json', 'surface.bin', 'roofs.bin'],
    details: ['roads.manifest.json', 'buildings.manifest.json'],
  },
  usgs: {
    source: elevationMeta.service,
    acquired: elevationMeta.retrieved,
    export: elevationMeta.export,
    bboxWSEN: elevationMeta.cropEdgesWestSouthEastNorth,
    license: elevationMeta.license,
    sourceFile: 'src/generated/elevation.json',
    details: 'elevation.manifest.json',
  },
  projection: {
    crs: 'Local tangent approximation at OSM node 3707882184 on WGS84, no external projection files',
    originLonLat: [lon, lat],
    x: 'east = (lon - originLon) * mx',
    z: 'south = (originLat - lat) * mz',
    mx,
    mz,
    y: 'NAVD88 orthometric metres. No vertical exaggeration.',
    horizontal: 'metres at 1:1 local scale',
  },
  streetSelection: {
    easting: range(0),
    southing: range(1),
    osmNodes: raw.length,
    municipalStreetNames: streetMeta.coverage.inCityEligibleNames,
    municipalSegments: streetMeta.coverage.inCityEligibleSegments,
    municipalCenterlineKm: streetMeta.coverage.inCityCenterlineKm,
    isolatedLanes: streetMeta.coverage.outsideSpawnComponents.flatMap((c) => c.streets),
    osmEdges: graph.length,
    distinctNames: new Set(profiles.filter((p) => !p.unnamed).map((p) => p.name)).size,
    rule: 'Eligible OSM streets within Milpitas plus a 300 m buffer. Bridges over playable streets have independent decks. OSM IDs control connectivity.',
  },
  surface: {
    ...bounds,
    unit: 'metres',
    file: 'surface.bin',
    format:
      'Gzip-compressed little-endian differences modulo 65536 in units of 2 cm. Cumulative sum times 0.02 minus 16 metres. North to south rows, west to east columns',
    columns: w,
    rows: h,
    sourceResolution:
      '1 m USGS tiles exported to an approximately 7 m grid. The 2 m game mesh interpolates those samples.',
    conditioning:
      'Bilinear DEM, samples every 5.5 m or closer, seven along-graph smoothing steps (28 for freeways) and short spike relaxation. Ramps interpolate through mapped nodes with bounded cubic bends. Weighted road profiles meet at shared IDs. Eight-metre eased shoulder blend.',
  },
  approximations: [
    'Horizontal distances use a constant local scale. Bridge deck profiles, road widths, curb paint, intersection markings, traffic control hardware and timing are approximate. Tree locations use sampled lidar crowns with additional procedural plantings. Trunks, widths and species are approximate.',
    'At the map edge a fictional 17 m radius paved turnaround widens the last point of real Calaveras Road. Further travel beyond the buffered city limits is omitted.',
    'Buildings follow mapped outlines. Roof geometry and colors use survey data where possible. Frontage, windows, finishes and public landmark models are interpretations. Models too close to estimated road edges are compressed toward their rear walls or occasionally omitted. The atlas retains all original footprints.',
    'USGS 3DEP supplies the physical terrain and east backdrop (foothills.manifest.json). The sun, non-eastern ridges and lighting are artistic choices.',
    'Bundled game assets only. No external imagery, addresses or remote map requests.',
  ],
}
writeFileSync(out + 'manifest.json', JSON.stringify(manifest, null, 2) + '\n')
