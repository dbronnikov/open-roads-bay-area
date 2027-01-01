// Pure Node 24 verification for sustained counter-steered drifting in Sim mode,
// deep-slide low-speed continuity, and grip-driving invariance.
import assert from 'node:assert/strict'
import { Car, angle, clamp, dt } from '../src/drive.ts'
import { mph, vehicles } from '../src/vehicles.ts'

const DEG = 180 / Math.PI
const idle = { gas: false, brake: false, hand: false, steer: 0 }

const specById = (id) => {
  const s = vehicles.find((v) => v.id === id)
  assert(s, `missing vehicle spec: ${id}`)
  return s
}

const getSlipRad = (car) => {
  const vTotal = Math.hypot(car.vx, car.vz)
  if (vTotal < 0.5) return 0
  return Math.atan2(car.vz, Math.max(car.vx, 0.01))
}

function makeCar(id, assists = true) {
  const car = new Car(specById(id), 'sim')
  car.assists = assists
  car.reset({ x: 0, z: 0, yaw: 0 })
  return car
}

function runTicks(car, seconds, ctrl) {
  const n = Math.round(seconds / dt)
  let peakAbsDeg = 0
  for (let i = 0; i < n; i++) {
    const input = typeof ctrl === 'function' ? ctrl(car, i) : ctrl
    car.step({ ...idle, ...input }, 0, 0)
    peakAbsDeg = Math.max(peakAbsDeg, Math.abs(getSlipRad(car)) * DEG)
  }
  return peakAbsDeg
}

// ---------------------------------------------------------------------------
// 1. Sport mode (assists = true) sustained drift + counter-steer
// ---------------------------------------------------------------------------
function runSportDrift(id, opts) {
  const car = makeCar(id, true)
  car.speed = opts.startSpeed ?? 22
  const initDir = 1 // turn right -> negative beta -> counter-steer left (negative steer)

  let peakAbsDeg = 0
  let maxSustainedSec = 0
  let currentSec = 0
  let minSpeed = Infinity
  let minGear = 99
  let maxGear = 0

  // Phase A: Initiate slide (handbrake tap or pure power-oversteer).
  if (opts.mode === 'power') {
    const n = Math.round(opts.initSec / dt)
    for (let i = 0; i < n; i++) {
      car.step({ ...idle, gas: true, throttle: 1, steer: initDir }, 0, 0)
      peakAbsDeg = Math.max(peakAbsDeg, Math.abs(getSlipRad(car)) * DEG)
    }
  } else {
    runTicks(car, opts.preTurnSec ?? 0.12, { gas: true, throttle: 0.7, steer: initDir })
    const n = Math.round(opts.hbSec / dt)
    for (let i = 0; i < n; i++) {
      car.step({ ...idle, gas: opts.hbGas ?? true, throttle: 0.6, hand: true, steer: initDir }, 0, 0)
      peakAbsDeg = Math.max(peakAbsDeg, Math.abs(getSlipRad(car)) * DEG)
    }
  }

  // Phase B: Counter-steer on throttle.
  const holdTicks = Math.round(opts.holdSec / dt)
  for (let i = 0; i < holdTicks; i++) {
    const t = i * dt
    const slip = getSlipRad(car)
    const absDeg = Math.abs(slip) * DEG
    const cSign = slip === 0 ? -initDir : Math.sign(slip)

    let steer = 0
    if (opts.steerStyle === 'neutral') {
      // Pure power-oversteer + neutral caster test.
      steer = 0
    } else if (opts.steerStyle === 'taps') {
      // Keyboard-style counter-steer taps whenever slide deepens past target band.
      const cycle = Math.floor(t / 0.14) % 2 === 0
      steer = absDeg > 16 ? (cycle ? cSign : cSign * 0.25) : 0
    } else {
      // Steady counter-steer hold on throttle.
      steer = cSign * (opts.counterLevel ?? 1)
    }

    car.step({ ...idle, gas: true, throttle: opts.throttle ?? 1, steer }, 0, 0)
    const afterDeg = Math.abs(getSlipRad(car)) * DEG
    peakAbsDeg = Math.max(peakAbsDeg, afterDeg)
    minSpeed = Math.min(minSpeed, Math.hypot(car.vx, car.vz))
    minGear = Math.min(minGear, car.gear)
    maxGear = Math.max(maxGear, car.gear)

    if (afterDeg >= 12) {
      currentSec += dt
      maxSustainedSec = Math.max(maxSustainedSec, currentSec)
    } else {
      currentSec = 0
    }
  }

  // Phase C: Lift off gas + release steer -> clean recovery.
  // If Phase B already straightened below 12 deg, re-test recovery straight from an active slide.
  if (Math.abs(getSlipRad(car)) * DEG < 12) {
    const recCar = makeCar(id, true)
    recCar.speed = opts.startSpeed ?? 22
    if (opts.mode === 'power') {
      runTicks(recCar, opts.initSec, { gas: true, throttle: 1, steer: initDir })
    } else {
      runTicks(recCar, opts.preTurnSec ?? 0.12, { gas: true, throttle: 0.7, steer: initDir })
      runTicks(recCar, opts.hbSec, { gas: true, throttle: 0.6, hand: true, steer: initDir })
    }
    const startRecDeg = Math.abs(getSlipRad(recCar)) * DEG
    const maxRecTicks = Math.round(1.6 / dt)
    let recoverSec = null
    for (let i = 0; i < maxRecTicks; i++) {
      recCar.step(idle, 0, 0)
      if (recoverSec === null && Math.abs(getSlipRad(recCar)) < 0.04) recoverSec = (i + 1) * dt
    }
    return {
      label: `${id} (${opts.mode}/${opts.steerStyle})`,
      id,
      maxSustainedSec,
      peakAbsDeg,
      minSpeed,
      gears: `${minGear}->${maxGear}`,
      recoverFromDeg: startRecDeg,
      recoverSec,
      endSlipRad: Math.abs(getSlipRad(recCar)),
    }
  }

  const recoverFromDeg = Math.abs(getSlipRad(car)) * DEG
  const maxRecTicks = Math.round(1.6 / dt)
  let recoverSec = null
  for (let i = 0; i < maxRecTicks; i++) {
    car.step(idle, 0, 0)
    if (recoverSec === null && Math.abs(getSlipRad(car)) < 0.04) {
      recoverSec = (i + 1) * dt
    }
  }
  const endSlipRad = Math.abs(getSlipRad(car))

  return {
    label: `${id} (${opts.mode}/${opts.steerStyle})`,
    id,
    maxSustainedSec,
    peakAbsDeg,
    minSpeed,
    gears: `${minGear}->${maxGear}`,
    recoverFromDeg,
    recoverSec,
    endSlipRad,
  }
}

