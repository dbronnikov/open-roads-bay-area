import type { Vehicle } from './vehicles.ts'

// Acoustic voice definitions. In Arcade mode, gearIndex/shaftRPM derive RPM from
// road speed. In Sim mode, powertrainAudio consumes the live drivetrain RPM/gear/load.
// Each row of pulse weights spans two crank revolutions in time order.
type Transmission = { final: number; ratios: readonly number[] }
type MotorTone = {
  hzPerMps: number
  pair: number
  level: number
  regen: number
  edge: number
}
type Combustion = {
  idle: number
  limit: number
  pulses: number[]
  // Strengths of half firing rate, firing rate, 1.5x, 2x, 3x, 4x.
  orders: [number, number, number, number, number, number]
  body: number
  edge: number
  wobble: number
  // Airbox resonance (Hz), induction gain, optional high-cam change or turbo.
  box: number
  draw: number
  cam?: number
  turbo?: number
  bypass?: number
  trim: number
}
export type Voice =
  | { ice: Combustion; box: Transmission; motor?: never }
  | { ice?: Combustion; box?: never; motor: MotorTone }

const zf5 = [4.21, 2.49, 1.66, 1.24, 1]
// Keyed by string so this compiles cleanly on both the 15-car v21 tree
// and after garage-cars adds nsx91, sti04, and gt310.
export const voices: Record<string, Voice> = {
  // US S52, shared plenum. The later S54 car has six throttles and the
  // same five forward ratios, with a different final drive.
  z3m99: {
    box: { final: 3.23, ratios: zf5 },
    ice: { idle: 735, limit: 6500, pulses: [1, 0.81, 0.96, 0.83, 1.02, 0.85], orders: [1.34, 1.2, 0.85, 0.42, 0.76, 0.26],
      body: 142, edge: 0.44,
      wobble: 0.56, box: 445, draw: 0.55, trim: 1.08 },
  },
  z3m: {
    box: { final: 3.15, ratios: zf5 },
    ice: { idle: 820, limit: 7600, pulses: [1, 0.69, 0.96, 0.75, 1.02, 0.72], orders: [1.68, 0.85, 1.46, 1.1, 0.58, 1.04],
      body: 222, edge: 0.78,
      wobble: 0.42, box: 785, draw: 1.1, trim: 0.96 },
  },
  e46: {
    box: { final: 3.62, ratios: [4.23, 2.53, 1.67, 1.23, 1, 0.83] },
    ice: { idle: 825, limit: 8000, pulses: [1, 0.76, 0.98, 0.79, 1.01, 0.77], orders: [1.1, 0.79, 1.21, 0.53, 1.23, 0.91],
      body: 268, edge: 0.94,
      wobble: 0.37, box: 990, draw: 0.96, trim: 0.94 },
  },
  '135i': {
    box: { final: 3.08, ratios: [4.11, 2.32, 1.54, 1.18, 1, 0.85] },
    ice: { idle: 695, limit: 7000, pulses: [1, 0.9, 0.95, 0.92, 0.99, 0.89], orders: [0.82, 1.21, 0.66, 0.57, 0.41, 0.17],
      body: 125, edge: 0.31,
      wobble: 0.25, box: 560, draw: 0.47, turbo: 0.59, trim: 1.05 },
  },
  // Cross-plane V8s. Unequal bank contributions expose the uneven intervals
  // at each collector, while combined ignition spacing stays even.
  e90: {
    box: { final: 3.85, ratios: [4.055, 2.396, 1.582, 1.192, 1, 0.872] },
    ice: { idle: 845, limit: 8400, pulses: [1, 0.31, 0.95, 0.33, 0.32, 1, 0.34, 1.03], orders: [1.4, 0.77, 1.32, 0.92, 0.44, 0.95],
      body: 228, edge: 0.76,
      wobble: 0.45, box: 970, draw: 1.12, trim: 0.98 },
  },
  z06: {
    box: { final: 3.42, ratios: [2.66, 1.78, 1.3, 1, 0.74, 0.5] },
    ice: { idle: 715, limit: 7000, pulses: [1, 0.18, 0.96, 1, 0.25, 0.98, 0.16, 0.19], orders: [1.72, 0.75, 1.22, 0.48, 0.68, 0.53],
      body: 105, edge: 0.6,
      wobble: 1, box: 475, draw: 0.82, bypass: 3350, trim: 1.18 },
  },
  tundra: {
    box: { final: 4.3, ratios: [3.33, 1.96, 1.35, 1, 0.73, 0.59] },
    ice: { idle: 620, limit: 5600, pulses: [1, 0.23, 0.16, 1, 0.18, 0.91, 1, 0.24], orders: [1.84, 0.64, 1.48, 0.32, 0.54, 0.41],
      body: 128, edge: 0.43,
      wobble: 0.84, box: 410, draw: 0.7, trim: 1.17 },
  },
  crown: {
    box: { final: 2.73, ratios: [2.84, 1.55, 1, 0.7] },
    ice: { idle: 655, limit: 5550, pulses: [1, 0.68, 0.62, 0.98, 0.67, 0.98, 1, 0.69], orders: [0.74, 0.98, 0.83, 0.8, 0.13, 0.06],
      body: 157, edge: 0.22,
      wobble: 0.58, box: 338, draw: 0.32, trim: 1.03 },
  },
  // The US 2007 S2000 is the 2.2. Include the secondary reduction.
  s2000: {
    box: { final: 4.1 * 1.208, ratios: [3.133, 2.045, 1.481, 1.161, 0.942, 0.763] },
    ice: { idle: 865, limit: 8000, pulses: [1, 0.91, 1, 0.94], orders: [0.8, 1.29, 0.64, 0.62, 1.24, 0.26],
      body: 248, edge: 0.86,
      wobble: 0.41, box: 1190, draw: 1.22, cam: 5850, trim: 0.93 },
  },
  miata: {
    box: { final: 2.866, ratios: [5.09, 2.99, 2.035, 1.594, 1.286, 1] },
    ice: { idle: 795, limit: 7500, pulses: [1, 0.82, 0.94, 0.85], orders: [1.26, 0.84, 0.85, 1.26, 0.41, 0.71],
      body: 234, edge: 0.72,
      wobble: 0.58, box: 842, draw: 0.92, trim: 0.98 },
  },
  frs: {
    box: { final: 4.1, ratios: [3.626, 2.188, 1.541, 1.213, 1, 0.767] },
    ice: { idle: 715, limit: 7400, pulses: [1, 0.49, 0.54, 0.96], orders: [1.45, 0.84, 1.52, 0.41, 0.91, 0.29],
      body: 173, edge: 0.51,
      wobble: 0.81, box: 585, draw: 0.68, trim: 1.1 },
  },
  evo9: {
    box: { final: 4.529, ratios: [2.928, 1.95, 1.407, 1.031, 0.761] },
    ice: { idle: 860, limit: 7000, pulses: [1, 0.76, 0.99, 0.79], orders: [2.3, 0.92, 1.64, 0.78, 0.78, 0.44],
      body: 165, edge: 0.49,
      wobble: 0.64, box: 680, draw: 0.6, turbo: 1, trim: 1.05 },
  },
  // Added for garage-cars expansion: NSX (1991), WRX STI (2004), 911 GT3 (2010).
  nsx91: {
    box: { final: 4.062, ratios: [3.071, 1.952, 1.4, 1.033, 0.771] },
    ice: { idle: 800, limit: 8000, pulses: [1, 0.78, 0.97, 0.81, 0.99, 0.79], orders: [1.02, 1.18, 0.92, 0.74, 1.16, 0.68],
      body: 256, edge: 0.88,
      wobble: 0.34, box: 1080, draw: 1.18, cam: 5800, trim: 0.94 },
  },
  sti04: {
    box: { final: 3.9, ratios: [3.636, 2.375, 1.761, 1.346, 0.971, 0.756] },
    ice: { idle: 750, limit: 7000, pulses: [1, 0.44, 0.48, 0.98], orders: [2.1, 0.78, 1.68, 0.52, 0.82, 0.31],
      body: 148, edge: 0.5,
      wobble: 0.88, box: 540, draw: 0.64, turbo: 0.92, trim: 1.09 },
  },
  gt310: {
    box: { final: 3.44, ratios: [3.818, 2.294, 1.6, 1.241, 1, 0.84] },
    ice: { idle: 850, limit: 8500, pulses: [1, 0.72, 0.98, 0.76, 1.01, 0.74], orders: [1.14, 0.82, 1.36, 0.68, 1.34, 0.98],
      body: 282, edge: 0.92,
      wobble: 0.39, box: 1120, draw: 1.18, trim: 0.95 },
  },
  prius: {
    ice: { idle: 1080, limit: 5200, pulses: [1, 0.97, 0.98, 0.96], orders: [0.61, 1.07, 0.63, 0.72, 0.39, 0.16],
      body: 228, edge: 0.26,
      wobble: 0.27, box: 502, draw: 0.51, trim: 0.58 },
    motor: { hzPerMps: 14.2, pair: 1.52, level: 0.033, regen: 0.35, edge: 0.19 },
  },
  r1s: { motor: { hzPerMps: 12.6, pair: 1.085, level: 0.047, regen: 0.44, edge: 0.27 } },
  etron: { motor: { hzPerMps: 8.35, pair: 1.93, level: 0.041, regen: 0.23, edge: 0.14 } },
}

