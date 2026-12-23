// Exercise the rendered layer independently of the legacy gameplay planner audit.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { prepareCalaveras } from '../src/calaveras.ts'
import { Terrain } from '../src/map.ts'
import { assets, meters, survey, eligible, eligibleHead } from '../src/survey.ts'
import { paintControl, signalState, signalHeads } from '../src/controls.ts'
import { roadPanel } from '../src/roadPanels.ts'
import { drawControl } from '../src/controlModels.ts'
const read = (p) => JSON.parse(readFileSync('public/data/' + p + '.json'))
const streets = read('streets')
const audit = read('sign-survey')
const ramp = read('ramp-survey')
const surface = gunzipSync(readFileSync('public/data/surface.bin'))
const grid = new Uint16Array(surface.buffer, surface.byteOffset, surface.byteLength / 2)
for (let i = 1; i < grid.length; i++) grid[i] += grid[i - 1]
prepareCalaveras(streets)
const map = new Terrain(streets, grid, read('parking'))
const rules = JSON.stringify(streets.controls)
const bins = survey(map)
assert.equal(survey(map), bins)
assert.equal(JSON.stringify(streets.controls), rules)
const rows = [...bins.values()]
const faces = rows.flatMap((b) => b.faces)
const heads = rows.flatMap((b) => b.heads)
const paint = [...map.controlTiles.values()].flat()
const ordinary = heads.filter((c) => !c.meter)
const controlled = heads.filter((c) => c.meter)
const unique = (items, label) => assert.equal(new Set(items).size, items.length, label)
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
const count = (arr, fn) => arr.filter(fn).length
const by = (arr, fn) =>
  Object.fromEntries(Object.entries(Object.groupBy(arr, fn)).map(([id, items]) => [id, items.length]))