const sportCases = [
  { id: 'frs', mode: 'hb', steerStyle: 'hold', startSpeed: 21, hbSec: 0.48, holdSec: 2.0, throttle: 1, counterLevel: 1 },
  { id: 's2000', mode: 'hb', steerStyle: 'hold', startSpeed: 22, hbSec: 0.5, holdSec: 2.0, throttle: 1, counterLevel: 1 },
  { id: 'e46', mode: 'hb', steerStyle: 'hold', startSpeed: 18, hbSec: 0.48, holdSec: 2.0, throttle: 1, counterLevel: 1 },
  { id: 'e46', mode: 'power', steerStyle: 'taps', startSpeed: 15, initSec: 0.85, holdSec: 2.0, throttle: 1 },
  { id: 'z06', mode: 'power', steerStyle: 'neutral', startSpeed: 16, initSec: 0.85, holdSec: 2.0, throttle: 0.9 },
  { id: 'z06', mode: 'power', steerStyle: 'hold', startSpeed: 16, initSec: 0.85, holdSec: 2.0, throttle: 1, counterLevel: 1 },
  { id: 'z3m', mode: 'hb', steerStyle: 'taps', startSpeed: 22, hbSec: 0.44, holdSec: 2.0, throttle: 1 },
  { id: 'miata', mode: 'hb', steerStyle: 'taps', startSpeed: 21, hbSec: 0.52, holdSec: 2.0, throttle: 1 },
]

