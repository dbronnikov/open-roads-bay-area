import assert from 'node:assert/strict'
import { Car, dt, angle } from '../src/drive.ts'
import { DriveClock } from '../src/drivingInput.ts'
import { TIRE_COMPOUNDS, TIRE_COMPOUND_ORDER, pacejka } from '../src/tires.ts'
import { vehicles, mph } from '../src/vehicles.ts'

const idle = { gas: false, brake: false, hand: false, steer: 0 }
const throttle = { ...idle, gas: true }, brake = { ...idle, brake: true }
const right = { ...idle, steer: 1 }, handbrake = { ...right, hand: true }
const results = []
function sample(spec, mode) {
  const car = new Car(spec, mode)
  const start = (v = 0) => {
    car.reset({ x: 0, z: 0, yaw: 0 })
    car.speed = v
  }
  const drive = (n, input = idle, off = 0, grade = 0) => {
    for (let i = 0; i < n; i++) car.step(input, off, grade)
    return car.speed
  }
  let ticks = 0
  while (car.speed * mph < 60 && ++ticks < 3600) drive(1, throttle)
  assert(ticks < 3600)
  const launch = ticks * dt
  start(60 / mph)
  let stop = 0
  while (car.speed > 0 && ++stop < 1200) drive(1, brake)
  assert.equal(car.speed, 0)
  const meters = -car.z
  assert(meters > 24 && meters < 55)
  assert.equal(drive(20, brake), 0)
  drive(150, brake)
  assert(car.speed < -2)
  const rolling = drive(12)
  assert(drive(25, brake) < rolling)
  start(60 / mph)
  const coastMph = drive(120) * mph
  start(60 / mph)
  drive(119, right)
  const heading = car.course
  drive(1, right)
  const cornerG = car.speed * angle(car.course - heading) / dt / 9.81
  assert(car.spin > 0 && cornerG > 0)
  if (mode === 'sim') assert(cornerG < 1.48, spec.id)
  drive(240)
  assert(Math.abs(car.spin) < 0.03 && Math.abs(angle(car.yaw - car.course)) < 0.015)
  start(60 / mph)
  drive(60, handbrake)
  const slip = angle(car.yaw - car.course) * 180 / Math.PI
  const drift = car.drift
  drive(240)
  assert(car.drift < 0.02 && Math.abs(angle(car.yaw - car.course)) < 0.03)
  if (mode === 'sim') {
    assert(drift > 0.2 && drift < 1)
    assert(car.steeringRange(30) < car.steeringRange(8) * 0.4)
    start(22)
    drive(1, right)
    assert(car.rack > 0 && car.rack < 0.1)
    drive(20, right)
    const turn = car.rack
    drive(10)
    assert(car.rack < turn && car.rack > 0)
    start(22)
    drive(1, brake)
    const pressure = car.brakePressure
    drive(36, brake)
    assert(pressure > 0 && pressure < car.brakePressure && car.longitudinal < -5)
    start()
    drive(120, throttle)
    assert(car.longitudinal > 1.5)
    const full = car.speed
    start()
    assert(drive(120, { ...throttle, throttle: 0.45 }) < full * 0.75)
    start(18)
    const coast = drive(60)
    start(18)
    assert(drive(60, idle, 0, 0.1) < coast)
    start(18)
    assert(drive(60, idle, 1) < coast)
    start(16)
    drive(150, handbrake)
    for (let i = 0; i < 100 && car.speed > 0; i++) {
      const before = car.speed
      assert(drive(1, { ...brake, steer: 1 }) <= before + 1e-6, 'energy gain while braking ' + spec.id)
    }
    car.select(spec, 'arcade')
    assert.equal(car.longitudinal + car.lateral + car.brakePressure + car.speed, 0)
  }
  return { id: spec.id, mode, launch, meters, coastMph, cornerG, slip, drift }
}

// 100 mph on a straight, including 200 ms frames, must still be a mile in 36 s.
for (const fps of [5, 8, 30, 60, 120]) {
  const clock = new DriveClock()
  let distance = 0
  for (let i = 0; i < 36 * fps; i++) distance += clock.ticks(1 / fps) * dt * 44.704
  assert(Math.abs(distance - 1609.344) < 1e-6)
}
assert.equal(new DriveClock().ticks(10), 60)
assert.equal(new DriveClock().ticks(-1), 0)

