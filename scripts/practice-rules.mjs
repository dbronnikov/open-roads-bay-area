// Exercise Trial against the real Calaveras geometry without opening storage.
import assert from 'node:assert/strict'
import { Car, dt } from '../src/drive.ts'
import { makeCourse } from '../src/race/course.ts'
import { MAX_RUN_MS, Recorder } from '../src/race/records.ts'
import { Trial } from '../src/race/trial.ts'
import { loadRaceMap } from './race-map.mjs'
import { practiceInput } from './practice-input.mjs'

const map = loadRaceMap()
const course = makeCourse(map)
const { at, gates, length } = course
const pose = p => ({ ...p, tilt: 0, bank: 0 })
const other = { ...course.start.road, deck: true }
const lateral = (g, d) => ({ ...g, x: g.x + d * Math.cos(g.yaw), z: g.z + d * Math.sin(g.yaw) })

function start(c = course) {
  const car = new Car()
  car.reset(c.start)
  const trial = new Trial(c, car, pose(c.start))
  for (let i = 0; i < 3 / dt; i++) assert.equal(trial.before(car), 'hold')
  function tick(p, road = p.road) {
    assert.equal(trial.before(car), 'drive')
    car.reset(p)
    const event = trial.after(c, pose(p), road)
    assert.ok(!event.result, 'Practice produced a ranked result')
    return event
  }
  function along(from, to, road) {
    for (let s = from; s <= to; s += 0.5) assert.deepEqual(tick(at(s), road), {}, 'unexpected event at ' + s)
  }
  function finish(reason) {
    // Cross two thirds into the tick, clear of a half-millisecond rounding tie.
    const elapsedMs = Math.round(trial.elapsed + dt * 1000 * 2 / 3)
    const event = tick(at(length + 0.25))
    assert.deepEqual(event, { practiceFinish: { reason, elapsedMs } })
    assert.equal(trial.practiceReason, reason)
  }
  return { trial, car, tick, along, finish }
}

// Even the in-memory ranked recorder must stop on disqualification.
const originalStep = Recorder.prototype.step
let recorded = 0
Recorder.prototype.step = function (...args) {
  recorded++
  originalStep.apply(this, args)
}
const replay = practiceInput(map, course)
const practice = start()
let road = course.start.road
for (const [i, sample] of replay.samples.entries()) {
  if (!i) continue
  road = map.driveHit(sample.x, sample.z, road).seg.road
  const event = practice.tick(sample, road)
  if (sample.ms >= replay.invalidMs) {
    assert.equal(practice.trial.practiceReason, replay.invalid)
    assert.equal(recorded, Math.round(replay.invalidMs / 1000 / dt) - 1)
    assert.deepEqual(practice.trial.splits, [])
  }
  if (i === replay.samples.length - 1) {
    assert.deepEqual(event, { practiceFinish: { reason: replay.invalid, elapsedMs: Math.round(replay.splits.at(-1)) } })
  } else {
    assert.deepEqual(event, {})
    assert.equal(practice.trial.elapsed, sample.ms)
    assert.equal(practice.trial.route.passed, replay.splits.filter(ms => ms <= sample.ms).length)
  }
}
Recorder.prototype.step = originalStep
console.log('PASS physical departure, rejoin and three gates', {
  invalidMs: Math.round(replay.invalidMs), pavementMs: Math.round(replay.rejoinMs),
  peakOffset: replay.maxOffset.toFixed(3), splits: replay.splits.map(Math.round),
})

const missed = start({ ...course, gates: [lateral(gates[0], 10), ...gates.slice(1)] })
missed.along(0.5, 398)
assert.equal(missed.trial.practiceReason, 'Missed checkpoint')
assert.equal(missed.trial.route.passed, 1)
missed.along(398.5, 760.5)
assert.equal(missed.trial.route.passed, 2)
missed.along(761, 1449.5)
assert.equal(missed.trial.route.passed, 3)
assert.deepEqual(missed.trial.splits, [])
missed.finish('Missed checkpoint')
console.log('PASS missed checkpoint, remaining gates, exact sub-tick practice finish without splits')

