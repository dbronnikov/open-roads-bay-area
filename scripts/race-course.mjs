// Offline regression suite. The first group checks pure gate geometry. The
// second group drives the actual game Car with held digital inputs. Neither
// group opens a score database or injects times into the player build.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { CourseRun, crossing, gateDistance, makeCourse } from '../src/race/course.ts'
import { vehicles } from '../src/vehicles.ts'
import { loadRaceMap, simulateRun } from './race-map.mjs'

const map = loadRaceMap()
const course = makeCourse(map)
const { at, gates, start, length, rise } = course
const finish = gates.at(-1)
const digest = createHash('sha256')
  .update(
    JSON.stringify([
      course.halfWidth,
      gates.map((g) => g.s),
      course.points.map((p) => p.map((n) => Math.round(n * 1000))),
    ]),
  )
  .digest('hex')
assert.equal(
  digest,
  '8c475457345b585ce67936ea8275414679a47a28d8427d2b328fb93826bf28e4',
  'Review geometry, height and timing changes and bump the course version',
)
assert.equal(course.version, 1)
assert.equal(length, 1450)
assert.ok(rise > 72 && rise < 73)
const round = (n) => Number(n.toFixed(4))
const report = {
  id: course.id,
  version: course.version,
  digest,
  length,
  rise: round(rise),
  centrelineVertices: course.points.length,
  gradePercent: round((100 * rise) / length),
  gates: [start, ...gates].map(({ s, y, road }) => ({ metres: s, elevation: round(y), way: road.way })),
  checks: [],
  drives: [],
}

const lateral = (p, d) => ({ ...p, x: p.x + Math.cos(p.yaw) * d, z: p.z + Math.sin(p.yaw) * d })
let min = Infinity,
  max = -Infinity,
  roadChecks = 0
for (let s = -16; s <= length + 45; s++) {
  const p = at(s)
  for (const d of [-4.69, -2.35, 0, 2.35, 4.69]) {
    const { x, z } = lateral(p, d)
    const { seg } = map.driveHit(x, z, p.road)
    assert.equal(seg.road.name, 'Calaveras Road')
    assert.ok(!seg.road.deck && !seg.road.parking)
    roadChecks++
  }
  if (s < 0 || s > length) continue
  if (s < length) assert.ok(at(s + 1).y > p.y, 'Surface must climb in every 1 m interval')
  const grade = (100 * (at(s + 5).y - at(s - 5).y)) / 10
  min = Math.min(min, grade)
  max = Math.max(max, grade)
  assert.ok(course.contains(p.x, p.z, p.y))
  assert.equal(course.contains(p.x, p.z, p.y - 5), false)
  assert.ok(Math.abs(course.project(p.x, p.z).s - s) < 0.001)
}
report.surface = {
  roadChecks,
  stagingMetres: 16,
  runoutMetres: 45,
  min10mGradePercent: round(min),
  max10mGradePercent: round(max),
}

for (const gate of gates) {
  const forward = (t) => ({ ...gate, x: gate.x + t * Math.sin(gate.yaw), z: gate.z - t * Math.cos(gate.yaw) })
  const a = forward(-0.17),
    b = forward(0.47)
  assert.ok(Math.abs(crossing(gate, a, b) - 0.17 / 0.64) < 1e-9)
  assert.equal(crossing(gate, b, a), undefined)
  assert.equal(crossing(gate, lateral(a, 6), lateral(b, 6)), undefined)
  assert.equal(crossing(gate, a, gate), 1)
  assert.equal(crossing(gate, gate, b), undefined)
}
report.checks.push('Sub-tick crossing, reversed, wide and exactly on plane')
const step = (run, p) => run.step(p, p.road)
function along(end) {
  const run = new CourseRun(course)
  for (let s = 0.5; s <= end; s += 0.5) assert.equal(step(run, at(s)).invalid, undefined)
  return run
}
assert.match(step(new CourseRun(course), at(50)).invalid, /jump/)
assert.match(step(new CourseRun(course), at(-0.6)).invalid, /Wrong way/)
const back = along(10)
for (let s = 9.5; s >= 7.5; s -= 0.5) assert.equal(step(back, at(s)).invalid, undefined)
assert.match(step(back, at(6.5)).invalid, /Wrong way/)
const exit = along(10)
for (let d = 0.5; d <= 5.5; d += 0.5) assert.equal(step(exit, lateral(at(10), d)).invalid, undefined)
assert.match(step(exit, lateral(at(10), 6)).invalid, /course/)
const lower = { ...start.road, deck: true }
assert.match(new CourseRun(course).step(start, lower).invalid, /road/)
const parking = lateral(at(824), 5.6)
const access = map.driveHit(parking.x, parking.z, parking.road).seg.road
assert.ok(access.parking)
assert.equal(course.contains(parking.x, parking.z), false)
assert.match(along(824).step(at(824), access).invalid, /road/)
report.checks.push('Teleport, backing up, corridor, alternate level and parking access rejected')