const sportResults = []
const failures = []
for (const c of sportCases) {
  const r = runSportDrift(c.id, c)
  sportResults.push(r)
  if (r.maxSustainedSec < 0.9) {
    failures.push(`Sport ${r.label}: sustained |slip|>=12deg only ${r.maxSustainedSec.toFixed(2)}s (need >= 0.90s)`)
  }
  if (r.peakAbsDeg < 18) {
    failures.push(`Sport ${r.label}: peak |slip| only ${r.peakAbsDeg.toFixed(1)}deg (need >= 18deg)`)
  }
  if (r.peakAbsDeg >= 58) {
    failures.push(`Sport ${r.label}: spun out, peak |slip|=${r.peakAbsDeg.toFixed(1)}deg (need < 58deg)`)
  }
  if (r.recoverSec === null || r.endSlipRad >= 0.04) {
    failures.push(
      `Sport ${r.label}: lift-off recovery failed (recoverSec=${r.recoverSec}, endSlip=${r.endSlipRad.toFixed(4)}rad, need < 0.04rad within 1.6s)`,
    )
  }
}

// ---------------------------------------------------------------------------
// 2. Assists Off (assists = false) sustained drift with analog counter-steer
// ---------------------------------------------------------------------------
function runAssistsOffDrift(id, opts) {
  const car = makeCar(id, false)
  car.speed = opts.startSpeed ?? 17
  const initDir = 1
  const targetRad = (opts.targetDeg ?? 28) / DEG

  // Initiate slide.
  if (opts.mode === 'power') {
    runTicks(car, opts.initSec ?? 0.6, { gas: true, throttle: 1, steer: initDir })
  } else {
    runTicks(car, 0.12, { gas: true, throttle: 0.7, steer: initDir })
    runTicks(car, opts.hbSec ?? 0.42, { gas: true, throttle: 0.7, hand: true, steer: initDir })
  }

  let peakAbsDeg = 0
  let maxBandSec = 0
  let curBandSec = 0
  let minGear = car.gear
  let maxGear = car.gear
  let sawUpshift = false
  let prevGear = car.gear

  const ticks = Math.round(opts.holdSec / dt)
  for (let i = 0; i < ticks; i++) {
    const slip = getSlipRad(car)
    const cSign = slip === 0 ? -initDir : Math.sign(slip)
    const driftYawRate = -car.spin * cSign // >0 rotating deeper into slide
    const err = Math.abs(slip) - targetRad
    // Analog PD drift controller: counter-steer above target slip, release/turn-in below target.
    const steerMag = clamp((opts.steerOffset ?? 0) + err * (opts.kp ?? 3.0) + driftYawRate * (opts.kd ?? 0.5), -1.0, 1.0)
    const steer = cSign * steerMag
    const throttle = opts.baseThrottle

    car.step({ ...idle, gas: true, throttle, steer }, 0, 0)
    const afterDeg = Math.abs(getSlipRad(car)) * DEG
    peakAbsDeg = Math.max(peakAbsDeg, afterDeg)
    if (car.gear > prevGear) sawUpshift = true
    prevGear = car.gear
    minGear = Math.min(minGear, car.gear)
    maxGear = Math.max(maxGear, car.gear)

    if (afterDeg >= 15 && afterDeg <= 45) {
      curBandSec += dt
      maxBandSec = Math.max(maxBandSec, curBandSec)
    } else {
      curBandSec = 0
    }
  }

  return {
    label: `${id} (assistsOff/${opts.mode})`,
    id,
    maxBandSec,
    peakAbsDeg,
    gears: `${minGear}->${maxGear}`,
    sawUpshift,
  }
}

const offCases = [
  { id: 'frs', mode: 'hb', startSpeed: 18, hbSec: 0.46, holdSec: 3.5, targetDeg: 28, baseThrottle: 1.0, kp: 3.0, kd: 0.5, steerOffset: 0 },
  { id: 's2000', mode: 'hb', startSpeed: 19, hbSec: 0.44, holdSec: 3.5, targetDeg: 28, baseThrottle: 1.0, kp: 4.0, kd: 0.6, steerOffset: -0.2 },
  { id: 'z06', mode: 'power', startSpeed: 16, initSec: 0.65, holdSec: 3.5, targetDeg: 28, baseThrottle: 0.9, kp: 3.0, kd: 0.5, steerOffset: 0 },
]

const offResults = []
for (const c of offCases) {
  const r = runAssistsOffDrift(c.id, c)
  offResults.push(r)
  if (r.maxBandSec < 1.5) {
    failures.push(`AssistsOff ${r.label}: sustained 15..45deg only ${r.maxBandSec.toFixed(2)}s (need >= 1.50s)`)
  }
}