const cut = start()
cut.along(0.5, 380)
cut.along(380.5, 1449, other)
assert.equal(cut.trial.route.passed, 0)
assert.ok(Math.abs(cut.trial.route.progress - 380) < 0.001)
cut.along(1449.5, 1450.5)
assert.equal(cut.trial.route.passed, 0)
assert.equal(cut.trial.practiceReason, 'Wrong road')
assert.deepEqual(cut.tick(at(400)), { invalid: 'Position jump' })
console.log('PASS wrong-road shortcut, missing multiple gates, jump and progress preservation')

const reversed = start()
reversed.along(0.5, 395.5)
assert.deepEqual(reversed.tick(at(394.5)), {})
assert.equal(reversed.trial.practiceReason, 'Wrong way through gate')
reversed.along(395, 1449.5)
const wrongHeading = { ...at(1450.5), yaw: at(1450.5).yaw + Math.PI }
assert.deepEqual(reversed.tick(wrongHeading), {})
assert.deepEqual(reversed.tick(at(1449.5)), {}) // reverse crossing
assert.deepEqual(reversed.tick(at(1450.5), other), {})
assert.deepEqual(reversed.tick(at(1449.5)), {})
assert.deepEqual(reversed.tick({ ...at(1450.5), y: at(1450.5).y - 5 }), {})
assert.deepEqual(reversed.tick(at(1449.5)), {})
assert.equal(reversed.trial.route.passed, 3)
assert.equal(reversed.trial.splits.length, 1)
reversed.finish('Wrong way through gate')
console.log('PASS reverse, backward-facing, wrong road and wrong height rejected, first fault retained')

const high = start()
high.along(0.5, 1449.5)
assert.deepEqual(high.tick({ ...at(1450.5), y: at(1450.5).y + 5 }), {})
assert.equal(high.trial.practiceReason, 'Wrong level')
assert.deepEqual(high.tick(at(1449.5)), {})
high.finish('Wrong level')
const wide = start()
wide.along(0.5, 1449.5)
// Offset in the gate's coordinates. The last bend changes the approach yaw.
const gate = gates.at(-1)
const beside = (along, d) => lateral({
  ...gate, x: gate.x + along * Math.sin(gate.yaw), z: gate.z - along * Math.cos(gate.yaw),
}, d)
for (let d = 0; d <= 7; d += 0.5) assert.deepEqual(wide.tick(beside(-0.5, d)), {})
for (const s of [0, 0.5]) assert.deepEqual(wide.tick(beside(s, 7)), {})
assert.equal(wide.trial.practiceReason, 'Left the course')
assert.equal(wide.trial.route.passed, 3)
console.log('PASS wrong level on otherwise clean finish and wide finish never score')

const timeout = start()
assert.deepEqual(timeout.tick(at(-0.75)), {})
assert.equal(timeout.trial.practiceReason, 'Wrong way')
const limit = MAX_RUN_MS / 1000 / dt
for (let i = 1; i < limit - 1; i++) assert.deepEqual(timeout.tick(at(0)), {})
assert.deepEqual(timeout.tick(at(0)), { invalid: 'Time limit reached.' })
const reset = start()
reset.tick(at(-0.75))
reset.car.reset(course.start)
assert.match(reset.trial.before(reset.car), /moved outside/)
const jumped = start()
assert.deepEqual(jumped.tick(at(150), other), { invalid: 'Position jump' })
const broken = start()
broken.tick(at(-0.75))
assert.deepEqual(broken.tick({ ...at(0), y: NaN }), { invalid: 'Invalid position' })
const retry = start()
assert.equal(retry.trial.practiceReason, undefined)
assert.equal(retry.trial.elapsed, 0)
assert.equal(retry.trial.route.passed, 0)
console.log('PASS wrong way, four-minute limit, external reset, discontinuities and clean retry')