const radians = Math.PI / 180
// Both mesh factories must reject unsupported records before touching the batch.
const fail = new Proxy(
  {},
  {
    get() {
      throw Error('A rejected record reached a drawing operation')
    },
  },
)
for (const fake of [
  { ...faces[0], source: 'estimated' },
  { ...faces[0] },
  { ...faces[0], id: 9999999, legend: 'SPEED LIMIT 99' },
  ...streets.controls.filter((c) => c.source === 'estimated'),
]) {
  assert(!eligible(fake))
  roadPanel(fail, fake, 0)
}
for (const fake of [{ ...heads[0] }, ...streets.controls]) {
  assert(!eligibleHead(fake))
  drawControl(fail, fake, 0)
}
const paintCalls = []
const mock = new Proxy(
  {},
  {
    get:
      (_, field) =>
      (...args) =>
        paintCalls.push([field, ...args]),
  },
)
paintControl(mock, { kind: 'stop', bar: [0, 0, 4], heading: 0, lanes: 1, source: 'estimated', allWay: true })
assert(!paintCalls.some(([f]) => f === 'fillText' || f === 'fillRect'))
paintControl(mock, { kind: 'stop', bar: [0, 0, 4], heading: 0, lanes: 1, walk: [4, 0], source: 'estimated' })
assert(paintCalls.some(([f]) => f === 'fillRect'))
assert(!paintCalls.some(([f]) => f === 'fillText'))
assert.equal(faces.length, audit.signs.length)
assert.equal(faces.length, assets.faces.length)
assert.equal(faces.length, 918)
assert.equal(ordinary.length, 106)
assert.equal(new Set(ordinary.map(c => c.group)).size, 41)
assert.equal(meters.length, 21)
assert.equal(meters.filter(m => m.enabled).length,20)
assert.equal(meters.find(m => m.key === -876)?.enabled,false)
assert.equal(controlled.length,31)
assert.equal(controlled.reduce((n,c)=>n+signalHeads(c),0),40)
assert.equal(streets.controls.filter(c=>c.kind==='stop').length,1347)
assert.equal(streets.controls.filter(c=>c.source==='estimated' && c.kind==='stop').length,908)
assert.deepEqual(by(faces, f=>f.source),{city:908, osm:3, kartaview:7})
assert.deepEqual(by(faces, f=>f.code),audit.byCode)
assert.equal(audit.byCode['R1-1'],217)
assert.equal(audit.byCode['D3-1'],78)
assert.equal(audit.byCode['R2-1'],239)
assert.equal(audit.byCode['R1-2'],53)
assert.equal(assets.lights.length, audit.lightCount)
assert(Object.isFrozen(assets) && Object.isFrozen(meters))
assert(faces.every(f => Object.isFrozen(f) && Object.isFrozen(f.size)))
unique(
  faces.map((f) => f.id),
  'sign point',
)
unique(
  ordinary.map((c) => c.asset),
  'ordinary pole',
)
unique(
  ordinary.map((c) => [c.node, c.from].join('/')),
  'ordinary approach',
)
unique(
  controlled.map((c) => [c.asset, c.from].join('/')),
  'meter support',
)
unique(
  meters.map((m) => m.key),
  'meter ID',
)
unique(
  meters.map((m) => m.route + '/' + m.postmile),
  'meter postmile',
)
assert.deepEqual(meters, ramp.sites)
assert.equal(ordinary.length, assets.ordinary.length)
const evidence = new Map(audit.signs.map((s) => [s.id, s]))
for (const [i, f] of faces.entries()) {
  const row = evidence.get(f.id)
  assert(
    eligible(f) &&
      row &&
      row.source === f.source &&
      row.code === f.code &&
      row.legend === f.legend &&
      row.face === f.face &&
      row.side &&
      row.basis &&
      row.dimensionStatus,
  )
  assert.deepEqual(f.size, row.sizeIn)
  assert.equal(distance(row, f), 0)
  assert(
    distance(f, {
      x: (row.lon - streets.origin[0]) * streets.mx,
      z: (streets.origin[1] - row.lat) * streets.mz,
    }) < 0.01,
    'Shifted surveyed position on ' + f.id,
  )
  if (f.code === 'R2-1') assert(/^SPEED LIMIT [1-9]\d?$/.test(f.legend))
  assert(!row.fitMetres)
  if (f.shared) {
    const parent = evidence.get(f.shared)
    assert(parent && distance(f, parent) < 0.01)
    if (parent.code === 'D3-1') assert(Math.abs(Math.cos((f.face-parent.face)*radians)) < .51)
  }
  if (f.code === 'D3-1') {
    assert(f.dual && row.cityFacing.includes('/'))
    assert.match(row.directionBasis, /named street/)
  }
  if (f.source === 'city') assert(!ordinary.some(c => distance(c,f)<1.1))
  if (f.id === 3536) assert.equal(f.extra, '')
  for (let j = 0; j < i; j++) {
    const b = faces[j]
    if (distance(b, f) < 0.1) assert.equal(b.shared ?? b.id, f.shared ?? f.id, 'overlapping supports')
    if (
      b.code === f.code &&
      b.legend.toUpperCase() === f.legend.toUpperCase() &&
      Math.cos((f.face - b.face) * radians) > 0.6
    )
      assert(distance(b, f) >= 5, 'duplicate ' + f.id + ' and ' + b.id)
  }
}
for (const id of [
  80, 803, 837, 1017, 1320, 1327, 1641, 1673, 2045, 2302, 2304, 2567, 2573,
  2707, 2710, 2722, 2730, 2797, 2855, 2896, 2946, 2965, 2974, 3060, 3161, 3187, 3328, 3329,
  3616, 3668, 3714, 3715, 3717, 3718, 3766, 4024, 4025,
  3457, 3458, 3874, 1184, 1256, 2150, 3140, 3142, 3204, 3216, 8169626011, 14085551978, 14085551980,
])
  assert(!evidence.has(id))
