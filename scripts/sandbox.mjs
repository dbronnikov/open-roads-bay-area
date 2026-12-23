import { Car, dt } from '../src/drive.ts'
import { BarrierContact, BarrierGrid } from '../src/barrier.ts'
import { vehicles } from '../src/vehicles.ts'
import assert from 'node:assert/strict'

const gas = { gas: true },
  brake = { brake: true },
  right = { steer: 1 }

// Run original v21 arcade suite on explicit 'arcade' mode AND verify default is 'sim'.
assert.equal(new Car().handling, 'sim', 'Car default handling must be sim')

function runModeSuite(mode) {
  const car = new Car(undefined, mode)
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
    assert(launch > 7 && car.z < -10, `${mode} ${spec.id} launch`)
    const top = go(85, gas)
    assert(top > 0.95 * spec.topSpeed && top <= spec.topSpeed, `${mode} ${spec.id} top`)
    start(32)
    const pull = go(1, gas) - 32
    start(18)
    const coast = go(1)
    start(18)
    assert(go(1, {}, -0.12) > coast + 1, `${mode} ${spec.id} grade`)

    start(26)
    for (let i = 0; i < 5 / dt && car.speed > 0; i++) go(dt, brake)
    assert.equal(car.speed, 0, `${mode} ${spec.id} stop`)
    const stopping = -car.z
    assert(go(1, brake) < (mode === 'arcade' ? -2 : -1.5), `${mode} ${spec.id} reverse`)

    // Measure the outside front wheel's circle and initial yaw at fixed speeds.
    start(1)
    go(3, right, 0, true)
    const radius = Math.hypot(car.speed / car.spin + spec.track / 2, spec.wheelbase)
    assert(Math.abs(radius - spec.turnRadius) < 0.12, `${mode} ${spec.id} radius ${radius}`)
    start(23)
    go(0.3, right, 0, true)
    const turnIn = car.yaw
    start(18)
    go(0.6, { ...right, hand: true })
    const drift = car.drift
    assert(drift > 0.2 && car.yaw > 0, `${mode} ${spec.id} drift ${drift}`)
    go(0.17, { steer: -1, gas: true })
    go(1.3)
    assert(Math.abs(car.course - car.yaw) < 0.02 && car.drift < 0.02, `${mode} ${spec.id} recover`)
    results[spec.id] = { launch, pull, top, coast, stopping, radius, turnIn, drift }
  }
  const { frs, s2000, e46, e90, r1s, z3m, prius, etron, miata, tundra } = results
  assert.equal(Object.keys(results).length, vehicles.length)
  assert(s2000.launch > 14 && s2000.drift > 0.5 && results['135i'].turnIn < s2000.turnIn)
  if (mode === 'arcade') assert(s2000.drift > 0.65)
  assert(r1s.launch > e90.launch * 1.25 && e90.launch > prius.launch * 1.6)
  assert(e90.pull > e46.pull && s2000.pull > frs.pull && miata.pull > tundra.pull)
  assert(e46.top > prius.top * 1.2 && tundra.stopping > e90.stopping * 1.25)
  assert(r1s.coast < etron.coast && etron.coast < frs.coast)
  assert(miata.radius < tundra.radius * 0.8 && miata.turnIn > etron.turnIn * (mode === 'arcade' ? 2 : 1.55))
  assert(z3m.turnIn > e90.turnIn && z3m.drift > r1s.drift * 1.5)

  // Isolate power and mass from gearing, drag area and other tuning choices.
  const coupe = vehicles.find((v) => v.id === 'frs')
  for (const change of [{ power: coupe.power / 2 }, { mass: coupe.mass * 2 }]) {
    car.select({ ...coupe, ...change })
    start(32)
    assert(go(1, gas) - 32 < frs.pull * 0.7)
  }
}

runModeSuite('arcade')
runModeSuite('sim')

// 4-wheel Pacejka & suspension sim invariants.
const car = new Car(undefined, 'sim')
const go = (time, controls = {}, holdSpeed = false) => {
  const input = { steer: 0, gas: false, brake: false, hand: false, ...controls }
  const speed = car.speed
  for (let i = 0; i < Math.round(time / dt); i++) {
    if (holdSpeed) car.speed = speed
    car.step(input, 0, 0)
  }
}
const start = (speed) => {
  car.reset({ x: 0, z: 0, yaw: 0 })
  car.speed = speed
}

