import assert from 'node:assert/strict'
import { Car, dt } from '../src/drive.ts'
import { vehicles } from '../src/vehicles.ts'
import { makeCourse } from '../src/race/course.ts'
import { RaceClock, Trial } from '../src/race/trial.ts'
import { MAX_RUN_MS } from '../src/race/records.ts'
import { loadRaceMap } from './race-map.mjs'

const course = makeCourse(loadRaceMap())
const pose = { ...course.start, bank: 0, tilt: 0 }
const car = new Car()
function grid() {
  car.select(vehicles[0], 'arcade')
  car.reset(pose)
  return new Trial(course, car, pose)
}
for (const rate of [2, 5, 8, 10, 24, 30, 60, 90, 120, 144]) {
  const clock = new RaceClock()
  let n = 0
  for (let i = 0; i < rate * 90; i++) n += clock.ticks(1 / rate)
  assert.equal(n, 90 / dt)
}
const clock = new RaceClock()
assert.equal(clock.ticks(-1), 0)
assert.equal(clock.ticks(0.501), -1)
assert.equal(clock.ticks(NaN), -1)
let run = grid()
car.select(vehicles[1])
assert.match(run.before(car), /handling/)
run = grid()
car.handling = 'sim'
assert.match(run.before(car), /handling/)
run = grid()
car.speed = 0.1
assert.match(run.before(car), /False start/)
run = grid()
car.x += 1
assert.match(run.before(car), /moved/)
run = grid()
for (let i = 0; i < 3 / dt; i++) assert.equal(run.before(car), 'hold')
assert.equal(run.elapsed, 0)
for (let i = 0; i < MAX_RUN_MS / 1000 / dt; i++) {
  assert.equal(run.before(car), 'drive')
  const { invalid, result } = run.after(course, pose, pose.road)
  assert.equal(result, undefined)
  if (i + 1 < MAX_RUN_MS / 1000 / dt) assert.equal(invalid, undefined)
  else assert.match(invalid, /Time limit/)
}
console.log('PASS locked car, handling, countdown, movement, timeout, stall and 2–144 fps')