function cadence(spec, mode, fps) {
  const clock = new DriveClock()
  const car = new Car(spec, mode)
  let ticks = 0
  // Identical changes at full/half-second boundaries of every cadence.
  for (const [seconds, input] of [[4, throttle], [0.5, right], [0.5, { ...idle, steer: -1 }], [1, idle], [1, brake]]) {
    for (let i = 0; i < seconds * fps; i++) {
      const n = clock.ticks(1 / fps)
      for (let j = 0; j < n; j++) car.step(input, 0, 0)
      ticks += n
    }
  }
  assert.equal(ticks, 840)
  const { x, z, yaw, speed } = car
  return { ticks, x, z, yaw, speed }
}

for (const spec of vehicles) {
  for (const mode of ['arcade', 'sim']) {
    const numbers = sample(spec, mode)
    const rates = Object.fromEntries([2, 6, 8, 10, 30, 60, 120, 144].map(fps => [fps, cadence(spec, mode, fps)]))
    for (const run of Object.values(rates)) assert.deepEqual(run, rates[120])
    results.push({ ...numbers, rates })
  }
}
const find = id => results.find(r => r.id === id && r.mode === 'sim')
assert(find('r1s').launch < find('z3m').launch)
assert(find('r1s').coastMph < find('z3m').coastMph)
assert(find('z3m').slip > find('r1s').slip)

// Verify exact peak normalization for every tire compound.
for (const id of TIRE_COMPOUND_ORDER) {
  const c = TIRE_COMPOUNDS[id]
  assert(Math.abs(pacejka(1, c.B, c.C, c.E) - 1) < 1e-6, `pacejka peak mismatch for ${id}`)
}

// Verify monotonic steady-state cornering progression across compounds on Z3M.
const z3mSpec = vehicles.find(v => v.id === 'z3m')
let prevCompoundG = 0
for (const id of TIRE_COMPOUND_ORDER) {
  const c = new Car(z3mSpec, 'sim', id)
  c.speed = 50 / mph
  for (let i = 0; i < 360; i++) {
    const th = Math.max(0, Math.min(0.55, 0.18 + (50 / mph - c.speed) * 0.25))
    c.step({ steer: 1, gas: th > 0.02, throttle: th, brake: false, hand: false }, 0, 0)
  }
  const h0 = c.course
  const th = Math.max(0, Math.min(0.55, 0.18 + (50 / mph - c.speed) * 0.25))
  c.step({ steer: 1, gas: th > 0.02, throttle: th, brake: false, hand: false }, 0, 0)
  const g = c.speed * angle(c.course - h0) / dt / 9.81
  assert(g > prevCompoundG, `compound ${id} (${g.toFixed(3)}g) did not exceed previous (${prevCompoundG.toFixed(3)}g)`)
  prevCompoundG = g
}

// Verify R1S Quad keeps all 4 wheels planted at 50 mph full steer and all three
// target cars exceed 1.15g effective cornering on an 8% banked cloverleaf ramp.
for (const [id, comp] of [['z3m', 'uhp'], ['e90', 'uhp'], ['r1s', 'uhp']]) {
  const spec = vehicles.find(v => v.id === id)
  const c = new Car(spec, 'sim', comp)
  c.speed = 50 / mph
  for (let i = 0; i < 360; i++) {
    const th = Math.max(0, Math.min(0.55, 0.18 + (50 / mph - c.speed) * 0.25))
    c.step({ steer: 1, gas: th > 0.02, throttle: th, brake: false, hand: false }, 0, 0, undefined, Math.atan(0.08))
  }
  const h0 = c.course
  const th = Math.max(0, Math.min(0.55, 0.18 + (50 / mph - c.speed) * 0.25))
  c.step({ steer: 1, gas: th > 0.02, throttle: th, brake: false, hand: false }, 0, 0, undefined, Math.atan(0.08))
  const g = c.speed * angle(c.course - h0) / dt / 9.81
  assert(g >= 1.15, `${id}(${comp}) banked 50mph g=${g.toFixed(2)} < 1.15`)
  if (id === 'r1s') {
    assert(c.wheels[1].load > 1000, `r1s inside front wheel unloaded: ${c.wheels[1].load}`)
  }
}

console.log(JSON.stringify(results, null, 2))
