// Pacejka Magic Formula tire model with exact peak normalization, load
// sensitivity, camber thrust, combined-slip friction ellipse, and selectable
// era/class tire compounds. Pure math (no DOM/WebGL) so Node test scripts run
// it directly.
import type { Vehicle } from './vehicles.ts'

export type TireCompoundId = 'vintage' | 'touring' | 'sport_classic' | 'uhp' | 'track_200' | 'slick'

export const TIRE_COMPOUND_ORDER: readonly TireCompoundId[] = [
  'vintage',
  'touring',
  'sport_classic',
  'uhp',
  'track_200',
  'slick',
] as const

export interface TireCompoundSpec {
  id: TireCompoundId
  name: string
  shortName: string
  badge: string
  summary: string
  mu: number // peak lateral friction coefficient at refLoad
  peakSlipAngle: number // lateral slip angle (rad) at exact peak grip (s = 1)
  peakSlipRatio: number // longitudinal slip ratio at exact peak grip (s = 1)
  B: number // Pacejka stiffness factor solved so pacejka(1, B, C, E) === 1
  C: number // Pacejka shape factor
  E: number // Pacejka curvature factor
  loadSensitivity: number // exponent reducing mu as vertical load rises
  wetScale: number // relative wet-asphalt performance modifier
  nominalG: number // typical flat steady-state lateral G estimate for UI
}

export interface TireSpec {
  mu: number // nominal peak lateral friction at refLoad
  peakSlipRatio: number // longitudinal slip ratio at peak grip
  peakSlipAngle: number // lateral slip angle (rad) at peak grip
  B: number // stiffness factor
  C: number // shape factor
  E: number // curvature factor
  loadSensitivity: number // exponent reducing mu as vertical load rises
  refLoad: number // reference wheel normal load (N)
  longBias?: number // longitudinal vs lateral peak friction ratio
}

