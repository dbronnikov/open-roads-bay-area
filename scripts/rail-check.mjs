// Offline audit against the source inventory, actual road mesh and rail profiles.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { Terrain, segDist } from '../src/map.ts'

const read = (path) => JSON.parse(readFileSync(path, 'utf8'))
const meta = read('data/rail-manifest.json')
const roads = read('public/data/streets.json')
const source = read('public/data/roads.manifest.json')
const { lines, stations, crossings } = read(meta.output)
const raw = gunzipSync(readFileSync('public/data/surface.bin'))
const grid = new Uint16Array(raw.buffer, raw.byteOffset, raw.byteLength / 2)
for (let i = 1; i < grid.length; i++) grid[i] += grid[i - 1]
const map = new Terrain(roads, grid)
assert.equal(meta.outputSha256, createHash('sha256').update(readFileSync(meta.output)).digest('hex'))
assert.equal(source.sha256, meta.xmlSha256)
if (source.pbfSha256) assert.equal(source.pbfSha256, meta.pbfSha256)
const ids = lines.flatMap((l) => l.ways).sort((a, b) => a - b)
assert.deepEqual(ids, meta.sourceWayIds)
assert.equal(new Set(ids).size, ids.length, 'Duplicated OSM rail way')

const limits = { bart: 0.04, vta: 0.055, freight: 0.023 }
const grades = { bart: 0, vta: 0, freight: 0 }
const shared = new Map()
let samples = 0,
  joins = 0
const key = (kind, [x, , z]) => kind + '/' + x + '/' + z
for (const { points, kind, role, gauge, spans } of lines) {
  assert(points.length > 1)
  assert.equal(gauge, kind === 'bart' ? 1.676 : 1.435)
  let last = 0
  for (const { start, end, type } of spans) {
    assert(start >= last && end > start && end < points.length)
    assert(['cut', 'tunnel', 'bridge'].includes(type))
    last = end
  }
  for (const [i, p] of points.entries()) {
    const [x, y, z] = p
    const { bounds } = roads
    assert(
      p.every(Number.isFinite) &&
        x >= bounds.x &&
        z >= bounds.z &&
        x <= bounds.x + bounds.size * bounds.nx &&
        z <= bounds.z + bounds.size * bounds.nz,
    )
    const k = key(kind, p)
    if (shared.has(k)) {
      assert.equal(shared.get(k), y, 'Turnout height mismatch')
      joins++
    }
    shared.set(k, y)
    samples++
    if (i === 0) continue
    const [a, b, c] = points[i - 1]
    const dist = Math.hypot(x - a, z - c)
    assert(dist > 0 && dist <= 6)
    const grade = Math.abs(y - b) / dist
    grades[kind] = Math.max(grades[kind], grade)
    assert(grade <= limits[kind], kind + ' excessive grade at ' + p)
    if (role === 'main' && kind === 'bart') assert(z > c, 'BART track reversed')
  }
}
for (const [kind, c] of Object.entries(meta.counts)) {
  const group = lines.filter((l) => l.kind === kind)
  assert.equal(group.flatMap((l) => l.ways).length, c.ways)
  for (const [role, n] of Object.entries(c.roles)) assert.equal(group.filter((l) => l.role === role).length, n)
  const km =
    group
      .flatMap((l) =>
        l.points.slice(1).map(([x, , z], i) => Math.hypot(x - l.points[i][0], z - l.points[i][2])),
      )
      .reduce((a, b) => a + b, 0) / 1000
  assert(Math.abs(c.km - km) < 0.00051)
}
assert.deepEqual(
  lines.slice(0, 5).map((l) => l.kind),
  ['bart', 'bart', 'vta', 'vta', 'freight'],
)
for (const kind of ['bart', 'vta']) {
  const pair = lines.filter((l) => l.kind === kind && l.role === 'main')
  assert.equal(pair.length, 2)
  const tracks = pair.map((l) => new Set(l.points.map((p) => key(kind, p))))
  for (const aux of lines.filter((l) => l.kind === kind && l.role !== 'main')) {
    const ends = [aux.points[0], aux.points.at(-1)].map((p) =>
      tracks.findIndex((track) => track.has(key(kind, p))),
    )
    assert(!ends.includes(-1), 'Detached track switch in ' + aux.ways)
    assert.equal(ends[0] !== ends[1], aux.role === 'crossover')
  }
}