const first = gates[0].s
const wrong = along(first - 0.5)
assert.match(step(wrong, { ...at(first), yaw: at(first).yaw + Math.PI }).invalid, /Wrong way/)
const reverse = along(first + 0.5)
assert.match(step(reverse, at(first - 0.1)).invalid, /Wrong way/)
const missed = new CourseRun({ ...course, gates: [lateral(gates[0], 10), ...gates.slice(1)] })
let reason = ''
for (let s = 0.5; s <= first + 3; s += 0.5) {
  reason = step(missed, at(s)).invalid
  if (reason) break
}
assert.match(reason, /Missed checkpoint/)
assert.equal(missed.passed, 0)
report.checks.push('Backwards facing gate, reversing across gate and omitted checkpoint rejected')

// Deliberately synthetic high-speed sweep of the route at 86.4 m/s.
// Batch as few as two render frames per second but check every physics tick.
for (const ticksPerFrame of [1, 6, 15, 60]) {
  const run = new CourseRun(course)
  const crossings = []
  let ticks = 0
  while (ticks < 2500 && run.passed < gates.length) {
    for (let i = 0; i < ticksPerFrame && run.passed < gates.length; i++) {
      const { invalid, fraction } = step(run, at(++ticks * 0.72))
      assert.equal(invalid, undefined)
      if (fraction !== undefined) crossings.push((ticks - 1 + fraction) * 0.72)
    }
  }
  // A tick straddling a bend interpolates a chord rather than the arc.
  assert.equal(crossings.length, gates.length)
  crossings.forEach((s, i) => assert.ok(Math.abs(s - gates[i].s) < 0.001))
}
report.checks.push('86.4 m/s geometry sweep at 120, 20, 8 and 2 render frames per second')

for (const spec of vehicles) {
  for (const handling of ['arcade', 'sim']) {
    for (const inputTicks of [1, 6, 12, 15]) {
      const { splits, samples, maxOffset } = simulateRun(map, course, spec, handling, inputTicks)
      assert.equal(splits.length, gates.length)
      assert.ok(splits.every((t, i) => t > (splits[i - 1] ?? 0)))
      assert.ok(splits.at(-1) > 45000 && splits.at(-1) < 90000)
      assert.ok(maxOffset < 1.5)
      assert.equal(samples[0].ms, 0)
      assert.ok(Math.abs(gateDistance(finish, samples.at(-1))) < 1e-8)
      report.drives.push({
        car: spec.id,
        handling,
        inputTicks,
        splitsMs: splits.map(Math.round),
        maxOffset: round(maxOffset),
      })
    }
  }
}
const totals = report.drives.map((d) => d.splitsMs.at(-1))
report.summary = {
  count: totals.length,
  minMs: Math.min(...totals),
  maxMs: Math.max(...totals),
  maxOffset: Math.max(...report.drives.map((d) => d.maxOffset)),
}
console.log(JSON.stringify(report, null, 2))
