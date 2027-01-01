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

// 7. Manual transmission suite: shifts, rev-limiter, over-rev protection, rev-match blip,
//    clutch kick, stronger lower-gear engine braking, EV/hybrid D, and 18-car chassis/aero.
{
  const mcar = new Car(e90Spec, 'sim')
  mcar.transmission = 'manual'
  const mstep = (n, ctrl = {}) => {
    const input = { steer: 0, gas: false, brake: false, hand: false, ...ctrl }
    for (let i = 0; i < n; i++) mcar.step(input, 0, 0)
  }
  const tapUp = () => {
    mstep(1, { shiftUp: true })
    mstep(1, { shiftUp: false })
  }
  const tapDown = () => {
    mstep(1, { shiftDown: true })
    mstep(1, { shiftDown: false })
  }

  // Neutral stays in N on throttle and free-revs.
  mcar.reset({ x: 0, z: 0, yaw: 0 })
  assert.equal(mcar.gear, 0)
  assert.equal(mcar.gearText(), 'N')
  mstep(40, { gas: true })
  assert.equal(mcar.gear, 0, 'manual mode must not auto-engage 1st from N')
  assert.equal(mcar.gearText(), 'N', 'manual mode should display N while free-revving')
  assert(mcar.rpm > 3500, 'manual mode should free-rev in N')
  assert(Math.abs(mcar.speed) < 0.01, 'manual mode must not move in N')

  // R <-> N <-> 1 transitions at rest.
  mcar.reset({ x: 0, z: 0, yaw: 0 })
  tapDown()
  assert.equal(mcar.gear, -1, 'downshift from N at rest selects R')
  assert.equal(mcar.gearText(), 'R')
  tapUp()
  assert.equal(mcar.gear, 0, 'upshift from R selects N')
  tapUp()
  assert.equal(mcar.gear, 1, 'upshift from N selects 1')
  assert.equal(mcar.gearText(), '1')

  // Brake at rest still engages R cleanly in manual mode.
  mcar.reset({ x: 0, z: 0, yaw: 0 })
  mstep(Math.round(1.0 / dt), { brake: true })
  assert(mcar.speed < -1.5, 'holding brake at rest should still reverse in manual mode')

  // Manual upshift stays in 1st and bounces off rev limiter without auto-upshifting.
  mcar.reset({ x: 0, z: 0, yaw: 0 })
  tapUp() // N -> 1
  let sawLimiter = false
  let minLimRpm = Infinity
  let maxLimRpm = 0
  for (let i = 0; i < Math.round(4.5 / dt); i++) {
    mcar.step({ steer: 0, gas: true, brake: false, hand: false }, 0, 0)
    if (mcar.revLimiter) {
      sawLimiter = true
      minLimRpm = Math.min(minLimRpm, mcar.rpm)
      maxLimRpm = Math.max(maxLimRpm, mcar.rpm)
    }
  }
  assert.equal(mcar.gear, 1, 'manual mode must not auto-upshift at redline')
  assert(sawLimiter, 'holding throttle in 1st should hit rev limiter')
  assert(minLimRpm < mcar.redline * 0.995 && maxLimRpm >= mcar.redline * 0.975, `rev limiter bounce range ${minLimRpm}..${maxLimRpm}`)

  // Manual upshift 1 -> 2 -> 3.
  tapUp()
  assert.equal(mcar.gear, 2, 'shiftUp moves 1 -> 2')
  tapUp()
  assert.equal(mcar.gear, 3, 'shiftUp moves 2 -> 3')

  // Over-rev downshift protection: at very high speed in 3rd, downshift to 2nd refused.
  mcar.reset({ x: 0, z: 0, yaw: 0 })
  mcar.speed = 46 // ~103 mph -> 2nd gear would exceed 1.08 * redline on e90
  mcar.getDrivetrain().gear = 3
  mcar.gear = 3
  mcar.rpm = 6000
  mstep(1, { shiftDown: true })
  assert.equal(mcar.gear, 3, 'over-rev downshift protection must refuse unsafe downshift')
  assert.equal(mcar.revBlip, false, 'refused downshift must not trigger revBlip')
  mstep(1, { shiftDown: false })

  // Rev-match downshift blip at safe speed.
  mcar.reset({ x: 0, z: 0, yaw: 0 })
  mcar.speed = 24
  mcar.getDrivetrain().gear = 3
  mcar.gear = 3
  mcar.rpm = 3500
  const rpmBeforeBlip = mcar.rpm
  mstep(1, { shiftDown: true })
  assert.equal(mcar.gear, 2, 'safe downshift should drop 3 -> 2')
  assert.equal(mcar.revBlip, true, 'downshift should activate revBlip')
  mstep(6, { shiftDown: false })
  assert(mcar.rpm > rpmBeforeBlip + 500, `rev-match blip should spike RPM (${rpmBeforeBlip} -> ${mcar.rpm})`)

  // Clutch decouples torque and free-revs; releasing dumps clutch-kick wheelspin.
  mcar.reset({ x: 0, z: 0, yaw: 0 })
  mcar.speed = 12
  mcar.getDrivetrain().gear = 2
  mcar.gear = 2
  mcar.rpm = 2200
  const speedBeforeClutch = mcar.speed
  mstep(Math.round(0.25 / dt), { gas: true, clutch: true })
  assert(mcar.clutch > 0.9, 'holding clutch should set car.clutch near 1')
  assert(mcar.rpm > 6000, `holding clutch + throttle should free-rev rapidly (${mcar.rpm})`)
  assert(mcar.speed <= speedBeforeClutch + 0.05, 'clutch pressed must decouple drive torque')
  const rollOmega = mcar.vx / mcar.spec.tireRadius
  let peakRearExcess = 0
  for (let i = 0; i < Math.round(0.35 / dt); i++) {
    mcar.step({ steer: 0, gas: true, brake: false, hand: false, clutch: false }, 0, 0)
    const rearOmega = (mcar.wheels[2].omega + mcar.wheels[3].omega) * 0.5
    peakRearExcess = Math.max(peakRearExcess, rearOmega - mcar.vx / mcar.spec.tireRadius)
  }
  assert(mcar.clutch < 0.1, 'releasing clutch should return car.clutch toward 0')
  assert(peakRearExcess > rollOmega * 0.08, `clutch kick should spike rear wheelspin (excess=${peakRearExcess.toFixed(2)})`)

  // Stronger off-throttle engine braking in lower gears in Manual mode.
  const measureDecel = (gearNum, mode = 'manual') => {
    mcar.transmission = mode
    mcar.reset({ x: 0, z: 0, yaw: 0 })
    mcar.speed = 25
    mcar.getDrivetrain().gear = gearNum
    mcar.gear = gearNum
    mcar.rpm = 4500
    mstep(Math.round(0.5 / dt))
    return 25 - mcar.speed
  }
  const decel2Man = measureDecel(2, 'manual')
  const decel5Man = measureDecel(5, 'manual')
  const decel2Auto = measureDecel(2, 'auto')
  assert(decel2Man > decel5Man + 0.12, `lower gear should engine-brake harder (${decel2Man.toFixed(3)} vs ${decel5Man.toFixed(3)})`)
  assert(decel2Man > decel2Auto, `manual lower-gear engine braking should exceed auto (${decel2Man.toFixed(3)} vs ${decel2Auto.toFixed(3)})`)
  mcar.transmission = 'manual'

  // EV and hybrid stay single-speed D in manual mode.
  const priusSpec = vehicles.find((v) => v.id === 'prius')
  for (const evSpec of [r1sSpec, priusSpec]) {
    mcar.select(evSpec)
    mcar.transmission = 'manual'
    mcar.reset({ x: 0, z: 0, yaw: 0 })
    mstep(Math.round(1.5 / dt), { gas: true, shiftUp: true })
    assert.equal(mcar.gearText(), 'D', `${evSpec.id} must stay D in manual mode`)
    assert.equal(mcar.clutch, 0, `${evSpec.id} must keep clutch at 0`)
  }

  // Bespoke chassis balance & aero downforce checks for nsx91, sti04, gt310.
  const nsxSpec = vehicles.find((v) => v.id === 'nsx91')
  const stiSpec = vehicles.find((v) => v.id === 'sti04')
  const gt3Spec = vehicles.find((v) => v.id === 'gt310')
  assert(nsxSpec && stiSpec && gt3Spec, 'expected nsx91, sti04, gt310 in vehicles')
  const checkChassis = (spec, expectedBias, expectDownforce) => {
    const c = new Car(spec, 'sim')
    assert.equal(c.getChassis().frontBias, expectedBias, `${spec.id} frontBias`)
    const totalStaticLoad = c.wheels.reduce((s, w) => s + w.load, 0)
    c.reset({ x: 0, z: 0, yaw: 0 })
    c.speed = 50
    c.step({ steer: 0, gas: false, brake: false, hand: false }, 0, 0)
    const totalAeroLoad = c.wheels.reduce((s, w) => s + w.load, 0)
    if (expectDownforce) {
      const expectedDf = 0.5 * 1.225 * c.getChassis().downforceClA * 50 * 50
      assert(expectedDf > 300 && totalAeroLoad > totalStaticLoad + expectedDf * 0.9, `${spec.id} should gain aero downforce at 50 m/s (${(totalAeroLoad - totalStaticLoad).toFixed(1)} vs ${expectedDf.toFixed(1)} N)`)
    }
  }
  checkChassis(nsxSpec, 0.42, true)
  checkChassis(stiSpec, 0.58, true)
  checkChassis(gt3Spec, 0.38, true)
}

console.log(
  `All ${vehicles.length} cars passed arcade + sim acceleration, speed, coast, grade, brake, reverse, turn, slide, swap, 6 Pacejka invariants, manual drivetrain suite, chassis/aero checks, and BarrierContact velocity sync checks.`,
)