function nearest(line, x, z) {
  let dist = Infinity,
    y = NaN
  for (let i = 1; i < line.points.length; i++) {
    const [a, b, c] = line.points[i - 1],
      [u, v, w] = line.points[i]
    const dx = u - a,
      dz = w - c
    const t = Math.max(0, Math.min(1, ((x - a) * dx + (z - c) * dz) / (dx * dx + dz * dz)))
    const d = Math.hypot(x - a - dx * t, z - c - dz * t)
    if (d < dist) {
      dist = d
      y = b + t * (v - b)
    }
  }
  return { dist, y }
}
// Validate both platform faces independently along their whole length. All
// alignments run south or east in storage, regardless of train direction.
assert.equal(stations.length, 5)
for (const s of stations) {
  const bart = s.kind === 'bart'
  assert(s.osmNode && s.osmName && s.platforms.length === (bart ? 2 : 1))
  assert(bart ? Math.abs(s.length - 213.36) < 1 : s.length > 80)
  const pair = lines.filter((l) => l.kind === s.kind && l.role === 'main')
  const dx = Math.sin(s.yaw),
    dz = -Math.cos(s.yaw)
  for (let i = 0; i < 2; i++) {
    const offset = (bart ? 2.87 : s.width / 2 + 1.45) * (i === 0 ? 1 : -1)
    for (let j = -10; j <= 10; j++) {
      const d = (s.length * j) / 20
      const { dist, y } = nearest(pair[i], s.x + dx * d - dz * offset, s.z + dz * d + dx * offset)
      assert(
        dist < 0.035 && Math.abs(y - s.y) < 0.065,
        'Platform misalignment at ' + s.name + ' ' + i + '/' + j + ' ' + dist + ', ' + y,
      )
    }
  }
}

const checked = { level: 0, under: 0, over: 0 }
// Independently intersect each rail segment with nearby street centerlines.
// A sign change alone would miss the shared vertices at many level crossings.
const seen = new Set()
for (const [i, line] of lines.entries()) {
  const candidates = crossings.filter((c) => c.line === i)
  for (let j = 1; j < line.points.length; j++) {
    const [x, , z] = line.points[j - 1]
    const dx = line.points[j][0] - x,
      dz = line.points[j][2] - z
    for (const road of map.near(x, z)) {
      const det = dx * road.dz - dz * road.dx
      if (Math.abs(det) < 1e-9) continue
      const a = road.a[0] - x,
        b = road.a[1] - z
      const t = (a * road.dz - b * road.dx) / det
      const u = (a * dz - b * dx) / det
      if (t < 0 || t > 1 || u < 0 || u > 1) continue
      const hit = candidates.find(
        (c) => c.way === road.road.way && Math.hypot(c.x - x - dx * t, c.z - z - dz * t) < 0.02,
      )
      assert(hit, 'Unlisted rail crossing at ' + road.road.way + ' on track ' + i)
      seen.add(hit)
    }
  }
}
assert.equal(seen.size, crossings.length, 'Crossing without a matching intersection')
let minimum = Infinity
for (const c of crossings) {
  const { dist, y } = nearest(lines[c.line], c.x, c.z)
  assert(dist < 0.01 && Math.abs(y - c.y) < 0.005)
  const segment = map.near(c.x, c.z).find((s) => s.road.way === c.way && segDist(s, c.x, c.z) < 0.02)
  assert(segment, 'No road at ' + JSON.stringify(c))
  const roadY = map.roadHeight(c.x, c.z, segment.road)
  assert(Math.abs(c.roadY - roadY) < 0.035, 'Stale road height at ' + c.way)
  const dy = y - roadY
  if (c.type === 'level') {
    assert.notEqual(lines[c.line].kind, 'bart')
    assert(Math.abs(dy - 0.04) < 0.01, 'Bad at-grade crossing on ' + c.way)
  } else {
    const clearance = c.type === 'over' ? dy : -dy
    assert(clearance > 5.8, 'Insufficient clearance on ' + c.way)
    minimum = Math.min(minimum, clearance)
  }
  checked[c.type]++
}
assert.deepEqual(checked, meta.crossings)
for (const i of [0, 1]) {
  const names = new Set(
    crossings
      .filter((c) => c.line === i && c.type === 'under')
      .map((c) => roads.profiles.find((r) => r.way === c.way).name),
  )
  for (const name of [
    'Dixon Landing Road',
    'North Abel Street',
    'East Calaveras Boulevard',
    'Montague Expressway',
    'South Milpitas Boulevard',
    'East Capitol Avenue',
  ])
    assert(names.has(name), 'Missing BART underpass at ' + name)
}
console.log(
  'Rail checks passed.',
  ids.length,
  'OSM ways,',
  samples,
  'samples,',
  joins,
  'shared vertices.',
  checked,
  'Minimum separated rail/road height difference',
  minimum.toFixed(2),
  'm. Peak grades',
  grades,
)
