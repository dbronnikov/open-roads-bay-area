import { wrap, degrees } from './world.mjs'

const idle = Object.freeze({ steer: 0, hand: false, gas: false, brake: false })
const gas = { ...idle, gas: true }, stop = { ...idle, brake: true }
const epsilon = 1e-8
const mile = 1609.344
const fpsList = [5, 30, 60, 144]

export async function engine(root, preview) {
  const [{ Car, dt }, { vehicles, mph }, { DriveClock }, { BarrierContact, BarrierGrid }] =
    await Promise.all(['drive', 'vehicles', 'drivingInput', 'barrier'].map(f => import(new URL('src/' + f + '.ts', root))))
  if (dt !== 1 / 120 || !Number.isFinite(mph) || Math.abs(100 / mph - 44.704) > 0.0001)
    throw Error('Expected 120 Hz and international mph conversion')
  const SimV2 = preview && (await import(new URL('preview/simV2.ts', root))).SimV2
  if (preview && typeof SimV2 !== 'function') throw Error('Missing standalone SimV2 constructor')
  const ids = vehicles.map(v => v.id)
  if (!ids.length || ids.some(id => typeof id !== 'string' || !id) || new Set(ids).size !== ids.length)
    throw Error('Empty or duplicate vehicle IDs')

  const grid = new BarrierGrid()
  for (let z = -500; z < 25; z += 5) grid.add(0, z, 0, z + 5, 0.1)

  function measure(spec, mode, world) {
    const carAt = (speed = 0, yaw = 0, x = 0) => {
      const car = preview && mode === 'sim' ? new SimV2(spec) : new Car(spec, mode)
      if (car.handling !== mode || car.spec.id !== spec.id) throw Error('Unexpected mode or car')
      car.reset({ x, yaw, z: 0 })
      car.speed = speed / mph
      return car
    }
    const tick = (c, input) => {
      c.step(input, 0, 0)
      if (!Number.isFinite(c.x + c.z + c.odometer + c.speed + c.yaw + c.spin + c.course + c.rack + c.wheel))
        throw Error('Nonfinite chassis state')
    }
    function straight() {
      const launch = carAt(), brake = carAt(60), lift = carAt(60)
      let ticks = 0, thirty = 0, halt = 0, brakeGain = 0, liftGain = 0
      while (launch.speed * mph < 60 && ticks < 30 / dt) {
        tick(launch, gas)
        ticks++
        if (!thirty && launch.speed * mph >= 30) thirty = ticks
      }
      while (brake.speed > 0 && halt < 10 / dt) {
        const before = brake.speed
        tick(brake, stop)
        brakeGain = Math.max(brakeGain, brake.speed - before)
        halt++
      }
      const coastMph = []
      for (let i = 1; i <= 5 / dt; i++) {
        const before = lift.speed
        tick(lift, idle)
        liftGain = Math.max(liftGain, lift.speed - before)
        if (i % 120 === 0) coastMph.push(lift.speed * mph)
      }
      return { t30: thirty * dt, t60: ticks * dt, reached: launch.speed * mph >= 60,
        launchM: -launch.z, brakeM: -brake.z, brakeS: halt * dt, stopped: brake.speed === 0,
        brakeGain, liftGain, coastMph, lift5: coastMph.at(-1), coastM: -lift.z }
    }

    function turn(side) {
      const car = carAt(60)
      let threshold = 0, peakSlip = 0, g = 0, peakSpin = 0
      for (let i = 1; i <= 120; i++) {
        const course = car.course
        tick(car, { ...idle, steer: side })
        if (!threshold && side * car.spin * degrees >= 5) threshold = i
        peakSlip = Math.max(peakSlip, Math.abs(wrap(car.yaw - car.course)) * degrees)
        peakSpin = Math.max(peakSpin, side * car.spin * degrees)
        g = side * car.speed * wrap(car.course - course) / (dt * 9.81)
      }
      const yaw = side * car.yaw * degrees
      const offset = side * car.x
      let lastLoose = 0
      for (let i = 1; i <= 240; i++) {
        tick(car, idle)
        if (Math.abs(car.spin) > 0.03 || Math.abs(wrap(car.course - car.yaw)) > 0.015) lastLoose = i
      }
      return { onsetMs: threshold * dt * 1000, peakSpin, yaw, offset, peakSlip, g,
        settleS: (lastLoose + 1) * dt, residualSpin: Math.abs(car.spin), residualSlip: Math.abs(wrap(car.course - car.yaw)) }
    }

    function scrape() {
      const car = carAt(32 * mph, 5 / degrees, -1.5)
      const contact = new BarrierContact()
      let touches = 0, blows = 0, minSpeed = Infinity, retention = 0, minGap = Infinity, gain = 0
      let along = 0, exit = 0, holdTouches = 0
      for (let i = 1; i <= 756; i++) {
        tick(car, i <= 600 ? { ...gas, steer: 1 } : { ...idle, steer: -1 })
        const before = car.speed
        contact.candidates.length = 0
        grid.collect(car.x, car.z, contact.candidates)
        const strike = contact.resolve(car)
        if (strike >= 0) {
          if (!touches) retention = car.speed / before
          touches++
        }
        if (strike > 1.2) blows++
        gain = Math.max(gain, Math.abs(car.speed) - Math.abs(before))
        exit = -car.x - spec.width / 2 - 0.1 - Math.abs(Math.sin(car.yaw)) * (spec.length - spec.width) / 2
        minGap = Math.min(minGap, exit)
        if (i <= 600) minSpeed = Math.min(minSpeed, car.speed)
        if (i === 600) { along = -car.z; holdTouches = touches }
      }
      return { holdTouches, blows, minSpeed, retention, minGap, gain, along, exit }
    }

    function cruise(fps) {
      // Follow a HUD target with normal throttle only. The initial pose and
      // speed are seeded once. Never pin speed or overwrite position per tick.
      const car = carAt(100), clock = new DriveClock(), target = 100 / mph
      let ticks = 0, maxMphError = 0, throttle = 0.35
      for (let i = 0; i < 36 * fps; i++) {
        const count = clock.ticks(1 / fps)
        if (!Number.isSafeInteger(count) || count < 0 || count > 60) throw Error('Invalid clock tick count')
        for (let k = 0; k < count; k++) {
          const before = car.speed
          tick(car, { ...gas, throttle })
          maxMphError = Math.max(maxMphError, Math.abs(car.speed * mph - 100))
          throttle = Math.max(0, Math.min(1, throttle + 0.4 * (target - car.speed) - 8 * (car.speed - before)))
          ticks++
        }
      }
      return { fps, ticks, maxMphError, distance: -car.z, lateral: car.x, odometer: car.odometer,
        error: -car.z - mile, odoError: car.odometer - mile }
    }

    // Keep numeric configuration even when a test never reaches a limiter.
    const tuning = Object.fromEntries(Object.entries(spec).filter(([key]) =>
      !['id', 'make', 'model', 'year', 'color', 'engine', 'feel'].includes(key)))
    const result = { tuning, id: spec.id, name: [spec.year, spec.make, spec.model].join(' '), mode,
      drive: spec.drive, hp: spec.power }
    const cases = {
      straight, right: () => turn(1), left: () => turn(-1), scrape,
      mile: () => fpsList.map(cruise),
      park: () => [-1, 1].map(side => world.park(carAt(), dt, side)),
      sierra: () => world.descent(carAt(), dt),
    }
    const errors = []
    for (const [name, test] of Object.entries(cases)) {
      try {
        const value = test()
        JSON.stringify(value, (k, v) => {
          if (v === undefined || (typeof v === 'number' && !Number.isFinite(v))) throw Error('Invalid ' + k)
          return v
        })
        result[name] = value
      } catch (error) {
        errors.push(name + ' • ' + error.message)
      }
    }
    result.errors = errors
    return result
  }

  return { vehicles, measure }
}

