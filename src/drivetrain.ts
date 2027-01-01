// Engine torque curves, automatic transmission with shift hysteresis, EV/hybrid
// powertrains, and limited-slip differentials. Zero DOM/WebGL dependencies.
import type { Vehicle } from './vehicles.ts'

type TorqueCurve = (rpmFrac: number) => number

export interface PowertrainProfile {
  kind: 'ice' | 'hybrid' | 'ev'
  idleRpm: number
  redline: number
  peakPowerRpm: number
  shiftUpRpm: number
  shiftDownRpm: number
  shiftDuration: number
  ratios: number[]
  finalDrive: number
  reverseRatio: number
  efficiency: number
  lsd: number // differential locking bias [0=open, 1=tightly locked]
  frontSplit: number // fraction of torque sent to front axle (0=RWD, 1=FWD)
  engineBrake: number // lift-off engine braking scale (0..1)
  torqueVectoring?: number // active rear-axle torque-vectoring bias (0..1)
  curve: TorqueCurve
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
const rpmToRad = (rpm: number) => (rpm * Math.PI) / 30
const radToRpm = (rad: number) => (rad * 30) / Math.PI

// Normalized engine torque curves (values around 0.65..1.05 across operating band).
const naSport: TorqueCurve = (f) => {
  const x = clamp(f, 0, 1.05)
  return clamp(0.68 + 0.56 * Math.sin(clamp(x, 0, 1) * Math.PI * 0.86) - 0.22 * (x - 0.72) ** 2, 0.5, 1.05)
}
const vtecHighRev: TorqueCurve = (f) => {
  const x = clamp(f, 0, 1.05)
  const cam = 1 / (1 + Math.exp(-(x - 0.68) * 14))
  return clamp(0.62 + 0.2 * x + 0.22 * cam - 0.24 * Math.max(0, x - 0.94) ** 2, 0.52, 1.04)
}
const turboPlateau: TorqueCurve = (f) => {
  const x = clamp(f, 0, 1.05)
  const spool = 1 - Math.exp(-x * 7.5)
  return clamp(0.55 + 0.48 * spool - 0.28 * Math.max(0, x - 0.74) ** 1.7, 0.5, 1.03)
}
const v8Broad: TorqueCurve = (f) => {
  const x = clamp(f, 0, 1.05)
  return clamp(0.76 + 0.26 * Math.sin(clamp(x, 0, 1) * Math.PI * 0.92), 0.6, 1.04)
}
const v8HighRev: TorqueCurve = (f) => {
  const x = clamp(f, 0, 1.05)
  return clamp(0.66 + 0.36 * Math.sin(clamp(x, 0, 1) * Math.PI * 0.84) + 0.08 * x, 0.56, 1.04)
}
const flatEv: TorqueCurve = () => 1

export const TORQUE_CURVES = {
  naSport,
  vtecHighRev,
  turboPlateau,
  v8Broad,
  v8HighRev,
  flatEv,
} as const

const zf5 = [4.21, 2.49, 1.66, 1.24, 1.0]

// Keyed by string so this compiles cleanly on both the 15-car v21 tree
// and after garage-cars adds nsx91, sti04, and gt310.
const profiles: Record<string, PowertrainProfile> = {
  frs: {
    kind: 'ice',
    idleRpm: 715,
    redline: 7400,
    peakPowerRpm: 7000,
    shiftUpRpm: 7150,
    shiftDownRpm: 3900,
    shiftDuration: 0.1,
    ratios: [3.626, 2.188, 1.541, 1.213, 1.0, 0.767],
    finalDrive: 4.1,
    reverseRatio: 3.44,
    efficiency: 0.88,
    lsd: 0.55,
    frontSplit: 0,
    engineBrake: 0.16,
    curve: naSport,
  },
  s2000: {
    kind: 'ice',
    idleRpm: 865,
    redline: 8000,
    peakPowerRpm: 7800,
    shiftUpRpm: 7800,
    shiftDownRpm: 4500,
    shiftDuration: 0.09,
    ratios: [3.133, 2.045, 1.481, 1.161, 0.942, 0.763],
    finalDrive: 4.1 * 1.208,
    reverseRatio: 2.8,
    efficiency: 0.89,
    lsd: 0.6,
    frontSplit: 0,
    engineBrake: 0.18,
    curve: vtecHighRev,
  },
  '135i': {
    kind: 'ice',
    idleRpm: 695,
    redline: 7000,
    peakPowerRpm: 5800,
    shiftUpRpm: 6600,
    shiftDownRpm: 3200,
    shiftDuration: 0.1,
    ratios: [4.11, 2.32, 1.54, 1.18, 1.0, 0.85],
    finalDrive: 3.08,
    reverseRatio: 3.68,
    efficiency: 0.88,
    lsd: 0.25,
    frontSplit: 0,
    engineBrake: 0.15,
    curve: turboPlateau,
  },
  e46: {
    kind: 'ice',
    idleRpm: 825,
    redline: 8000,
    peakPowerRpm: 7600,
    shiftUpRpm: 7800,
    shiftDownRpm: 4100,
    shiftDuration: 0.095,
    ratios: [4.23, 2.53, 1.67, 1.23, 1.0, 0.83],
    finalDrive: 3.62,
    reverseRatio: 3.75,
    efficiency: 0.89,
    lsd: 0.62,
    frontSplit: 0,
    engineBrake: 0.17,
    curve: naSport,
  },
  e90: {
    kind: 'ice',
    idleRpm: 845,
    redline: 8400,
    peakPowerRpm: 8100,
    shiftUpRpm: 8200,
    shiftDownRpm: 4400,
    shiftDuration: 0.085,
    ratios: [4.055, 2.396, 1.582, 1.192, 1.0, 0.872],
    finalDrive: 3.85,
    reverseRatio: 3.68,
    efficiency: 0.9,
    lsd: 0.65,
    frontSplit: 0,
    engineBrake: 0.18,
    curve: v8HighRev,
  },
  r1s: {
    kind: 'ev',
    idleRpm: 0,
    redline: 16000,
    peakPowerRpm: 6000,
    shiftUpRpm: 16000,
    shiftDownRpm: 0,
    shiftDuration: 0,
    ratios: [1],
    finalDrive: 10.6,
    reverseRatio: 10.6,
    efficiency: 0.93,
    lsd: 0.72,
    frontSplit: 0.48,
    engineBrake: 0,
    torqueVectoring: 0.3,
    curve: flatEv,
  },
  z3m99: {
    kind: 'ice',
    idleRpm: 735,
    redline: 6500,
    peakPowerRpm: 6000,
    shiftUpRpm: 6350,
    shiftDownRpm: 3400,
    shiftDuration: 0.1,
    ratios: zf5,
    finalDrive: 3.23,
    reverseRatio: 3.85,
    efficiency: 0.88,
    lsd: 0.54,
    frontSplit: 0,
    engineBrake: 0.16,
    curve: naSport,
  },
  z3m: {
    kind: 'ice',
    idleRpm: 820,
    redline: 7600,
    peakPowerRpm: 7400,
    shiftUpRpm: 7400,
    shiftDownRpm: 3900,
    shiftDuration: 0.095,
    ratios: zf5,
    finalDrive: 3.15,
    reverseRatio: 3.85,
    efficiency: 0.89,
    lsd: 0.58,
    frontSplit: 0,
    engineBrake: 0.17,
    curve: naSport,
  },
  prius: {
    kind: 'hybrid',
    idleRpm: 1080,
    redline: 5200,
    peakPowerRpm: 4800,
    shiftUpRpm: 5200,
    shiftDownRpm: 0,
    shiftDuration: 0,
    ratios: [1],
    finalDrive: 3.27,
    reverseRatio: 3.27,
    efficiency: 0.86,
    lsd: 0.08,
    frontSplit: 1,
    engineBrake: 0,
    curve: turboPlateau,
  },
  etron: {
    kind: 'ev',
    idleRpm: 0,
    redline: 14000,
    peakPowerRpm: 5000,
    shiftUpRpm: 14000,
    shiftDownRpm: 0,
    shiftDuration: 0,
    ratios: [1],
    finalDrive: 9.1,
    reverseRatio: 9.1,
    efficiency: 0.92,
    lsd: 0.35,
    frontSplit: 0.42,
    engineBrake: 0,
    curve: flatEv,
  },
  miata: {
    kind: 'ice',
    idleRpm: 795,
    redline: 7500,
    peakPowerRpm: 7000,
    shiftUpRpm: 7250,
    shiftDownRpm: 3800,
    shiftDuration: 0.09,
    ratios: [5.09, 2.99, 2.035, 1.594, 1.286, 1.0],
    finalDrive: 2.866,
    reverseRatio: 4.7,
    efficiency: 0.89,
    lsd: 0.52,
    frontSplit: 0,
    engineBrake: 0.16,
    curve: naSport,
  },
  tundra: {
    kind: 'ice',
    idleRpm: 620,
    redline: 5600,
    peakPowerRpm: 5200,
    shiftUpRpm: 5400,
    shiftDownRpm: 2700,
    shiftDuration: 0.12,
    ratios: [3.33, 1.96, 1.35, 1.0, 0.73, 0.59],
    finalDrive: 4.3,
    reverseRatio: 3.06,
    efficiency: 0.85,
    lsd: 0.22,
    frontSplit: 0.42,
    engineBrake: 0.14,
    curve: v8Broad,
  },
  z06: {
    kind: 'ice',
    idleRpm: 715,
    redline: 7000,
    peakPowerRpm: 6300,
    shiftUpRpm: 6850,
    shiftDownRpm: 3400,
    shiftDuration: 0.09,
    ratios: [2.66, 1.78, 1.3, 1.0, 0.74, 0.5],
    finalDrive: 3.42,
    reverseRatio: 2.9,
    efficiency: 0.9,
    lsd: 0.62,
    frontSplit: 0,
    engineBrake: 0.17,
    curve: v8Broad,
  },
  evo9: {
    kind: 'ice',
    idleRpm: 860,
    redline: 7000,
    peakPowerRpm: 6500,
    shiftUpRpm: 6850,
    shiftDownRpm: 3600,
    shiftDuration: 0.09,
    ratios: [2.928, 1.95, 1.407, 1.031, 0.761],
    finalDrive: 4.529,
    reverseRatio: 3.416,
    efficiency: 0.88,
    lsd: 0.68,
    frontSplit: 0.5,
    engineBrake: 0.16,
    torqueVectoring: 0.25,
    curve: turboPlateau,
  },
  crown: {
    kind: 'ice',
    idleRpm: 655,
    redline: 5550,
    peakPowerRpm: 4900,
    shiftUpRpm: 5300,
    shiftDownRpm: 2500,
    shiftDuration: 0.14,
    ratios: [2.84, 1.55, 1.0, 0.7],
    finalDrive: 2.73,
    reverseRatio: 2.32,
    efficiency: 0.85,
    lsd: 0.18,
    frontSplit: 0,
    engineBrake: 0.13,
    curve: v8Broad,
  },
  // Added for garage-cars expansion: NSX (1991), WRX STI (2004), 911 GT3 (2010).
  nsx91: {
    kind: 'ice',
    idleRpm: 800,
    redline: 8000,
    peakPowerRpm: 7300,
    shiftUpRpm: 7850,
    shiftDownRpm: 4200,
    shiftDuration: 0.095,
    ratios: [3.071, 1.952, 1.4, 1.033, 0.771],
    finalDrive: 4.062,
    reverseRatio: 3.186,
    efficiency: 0.9,
    lsd: 0.55,
    frontSplit: 0,
    engineBrake: 0.18,
    curve: vtecHighRev,
  },
  sti04: {
    kind: 'ice',
    idleRpm: 750,
    redline: 7000,
    peakPowerRpm: 6000,
    shiftUpRpm: 6800,
    shiftDownRpm: 3500,
    shiftDuration: 0.095,
    ratios: [3.636, 2.375, 1.761, 1.346, 0.971, 0.756],
    finalDrive: 3.9,
    reverseRatio: 3.545,
    efficiency: 0.88,
    lsd: 0.65,
    frontSplit: 0.45,
    engineBrake: 0.16,
    curve: turboPlateau,
  },
  gt310: {
    kind: 'ice',
    idleRpm: 850,
    redline: 8500,
    peakPowerRpm: 7900,
    shiftUpRpm: 8300,
    shiftDownRpm: 4500,
    shiftDuration: 0.085,
    ratios: [3.818, 2.294, 1.6, 1.241, 1.0, 0.84],
    finalDrive: 3.44,
    reverseRatio: 3.545,
    efficiency: 0.9,
    lsd: 0.62,
    frontSplit: 0,
    engineBrake: 0.19,
    curve: v8HighRev,
  },
}

export function registerPowertrainProfile(id: string, profile: PowertrainProfile): void {
  profiles[id] = profile
}

export function getProfile(spec: Vehicle): PowertrainProfile {
  if (Object.hasOwn(profiles, spec.id)) return profiles[spec.id]
  if (spec.engine.toLowerCase().includes('electric')) {
    if (/(four|quad|tri)/i.test(spec.engine)) {
      return { ...profiles.r1s, torqueVectoring: 0.28 }
    }
    return profiles.etron
  }
  return spec.drive === 'FWD' ? { ...profiles.prius, kind: 'ice', ratios: [3.5, 2.1, 1.4, 1.05, 0.82], finalDrive: 3.9, redline: 6500, shiftUpRpm: 6200, shiftDownRpm: 3000, shiftDuration: 0.1 }
    : spec.drive === 'AWD' || spec.drive === '4WD' ? profiles.evo9
    : profiles.miata
}

// Compute peak engine torque directly from spec.power so modifying spec.power
// scales wheel force accurately (including sandbox unit tests).
function peakEngineTorque(spec: Vehicle, profile: PowertrainProfile) {
  const peakWatts = spec.power * 745.7 * profile.efficiency
  const curveAtPeak = profile.curve(profile.peakPowerRpm / profile.redline)
  return peakWatts / (rpmToRad(profile.peakPowerRpm) * Math.max(0.25, curveAtPeak))
}

function splitAxle(
  torque: number,
  omegaL: number,
  omegaR: number,
  lsd: number,
  isFront = false,
): [number, number] {
  const half = torque * 0.5
  if (lsd <= 0 || Math.abs(torque) < 1) return [half, half]
  // Geometric cornering speed deadband prevents LSD lockup during smooth turns.
  const dw = omegaR - omegaL
  const effDw = Math.abs(dw) > 0.7 ? dw - Math.sign(dw) * 0.7 : 0
  const effLsd = isFront ? lsd * 0.35 : lsd
  const diff = clamp(effDw * effLsd * 0.18, -0.7, 0.7) * Math.abs(half)
  return [half + diff, half - diff]
}

export type Transmission = 'auto' | 'manual'

export interface DrivetrainControls {
  shiftUp?: boolean
  shiftDown?: boolean
  clutch?: boolean
}

export class Drivetrain {
  rpm = 850
  gear = 0 // -1=R, 0=N, 1..6=forward (EV/hybrid use 1=D)
  shiftTimer = 0
  redline = 7500
  isAutoSingle = false
  clutch = 0 // 0=engaged, 1=pressed
  revLimiter = false
  revBlip = false
  private prevShiftUp = false
  private prevShiftDown = false
  private clutchWasPressed = false
  private limiterPhase = 0
  private blipTimer = 0
  private blipTargetRpm = 0
  private clutchKick = 0