// ---------------------------------------------------------------------------
// 3. Deep-slide continuity (no Ackermann snap-stop bug)
// ---------------------------------------------------------------------------
const deepSlideCar = makeCar('s2000', false)
deepSlideCar.reset({ x: 0, z: 0, yaw: 0 })
// Inject a steep sideways slide: vx = 1.8 m/s (< 2.2), vz = 12 m/s (vTotal ~ 12.13 > 6).
deepSlideCar.vx = 1.8
deepSlideCar.vz = 12.0
deepSlideCar.spin = -0.6
deepSlideCar.syncPolarFromBody()
assert(deepSlideCar.vx < 2.2 && Math.hypot(deepSlideCar.vx, deepSlideCar.vz) > 6, 'deep-slide setup invalid')

let prevV = Math.hypot(deepSlideCar.vx, deepSlideCar.vz)
let maxDrop = 0
let sawLowVxHighV = false
for (let i = 0; i < Math.round(1.5 / dt); i++) {
  const vNowPre = Math.hypot(deepSlideCar.vx, deepSlideCar.vz)
  if (deepSlideCar.vx < 2.2 && vNowPre > 6) sawLowVxHighV = true
  deepSlideCar.step({ ...idle, gas: true, throttle: 0.5, steer: 1 }, 0, 0)
  const vNow = Math.hypot(deepSlideCar.vx, deepSlideCar.vz)
  maxDrop = Math.max(maxDrop, prevV - vNow)
  prevV = vNow
}
if (!sawLowVxHighV) failures.push('Deep-slide test failed to hit vx < 2.2 while vTotal > 6')
if (maxDrop > 1.5) failures.push(`Deep-slide snap-stop: single-tick vTotal drop ${maxDrop.toFixed(3)} m/s (> 1.5)`)

// ---------------------------------------------------------------------------
// 4. Grip driving invariance
// ---------------------------------------------------------------------------
const gripResults = []
const normalCars = ['frs', 's2000', 'e46', 'e90', 'z3m', 'miata', 'z06', 'prius', 'etron', 'r1s', 'crown', 'tundra']
for (const id of normalCars) {
  const car = makeCar(id, true)
  const r30 = car.steeringRange(30)
  const r8 = car.steeringRange(8)
  if (!(r30 < r8 * 0.4)) {
    failures.push(`Grip ${id}: steeringRange(30)=${r30.toFixed(4)} not < 0.4 * steeringRange(8)=${(r8 * 0.4).toFixed(4)}`)
  }
  car.reset({ x: 0, z: 0, yaw: 0 })
  car.speed = 60 / mph
  let peakCoastSlip = 0
  for (let i = 0; i < Math.round(1.2 / dt); i++) {
    car.step({ ...idle, steer: 1 }, 0, 0)
    peakCoastSlip = Math.max(peakCoastSlip, Math.abs(angle(car.yaw - car.course)))
  }
  gripResults.push({ id, ratio: Number((r30 / r8).toFixed(3)), peakCoastSlip: Number(peakCoastSlip.toFixed(4)) })
  if (peakCoastSlip >= 0.115) {
    failures.push(`Grip ${id}: 60 mph coast turn slip ${peakCoastSlip.toFixed(4)} rad >= 0.115 rad`)
  }
}

console.log(
  JSON.stringify(
    {
      sport: sportResults.map((r) => ({
        label: r.label,
        sustained12s: Number(r.maxSustainedSec.toFixed(2)),
        peakDeg: Number(r.peakAbsDeg.toFixed(1)),
        minSpeed: Number(r.minSpeed.toFixed(1)),
        gears: r.gears,
        recoverFromDeg: Number(r.recoverFromDeg.toFixed(1)),
        recoverSec: r.recoverSec === null ? null : Number(r.recoverSec.toFixed(2)),
        endSlipRad: Number(r.endSlipRad.toFixed(4)),
      })),
      assistsOff: offResults.map((r) => ({
        label: r.label,
        band15to45s: Number(r.maxBandSec.toFixed(2)),
        peakDeg: Number(r.peakAbsDeg.toFixed(1)),
        gears: r.gears,
        sawUpshift: r.sawUpshift,
      })),
      deepSlide: { sawLowVxHighV, maxTickDropMs: Number(maxDrop.toFixed(4)) },
      grip: gripResults,
      failures,
    },
    null,
    2,
  ),
)

if (failures.length > 0) {
  console.error(`\nDRIFT CHECK FAILED (${failures.length}):\n- ${failures.join('\n- ')}`)
  process.exit(1)
}
console.log('\nDRIFT CHECK PASSED')