export function checks(row) {
  const issues = [...row.errors]
  const require = (ok, message) => { if (!ok) issues.push(message) }
  const { straight: s, left, right, scrape: r, mile: m, sierra: h, park } = row
  require(s && left && right && r && h, 'Incomplete maneuver set')
  require(m?.length === fpsList.length && m.every((c, i) => c.fps === fpsList[i]), 'Missing frame rate')
  require(park?.length === 2 && park[0].side === -1 && park[1].side === 1, 'Missing bay side')
  if (s) {
    require(s.reached && s.t30 > 0 && s.t30 < s.t60 && s.launchM > 0, 'Launch failed')
    require(s.stopped && s.brakeM > 24 && s.brakeM < 55 && s.brakeGain <= epsilon, 'Stop outside envelope')
    require(s.liftGain <= epsilon && s.lift5 >= 0 && s.lift5 < 60, 'Unexpected lift-off')
  }
  for (const t of [left, right]) if (t) {
    require(t.onsetMs > 0 && t.offset > 0 && t.yaw > 0 && t.g > 0 && (row.mode !== 'sim' || t.g < 1.18),
      'Turn-in or cornering force')
    require(t.residualSpin < 0.03 && t.residualSlip < 0.015, 'Unsettled after release')
  }
  if (left && right) require(Math.abs(left.yaw - right.yaw) < 0.1, 'Left/right asymmetry')
  if (r) {
    require(r.minGap >= -1e-6 && r.gain <= epsilon, 'Rail penetration or impact speed gain')
    require(r.holdTouches >= 40 && r.blows <= 2 && r.minSpeed > 20 && r.along > 125 &&
      r.retention > 0.94, 'Rail rebound or snag')
    require(r.exit > 0.5, 'Rail exit clearance must exceed 0.50 m')
  }
  if (m) {
    require(m.every(c => c.ticks === 4320 && c.maxMphError < 0.5 && Math.abs(c.error) < 0.1 &&
      Math.abs(c.odoError) < 0.1 && Math.abs(c.distance - c.odometer) < 1e-6 &&
      Math.abs(c.distance - m[0].distance) < 1e-6 && Math.abs(c.lateral) < 1e-6), '100 mph mile or frame cadence')
  }
  if (h) require(h.complete && h.metres > 5800 && h.minEdge >= 0 && h.offTicks === 0 &&
    h.maxSlip < 25 && h.maxSpin < 100 && h.distanceToGoal < 2, 'Sierra departure, spin or missed stop')
  if (park) for (const p of park) {
    require(p.stopped > 0 && p.reversed > p.stopped && p.delay >= 0.17 && p.delay <= 0.35 && p.steering && p.end > p.reversed &&
      p.ticks - p.end >= 120 && p.speed === 0 && p.drift < 0.01 && p.travel > 10 &&
      !p.hit && p.inside && p.minSide > 0 && Math.abs(p.u) <= 0.35 && Math.abs(p.v - 4.91) < 0.6 &&
      p.headingError < 5, 'Reverse parking from side ' + p.side)
  }
  return [...new Set(issues)]
}