export function registerVoice(id: string, voice: Voice): void {
  voices[id] = voice
}

export function voiceFor(spec: Vehicle): Voice {
  if (Object.hasOwn(voices, spec.id)) return voices[spec.id]
  if (spec.engine.toLowerCase().includes('electric')) return voices.etron
  return voices.miata
}

export function shaftRPM(spec: Vehicle, speed: number, gear: number) {
  const { box, ice } = voiceFor(spec)
  if (!box) return 0
  const ratio = box.ratios[Math.max(0, Math.min(gear, box.ratios.length - 1))]
  const wheel = (60 * Math.abs(speed)) / (Math.PI * 2 * spec.tireRadius)
  return Math.min(ice.limit, Math.max(ice.idle, wheel * box.final * ratio))
}

export function gearIndex(spec: Vehicle, speed: number, previous: number) {
  const { box, ice } = voiceFor(spec)
  if (!box || speed <= 0.1) return 0
  let i = Math.min(previous, box.ratios.length - 1)
  // Hysteresis is measured in road speed and shared by sound, HUD and tach.
  const shift = ice.limit * 0.97
  while (i < box.ratios.length - 1 && shaftRPM(spec, speed, i) >= shift) i++
  while (i > 0 && shaftRPM(spec, speed + 3, i - 1) < shift) i--
  return i
}

export function gearLabel(spec: Vehicle, speed: number, previous: string): string {
  if (Math.abs(speed) <= 0.1) return 'N'
  if (speed < 0) return 'R'
  if (!voiceFor(spec).box) return 'D'
  const index = /^[1-6]$/.test(previous) ? Number(previous) - 1 : 0
  return String(1 + gearIndex(spec, speed, index))
}
