// Replay v21 Calaveras fixtures through Trial, including staging and the
// sub-tick finish. Exercise ghost validation entirely in memory.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { loadRaceMap, simulateRun } from './race-map.mjs'
import { Car, dt } from '../src/drive.ts'
import { vehicles } from '../src/vehicles.ts'
import { makeCourse } from '../src/race/course.ts'
import { Trial } from '../src/race/trial.ts'
import { exportGhost, recordedHere, RULES_VERSION, validateGhost } from '../src/race/ghost.ts'
import { validate } from '../leaderboard/validate.ts'

const path = process.argv[2] ?? new URL('/Users/dbronnik/projects/milpitas/parallel-sprints/garage2-release/verification/ghosts.json', import.meta.url)
const baseline = JSON.parse(readFileSync(path, 'utf8')).game
const map = loadRaceMap()
const course = makeCourse(map)
const sha = (data) => createHash('sha256').update(Buffer.from(data)).digest('hex')
const pose = (p) => ({ ...p, tilt: 0, bank: 0 })

function replay(spec, handling) {
  const { samples } = simulateRun(map, course, spec, handling)
  const car = new Car(spec, handling)
  car.reset(course.start)
  const trial = new Trial(course, car, pose(samples[0]))
  assert.deepEqual(trial.key, { ...baseline.rulesKey, rulesVersion: RULES_VERSION, handling })
  for (let i = 0; i < 3 / dt; i++) assert.equal(trial.before(car), 'hold')

  // simulateRun ends exactly on the finish line. Extend its final partial
  // tick so Trial performs the crossing and interpolation itself.
  const finish = samples.at(-1), before = samples.at(-2)
  const fraction = (finish.ms - before.ms) / (dt * 1000)
  for (const k of ['x', 'y', 'z', 'yaw'])
    finish[k] = before[k] + (finish[k] - before[k]) / fraction

  let road = course.start.road
  for (let i = 1; i < samples.length; i++) {
    assert.equal(trial.before(car), 'drive')
    const p = samples[i]
    car.reset(p)
    road = map.driveHit(p.x, p.z, road).seg.road
    const step = trial.after(course, pose(p), road)
    assert.equal(step.invalid, undefined)
    assert.equal(trial.practiceReason, undefined)
    assert.equal(step.practiceFinish, undefined)
    if (i === samples.length - 1) return step.result
    assert.equal(step.result, undefined)
  }
}

const entries = Object.entries(baseline.runs)
assert.equal(entries.length, 30)
for (const [key, expected] of entries) {
  const [id, handling] = key.split('/')
  const spec = vehicles.find((v) => v.id === id)
  assert.ok(spec, key)
  const ghost = replay(spec, handling)
  assert.ok(recordedHere(ghost), key)
  validateGhost(ghost, course)
  const file = exportGhost(ghost)
  const imported = await validate(file, handling)
  assert.deepEqual(imported.track, ghost.track, key)
  const text = await file.text()
  const exported = JSON.parse(text)
  assert.equal(exported.rulesVersion, RULES_VERSION, key)
  const v1Text = JSON.stringify({ ...exported, rulesVersion: baseline.rulesKey.rulesVersion })
  assert.deepEqual({
    time: ghost.score.timeMs,
    splits: ghost.score.splitsMs,
    trackSha256: sha(ghost.track),
    exportSha256: sha(v1Text),
  }, expected, key)
}
console.log('PASS', entries.length, 'clean Calaveras trials match v21 times, splits, track and export hashes (rulesVersion', RULES_VERSION + ')')
