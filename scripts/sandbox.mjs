import { Car, dt } from '../src/drive.ts'
import { vehicles } from '../src/vehicles.ts'
import assert from 'node:assert/strict'
const car = new Car()
function go(time, controls = {}, grade = 0, holdSpeed = false) {
  const input = { steer: 0, gas: false, brake: false, hand: false, ...controls }
  const speed = car.speed
  for (let i = 0; i < Math.round(time / dt); i++) {
    if (holdSpeed) car.speed = speed
    car.step(input, 0, grade)
  }
  return car.speed
}
function start(speed) {
  car.reset({ x: 0, z: 0, yaw: 0 })
  car.speed = speed
}
const gas = { gas: true },
  brake = { brake: true },
  right = { steer: 1 }
const results = {}
for (const spec of vehicles) {
  // Swap in the middle of a slide. Keep the pose and trip, clear the dynamics.
  start(18)
  go(0.5, { ...right, hand: true })
  const { x, z, yaw, odometer } = car
  car.select(spec)
  assert.deepEqual([car.x, car.z, car.yaw, car.course, car.odometer], [x, z, yaw, yaw, odometer])
  assert.deepEqual([car.speed, car.rack, car.spin, car.slide, car.drift, car.braking], [0, 0, 0, 0, 0, false])
  start(0)
  assert.equal(car.spec, spec)
  const launch = go(3, gas)
  assert(launch > 7 && car.z < -10, spec.id)
  const top = go(85, gas)
  assert(top > 0.95 * spec.topSpeed && top <= spec.topSpeed, spec.id)
  start(32)
  const pull = go(1, gas) - 32
  start(18)
  const coast = go(1)
  start(18)
  assert(go(1, {}, -0.12) > coast + 1, spec.id)

  start(26)
  for (let i = 0; i < 5 / dt && car.speed > 0; i++) go(dt, brake)
  assert.equal(car.speed, 0, spec.id)
  const stopping = -car.z
  assert(go(1, brake) < -2, spec.id)

  // Measure the outside front wheel's circle and initial yaw at fixed speeds.
  start(1)
  go(3, right, 0, true)
  const radius = Math.hypot(car.speed / car.spin + spec.track / 2, spec.wheelbase)
  assert(Math.abs(radius - spec.turnRadius) < 0.12, spec.id)
  start(23)
  go(0.3, right, 0, true)
  const turnIn = car.yaw
  start(18)
  go(0.6, { ...right, hand: true })
  const drift = car.drift
  assert(drift > 0.2 && car.yaw > 0, spec.id)
  go(0.17, { steer: -1, gas: true })
  go(1.3)
  assert(Math.abs(car.course - car.yaw) < 0.02 && car.drift < 0.02, spec.id)
  results[spec.id] = { launch, pull, top, coast, stopping, radius, turnIn, drift }
}
const { frs, s2000, e46, e90, r1s, z3m, prius, etron, miata, tundra } = results
assert.equal(Object.keys(results).length, 11)
assert(s2000.launch > 14 && s2000.drift > 0.65 && results['135i'].turnIn < s2000.turnIn)
assert(r1s.launch > e90.launch * 1.25 && e90.launch > prius.launch * 1.6)
assert(e90.pull > e46.pull && s2000.pull > frs.pull && miata.pull > tundra.pull)
assert(e46.top > prius.top * 1.2 && tundra.stopping > e90.stopping * 1.25)
assert(r1s.coast < etron.coast && etron.coast < frs.coast)
assert(miata.radius < tundra.radius * 0.8 && miata.turnIn > etron.turnIn * 2)
assert(z3m.turnIn > e90.turnIn && z3m.drift > r1s.drift * 1.5)

// Isolate power and mass from gearing, drag area and other tuning choices.
const coupe = vehicles.find((v) => v.id === 'frs')
for (const change of [{ power: coupe.power / 2 }, { mass: coupe.mass * 2 }]) {
  car.select({ ...coupe, ...change })
  start(32)
  assert(go(1, gas) - 32 < frs.pull * 0.7)
}
console.log(
  'All 11 cars passed acceleration, speed, coast, grade, brake, reverse, turn, slide and swap checks.',
)
