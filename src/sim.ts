// 4-wheel sprung-body Pacejka simulation with 6-DOF chassis (heave/pitch/roll),
// 4-corner spring-damper + ARBs, Ackermann steering, drivetrain/LSD, and ABS.
// Pure math (no DOM/WebGL) so Node 24 TS-stripping runs it directly.
import { clamp, lerp, type Car, type Controls } from './drive.ts'
import { tireForces, type TireSpec } from './tires.ts'
import { getProfile } from './drivetrain.ts'
import type { Vehicle } from './vehicles.ts'

const SUBSTEPS = 2
const SUB_DT = 1 / 120 / SUBSTEPS
const G = 9.81
const follow = (value: number, goal: number, rate: number, stepDt = SUB_DT) =>
  lerp(value, goal, 1 - Math.exp(-stepDt * rate))

export interface ChassisParams {
  frontBias: number
  frontAxle: number
  rearAxle: number
  cgHeight: number
  Iz: number
  Ipitch: number
  Iroll: number
  kSpring: [number, number, number, number]
  cDamper: [number, number, number, number]
  cStatic: [number, number, number, number]
  kArbFront: number
  kArbRear: number
  travel: number
  wheelInertia: number
  tireFront: TireSpec
  tireRear: TireSpec
  // Wheel coordinates relative to CG: [forward, right]
  coords: [[number, number], [number, number], [number, number], [number, number]]
}

// Static front weight distribution tuned per vehicle architecture.
function frontWeightBias(spec: Vehicle): number {
  const id: string = spec.id
  if (id === 'nsx91') return 0.42 // mid-engine
  if (id === 'gt310') return 0.38 // rear-engine
  if (id === 'sti04') return 0.58 // AWD front-biased boxer
  if (id === 'tundra') return 0.55
  if (id === '135i') return 0.52
  if (spec.drive === 'FWD') return 0.58
  if (spec.drive === 'RWD') return 0.5
  return 0.52
}

export function deriveChassis(spec: Vehicle): ChassisParams {
  const m = spec.mass
  const L = spec.wheelbase
  const T = spec.track
  const R = spec.tireRadius
  const frontBias = frontWeightBias(spec)
  const frontAxle = L * (1 - frontBias)
  const rearAxle = L * frontBias
  const cgHeight = clamp(spec.height * 0.345, 0.41, 0.78)
  const Iz = (m * (spec.length ** 2 + spec.width ** 2)) / 11.5
  const Ipitch = m * L * L * 0.24
  const Iroll = m * T * T * 0.28

  // Suspension natural frequency scales inversely with body roll tuning.
  const freq = clamp(2.15 / Math.sqrt(spec.roll), 1.35, 2.35)
  const w0 = 2 * Math.PI * freq
  const zeta = 0.46
  const mF = (m * frontBias) / 2
  const mR = (m * (1 - frontBias)) / 2
  const kF = mF * w0 * w0
  const kR = mR * w0 * w0
  const cF = 2 * zeta * Math.sqrt(kF * mF)
  const cR = 2 * zeta * Math.sqrt(kR * mR)
  const cStaticF = (mF * G) / kF
  const cStaticR = (mR * G) / kR

  const arbBase = 0.55 * (kF + kR) * 0.5
  const rearShare = clamp(0.32 + (spec.rotation - 0.5) * 0.32, 0.24, 0.62)
  const kArbFront = arbBase * (1 - rearShare)
  const kArbRear = arbBase * rearShare

  const travel = spec.height > 1.6 ? 0.14 : 0.095
  const wheelInertia = Math.max(2.0, 0.5 * (spec.height > 1.6 ? 34 : 24) * R * R)

  // Map nominal grip rating onto physical peak friction coefficient mu.
  const baseMu = clamp(0.68 + spec.grip * 0.042, 0.86, 1.32)
  const peakAngle = clamp(0.165 - spec.grip * 0.0025, 0.125, 0.16)
  // Rear-biased sports cars (NSX, GT3) run staggered rear tire width for extra rear grip.
  const id: string = spec.id
  const staggeredRear = id === 'gt310' ? 1.1 : id === 'nsx91' ? 1.06 : 1.0
  const rearMuScale =
    (spec.drive === 'RWD' ? clamp(1.03 - (spec.rotation - 0.9) * 0.08, 0.95, 1.04) : 1.0) * staggeredRear
  const longBias = spec.drive === 'AWD' || spec.drive === '4WD' ? 1.14 : 1.12
  const tireFront: TireSpec = {
    mu: baseMu,
    peakSlipRatio: 0.12,
    peakSlipAngle: peakAngle * (spec.drive === 'AWD' || spec.drive === '4WD' ? 0.96 : 0.94),
    B: 1.48,
    C: 1.46,
    E: 0.35,
    loadSensitivity: 0.11,
    refLoad: mF * G,
    longBias,
  }
  const tireRear: TireSpec = {
    mu: baseMu * rearMuScale,
    peakSlipRatio: 0.12,
    peakSlipAngle: peakAngle * (spec.drive === 'RWD' ? 1.05 : 0.98),
    B: 1.42,
    C: 1.44,
    E: 0.35,
    loadSensitivity: 0.11,
    refLoad: mR * G,
    longBias: longBias + 0.02,
  }

  return {
    frontBias,
    frontAxle,
    rearAxle,
    cgHeight,
    Iz,
    Ipitch,
    Iroll,
    kSpring: [kF, kF, kR, kR],
    cDamper: [cF, cF, cR, cR],
    cStatic: [cStaticF, cStaticF, cStaticR, cStaticR],
    kArbFront,
    kArbRear,
    travel,
    wheelInertia,
    tireFront,
    tireRear,
    coords: [
      [frontAxle, -T / 2], // FL
      [frontAxle, T / 2], // FR
      [-rearAxle, -T / 2], // RL
      [-rearAxle, T / 2], // RR
    ],
  }
}

