// Physically modeled road/verge surfaces and rotor thermal brake fade.
// Pure math (zero DOM/WebGL) so Node 24 TS-stripping runs it directly.
import type { Vehicle } from './vehicles.ts'

export type Weather = 'dry' | 'wet' | 'rain'
export type SurfaceKind = 'asphalt' | 'gravel' | 'dirt'

export interface SurfaceModifiers {
  gripScale: number // peak tire friction multiplier
  peakAngleScale: number // scales Pacejka peak slip angle (broader on wet/loose surfaces)
  stiffnessScale: number // scales Pacejka stiffness B (softer turn-in on wet/loose surfaces)
  rollingDrag: number // extra rolling resistance acceleration (m/s^2)
  hydroplane: number // [0..1] standing-water lift intensity on asphalt in rain
  kind: SurfaceKind
}

export interface BrakeThermalState {
  frontTemp: number // [0..1] normalized rotor temp (0 = ambient, 0.72 = fade onset, 1 = max)
  rearTemp: number // [0..1] normalized rotor temp
  fade: number // [0.72..1.0] brake torque multiplier
}

export const BRAKE_FADE_ONSET = 0.72
export const BRAKE_FADE_MIN = 0.72

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const smoothstep = (e0: number, e1: number, x: number) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1)
  return t * t * (3 - 2 * t)
}

// High-capacity performance braking systems (vented/slotted/larger rotors).
const SPORTS_ROTORS = new Set(['gt310', 'z06', 'nsx91', 'e90', 's2000', 'e46', 'evo9', 'sti04'])
// Heavy chassis that shed more heat energy per stop.
const HEAVY_CHASSIS = new Set(['tundra', 'crown', 'r1s', 'etron'])

function rotorThermalClass(spec: Vehicle): number {
  if (SPORTS_ROTORS.has(spec.id)) return 1.45
  if (HEAVY_CHASSIS.has(spec.id)) return 0.78
  return 1.0
}

/**
 * Surface grip, slip shape, rolling drag, and hydroplaning intensity for the
 * active weather and off-road blend `off` (`0` = road, `1` = deep verge).
 */
export function surfaceModifiers(
  weather: Weather,
  off: number,
  speed: number,
  allWheel: boolean,
): SurfaceModifiers {
  const o = clamp(off, 0, 1)
  const v = Math.abs(speed)

  let asphaltGrip = 1.0
  let asphaltPeak = 1.0
  let asphaltStiff = 1.0
  let asphaltHydro = 0

  if (weather === 'wet') {
    asphaltGrip = 0.79
    asphaltPeak = 1.15
    asphaltStiff = 0.86
  } else if (weather === 'rain') {
    asphaltHydro = smoothstep(24, 42, v)
    asphaltGrip = 0.71 - 0.22 * asphaltHydro
    asphaltPeak = 1.24
    asphaltStiff = 0.78
  }

  const kind: SurfaceKind = o <= 0.15 ? 'asphalt' : o < 0.7 ? 'gravel' : 'dirt'
  const loose = o <= 0.15 ? 0 : smoothstep(0.15, 0.85, o)
  const offWeatherGrip = weather === 'dry' ? 1.0 : weather === 'wet' ? 0.94 : 0.88
  const offGrip = (allWheel ? 0.68 : 0.58) * offWeatherGrip
  const gripScale = lerp(asphaltGrip, offGrip, loose)
  const peakAngleScale = lerp(asphaltPeak, 1.65, loose)
  const stiffnessScale = lerp(asphaltStiff, 0.62, loose)
  const hydroplane = asphaltHydro * (1 - loose)

  // Preserve exact dry asphalt (0) and dry off-road (o=1) drag behavior.
  const weatherDragScale = weather === 'dry' ? 1.0 : weather === 'wet' ? 1.06 : 1.12
  const rollingDrag = o * (allWheel ? 0.66 : 1.0) * (2.2 + 0.025 * v * v) * weatherDragScale

  return { gripScale, peakAngleScale, stiffnessScale, rollingDrag, hydroplane, kind }
}

/** Progressive fade curve: 1.0 up to 0.72, tapering linearly to 0.72 at max heat. */
export function brakeFadeFactor(temp: number): number {
  if (temp <= BRAKE_FADE_ONSET) return 1
  return lerp(1, BRAKE_FADE_MIN, clamp((temp - BRAKE_FADE_ONSET) / (1 - BRAKE_FADE_ONSET), 0, 1))
}

/**
 * Step normalized front/rear brake rotor temperatures `[0..1]`.
 *
 * `brakePowerF` and `brakePowerR` are friction-brake dissipation powers in Watts
 * (after subtracting EV/hybrid regenerative braking torque).
 *
 * Sizing invariant: a single 60 -> 0 mph stop (`~234*m` J front) raises a standard
 * rotor to ~0.34, heavy chassis to ~0.44, and sports cars to ~0.24 — leaving
 * `fade === 1` unchanged for single stops while repeated downhill braking crosses
 * the 0.72 fade threshold and cools back down under airflow.
 */
export function stepBrakeThermal(
  frontTemp: number,
  rearTemp: number,
  brakePowerF: number,
  brakePowerR: number,
  speed: number,
  subDt: number,
  spec: Vehicle,
): BrakeThermalState {
  const m = Math.max(800, spec.mass)
  const cls = rotorThermalClass(spec)
  const capF = m * 560 * cls
  const capR = m * 420 * cls

  const v = Math.abs(speed)
  // Convective + radiative airflow cooling rate (1/s).
  const coolRate = 0.006 + 0.00055 * v

  const dTf = Math.max(0, brakePowerF) / capF - frontTemp * coolRate
  const dTr = Math.max(0, brakePowerR) / capR - rearTemp * coolRate

  const nextFront = clamp(frontTemp + dTf * subDt, 0, 1)
  const nextRear = clamp(rearTemp + dTr * subDt, 0, 1)
  const fade = brakeFadeFactor(Math.max(nextFront, nextRear))

  return { frontTemp: nextFront, rearTemp: nextRear, fade }
}