  reset(spec: Vehicle) {
    const p = getProfile(spec)
    this.redline = p.redline
    this.isAutoSingle = p.kind !== 'ice'
    this.rpm = p.idleRpm
    this.gear = 0
    this.shiftTimer = 0
    this.clutch = 0
    this.revLimiter = false
    this.revBlip = false
    this.prevShiftUp = false
    this.prevShiftDown = false
    this.clutchWasPressed = false
    this.limiterPhase = 0
    this.blipTimer = 0
    this.blipTargetRpm = 0
    this.clutchKick = 0
  }

  syncSpeed(spec: Vehicle, speed: number) {
    const p = getProfile(spec)
    if (Math.abs(speed) < 0.2) {
      this.gear = 0
      this.rpm = p.idleRpm
      return
    }
    if (speed < -0.2) {
      this.gear = -1
      const w = Math.abs(speed) / spec.tireRadius
      this.rpm = clamp(radToRpm(w * p.reverseRatio), p.idleRpm, p.redline)
      return
    }
    if (p.kind !== 'ice') {
      this.gear = 1
      const w = speed / spec.tireRadius
      this.rpm =
        p.kind === 'ev'
          ? clamp(radToRpm(w * p.finalDrive), 0, p.redline)
          : clamp(1150 + speed * 75, p.idleRpm, p.redline)
      return
    }
    const w = speed / spec.tireRadius
    let chosen = p.ratios.length
    for (let i = 0; i < p.ratios.length; i++) {
      const r = radToRpm(w * p.ratios[i] * p.finalDrive)
      if (r <= p.redline * 0.65) {
        chosen = i + 1
        break
      }
    }
    this.gear = clamp(chosen, 1, p.ratios.length)
    this.rpm = clamp(radToRpm(w * p.ratios[this.gear - 1] * p.finalDrive), p.idleRpm, p.redline)
  }

