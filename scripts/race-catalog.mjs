// Run from game/ with Node 24+. No requests, player saves or injected times.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { localCourse, raceCatalog } from '../src/race/catalog.ts'
import { CourseRun, crossing } from '../src/race/course.ts'
import { importGhost, exportGhost } from '../src/race/records.ts'
import { loadRaceMap } from './race-map.mjs'
import { drive } from './race-drive.mjs'

const map = loadRaceMap()
const dir = 'src/race/courses/'
const files = Object.fromEntries(readdirSync(dir).filter(f => f.endsWith('.json')).sort()
  .map(f => [f, readFileSync(dir + f, 'utf8')]))
const entries = raceCatalog(map, files)
assert.equal(entries.length, Object.keys(files).length + 1, 'Some courses failed to load')
const climb = entries[0].course
assert.equal(climb.id, 'calaveras-climb')
assert.equal(raceCatalog(map, {}).length, 1)
const example = Object.values(files)[0]
if (example) {
  const def = JSON.parse(example)
  const warnings = []
  const warn = console.warn
  console.warn = (...args) => warnings.push(args)
  try {
    const recovered = raceCatalog(map, { 'empty.json': '{', 'invalid.json': example, ...files })
    assert.equal(recovered.length, entries.length)
    assert.equal(warnings.length, 2)
  } finally { console.warn = warn }
  for (const patch of [
    { id: climb.id }, { id: 'white space' }, { version: 0 }, { length: 1e6 }, { offset: -5 },
    { halfWidth: 0 }, { checkpoints: [20, 10] }, { checkpoints: [def.length] }, { checkpoints: [] },
    { path: [] }, { path: [[-42, 1, 2]] }, { path: [...def.path, def.path[0]] },
    { path: [def.path[0], ...def.path.slice(2)] },
  ]) assert.throws(() => localCourse(map, { ...def, ...patch }))
  const oneway = map.data.profiles.find(r => !r.parking && r.dir)
  const node = i => map.data.points[oneway.chain.at(i)][3]
  assert.throws(() => localCourse(map, { ...def, path: [[oneway.way, node(-1), node(0)]] }), /link/)
  console.log('PASS missing, damaged, mismatched, repeated, disconnected and reversed one-way entries')
}

const evidence = []
const gate = ({ x, z, y, yaw, s, halfWidth, road }) => ({ x, z, y, yaw, s, halfWidth, way: road.way })
for (const { course: c } of entries) {
  const { id, name, version, start, gates, length, rise, points } = c
  const first = gates[0]
  const step = (run, p) => run.step(p, p.road)
  assert.equal(map.driveHit(start.x, start.z, start.road).seg.road, start.road)
  assert.equal(c.contains(start.x, start.z, start.y - 5), false)
  assert.match(new CourseRun(c).step(start, { ...start.road, deck: !start.road.deck }).invalid, /road/)
  assert.match(step(new CourseRun(c), c.at(10)).invalid, /jump/)
  assert.match(step(new CourseRun(c), c.at(-0.7)).invalid, /Wrong way/)
  assert.equal(crossing(first, c.at(first.s + 0.3), c.at(first.s - 0.3)), undefined)
  const wrong = new CourseRun(c)
  const missed = new CourseRun({ ...c, gates: [{ ...first, halfWidth: 0, x: first.x + 20 }, ...gates.slice(1)] })
  for (let s = 0.5; s < first.s; s += 0.5) assert(!step(wrong, c.at(s)).invalid)
  assert.match(step(wrong, { ...first, yaw: first.yaw + Math.PI }).invalid, /Wrong way/)
  let invalid
  for (let s = 0.5; s < first.s + 3 && !invalid; s += 0.5) invalid = step(missed, c.at(s)).invalid
  assert.match(invalid, /Missed checkpoint/)
  assert.equal(missed.passed, 0)
  const report = { id, name, version, length, rise, start: gate(start), gates: gates.map(gate), points, drives: [] }
  for (const handling of ['arcade', 'sim']) {
    const inputTicks = c.id === 'sierra-vista-loop' && handling === 'sim' ? 6 : 12
    const { run, controls } = drive(map, c, handling, inputTicks)
    const file = exportGhost(run)
    const { score } = run
    assert.equal(score.splitsMs.length, gates.length)
    assert.deepEqual((await importGhost(file, score, c)).track, run.track)
    for (const patch of [{ segmentId: 'other' }, { courseVersion: version + 1 },
      { handling: handling === 'sim' ? 'arcade' : 'sim' }])
      await assert.rejects(importGhost(file, { ...score, ...patch }, c), /same course/)
    console.log('PASS', id, handling, score.carId, score.splitsMs, file.size, 'ghost bytes')
    report.drives.push({ handling, carId: score.carId, inputTicks, splitsMs: score.splitsMs, controls })
  }
  evidence.push(report)
}
if (process.argv[2]) writeFileSync(process.argv[2], JSON.stringify(evidence) + '\n')
