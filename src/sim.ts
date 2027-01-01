// 4-wheel sprung-body Pacejka simulation with 6-DOF chassis (heave/pitch/roll),
// 4-corner spring-damper + ARBs, camber thrust, Ackermann + slip-aware steering,
// drivetrain/LSD/torque vectoring, drift envelope, ABS, and road banking.
// Pure math (no DOM/WebGL) so Node 24 TS-stripping runs it directly.
import { clamp, lerp, type Car, type Controls } from './drive.ts'
import {
  TIRE_COMPOUNDS,
  defaultTireCompound,
  tireForces,
  type TireCompoundId,
  type TireSpec,
} from './tires.ts'
import { getProfile } from './drivetrain.ts'
import { stepBrakeThermal, surfaceModifiers } from './surfacePhysics.ts'
import type { Vehicle } from './vehicles.ts'

const SUBSTEPS = 2
const SUB_DT = 1 / 120 / SUBSTEPS
const G = 9.81
const DEG2RAD = Math.PI / 180
const follow = (value: number, goal: number, rate: number, stepDt = SUB_DT) =>
  lerp(value, goal, 1 - Math.exp(-stepDt * rate))

export interface ChassisTune {
  frontBias: number
  cgScale: number
  freqScale: number
  rearArbBias: number
  arbScale?: number
  brakeBias: number
  frontMuScale: number
  rearMuScale: number
  camberFrontDeg?: number
  camberRearDeg?: number
  oemTire?: TireCompoundId
  downforceClA: number // aerodynamic downforce coefficient × area (m²)
  downforceFrontShare: number // fraction of downforce on front axle (0..1)
}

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
  brakeBias: number
  downforceClA: number
  downforceFrontShare: number
  travel: number
  wheelInertia: number
  tireCompound: TireCompoundId
  wetGripScale: number
  camberFrontRad: number
  camberRearRad: number
  camberRollGain: number
  tireFront: TireSpec
  tireRear: TireSpec
  // Wheel coordinates relative to CG: [forward, right]
  coords: [[number, number], [number, number], [number, number], [number, number]]
}