export function stepSim(
  car: Car,
  input: Controls,
  off: number,
  grade: number,
  surface?: (x: number, z: number) => number,
) {
  const gasIn = clamp(typeof input.gas === 'boolean' ? (input.gas ? (input.throttle ?? 1) : 0) : Number(input.gas), 0, 1)
  const brakeIn = clamp(
    typeof input.brake === 'boolean' ? (input.brake ? (input.pressure ?? 1) : 0) : Number(input.brake),
    0,
    1,
  )
  const handIn = clamp(typeof input.hand === 'boolean' ? (input.hand ? 1 : 0) : Number(input.hand), 0, 1)
  const steerIn = clamp(input.steer, -1, 1)

  const spec = car.spec
  const ch = car.getChassis()
  const dtDrive = car.getDrivetrain()
  const prevDh = car.getPrevDh()
  const p = getProfile(spec)
  const m = spec.mass
  const R = spec.tireRadius
  const allWheel = spec.drive === 'AWD' || spec.drive === '4WD'
  const surfaceGrip = 1 - off * (allWheel ? 0.2 : 0.32)

  for (let stepIdx = 0; stepIdx < SUBSTEPS; stepIdx++) {
    const v = Math.abs(car.vx)
    const sign = v < 0.005 ? 0 : Math.sign(car.vx)
    const reversing = brakeIn > 0.05 && (car.vx < -0.005 || (v <= 0.02 && car.stopTime > 0.22))
    const brakeOpposes = (brakeIn > 0.05 && sign > 0) || (gasIn > 0.05 && sign < 0)
    const throttle = brakeOpposes ? 0 : reversing ? brakeIn : gasIn
    const brakePedal = brakeOpposes ? (sign > 0 ? brakeIn : gasIn) : 0
    const coast = throttle <= 0.01 && brakePedal <= 0.01 && handIn <= 0.01
    car.throttleLoad = throttle
    car.setLastThrottle(throttle)
    car.brakePressure = follow(car.brakePressure, brakePedal, brakePedal ? 13 : 22)

    if (brakeOpposes || brakeIn <= 0.05) car.stopTime = 0
    else if (v <= 0.02) car.stopTime += SUB_DT

    car.braking =
      handIn > 0.05 ||
      brakeOpposes ||
      (brakeIn > 0.05 && v < 0.1) ||
      (coast && spec.regen > 1.3 && v > 1)

    // Steering rack & Ackermann wheel angles.
    const response = spec.steering * (!steerIn ? 2 : steerIn * car.rack < 0 ? 1.9 : 1)
    car.rack = lerp(car.rack, steerIn, 1 - Math.exp(-response * SUB_DT))
    const centerSteer = car.rack * car.steeringRange(v)
    car.wheel = centerSteer
    let deltaFL = centerSteer
    let deltaFR = centerSteer
    if (Math.abs(centerSteer) > 1e-4) {
      const turnR = spec.wheelbase / Math.tan(centerSteer)
      deltaFL = Math.atan(spec.wheelbase / (turnR + spec.track * 0.5))
      deltaFR = Math.atan(spec.wheelbase / (turnR - spec.track * 0.5))
    }
    const deltas = [deltaFL, deltaFR, 0, 0]

    // Sample 4 wheel ground heights for true pitch, bank, and bump excitation.
    let roadPitch = Math.atan(grade)
    let roadRoll = 0
    const dh = [0, 0, 0, 0]
    if (surface) {
      const sin = Math.sin(car.yaw)
      const cos = Math.cos(car.yaw)
      const hs = [0, 0, 0, 0]
      for (let i = 0; i < 4; i++) {
        const [rf, rx] = ch.coords[i]
        const wx = car.x + rf * sin + rx * cos
        const wz = car.z - rf * cos + rx * sin
        hs[i] = surface(wx, wz)
      }
      const hFront = (hs[0] + hs[1]) * 0.5
      const hRear = (hs[2] + hs[3]) * 0.5
      const hLeft = (hs[0] + hs[2]) * 0.5
      const hRight = (hs[1] + hs[3]) * 0.5
      roadPitch = Math.atan2(hFront - hRear, spec.wheelbase)
      roadRoll = Math.atan2(hLeft - hRight, spec.track)
      const hMean = (hs[0] + hs[1] + hs[2] + hs[3]) * 0.25
      for (let i = 0; i < 4; i++) {
        const [rf, rx] = ch.coords[i]
        const plane = hMean + Math.tan(roadPitch) * rf - Math.tan(roadRoll) * rx
        dh[i] = clamp(hs[i] - plane, -0.14, 0.14)
      }
    }

    // 4-corner suspension forces + anti-roll bars.
    const comp = [0, 0, 0, 0]
    const compVel = [0, 0, 0, 0]
    for (let i = 0; i < 4; i++) {
      const [rf, rx] = ch.coords[i]
      comp[i] = ch.cStatic[i] - car.heave - rf * car.pitch - rx * car.roll + dh[i]
      const dhDot = (dh[i] - prevDh[i]) / SUB_DT
      prevDh[i] = dh[i]
      compVel[i] = -car.heaveVel - rf * car.pitchVel - rx * car.rollVel + dhDot
    }
    const arbF = ch.kArbFront * (comp[0] - comp[1])
    const arbR = ch.kArbRear * (comp[2] - comp[3])
    const arb = [arbF, -arbF, arbR, -arbR]
    const loads = [0, 0, 0, 0]
    let fHeave = -m * G
    let tPitchSusp = 0
    let tRollSusp = 0
    for (let i = 0; i < 4; i++) {
      const raw = ch.kSpring[i] * comp[i] + ch.cDamper[i] * compVel[i] + arb[i]
      const excess = Math.max(0, comp[i] - ch.cStatic[i] - ch.travel)
      const bump = excess * ch.kSpring[i] * 3.5
      const f = Math.max(0, raw + bump)
      loads[i] = f
      const w = car.wheels[i]
      w.load = f
      w.steer = deltas[i]
      w.offset = clamp(comp[i] - ch.cStatic[i], -ch.travel, ch.travel)
      const [rf, rx] = ch.coords[i]
      fHeave += f
      tPitchSusp += rf * f
      tRollSusp += rx * f
    }

    // Smooth slide state tracks handbrake / RWD power-on rotation.
    const push = clamp((v - 3.5) / 7, 0, 1)
    const loadSlide = throttle > 0.05 && !brakeOpposes ? push * car.rack * car.rack : 0
    const targetSlide =
      handIn > 0.05
        ? handIn * push * Math.min(1, 0.46 + 0.54 * spec.rotation)
        : spec.drive === 'RWD'
          ? 0.16 * spec.rotation * loadSlide
          : 0
    car.slide = lerp(car.slide, targetSlide, 1 - Math.exp(-SUB_DT * (handIn > 0.05 ? 9 : 3.3)))

    // Drivetrain torque per wheel (N·m).
    const omegas = [
      car.wheels[0].omega,
      car.wheels[1].omega,
      car.wheels[2].omega,
      car.wheels[3].omega,
    ]
    const driveT = dtDrive.step(
      SUB_DT,
      spec,
      reversing ? brakeIn : throttle,
      reversing,
      omegas,
      car.vx,
      car.assists,
    )
    car.rpm = dtDrive.rpm
    car.gear = dtDrive.gear
    car.redline = dtDrive.redline
    car.shiftCut = dtDrive.shiftTimer > 0

    // Brake & handbrake torques with optional ABS.
    const maxBrakeT = spec.brake * m * R * 1.12
    const frontBrakeT = maxBrakeT * 0.65 * 0.5 * brakePedal
    const rearBrakeT = maxBrakeT * 0.35 * 0.5 * brakePedal
    const handBrakeT = maxBrakeT * 0.72 * handIn

    // Evaluate Pacejka tire forces for all 4 wheels.
    let totalFx = 0
    let totalFz = 0
    let yawTorque = 0
    let maxSkid = 0
    for (let i = 0; i < 4; i++) {
      const w = car.wheels[i]
      const [rf, rx] = ch.coords[i]
      const d = deltas[i]
      const cd = Math.cos(d)
      const sd = Math.sin(d)
      const vf = car.vx - car.spin * rx
      const vr = car.vz + car.spin * rf
      const vLong = vf * cd + vr * sd
      const vLat = -vf * sd + vr * cd

      const tireSpec = i < 2 ? ch.tireFront : ch.tireRear
      let gripScale = surfaceGrip
      if (i >= 2 && handIn > 0.05) {
        const drop = spec.drive === 'AWD' || spec.drive === '4WD' ? 0.33 : 0.31 - 0.05 * Math.min(spec.rotation, 1.3)
        gripScale *= lerp(1, drop, handIn)
      }
      const f = tireForces(vLong, vLat, w.omega, R, loads[i], gripScale, tireSpec)
      w.slipAngle = f.slipAngle
      w.slipRatio = f.slipRatio
      w.skid = f.skid
      if (i >= 2) maxSkid = Math.max(maxSkid, f.skid)

      // ABS modulates brake torque if a wheel starts locking up.
      let tBrake = i < 2 ? frontBrakeT : rearBrakeT + handBrakeT
      if (car.assists && i < 2 && brakePedal > 0.1 && f.slipRatio < -0.15 && v > 2) {
        tBrake *= clamp(1 + (f.slipRatio + 0.15) * 4, 0.25, 1)
      }
      if (car.assists && i >= 2 && handIn <= 0.05 && brakePedal > 0.1 && f.slipRatio < -0.15 && v > 2) {
        tBrake *= clamp(1 + (f.slipRatio + 0.15) * 4, 0.3, 1)
      }

      // Cap tire longitudinal force to the physical torque source:
      // caliper + engine/regen torque during braking, or commanded axle torque
      // during propulsion (eliminating stiff low-speed wheel-slip phantom force).
      let wheelFx = f.fx
      if (brakePedal > 0.01 && wheelFx * Math.sign(vLong) < 0 && driveT[i] <= 0) {
        const capF = (tBrake + -driveT[i]) / R
        if (Math.abs(wheelFx) > capF) wheelFx = Math.sign(wheelFx) * capF
      } else if (driveT[i] !== 0 && wheelFx * driveT[i] > 0 && Math.abs(w.omega * R) > Math.abs(vLong)) {
        const capF = Math.abs(driveT[i]) / R
        if (Math.abs(wheelFx) > capF) wheelFx = Math.sign(wheelFx) * capF
      }

      // Integrate wheel spin using the same wheelFx applied to the chassis (Newton's 3rd law),
      // with semi-implicit rollOmega clamping so low-speed stiffness never rings.
      const rollOmega = vLong / R
      let omegaFree = w.omega + (driveT[i] / ch.wheelInertia) * SUB_DT
      const dTire = ((-wheelFx * R) / ch.wheelInertia) * SUB_DT
      if ((omegaFree - rollOmega) * (omegaFree + dTire - rollOmega) <= 0) {
        omegaFree = rollOmega
      } else {
        omegaFree += dTire
      }
      if (Math.abs(driveT[i]) < 1 && tBrake < 1) {
        omegaFree = lerp(omegaFree, rollOmega, 1 - Math.exp(-SUB_DT * 35))
      }
      const dBrake = (tBrake / ch.wheelInertia) * SUB_DT
      if (Math.abs(omegaFree) <= dBrake) w.omega = 0
      else w.omega = omegaFree - Math.sign(omegaFree) * dBrake
      w.angle += w.omega * SUB_DT

      // Rotate tire forces back to chassis frame.
      const Ff = wheelFx * cd - f.fy * sd
      const Fr = wheelFx * sd + f.fy * cd
      totalFx += Ff
      totalFz += Fr
      yawTorque += rf * Fr - rx * Ff + f.aligning
    }

    // Aerodynamic drag, rolling resistance, and off-road resistance.
    const aeroDrag = 0.613 * spec.aero * car.vx * Math.abs(car.vx)
    const rolling = m * (0.26 + (coast ? 0.31 : 0))
    const offDrag = m * off * (allWheel ? 0.66 : 1) * (2.2 + 0.025 * car.vx * car.vx)
    const resist = aeroDrag + (v > 0.05 ? sign * (rolling + offDrag) : 0)
    totalFx -= resist

    // Gravity along terrain pitch & cross-slope bank.
    const holdBrake = brakeIn > 0.05 && v < 0.15 && Math.abs(roadPitch) < 0.25
    if (!holdBrake) totalFx -= m * G * Math.sin(roadPitch)
    totalFz += m * G * Math.sin(roadRoll)

    // Sport stability / yaw-damping assist.
    if (car.assists && handIn <= 0.05 && v > 4) {
      const slip = Math.atan2(car.vz, Math.abs(car.vx))
      if (Math.abs(slip) > 0.06) {
        yawTorque += slip * ch.Iz * (4.5 + 3.5 * clamp(Math.abs(slip) / 0.3, 0, 1))
      }
      if ((coast && Math.abs(steerIn) < 0.1) || steerIn * car.spin < 0) {
        yawTorque -= car.spin * ch.Iz * (coast ? 2.4 : 4.2)
      }
    }
    yawTorque -= car.spin * ch.Iz * (0.45 + (coast ? 0.45 : 0)) * clamp((v - 2) / 5, 0, 1)

    if (spec.drive === 'FWD' && throttle > 0.1 && push > 0.2) {
      yawTorque *= 1 - 0.16 * throttle * push
    }
    if (spec.drive === 'RWD' && throttle > 0.2 && car.slide > 0.05 && handIn <= 0.05) {
      yawTorque += Math.sign(car.rack) * car.slide * ch.Iz * 0.5
    }
    if (handIn > 0.05 && v > 4 && Math.abs(car.rack) > 0.05) {
      const spinCap = clamp(1 - Math.abs(car.spin) / 1.45, 0, 1)
      yawTorque += Math.sign(car.rack) * handIn * push * spinCap * ch.Iz * (0.48 + 0.25 * spec.rotation)
    }

    // Integrate body-frame velocities with Coriolis coupling.
    const nextVx = car.vx + (totalFx / m + car.spin * car.vz) * SUB_DT
    const nextVz = car.vz + (totalFz / m - car.spin * car.vx) * SUB_DT
    const nextSpin = clamp(car.spin + (yawTorque / ch.Iz) * SUB_DT, -3.5, 3.5)

    // Clean dead-stop snap when braking or coasting to rest.
    if (
      (brakeOpposes && sign * nextVx <= 0) ||
      (coast && v < 0.08 && Math.abs(nextVx) < 0.08 && Math.abs(roadPitch) < 0.02)
    ) {
      car.vx = 0
      if (Math.abs(nextVz) < 0.2) car.vz = 0
      for (const w of car.wheels) w.omega = 0
    } else {
      car.vx = clamp(nextVx, -10, spec.topSpeed)
      car.vz = nextVz
    }
    if (Math.abs(car.vx) < 0.06 && Math.abs(roadRoll) < 0.01 && Math.abs(car.vz) < 0.12) {
      car.vz = 0
      car.spin = 0
    } else {
      car.spin = nextSpin
    }

    // Sprung-body heave, pitch (dive/squat), and roll (cornering lean).
    const accelLong = clamp(totalFx / m, -14, 14)
    const accelLat = clamp(totalFz / m, -14, 14)
    const rollVisual = spec.roll
    const heaveAcc = fHeave / m
    const pitchAcc = (m * accelLong * ch.cgHeight * (0.65 + 0.35 * rollVisual) + tPitchSusp) / ch.Ipitch
    const rollAcc = (m * accelLat * ch.cgHeight * (0.65 + 0.35 * rollVisual) + tRollSusp) / ch.Iroll
    car.heaveVel = (car.heaveVel + heaveAcc * SUB_DT) * 0.985
    car.pitchVel = (car.pitchVel + pitchAcc * SUB_DT) * 0.975
    car.rollVel = (car.rollVel + rollAcc * SUB_DT) * 0.975
    car.heave = clamp(car.heave + car.heaveVel * SUB_DT, -ch.travel, ch.travel)
    car.pitch = clamp(car.pitch + car.pitchVel * SUB_DT, -0.05, 0.05)
    car.roll = clamp(car.roll + car.rollVel * SUB_DT, -0.065, 0.065)

    // Integrate world pose.
    const sin = Math.sin(car.yaw)
    const cos = Math.cos(car.yaw)
    const wx = car.vx * sin + car.vz * cos
    const wz = -car.vx * cos + car.vz * sin
    car.x += wx * SUB_DT
    car.z += wz * SUB_DT
    car.setYawRaw(car.yaw + car.spin * SUB_DT)
    car.odometer += Math.hypot(wx, wz) * SUB_DT

    // Blend smoothly into pure kinematic Ackermann below ~2.2 m/s so tight
    // parking maneuvers match the vehicle's exact curb-to-curb turning circle.
    if (v < 2.2 && handIn <= 0.05 && Math.abs(centerSteer) > 1e-4) {
      const kYaw = (car.vx * Math.tan(centerSteer)) / spec.wheelbase
      const kBlend = clamp((2.2 - v) / 1.2, 0, 1)
      car.spin = lerp(car.spin, kYaw, kBlend * 0.65)
      car.vz *= 1 - kBlend * 0.65
    }

    // Track smoothed body accelerations for HUD/telemetry/tests.
    car.longitudinal = follow(car.longitudinal, Math.hypot(car.vx, car.vz) > 0.05 ? totalFx / m : 0, 10)
    car.lateral = follow(car.lateral, totalFz / m, 12)

    const vTotal = Math.hypot(car.vx, car.vz)
    const slipAngle = vTotal > 0.6 ? Math.abs(Math.atan2(car.vz, Math.abs(car.vx))) : 0
    const rawDrift = push * clamp((slipAngle - 0.095) * 2.75 + maxSkid * 0.28, 0, 1)
    car.drift = lerp(car.drift, rawDrift, 1 - Math.exp(-SUB_DT * 14))

    if (p.kind !== 'ice' && car.vx > spec.topSpeed) car.vx = spec.topSpeed
  }

  // Sync polar (speed, course) from body-frame (vx, vz) without triggering external reset hooks.
  car.syncPolarFromBody()
}