const s2000Spec = vehicles.find((v) => v.id === 's2000')
const e90Spec = vehicles.find((v) => v.id === 'e90')
const r1sSpec = vehicles.find((v) => v.id === 'r1s')

// 1. Longitudinal weight transfer (braking loads front, accelerating loads rear).
car.select(s2000Spec)
start(22)
go(0.35, brake)
assert(car.wheels[0].load + car.wheels[1].load > car.wheels[2].load + car.wheels[3].load + 1200, 'braking should load front axle')
assert(car.pitch < -0.005, 'braking should pitch nose down')
start(5)
go(0.35, gas)
assert(car.wheels[2].load + car.wheels[3].load > car.wheels[0].load + car.wheels[1].load + 800, 'acceleration should load rear axle')
assert(car.pitch > 0.005, 'acceleration should squat rear')

// 2. Lateral weight transfer (turning right loads left/outside wheels).
start(20)
go(0.45, right, true)
assert(car.wheels[0].load + car.wheels[2].load > car.wheels[1].load + car.wheels[3].load + 1000, 'right turn should load left (outside) wheels')
assert(car.roll > 0.005, 'right turn should roll body left')

// 3. Combined-slip friction ellipse: braking while steering reduces lateral turn rate.
start(22)
go(0.4, right)
const pureYaw = car.yaw
start(22)
go(0.4, { ...right, brake: true })
assert(car.yaw < pureYaw, 'braking + steering should share grip on friction ellipse')

// 4. 4-wheel terrain cross-slope banking pulls coasting car downhill (+X).
start(10)
const bank = (x) => -0.1 * x
for (let i = 0; i < Math.round(1.5 / dt); i++) car.step({ steer: 0, gas: false, brake: false, hand: false }, 0, 0, bank)
assert(car.x > 0.04 && car.vz > 0.03, 'cross-slope banking should pull car downhill toward +X')

// 5. Real drivetrain: ICE shifts gears & climbs RPM; EV stays in D.
car.select(e90Spec)
start(0)
go(5, gas)
assert(car.gear >= 2 && car.rpm > 3500, 'ICE car should shift gears and climb RPM')
assert(car.throttleLoad > 0.9, 'ICE car should expose throttleLoad')
car.select(r1sSpec)
start(0)
go(2, gas)
assert.equal(car.gearText(), 'D', 'EV should report D gear')

// 6. Physical glancing collision deflects along wall tangent rather than dead-reversing,
//    AND BarrierContact polar writes stay synced with body-frame vx/vz.
car.select(s2000Spec)
car.reset({ x: 0, z: 0, yaw: 0 })
car.vx = 14
car.vz = -6
car.syncPolarFromBody()
const impact = car.resolveCollision(1, 0, 0.2, 0, 0)
assert(impact > 4, 'expected positive normal impact speed')
assert(car.vx > 8, 'glancing wall hit should keep forward tangent momentum')
assert(car.vz > 0, 'glancing wall hit should rebound off normal')

const grid = new BarrierGrid()
grid.add(0, -100, 0, 100, 0.1)
const bc = new BarrierContact()
car.reset({ x: -1.1, z: 0, yaw: 0.2 })
car.speed = 25
bc.candidates.length = 0
grid.collect(car.x, car.z, bc.candidates, 0)
assert(bc.resolve(car) > 0, 'expected barrier contact')
const wxPolar = car.speed * Math.sin(car.course)
const wzPolar = -car.speed * Math.cos(car.course)
const wxBody = car.vx * Math.sin(car.yaw) + car.vz * Math.cos(car.yaw)
const wzBody = -car.vx * Math.cos(car.yaw) + car.vz * Math.sin(car.yaw)
assert(Math.hypot(wxPolar - wxBody, wzPolar - wzBody) < 1e-9, 'BarrierContact must keep vx/vz synced with speed/course/yaw')

console.log(
  `All ${vehicles.length} cars passed arcade + sim acceleration, speed, coast, grade, brake, reverse, turn, slide, swap, 6 Pacejka invariants, and BarrierContact velocity sync checks.`,
)