// Bespoke per-car chassis balance, ARB bias, camber, EV low-CG, tire stagger, and aero downforce.
export const CHASSIS_TUNES: Record<string, ChassisTune> = {
  frs: {
    frontBias: 0.5, cgScale: 1.0, freqScale: 1.0, rearArbBias: 0.44, brakeBias: 0.65,
    frontMuScale: 1.0, rearMuScale: 1.02, camberFrontDeg: 1.4, camberRearDeg: 1.6,
    downforceClA: 0, downforceFrontShare: 0.5,
  },
  s2000: {
    frontBias: 0.5, cgScale: 1.0, freqScale: 1.0, rearArbBias: 0.43, brakeBias: 0.65,
    frontMuScale: 1.0, rearMuScale: 1.04, camberFrontDeg: 1.6, camberRearDeg: 2.0,
    downforceClA: 0.14, downforceFrontShare: 0.4,
  },
  '135i': {
    frontBias: 0.52, cgScale: 1.0, freqScale: 1.0, rearArbBias: 0.4, brakeBias: 0.65,
    frontMuScale: 1.0, rearMuScale: 1.04, camberFrontDeg: 1.4, camberRearDeg: 1.8,
    downforceClA: 0, downforceFrontShare: 0.5,
  },
  e46: {
    frontBias: 0.5, cgScale: 1.0, freqScale: 1.0, rearArbBias: 0.43, brakeBias: 0.65,
    frontMuScale: 1.0, rearMuScale: 1.04, camberFrontDeg: 1.6, camberRearDeg: 1.9,
    downforceClA: 0, downforceFrontShare: 0.5,
  },
  e90: {
    frontBias: 0.5, cgScale: 1.0, freqScale: 1.0, rearArbBias: 0.43, brakeBias: 0.65,
    frontMuScale: 1.0, rearMuScale: 1.04, camberFrontDeg: 1.8, camberRearDeg: 2.0,
    downforceClA: 0.16, downforceFrontShare: 0.42,
  },
  r1s: {
    frontBias: 0.52, cgScale: 0.78, freqScale: 1.2, rearArbBias: 0.42, arbScale: 1.6, brakeBias: 0.65,
    frontMuScale: 1.0, rearMuScale: 1.04, camberFrontDeg: 1.5, camberRearDeg: 1.7,
    downforceClA: 0, downforceFrontShare: 0.5,
  },
  z3m: {
    frontBias: 0.5, cgScale: 1.0, freqScale: 1.0, rearArbBias: 0.44, brakeBias: 0.65,
    frontMuScale: 1.0, rearMuScale: 1.04, camberFrontDeg: 1.7, camberRearDeg: 2.2,
    downforceClA: 0, downforceFrontShare: 0.5,
  },
  prius: {
    frontBias: 0.58, cgScale: 1.0, freqScale: 1.0, rearArbBias: 0.33, brakeBias: 0.65,
    frontMuScale: 0.94, rearMuScale: 0.99, camberFrontDeg: 0.8, camberRearDeg: 1.0,
    downforceClA: 0, downforceFrontShare: 0.5,
  },
  etron: {
    frontBias: 0.52, cgScale: 0.86, freqScale: 1.0, rearArbBias: 0.38, arbScale: 1.05, brakeBias: 0.65,
    frontMuScale: 1.0, rearMuScale: 1.04, camberFrontDeg: 1.2, camberRearDeg: 1.4,
    downforceClA: 0, downforceFrontShare: 0.5,
  },
  miata: {
    frontBias: 0.5, cgScale: 1.0, freqScale: 1.0, rearArbBias: 0.43, brakeBias: 0.65,
    frontMuScale: 1.0, rearMuScale: 1.03, camberFrontDeg: 1.5, camberRearDeg: 1.8,
    downforceClA: 0, downforceFrontShare: 0.5,
  },
  tundra: {
    frontBias: 0.55, cgScale: 1.0, freqScale: 1.0, rearArbBias: 0.35, brakeBias: 0.65,
    frontMuScale: 0.93, rearMuScale: 0.98, camberFrontDeg: 0.6, camberRearDeg: 0.5,
    downforceClA: 0, downforceFrontShare: 0.5,
  },
  z06: {
    frontBias: 0.5, cgScale: 1.0, freqScale: 1.0, rearArbBias: 0.44, brakeBias: 0.65,
    frontMuScale: 1.01, rearMuScale: 1.05, camberFrontDeg: 2.0, camberRearDeg: 1.9,
    downforceClA: 0.3, downforceFrontShare: 0.4,
  },
  evo9: {
    frontBias: 0.52, cgScale: 1.0, freqScale: 1.0, rearArbBias: 0.43, brakeBias: 0.65,
    frontMuScale: 1.0, rearMuScale: 1.04, camberFrontDeg: 1.9, camberRearDeg: 1.7,
    downforceClA: 0.34, downforceFrontShare: 0.35,
  },
  crown: {
    frontBias: 0.5, cgScale: 1.0, freqScale: 1.0, rearArbBias: 0.36, brakeBias: 0.65,
    frontMuScale: 0.94, rearMuScale: 0.99, camberFrontDeg: 0.7, camberRearDeg: 0.6,
    downforceClA: 0, downforceFrontShare: 0.5,
  },
  z3m99: {
    frontBias: 0.5, cgScale: 1.0, freqScale: 1.0, rearArbBias: 0.44, brakeBias: 0.65,
    frontMuScale: 0.99, rearMuScale: 1.03, camberFrontDeg: 1.6, camberRearDeg: 2.1,
    downforceClA: 0, downforceFrontShare: 0.5,
  },
  nsx91: {
    frontBias: 0.42, cgScale: 0.98, freqScale: 1.01, rearArbBias: 0.44, brakeBias: 0.63,
    frontMuScale: 0.97, rearMuScale: 1.05, camberFrontDeg: 1.7, camberRearDeg: 2.1,
    downforceClA: 0.24, downforceFrontShare: 0.38,
  },
  sti04: {
    frontBias: 0.58, cgScale: 0.99, freqScale: 1.0, rearArbBias: 0.41, brakeBias: 0.64,
    frontMuScale: 1.0, rearMuScale: 1.04, camberFrontDeg: 1.7, camberRearDeg: 1.6,
    downforceClA: 0.32, downforceFrontShare: 0.36,
  },
  gt310: {
    frontBias: 0.38, cgScale: 0.97, freqScale: 1.04, rearArbBias: 0.45, brakeBias: 0.63,
    frontMuScale: 1.02, rearMuScale: 1.05, camberFrontDeg: 2.2, camberRearDeg: 2.1,
    downforceClA: 0.52, downforceFrontShare: 0.39,
  },
}