export interface TireForces {
  fx: number // longitudinal tire force along wheel heading (N)
  fy: number // lateral tire force perpendicular to wheel heading (N, +right)
  slipRatio: number // normalized longitudinal slip
  slipAngle: number // tire slip angle (rad)
  skid: number // [0..1] visual/audio slip intensity
  aligning: number // self-aligning torque proxy (N·m)
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

// Solve (1 - E) * u + E * atan(u) = tan(pi / (2 * C)) via Newton's method so
// pacejka(1.0, B, C, E) === 1.0 exactly for any (C, E).
export function solvePeakB(C: number, E: number): number {
  const target = Math.tan(Math.PI / (2 * C))
  let u = target
  for (let i = 0; i < 30; i++) {
    const f = (1 - E) * u + E * Math.atan(u) - target
    const df = 1 - E + E / (1 + u * u)
    u -= f / df
  }
  return u
}

function makeCompound(
  spec: Omit<TireCompoundSpec, 'B'>,
): TireCompoundSpec {
  return { ...spec, B: solvePeakB(spec.C, spec.E) }
}

export const TIRE_COMPOUNDS: Record<TireCompoundId, TireCompoundSpec> = {
  vintage: makeCompound({
    id: 'vintage',
    name: 'Vintage Classic',
    shortName: 'Vintage',
    badge: 'VINT',
    summary: 'Bias-ply & pre-1985 radial',
    mu: 0.9,
    peakSlipAngle: (9.2 * Math.PI) / 180,
    peakSlipRatio: 0.13,
    C: 1.46,
    E: -0.35,
    loadSensitivity: 0.095,
    wetScale: 0.94,
    nominalG: 0.84,
  }),
  touring: makeCompound({
    id: 'touring',
    name: 'All-Season Touring',
    shortName: 'All-Season',
    badge: 'A/S',
    summary: 'OEM commuter, truck & eco touring',
    mu: 1.0,
    peakSlipAngle: (8.2 * Math.PI) / 180,
    peakSlipRatio: 0.12,
    C: 1.52,
    E: -0.25,
    loadSensitivity: 0.095,
    wetScale: 1.05,
    nominalG: 0.92,
  }),
  sport_classic: makeCompound({
    id: 'sport_classic',
    name: 'Classic Sport Summer',
    shortName: 'Sport',
    badge: 'SPT',
    summary: "'90s–'00s performance summer",
    mu: 1.12,
    peakSlipAngle: (7.4 * Math.PI) / 180,
    peakSlipRatio: 0.11,
    C: 1.58,
    E: -0.1,
    loadSensitivity: 0.09,
    wetScale: 1.0,
    nominalG: 1.03,
  }),
  uhp: makeCompound({
    id: 'uhp',
    name: 'UHP Super Sport',
    shortName: 'Super Sport',
    badge: 'PSS',
    summary: 'Modern PS4S / Pilot Sport S 5',
    mu: 1.24,
    peakSlipAngle: (6.8 * Math.PI) / 180,
    peakSlipRatio: 0.105,
    C: 1.64,
    E: 0.0,
    loadSensitivity: 0.085,
    wetScale: 1.02,
    nominalG: 1.14,
  }),
  track_200: makeCompound({
    id: 'track_200',
    name: '200TW Extreme',
    shortName: '200TW',
    badge: '200TW',
    summary: 'Track-day summer (Cup 2 / RE-71RS)',
    mu: 1.36,
    peakSlipAngle: (6.2 * Math.PI) / 180,
    peakSlipRatio: 0.1,
    C: 1.7,
    E: 0.1,
    loadSensitivity: 0.08,
    wetScale: 0.88,
    nominalG: 1.25,
  }),
  slick: makeCompound({
    id: 'slick',
    name: 'R-Compound Semi-Slick',
    shortName: 'R-Comp',
    badge: 'R-CMP',
    summary: 'DOT competition / track slick',
    mu: 1.5,
    peakSlipAngle: (5.6 * Math.PI) / 180,
    peakSlipRatio: 0.095,
    C: 1.76,
    E: 0.18,
    loadSensitivity: 0.075,
    wetScale: 0.72,
    nominalG: 1.38,
  }),
}

export function isTireCompoundId(value: unknown): value is TireCompoundId {
  return typeof value === 'string' && Object.hasOwn(TIRE_COMPOUNDS, value)
}

// Authentic factory-fit tire tiers for the 18 core vehicles.
const OEM_TIRE_OVERRIDES: Record<string, TireCompoundId> = {
  prius: 'touring',
  crown: 'touring',
  tundra: 'touring',
  etron: 'touring',
  frs: 'touring', // OEM Michelin Primacy HP
  nsx91: 'sport_classic',
  z3m99: 'sport_classic',
  z3m: 'sport_classic',
  e46: 'sport_classic',
  s2000: 'sport_classic',
  sti04: 'sport_classic',
  evo9: 'sport_classic',
  '135i': 'sport_classic',
  miata: 'sport_classic',
  e90: 'uhp', // OEM PS2 / UHP summer
  z06: 'uhp', // wide F1 Supercar
  r1s: 'uhp', // 2026 22" Pilot Sport S 5 Super Sport
  gt310: 'track_200', // factory Michelin Pilot Sport Cup
}

const RACE_TRACK_RE = /\b(id\.r|pikes\s*peak|p1\s*gtr|fxx|vulcan|valkyrie|scv12|gt3\s*r|gt4|dtm|race)\b/i
const TRACK_SPECIAL_RE =
  /\b(gt3|gt2|senna|one:1|jesko|csl|sto|acr|black\s*series|z07|trofeo|cup|clubsport|nismo|performante|pista|competizione|veneno|sian|centenario|chiron|bolide|sapphire)\b/i

export function defaultTireCompound(
  spec: Pick<Vehicle, 'id' | 'year' | 'make' | 'model' | 'power' | 'mass' | 'height' | 'grip'>,
  categories?: readonly string[],
): TireCompoundId {
  if (Object.hasOwn(OEM_TIRE_OVERRIDES, spec.id)) return OEM_TIRE_OVERRIDES[spec.id]
  const pwr = spec.power / Math.max(0.45, spec.mass / 1000)
  const name = `${spec.make} ${spec.model} ${spec.id}`

  if (spec.year >= 2005 && RACE_TRACK_RE.test(name)) return 'slick'
  if (spec.year >= 2005 && TRACK_SPECIAL_RE.test(name)) return 'track_200'
  if (spec.year < 1985) return 'vintage'

  const isUtilityOnly =
    !!categories?.includes('utility') && !categories.includes('sports') && !categories.includes('supercar')

  if (spec.year <= 2011) {
    if (spec.height > 1.62 || spec.mass > 2400 || pwr < 130 || isUtilityOnly) return 'touring'
    if (spec.year >= 2005 && (pwr >= 240 || spec.grip >= 13.5)) return 'uhp'
    if (pwr >= 130 || spec.grip >= 10.5) return 'sport_classic'
    return 'touring'
  }

  // 2012+ modern rubber
  if (
    (pwr >= 215 && spec.mass < 3500) ||
    (spec.power >= 450 && spec.height < 1.98 && spec.mass < 3500) ||
    spec.grip >= 13.2
  ) {
    return 'uhp'
  }
  if (pwr >= 145 && spec.height < 1.52) {
    return spec.year >= 2018 && pwr >= 185 ? 'uhp' : 'sport_classic'
  }
  return 'touring'
}

export function pacejka(sigma: number, B: number, C: number, E: number): number {
  const bx = B * sigma
  return Math.sin(C * Math.atan(bx - E * (bx - Math.atan(bx))))
}

// Compute tire forces in the wheel frame: +long is forward along the tire,
// +lat is to the right of the wheel. camberIntoRight (rad) tilts the top of
// the tire toward +right, adding camber thrust into a right turn.
export function tireForces(
  vLong: number,
  vLat: number,
  omega: number,
  radius: number,
  load: number,
  surfaceGrip: number,
  spec: TireSpec,
  peakAngleScale = 1,
  stiffnessScale = 1,
  camberIntoRight = 0,
): TireForces {
  if (load <= 1) {
    return { fx: 0, fy: 0, slipRatio: 0, slipAngle: 0, skid: 0, aligning: 0 }
  }

  // Load sensitivity: heavier corner loads yield slightly lower friction coefficient,
  // which naturally creates understeer/oversteer shifts under weight transfer.
  const muLoad = clamp((Math.max(load, 50) / spec.refLoad) ** -spec.loadSensitivity, 0.82, 1.18)
  const muY = spec.mu * muLoad * surfaceGrip
  const muX = muY * (spec.longBias ?? 1.06)

  // Low-speed regularization prevents division-by-zero instability near rest.
  const vWheel = omega * radius
  const longDenom = Math.max(Math.abs(vLong), Math.abs(vWheel), 0.7)
  const slipRatio = clamp((vWheel - vLong) / longDenom, -1.5, 1.5)
  const latDenom = Math.max(Math.abs(vLong), 0.35)
  const slipAngle = -Math.atan2(vLat, latDenom)

  // Camber thrust acts as a modest equivalent slip-angle offset toward the lean.
  const effSlipAngle = slipAngle + camberIntoRight * 0.16

  // Combined slip friction ellipse normalized so s === 1 is exact peak grip.
  const sx = slipRatio / spec.peakSlipRatio
  const sy = effSlipAngle / (spec.peakSlipAngle * peakAngleScale)
  const s = Math.hypot(sx, sy)
  if (s < 1e-6) {
    return { fx: 0, fy: 0, slipRatio, slipAngle, skid: 0, aligning: 0 }
  }

  const magLat = pacejka(s, spec.B * stiffnessScale, spec.C, spec.E)
  // Drive wheelspin retains stronger longitudinal grip under high positive
  // slip ratio (rubber scrubbing on launch) than lateral cornering does.
  const magLong =
    slipRatio > 0
      ? Math.max(magLat, pacejka(Math.min(s, 2.0), spec.B * stiffnessScale, spec.C, spec.E))
      : magLat
  const fx = (sx / s) * magLong * muX * load
  let fy = (sy / s) * magLat * muY * load

  // Smoothly damp lateral force near standstill so stopped cars don't creep or ring.
  const vMag = Math.hypot(vLong, vLat)
  if (Math.abs(vLong) < 0.7) {
    fy *= clamp(vMag / 0.35, 0, 1)
  }

  // Visual/audio skid intensity ramps smoothly past peak slip when actually sliding.
  const sliding = vMag > 1.8 || Math.abs(vWheel - vLong) > 2.2
  const speedRamp = clamp((Math.max(vMag, Math.abs(vWheel)) - 1.5) / 4, 0, 1)
  const skid = sliding ? clamp((s - 0.85) * 0.65, 0, 1) * speedRamp : 0

  // Self-aligning moment from pneumatic trail behind kingpin (restoring torque).
  const aligning = -fy * 0.032 * Math.exp(-Math.max(0, s - 0.75) * 1.4)

  return { fx, fy, slipRatio, slipAngle, skid, aligning }
}