  gearLabel(speed: number, throttle = 0, manual = false): string {
    if (manual && !this.isAutoSingle) {
      if (this.gear < 0) return 'R'
      if (this.gear === 0) return 'N'
      return String(this.gear)
    }
    if (Math.abs(speed) <= 0.1 && throttle <= 0) return 'N'
    if (this.gear < 0 || speed < -0.1) return 'R'
    if (this.isAutoSingle) return 'D'
    return String(Math.max(1, this.gear))
  }

  step(
    subDt: number,
    spec: Vehicle,
    throttle: number,
    reverse: boolean,
    wheelOmegas: readonly number[],
    speed: number,
    assists: boolean,
    transmission: Transmission = 'auto',
    manualCtrl?: DrivetrainControls,
    driftSlip = 0,
    steerRack = 0,
    bodySlip = 0,
  ): [number, number, number, number] {
    const p = getProfile(spec)
    this.redline = p.redline
    this.isAutoSingle = p.kind !== 'ice'

    const R = spec.tireRadius
    const frontOmega = (wheelOmegas[0] + wheelOmegas[1]) * 0.5
    const rearOmega = (wheelOmegas[2] + wheelOmegas[3]) * 0.5
    const drivenOmega =
      p.frontSplit >= 0.99 ? frontOmega : p.frontSplit <= 0.01 ? rearOmega : (frontOmega + rearOmega) * 0.5

    // Reverse engagement.
    if (reverse && speed <= 0.15) {
      this.gear = -1
      this.clutch = manualCtrl?.clutch && transmission === 'manual' && p.kind === 'ice' ? 1 : 0
      this.revLimiter = false
      this.revBlip = false
      this.blipTimer = 0
      this.clutchKick = 0
      const shiftUpReq = !!manualCtrl?.shiftUp
      const shiftUpEdge = shiftUpReq && !this.prevShiftUp
      this.prevShiftUp = shiftUpReq
      this.prevShiftDown = !!manualCtrl?.shiftDown
      if (transmission === 'manual' && p.kind === 'ice' && shiftUpEdge && Math.abs(speed) < 3) {
        this.gear = 0
        return [0, 0, 0, 0]
      }
      const revTorque = Math.min(5, spec.launch) * spec.mass * R
      const targetRpm =
        p.kind === 'ev'
          ? clamp(radToRpm(Math.abs(drivenOmega) * p.reverseRatio), 0, p.redline)
          : clamp(p.idleRpm + Math.abs(speed) * 420 + 600, p.idleRpm, p.redline * 0.65)
      this.rpm += (targetRpm - this.rpm) * (1 - Math.exp(-subDt * 12))
      const cut = speed < -9.5 ? clamp((10 + speed) * 2, 0, 1) : 1
      const total = -revTorque * cut * (this.clutch > 0.5 ? 0 : 1)
      const f = total * p.frontSplit
      const r = total * (1 - p.frontSplit)
      const [fl, fr] = splitAxle(f, wheelOmegas[0], wheelOmegas[1], p.lsd, true)
      const [rl, rr] = splitAxle(r, wheelOmegas[2], wheelOmegas[3], p.lsd, false)
      return [fl, fr, rl, rr]
    }

    // Soft electronic speed limiter right at spec.topSpeed.
    const limitScale =
      speed > spec.topSpeed * 0.96 ? clamp((spec.topSpeed - speed) / (spec.topSpeed * 0.04), 0, 1) : 1

    // Electric & hybrid single-speed / e-CVT drivetrains stay D in both auto and manual.
    if (p.kind !== 'ice') {
      this.shiftTimer = 0
      this.clutch = 0
      this.revLimiter = false
      this.revBlip = false
      this.blipTimer = 0
      this.clutchKick = 0
      this.prevShiftUp = !!manualCtrl?.shiftUp
      this.prevShiftDown = !!manualCtrl?.shiftDown
      this.gear = Math.abs(speed) <= 0.1 && throttle <= 0 ? 0 : 1
      const wheelSpeed = Math.max(0.5, Math.abs(speed))
      const peakPowerWatts = spec.power * 745.7 * p.efficiency
      const launchForce = spec.mass * spec.launch * (1 + spec.pull * Math.min(1, wheelSpeed / 16))
      const powerForce = peakPowerWatts / Math.max(wheelSpeed, 1)
      let wheelTorque = throttle * Math.min(launchForce, powerForce) * R * limitScale

      let isRegen = false
      if (throttle <= 0.01 && speed > 0.1) {
        wheelTorque = -spec.regen * Math.min(speed / 2, 1) * spec.mass * R
        isRegen = true
      }

      const targetRpm =
        p.kind === 'ev'
          ? clamp(radToRpm(Math.abs(drivenOmega) * p.finalDrive), 0, p.redline)
          : throttle > 0.05 && speed > 2
            ? clamp(1150 + throttle * Math.min(3900, 1900 + speed * 85), p.idleRpm, p.redline)
            : p.idleRpm
      this.rpm += (targetRpm - this.rpm) * (1 - Math.exp(-subDt * 12))

      // Bias AWD EV regen 65% front / 35% rear (matching brake bias) so lift-off
      // regen stays stable mid-corner instead of unsettling the rear axle.
      const splitFront = isRegen && p.frontSplit > 0.1 && p.frontSplit < 0.9 ? 0.65 : p.frontSplit
      const f = wheelTorque * splitFront
      const r = wheelTorque * (1 - splitFront)
      const tv = p.torqueVectoring ?? 0
      const useTv = tv > 0 && Math.abs(steerRack) > 0.05 && speed > 4 && !reverse && throttle > 0.02
      const [fl, fr] = splitAxle(f, wheelOmegas[0], wheelOmegas[1], useTv ? 0.1 : p.lsd, true)
      let [rl, rr] = splitAxle(r, wheelOmegas[2], wheelOmegas[3], useTv ? 0.1 : p.lsd, false)
      if (useTv) {
        const tvDamp = clamp(1 - Math.abs(bodySlip) / 0.14, 0, 1)
        const tvMag = tv * steerRack * tvDamp * clamp(speed / 14, 0, 1) * spec.mass * R * 1.15
        rl += tvMag
        rr -= tvMag
      }
      return [fl, fr, rl, rr]
    }

    // Manual ICE transmission: explicit shifts, rev-match blip, clutch & kick, rev-limiter bounce.
    if (transmission === 'manual') {
      const shiftUpReq = !!manualCtrl?.shiftUp
      const shiftDownReq = !!manualCtrl?.shiftDown
      const clutchPressed = !!manualCtrl?.clutch
      const shiftUpEdge = shiftUpReq && !this.prevShiftUp
      const shiftDownEdge = shiftDownReq && !this.prevShiftDown
      this.prevShiftUp = shiftUpReq
      this.prevShiftDown = shiftDownReq

      if (this.shiftTimer > 0) this.shiftTimer = Math.max(0, this.shiftTimer - subDt)

      // Smooth exposed clutch pedal state (0=engaged, 1=pressed).
      const clutchRate = 30
      this.clutch = clutchPressed
        ? clamp(this.clutch + subDt * clutchRate, 0, 1)
        : clamp(this.clutch - subDt * clutchRate, 0, 1)

      // Edge-triggered upshift (R -> N -> 1 -> ... -> top).
      if (shiftUpEdge) {
        if (this.gear < 0) {
          if (Math.abs(speed) < 3) {
            this.gear = 0
            this.shiftTimer = p.shiftDuration * 0.5
          }
        } else if (this.gear === 0) {
          this.gear = 1
          this.shiftTimer = p.shiftDuration
        } else if (this.gear < p.ratios.length) {
          this.gear++
          this.shiftTimer = p.shiftDuration
          this.revLimiter = false
          this.limiterPhase = 0
          this.blipTimer = 0
        }
      } else if (shiftDownEdge) {
        // Edge-triggered downshift with over-rev protection (1.08 * redline) and auto rev-match blip.
        if (this.gear > 1) {
          const nextRatio = p.ratios[this.gear - 2] * p.finalDrive
          const projectedRpm = radToRpm((Math.max(0, speed) / R) * nextRatio)
          if (projectedRpm <= p.redline * 1.08) {
            this.gear--
            this.shiftTimer = p.shiftDuration * 0.7
            this.blipTimer = 0.16
            this.blipTargetRpm = clamp(projectedRpm * 1.04, p.idleRpm, p.redline)
            this.revBlip = true
            this.revLimiter = false
            this.limiterPhase = 0
          }
        } else if (this.gear === 1 && Math.abs(speed) < 1.5) {
          this.gear = 0
          this.shiftTimer = p.shiftDuration * 0.5
        } else if (this.gear === 0 && Math.abs(speed) < 1.5) {
          this.gear = -1
          this.shiftTimer = p.shiftDuration * 0.5
        }
      }

      // Tick rev-match blip timer.
      if (this.blipTimer > 0) {
        this.blipTimer = Math.max(0, this.blipTimer - subDt)
        this.revBlip = true
      } else {
        this.revBlip = false
      }

      // Neutral or Reverse without reverse throttle: free-rev engine, zero wheel torque.
      if (this.gear <= 0) {
        this.clutchKick = 0
        this.clutchWasPressed = clutchPressed
        const freeTarget = throttle > 0.02 ? p.idleRpm + (p.redline - p.idleRpm) * throttle : p.idleRpm
        const atLim =
          throttle > 0.02 &&
          (this.rpm >= p.redline * 0.995 || (this.revLimiter && this.rpm >= p.redline * 0.97))
        if (atLim) {
          this.revLimiter = true
          this.limiterPhase += subDt * 14
          const bounce = p.redline * (0.975 + 0.025 * (0.5 + 0.5 * Math.cos(this.limiterPhase * Math.PI * 2)))
          this.rpm += (bounce - this.rpm) * (1 - Math.exp(-subDt * 60))
        } else {
          this.revLimiter = false
          this.limiterPhase = 0
          this.rpm += (freeTarget - this.rpm) * (1 - Math.exp(-subDt * (throttle > 0.02 ? 22 : 9)))
        }
        return [0, 0, 0, 0]
      }

      const activeRatio = p.ratios[this.gear - 1] * p.finalDrive
      const rawWheelRpm = Math.max(p.idleRpm, radToRpm(Math.max(0, drivenOmega) * activeRatio))
      const rawGroundRpm = Math.max(p.idleRpm, radToRpm((Math.max(0, speed) / R) * activeRatio))
      const rawCoupledRpm = Math.max(rawWheelRpm, rawGroundRpm)

      // Detect clutch release with significant excess engine RPM -> flywheel kick impulse.
      if (this.clutchWasPressed && !clutchPressed) {
        const excessRpm = this.rpm - Math.max(p.idleRpm, rawGroundRpm)
        if (excessRpm > Math.max(600, p.redline * 0.1)) {
          this.clutchKick = Math.max(this.clutchKick, clamp(excessRpm / p.redline, 0, 1) * 1.65)
        }
      }
      this.clutchWasPressed = clutchPressed

      // Decay clutch kick impulse smoothly over ~0.25-0.35s.
      if (this.clutchKick > 0.005) this.clutchKick *= Math.exp(-subDt * 7.5)
      else this.clutchKick = 0

      // Clutch pressed: decouple engine from driven wheels and free-rev rapidly.
      if (clutchPressed) {
        this.clutchKick = 0
        const freeTarget = throttle > 0.02 ? p.idleRpm + (p.redline - p.idleRpm) * throttle : p.idleRpm
        const atLim =
          throttle > 0.02 &&
          (this.rpm >= p.redline * 0.995 || (this.revLimiter && this.rpm >= p.redline * 0.97))
        if (atLim) {
          this.revLimiter = true
          this.limiterPhase += subDt * 14
          const bounce = p.redline * (0.975 + 0.025 * (0.5 + 0.5 * Math.cos(this.limiterPhase * Math.PI * 2)))
          this.rpm += (bounce - this.rpm) * (1 - Math.exp(-subDt * 60))
        } else {
          this.revLimiter = false
          this.limiterPhase = 0
          const rate = this.blipTimer > 0 ? 36 : throttle > 0.02 ? 22 : 9
          const goal = this.blipTimer > 0 ? Math.max(freeTarget, this.blipTargetRpm) : freeTarget
          this.rpm += (goal - this.rpm) * (1 - Math.exp(-subDt * rate))
        }
        return [0, 0, 0, 0]
      }

      // Engaged in forward gear: check rev limiter (fuel-cut ~14 Hz bounce between 0.975*redline and redline).
      const coupledRpm = clamp(rawCoupledRpm, p.idleRpm, p.redline)
      const launchSlip = speed < 9 && throttle > 0 ? p.idleRpm + (p.redline * 0.36 - p.idleRpm) * throttle : p.idleRpm
      const hitLimiter =
        rawCoupledRpm >= p.redline * 0.995 ||
        (this.revLimiter && throttle > 0.02 && rawCoupledRpm >= p.redline * 0.97)
      if (hitLimiter && throttle > 0.02) {
        this.revLimiter = true
        this.limiterPhase += subDt * 14
        const bounce = p.redline * (0.975 + 0.025 * (0.5 + 0.5 * Math.cos(this.limiterPhase * Math.PI * 2)))
        this.rpm += (bounce - this.rpm) * (1 - Math.exp(-subDt * 60))
      } else {
        this.revLimiter = false
        this.limiterPhase = 0
        let targetRpm =
          this.shiftTimer > 0 ? Math.max(p.idleRpm, coupledRpm * 0.88) : Math.max(coupledRpm, launchSlip)
        if (this.blipTimer > 0) targetRpm = Math.max(targetRpm, this.blipTargetRpm)
        // Preserve brief excess RPM while flywheel kick dumps energy.
        const rate = this.blipTimer > 0 ? 36 : this.clutchKick > 0.15 ? 8 : 18
        this.rpm += (targetRpm - this.rpm) * (1 - Math.exp(-subDt * rate))
      }

      const peakT = peakEngineTorque(spec, p)
      const torqueCurve = p.curve(this.rpm / p.redline)
      let wheelTorque = 0
      let kickTorque = 0
      if (!this.revLimiter && this.shiftTimer <= 0 && throttle > 0) {
        const engTorque = peakT * torqueCurve * throttle
        const fromEngine = engTorque * activeRatio
        const vFloor = Math.max(1, Math.abs(speed))
        const launchCap = spec.mass * spec.launch * (1 + spec.pull * Math.min(1, vFloor / 16)) * R * throttle
        const powerCap = ((spec.power * 745.7 * p.efficiency) / vFloor) * R * throttle
        wheelTorque = Math.min(Math.max(fromEngine, powerCap * 0.92), launchCap * 1.04, powerCap) * limitScale
      } else if (throttle <= 0.01 && speed > 0.25) {
        // Stronger authentic off-throttle engine braking in lower gears in Manual mode.
        const gearBrakeBoost = 1 + (p.ratios.length - this.gear) * 0.28
        wheelTorque =
          -peakT * p.engineBrake * (0.35 + 0.65 * (this.rpm / p.redline)) * activeRatio * 0.22 * gearBrakeBoost
      }

      if (assists && throttle > 0 && wheelTorque > 0 && this.clutchKick < 0.1) {
        const tcsFade = 1 - clamp((Math.abs(driftSlip) - 0.115) / 0.10, 0, 1)
        if (tcsFade > 0) {
          const targetV = Math.max(2.5, Math.abs(speed) * 1.12)
          const excess = (drivenOmega * R - targetV) / targetV
          if (excess > 0.14) {
            const cut = clamp(1 - (excess - 0.14) * 2.2, 0.25, 1)
            wheelTorque *= 1 - (1 - cut) * tcsFade
          }
        }
      }

      if (this.clutchKick > 0.01 && !this.revLimiter) {
        kickTorque = peakT * activeRatio * this.clutchKick * 1.45 * limitScale
        wheelTorque += kickTorque
      }

      const f = wheelTorque * p.frontSplit
      const r = wheelTorque * (1 - p.frontSplit)
      const tv = p.torqueVectoring ?? 0
      const useTv = tv > 0 && Math.abs(steerRack) > 0.05 && speed > 4 && !reverse && throttle > 0.02
      const [fl, fr] = splitAxle(f, wheelOmegas[0], wheelOmegas[1], useTv ? 0.1 : p.lsd, true)
      let [rl, rr] = splitAxle(r, wheelOmegas[2], wheelOmegas[3], useTv ? 0.1 : p.lsd, false)
      if (useTv) {
        const tvDamp = clamp(1 - Math.abs(bodySlip) / 0.14, 0, 1)
        const tvMag = tv * steerRack * tvDamp * clamp(speed / 14, 0, 1) * spec.mass * R * 1.15
        rl += tvMag
        rr -= tvMag
      }
      return [fl, fr, rl, rr]
    }

    // Auto mode: clear manual-only indicators and preserve exact existing behavior.
    this.clutch = 0
    this.revLimiter = false
    this.revBlip = false
    this.blipTimer = 0
    this.clutchKick = 0
    this.prevShiftUp = !!manualCtrl?.shiftUp
    this.prevShiftDown = !!manualCtrl?.shiftDown
    this.clutchWasPressed = false

    // ICE automatic transmission with hysteresis & shift cut.
    if (this.gear <= 0) {
      if (throttle > 0.02 || speed > 0.15) this.gear = 1
      else {
        this.gear = 0
        this.rpm += (p.idleRpm - this.rpm) * (1 - Math.exp(-subDt * 10))
        return [0, 0, 0, 0]
      }
    }

    if (this.shiftTimer > 0) {
      this.shiftTimer = Math.max(0, this.shiftTimer - subDt)
    }

    const ratio = p.ratios[this.gear - 1] * p.finalDrive
    const wheelRpm = Math.max(p.idleRpm, radToRpm(Math.max(0, drivenOmega) * ratio))
    const groundRpm = Math.max(p.idleRpm, radToRpm((Math.max(0, speed) / R) * ratio))
    // Use ground-based RPM for shift triggers so wheelspin doesn't short-shift early.
    if (this.shiftTimer <= 0) {
      if (this.gear < p.ratios.length && groundRpm > p.shiftUpRpm) {
        this.gear++
        this.shiftTimer = p.shiftDuration
      } else if (this.gear > 1 && groundRpm < p.shiftDownRpm) {
        this.gear--
        this.shiftTimer = p.shiftDuration * 0.7
      }
    }

    const activeRatio = p.ratios[this.gear - 1] * p.finalDrive
    const coupledRpm = clamp(Math.max(wheelRpm, radToRpm((Math.max(0, speed) / R) * activeRatio)), p.idleRpm, p.redline)
    const launchSlip = speed < 9 && throttle > 0 ? p.idleRpm + (p.redline * 0.36 - p.idleRpm) * throttle : p.idleRpm
    const targetRpm = this.shiftTimer > 0 ? Math.max(p.idleRpm, coupledRpm * 0.88) : Math.max(coupledRpm, launchSlip)
    this.rpm += (targetRpm - this.rpm) * (1 - Math.exp(-subDt * 18))

    const peakT = peakEngineTorque(spec, p)
    const torqueCurve = p.curve(this.rpm / p.redline)
    let wheelTorque = 0
    if (this.shiftTimer <= 0 && throttle > 0) {
      const engTorque = peakT * torqueCurve * throttle
      const fromEngine = engTorque * activeRatio
      const vFloor = Math.max(1, Math.abs(speed))
      const launchCap = spec.mass * spec.launch * (1 + spec.pull * Math.min(1, vFloor / 16)) * R * throttle
      const powerCap = ((spec.power * 745.7 * p.efficiency) / vFloor) * R * throttle
      wheelTorque = Math.min(Math.max(fromEngine, powerCap * 0.92), launchCap * 1.04, powerCap) * limitScale
    } else if (throttle <= 0.01 && speed > 0.25) {
      wheelTorque = -peakT * p.engineBrake * (0.25 + 0.55 * (this.rpm / p.redline)) * activeRatio * 0.16
    }

    if (assists && throttle > 0 && wheelTorque > 0) {
      const tcsFade = 1 - clamp((Math.abs(driftSlip) - 0.115) / 0.10, 0, 1)
      if (tcsFade > 0) {
        const targetV = Math.max(2.5, Math.abs(speed) * 1.12)
        const excess = (drivenOmega * R - targetV) / targetV
        if (excess > 0.14) {
          const cut = clamp(1 - (excess - 0.14) * 2.2, 0.25, 1)
          wheelTorque *= 1 - (1 - cut) * tcsFade
        }
      }
    }

    const f = wheelTorque * p.frontSplit
    const r = wheelTorque * (1 - p.frontSplit)
    const tv = p.torqueVectoring ?? 0
    const useTv = tv > 0 && Math.abs(steerRack) > 0.05 && speed > 4 && !reverse && throttle > 0.02
    const [fl, fr] = splitAxle(f, wheelOmegas[0], wheelOmegas[1], useTv ? 0.1 : p.lsd, true)
    let [rl, rr] = splitAxle(r, wheelOmegas[2], wheelOmegas[3], useTv ? 0.1 : p.lsd, false)
    if (useTv) {
      const tvDamp = clamp(1 - Math.abs(bodySlip) / 0.14, 0, 1)
      const tvMag = tv * steerRack * tvDamp * clamp(speed / 14, 0, 1) * spec.mass * R * 1.15
      rl += tvMag
      rr -= tvMag
    }
    return [fl, fr, rl, rr]
  }
}