export function registerChassisTune(id: string, tune: ChassisTune): void {
  CHASSIS_TUNES[id] = tune
}

function getChassisTune(spec: Vehicle): ChassisTune {
  if (Object.hasOwn(CHASSIS_TUNES, spec.id)) return CHASSIS_TUNES[spec.id]
  const isEv = spec.engine.toLowerCase().includes('electric') || spec.regen >= 1.0
  const isTall = spec.height > 1.65
  const isSporty = spec.height < 1.5 && spec.power / Math.max(0.45, spec.mass / 1000) >= 145
  return {
    frontBias: spec.drive === 'FWD' ? 0.58 : spec.drive === 'RWD' ? 0.5 : 0.52,
    cgScale: isEv ? 0.84 : 1.0,
    freqScale: isEv && isTall ? 1.08 : 1.0,
    rearArbBias: clamp(0.32 + (spec.rotation - 0.5) * 0.16, 0.32, 0.45),
    arbScale: isEv ? (isTall ? 1.35 : 1.15) : 1.0,
    brakeBias: 0.65,
    frontMuScale: isSporty ? 1.0 : 0.96,
    rearMuScale: spec.drive === 'RWD' ? 1.04 : 1.03,
    camberFrontDeg: isSporty ? 1.6 : 1.0,
    camberRearDeg: isSporty ? 1.8 : 1.1,
    downforceClA: 0,
    downforceFrontShare: 0.5,
  }
}