assert.equal(evidence.get(3875).code, 'W1-2R')
assert.equal(evidence.get(3875).plaqueId, 3874)
assert(!evidence.has(2899))
for (const id of [3367, 3371, 2820, 2928, 2929, 2947, 2948, 2967]) {
  const s = evidence.get(id)
  assert(s && s.side === 'right' && s.directionBasis.includes('panel normal'), String(id))
}
assert.equal(evidence.get(3367).face < 100, true)
assert.equal(evidence.get(3371).face > 230, true)
assert(!faces.some((f) => f.legend === 'SPEED LIMIT 50'))
assert.equal(evidence.get(-7993).legend, '1 CAR PER GREEN / EACH LANE')
assert.deepEqual(
  ramp.panels,
  audit.signs.filter((s) => s.source === 'kartaview'),
)
assert(!paint.some((c) => c.group === 3982999679))
assert.equal(paint.filter((c) => c.meter).length, meters.filter((s) => s.bar).length)
assert.equal(
  ordinary.filter((c) => c.group === 3982999679 || meters.some((m) => m.replaces === c.group)).length,
  0,
)
assert.equal(ordinary.filter((c) => c.asset === 6652).length, 1)
for (const c of heads) assert(eligibleHead(c) && c.asset && c.kind === 'signal')
for (const c of ordinary) {
  for (let q = 0; q < 27 * (c.phases ?? 2) * 10; q++) {
    const seconds = q / 10 + 0.002
    const t =
      ((seconds + ((Math.imul(c.group, 2654435761) >>> 0) % 540) / 10) % (27 * (c.phases ?? 2))) -
      27 * c.phase
    assert.equal(signalState(c, seconds), t < 0 || t >= 25 ? 'red' : t < 21.5 ? 'green' : 'yellow')
  }
}
const release = []
for (const m of meters) {
  const supports = controlled.filter((c) => c.asset === m.key)
  assert.equal(supports.length, Number(!!m.left) + Number(!!m.right))
  assert(supports.length > 0)
  assert.equal(supports.filter((c) => c.bar).length, Number(!!m.bar))
  const c = supports[0],
    lanes = Array.from({ length: m.lanes }, (_, lane) => lane)
  if (m.bar) assert.deepEqual(supports.find((s) => s.bar).bar, m.bar)
  const pulses = lanes.map(() => 0)
  for (let tick = 0; tick < 1200; tick++) {
    const states = lanes.map((i) => signalState(c, (tick + 0.5) * 0.01, i))
    assert(!states.includes('yellow'))
    assert(count(states, (s) => s === 'green') <= 1)
    for (const i of lanes) if (states[i] === 'green') pulses[i]++
  }
  const unpictured = []
  for (const i of lanes) {
    const off = !m.enabled || (m.key === -906 && i === 2)
    assert.equal(pulses[i], off ? 0 : 250)
    if ((m.mount === 'post' && !supports.some((s) => s.meterLane === i)) || (m.key === -906 && i === 2))
      unpictured.push(i)
  }
  release.push({
    site: m.key,
    entry: m.entry,
    route: m.route,
    lanes: m.lanes,
    heads: supports.reduce((n, c) => n + signalHeads(c), 0),
    unpictured,
    enabled: m.enabled,
    secondsGreenPerSix: pulses.map((n) => n / 200),
  })
}
const report = {
  signRecords: faces.length,
  bySource: by(faces, (f) => f.source),
  byCode: by(faces, (f) => f.code),
  speedBySource: by(
    faces.filter((f) => f.code === 'R2-1'),
    (f) => f.source,
  ),
  speedByValue: by(
    faces.filter((f) => f.code === 'R2-1'),
    (f) => f.legend,
  ),
  school: count(faces, (f) => f.extra === 'SCHOOL'),
  moved: count(audit.signs, (s) => s.fitMetres > 0),
  shared: count(faces, (f) => f.shared),
  ordinaryPoles: ordinary.length,
  ordinarySites: new Set(ordinary.map((o) => o.group)).size,
  meterSites: meters.length,
  meterSupports: controlled.length,
  meterHeads: release.reduce((n, r) => n + r.heads, 0),
  meterBars: count(paint, (c) => c.meter),
  retainedStopRules: count(streets.controls, (c) => c.kind === 'stop'),
  estimatedStopRules: count(streets.controls, (c) => c.kind === 'stop' && c.source === 'estimated'),
  unmatchedControlDraws: 0,
  duplicatePanels: 0,
  duplicateHardware: 0,
  release,
}
writeFileSync('data/verified-signs-check.json', JSON.stringify(report, null, 2) + '\n')
console.log('Survey audit passed', { ...report, release: undefined })