export function deriveChassis(spec: Vehicle, tireCompound?: TireCompoundId): ChassisParams {
  const m = spec.mass
  const L = spec.wheelbase
  const T = spec.track
  const R = spec.tireRadius
  const tune = getChassisTune(spec)
  const compoundId = tireCompound ?? tune.oemTire ?? defaultTireCompound(spec)
  const comp = TIRE_COMPOUNDS[compoundId]

  const frontBias = tune.frontBias
  const frontAxle = L * (1 - frontBias)
  const rearAxle = L * frontBias
  const cgHeight = clamp(spec.height * 0.345 * tune.cgScale, 0.38, 0.76)
  const Iz = (m * (spec.length ** 2 + spec.width ** 2)) / 11.5
  const Ipitch = m * L * L * 0.24
  const Iroll = m * T * T * 0.28

  // Suspension natural frequency scales inversely with body roll tuning.
  const freq = clamp((2.15 / Math.sqrt(spec.roll)) * tune.freqScale, 1.35, 2.65)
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

  // Raised base ARB share ensures realistic front/rear roll-stiffness balance.
  const arbBase = 0.85 * (kF + kR) * 0.5 * (tune.arbScale ?? 1.0)
  const rearShare = clamp(tune.rearArbBias, 0.28, 0.52)
  const kArbFront = arbBase * (1 - rearShare)
  const kArbRear = arbBase * rearShare

  const travel = spec.height > 1.6 ? 0.14 : 0.095
  const wheelMass = spec.mass > 4000 ? 68 : spec.height > 1.6 ? 34 : 24
  const wheelInertia = Math.max(2.0, 0.5 * wheelMass * R * R)

  const longBias = spec.drive === 'AWD' || spec.drive === '4WD' ? 1.08 : 1.06
  // Keep rear peakSlipAngle >= front (1.02x) so rear never drops off the Pacejka
  // peak before the front under steady-state cornering or steering release.
  const tireFront: TireSpec = {
    mu: comp.mu * tune.frontMuScale,
    peakSlipRatio: comp.peakSlipRatio,
    peakSlipAngle: comp.peakSlipAngle,
    B: comp.B,
    C: comp.C,
    E: comp.E,
    loadSensitivity: comp.loadSensitivity,
    refLoad: mF * G,
    longBias,
  }
  const tireRear: TireSpec = {
    mu: comp.mu * tune.rearMuScale,
    peakSlipRatio: comp.peakSlipRatio,
    peakSlipAngle: comp.peakSlipAngle * 1.02,
    B: comp.B,
    C: comp.C,
    E: comp.E,
    loadSensitivity: comp.loadSensitivity,
    refLoad: mR * G,
    longBias: longBias + 0.02,
  }

  const camberFrontRad = (tune.camberFrontDeg ?? (spec.height > 1.6 ? 1.0 : 1.5)) * DEG2RAD
  const camberRearRad = (tune.camberRearDeg ?? (spec.height > 1.6 ? 1.0 : 1.6)) * DEG2RAD
  const camberRollGain = spec.height > 1.6 ? 0.65 : 0.55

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
    brakeBias: tune.brakeBias,
    downforceClA: tune.downforceClA,
    downforceFrontShare: tune.downforceFrontShare,
    travel,
    wheelInertia,
    tireCompound: compoundId,
    wetGripScale: comp.wetScale,
    camberFrontRad,
    camberRearRad,
    camberRollGain,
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
  bank = 0,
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
  const physLock = car.getLock()

  let snappedStop = false
  for (let stepIdx = 0; stepIdx < SUBSTEPS; stepIdx++) {
    const v = Math.abs(car.vx)
    const vTotal = Math.hypot(car.vx, car.vz)
    const beta = vTotal > 1.5 && car.vx > 0.5 ? Math.atan2(car.vz, car.vx) : 0
    const betaFront = vTotal > 1.5 && car.vx > 0.5 ? Math.atan2(car.vz + car.spin * ch.frontAxle, car.vx) : 0
    const absBeta = Math.abs(beta)
    const mod = surfaceModifiers(car.weather, off, v, allWheel)
    const compoundWet =
      car.weather !== 'dry' && off <= 0.15
        ? lerp(1, ch.wetGripScale, car.weather === 'rain' ? 1 : 0.7)
        : 1
    const surfaceGrip = mod.gripScale * compoundWet
    car.surfaceKind = mod.kind
    car.hydroplane = mod.hydroplane
    const sign = v < 0.005 ? 0 : Math.sign(car.vx)
    const manualReverseGear =
      car.transmission === 'manual' && p.kind === 'ice' && dtDrive.gear === -1 && gasIn > 0.05 && car.vx <= 0.15
    const brakeReverse =
      brakeIn > 0.05 &&
      (car.vx < -0.005 || (v <= 0.02 && car.stopTime > 0.22)) &&
      !(car.transmission === 'manual' && dtDrive.gear === -1 && gasIn > 0.05)
    const reversing = manualReverseGear || brakeReverse
    const brakeOpposes =
      !manualReverseGear && ((brakeIn > 0.05 && sign > 0) || (gasIn > 0.05 && sign < 0 && !reversing))
    const throttle = snappedStop || brakeOpposes ? 0 : manualReverseGear ? gasIn : reversing ? brakeIn : gasIn
    const brakePedal = snappedStop ? 0 : brakeOpposes ? (sign > 0 ? brakeIn : gasIn) : 0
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

    // Steering rack, slip-aware grip steering with caster self-alignment, and
    // counter-steer drift envelope when deeply sideways.
    const response = spec.steering * (!steerIn ? 2 : steerIn * car.rack < 0 ? 1.9 : 1)
    car.rack = lerp(car.rack, steerIn, 1 - Math.exp(-response * SUB_DT))
    const baseRange = car.steeringRange(v)
    let centerSteer = car.rack * baseRange

    // High-speed slip-aware grip steering prevents full-lock keyboard/stick
    // input from overshooting into 20° understeer plow while preserving exact
    // curb-to-curb low-speed steering below 8 m/s.
    if (v > 8 && car.vx > 6) {
      const frontFlowAngle = Math.atan2(car.vz + ch.frontAxle * car.spin, car.vx)
      const slipAllowance = ch.tireFront.peakSlipAngle * (car.assists ? 1.06 : 1.18)
      const gripBlend = clamp((v - 8) / 8, 0, 1)
      const rackMag = Math.abs(car.rack)
      const bodySlip = Math.atan2(car.vz, car.vx)
      const minSteer = frontFlowAngle - slipAllowance
      const maxSteer = frontFlowAngle + slipAllowance
      const clampedRaw = clamp(centerSteer, minSteer, maxSteer)
      const fullGripSteer = frontFlowAngle + Math.sign(car.rack) * slipAllowance
      const fullBlend = clamp((rackMag - 0.7) / 0.3, 0, 1)
      const counterAssist =
        car.assists && handIn <= 0.05 && Math.abs(bodySlip) > 0.08 ? bodySlip * 0.45 : 0
      let target = lerp(clampedRaw, fullGripSteer, fullBlend) + counterAssist
      // Physical positive-caster self-alignment ONLY when hands are off the wheel
      // (steerIn near 0) so it never cancels active driver steering on medium corners.
      if (Math.abs(steerIn) < 0.05 && frontFlowAngle * car.spin < 0) {
        const releaseBlend = clamp((0.28 - rackMag) / 0.28, 0, 1)
        const casterGain = car.assists ? 0.95 : 0.9
        target = lerp(target, frontFlowAngle * casterGain, releaseBlend)
      }
      centerSteer = lerp(centerSteer, clamp(target, -physLock, physLock), gripBlend)
    }

    // Drift counter-steer envelope takes over smoothly above 0.115 rad (~6.6°)
    // body slip, preserving catchable Sport drifts and unlocked Assists Off lock.
    const driftActive = handIn > 0.05 || (throttle > 0.18 && absBeta > 0.13)
    const slideBlend =
      driftActive
        ? clamp((absBeta - 0.115) / 0.085, 0, 1) * clamp((car.vx - 2.5) / 3, 0, 1)
        : 0
    const maxPhysLock = clamp(car.steeringRange(0) * 1.35, 0.62, 0.8)
    if (slideBlend > 0) {
      const counterSign = Math.sign(beta) // -1 for right drift, +1 for left drift
      const isCounter = car.rack * counterSign > 0
      if (car.assists) {
        const casterAngle = clamp(betaFront * 0.52, -maxPhysLock * 0.85, maxPhysLock * 0.85)
        const driftYawRate = -car.spin * counterSign
        const catchExtra =
          throttle > 0.18 ? clamp((driftYawRate - 0.45) * 0.14, -0.04, 0.12) : 0.1
        const counterTarget =
          counterSign * clamp(Math.abs(betaFront) + catchExtra, baseRange, maxPhysLock)
        const intoTarget = -counterSign * baseRange
        const driftSteer = isCounter
          ? lerp(casterAngle, counterTarget, Math.abs(car.rack))
          : lerp(casterAngle, intoTarget, Math.abs(car.rack))
        centerSteer = lerp(centerSteer, driftSteer, slideBlend)
      } else {
        const naturalCaster = clamp(betaFront * 0.35, -maxPhysLock * 0.8, maxPhysLock * 0.8)
        const counterRange = clamp(
          Math.abs(betaFront) + Math.min(baseRange, 0.14),
          baseRange,
          maxPhysLock,
        )
        const counterTarget = counterSign * counterRange
        const intoTarget = -counterSign * baseRange
        const driftSteer = isCounter
          ? lerp(naturalCaster, counterTarget, Math.abs(car.rack))
          : lerp(naturalCaster, intoTarget, Math.abs(car.rack))
        centerSteer = lerp(centerSteer, driftSteer, slideBlend)
      }
    }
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
    // Blend curvature-derived Caltrans superelevation only where terrain cross-slope
    // was flattened during baking so we never double-count banked roads.
    if (bank !== 0) {
      const bankBlend = clamp(1 - Math.abs(roadRoll) / 0.05, 0, 1)
      roadRoll += bank * bankBlend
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

    // Speed-squared aerodynamic downforce distributed to front/rear tire loads.
    if (ch.downforceClA > 0) {
      const df = 0.5 * 1.225 * ch.downforceClA * car.vx * car.vx
      const dfF = df * ch.downforceFrontShare * 0.5
      const dfR = df * (1 - ch.downforceFrontShare) * 0.5
      loads[0] += dfF
      loads[1] += dfF
      loads[2] += dfR
      loads[3] += dfR
      car.wheels[0].load = loads[0]
      car.wheels[1].load = loads[1]
      car.wheels[2].load = loads[2]
      car.wheels[3].load = loads[3]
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

    // Drivetrain torque per wheel (N·m), with optional active torque vectoring.
    const omegas = [
      car.wheels[0].omega,
      car.wheels[1].omega,
      car.wheels[2].omega,
      car.wheels[3].omega,
    ]
    const driveT = dtDrive.step(
      SUB_DT,
      spec,
      throttle,
      reversing,
      omegas,
      car.vx,
      car.assists,
      car.transmission,
      input,
      throttle > 0.18 ? beta : 0,
      brakePedal > 0.05 || coast ? 0 : car.rack,
      beta,
    )
    car.rpm = dtDrive.rpm
    car.gear = dtDrive.gear
    car.redline = dtDrive.redline
    car.shiftCut = dtDrive.shiftTimer > 0
    car.clutch = dtDrive.clutch
    car.revLimiter = dtDrive.revLimiter
    car.revBlip = dtDrive.revBlip

    // Brake & handbrake torques with optional ABS and thermal fade.
    const maxBrakeT = spec.brake * m * R * 1.12 * car.brakeFade
    const frontBrakeT = maxBrakeT * ch.brakeBias * 0.5 * brakePedal
    const rearBrakeT = maxBrakeT * (1 - ch.brakeBias) * 0.5 * brakePedal
    const handBrakeT = maxBrakeT * (allWheel ? 0.56 : 0.72) * handIn

    // Evaluate Pacejka tire forces for all 4 wheels.
    let totalFx = 0
    let totalFz = 0
    let yawTorque = 0
    let maxSkid = 0
    let brakePowerF = 0
    let brakePowerR = 0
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
        const drop =
          spec.drive === 'AWD' || spec.drive === '4WD'
            ? 0.48
            : 0.31 - 0.05 * Math.min(spec.rotation, 1.3)
        gripScale *= lerp(1, drop, handIn)
      }
      const camberStatic = i < 2 ? ch.camberFrontRad : ch.camberRearRad
      const camberRight = (rx < 0 ? camberStatic : -camberStatic) - ch.camberRollGain * car.roll
      const f = tireForces(
        vLong,
        vLat,
        w.omega,
        R,
        loads[i],
        gripScale,
        tireSpec,
        mod.peakAngleScale,
        mod.stiffnessScale,
        camberRight,
      )
      w.slipAngle = f.slipAngle
      w.slipRatio = f.slipRatio
      w.skid = f.skid
      if (i >= 2) maxSkid = Math.max(maxSkid, f.skid)

      // ABS modulates brake torque if a wheel starts locking up.
      let tBrake = i < 2 ? frontBrakeT : rearBrakeT + handBrakeT
      if (car.assists && i < 2 && brakePedal > 0.1 && f.slipRatio < -0.14 && v > 2) {
        tBrake *= clamp(1 + (f.slipRatio + 0.14) * 4, 0.25, 1)
      }
      if (car.assists && i >= 2 && handIn <= 0.05 && brakePedal > 0.1 && f.slipRatio < -0.14 && v > 2) {
        tBrake *= clamp(1 + (f.slipRatio + 0.14) * 4, 0.3, 1)
      }

      // Track friction-brake dissipation (subtracting EV/hybrid regen share when braking).
      const regenT = spec.regen > 0 && brakePedal > 0.01 ? Math.max(0, -driveT[i]) : 0
      const caliperPower = Math.max(0, tBrake - regenT) * Math.abs(w.omega)
      if (i < 2) brakePowerF += caliperPower
      else brakePowerR += caliperPower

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

    // Update rotor temperatures & fade after evaluating all 4 wheels.
    const thermal = stepBrakeThermal(
      car.brakeTempFront,
      car.brakeTempRear,
      brakePowerF,
      brakePowerR,
      v,
      SUB_DT,
      spec,
    )
    car.brakeTempFront = thermal.frontTemp
    car.brakeTempRear = thermal.rearTemp
    car.brakeFade = thermal.fade

    // Aerodynamic drag, rolling resistance, and off-road resistance.
    const aeroDrag = 0.613 * spec.aero * car.vx * Math.abs(car.vx)
    const rolling = m * (0.26 + (coast ? 0.31 : 0))
    const offDrag = m * mod.rollingDrag
    const resist = aeroDrag + (v > 0.05 ? sign * (rolling + offDrag) : 0)
    totalFx -= resist

    // Gravity along terrain pitch & cross-slope bank.
    const holdBrake = brakeIn > 0.05 && v < 0.15 && Math.abs(roadPitch) < 0.25
    if (!holdBrake) totalFx -= m * G * Math.sin(roadPitch)
    totalFz += m * G * Math.sin(roadRoll)

    // Refined MDM-style Sport stability assist: never fights normal powered
    // cornering slip angles (up to 7.5°+); prevents tail-out snap on highway
    // lift-off coasting while preserving the on-throttle Sport drift envelope (~35°).
    if (car.assists && handIn <= 0.05 && vTotal > 4) {
      const slip = Math.atan2(car.vz, Math.max(Math.abs(car.vx), 0.5))
      const absSlip = Math.abs(slip)
      const driftPower = throttle > 0.18 ? clamp((absSlip - 0.13) / 0.085, 0, 1) : 0
      const gripAssist = 1 - driftPower
      if (gripAssist > 0) {
        const slipStart = throttle <= 0.05 ? 0.055 : 0.13
        if (absSlip > slipStart) {
          const excess = absSlip - slipStart
          const gain = throttle <= 0.05 ? 16.5 + 8.0 * clamp(excess / 0.2, 0, 1) : 6.0 + 4.0 * clamp(excess / 0.25, 0, 1)
          yawTorque += Math.sign(slip) * excess * ch.Iz * gain * gripAssist
        }
        if ((Math.abs(steerIn) < 0.08 && Math.abs(car.rack) < 0.12) || steerIn * car.spin < 0) {
          yawTorque -= car.spin * ch.Iz * (steerIn * car.spin < 0 ? 3.5 : 1.6) * gripAssist
        }
      }
      if (driftPower > 0) {
        const driftEnv = 0.61
        if (absSlip > driftEnv) {
          const over = Math.sign(slip) * (absSlip - driftEnv)
          yawTorque +=
            over * ch.Iz * (6.5 + 8.0 * clamp((absSlip - driftEnv) / 0.35, 0, 1)) * driftPower
        }
        if (car.spin * slip < 0 && Math.abs(car.spin) > 0.9) {
          const excessSpin = Math.sign(car.spin) * (Math.abs(car.spin) - 0.9)
          yawTorque -= excessSpin * ch.Iz * 2.6 * driftPower
        }
      }
    }
    // Minimal numerical damping during grip cornering (no fake lift-off understeer);
    // progressive rotational damping only in deep slides (|beta| > 7.5°) so
    // unassisted drifting remains catchable without affecting grip handling.
    const deepSlideDamp = 0.56 * clamp((absBeta - 0.13) / 0.1, 0, 1)
    yawTorque -= car.spin * ch.Iz * (0.06 + deepSlideDamp) * clamp((v - 2) / 5, 0, 1)

    if (spec.drive === 'FWD' && throttle > 0.1 && push > 0.2) {
      yawTorque *= 1 - 0.16 * throttle * push
    }
    if (handIn > 0.05 && v > 4 && Math.abs(car.rack) > 0.05) {
      const spinCap = clamp(1 - Math.abs(car.spin) / 1.45, 0, 1)
      const hbScale = allWheel ? 0.22 + 0.25 * spec.rotation : 0.48 + 0.25 * spec.rotation
      yawTorque += Math.sign(car.rack) * handIn * push * spinCap * ch.Iz * hbScale
    }

    // Integrate body-frame velocities with Coriolis coupling.
    const nextVx = car.vx + (totalFx / m + car.spin * car.vz) * SUB_DT
    const nextVz = car.vz + (totalFz / m - car.spin * car.vx) * SUB_DT
    const nextSpin = clamp(car.spin + (yawTorque / ch.Iz) * SUB_DT, -3.5, 3.5)

    // Clean dead-stop snap when braking or coasting to rest.
    if (
      (brakeOpposes && sign * nextVx <= 0.005) ||
      (coast && vTotal < 0.08 && Math.abs(nextVx) < 0.08 && Math.abs(roadPitch) < 0.02)
    ) {
      if (brakeOpposes) snappedStop = true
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

    // Exact Newtonian sprung-body heave, pitch (dive/squat), and roll (cornering lean).
    // Banking gravity relieves lateral overturning torque naturally.
    const accelLong = clamp(totalFx / m, -16, 16)
    const accelLat = clamp((totalFz - m * G * Math.sin(roadRoll)) / m, -16, 16)
    const heaveAcc = fHeave / m
    const pitchAcc = (m * accelLong * ch.cgHeight + tPitchSusp) / ch.Ipitch
    const rollAcc = (m * accelLat * ch.cgHeight + tRollSusp) / ch.Iroll
    car.heaveVel = (car.heaveVel + heaveAcc * SUB_DT) * 0.985
    car.pitchVel = (car.pitchVel + pitchAcc * SUB_DT) * 0.975
    car.rollVel = (car.rollVel + rollAcc * SUB_DT) * 0.975
    car.heave = clamp(car.heave + car.heaveVel * SUB_DT, -ch.travel, ch.travel)
    car.pitch = clamp(car.pitch + car.pitchVel * SUB_DT, -0.06, 0.06)
    car.roll = clamp(car.roll + car.rollVel * SUB_DT, -0.095, 0.095)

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
    if (v < 2.2 && vTotal < 3.2 && handIn <= 0.05 && Math.abs(centerSteer) > 1e-4) {
      const kYaw = (car.vx * Math.tan(centerSteer)) / spec.wheelbase
      const kBlend = clamp((2.2 - v) / 1.2, 0, 1) * clamp((3.2 - vTotal) / 1.0, 0, 1)
      car.spin = lerp(car.spin, kYaw, kBlend * 0.65)
      car.vz *= 1 - kBlend * 0.65
    }

    // Track smoothed body accelerations for HUD/telemetry/tests.
    car.longitudinal = follow(
      car.longitudinal,
      Math.hypot(car.vx, car.vz) > 0.05 ? totalFx / m : 0,
      10,
    )
    car.lateral = follow(car.lateral, totalFz / m, 12)

    const slipAngle = vTotal > 0.6 ? Math.abs(Math.atan2(car.vz, Math.abs(car.vx))) : 0
    const rawDrift = push * clamp((slipAngle - 0.095) * 2.75 + maxSkid * 0.28, 0, 1)
    car.drift = lerp(car.drift, rawDrift, 1 - Math.exp(-SUB_DT * 14))

    if (p.kind !== 'ice' && car.vx > spec.topSpeed) car.vx = spec.topSpeed
  }

  // Sync polar (speed, course) from body-frame (vx, vz) without triggering external reset hooks.
  car.syncPolarFromBody()
}
