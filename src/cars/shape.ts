import type { LegacyVehicleId, Vehicle } from '../vehicles'

// Reuse the E36/8 skin only. Dynamics, saved ID, model year and voice belong
// to the selected trim throughout the rest of the game.
export type LegacyBodyId = Exclude<LegacyVehicleId, 'z3m99'>
export type BodySpec = Omit<Vehicle, 'id'> & { id: string }
export function bodySpec(vehicle: Vehicle): BodySpec {
  return { ...vehicle, id: vehicle.id === 'z3m99' ? 'z3m' : vehicle.id }
}

// Cross sections in metres. The greenhouse dimensions are independent of the
// wheelbase. For an open car, the last station is the top of the rear bulkhead.
type Section = {
  nose: number
  chin: number
  deck: number
  apron: number
  cowl: number
  waist: number
  header: number
  roofEnd: number
  rear: number
  pillar: number
  roofWidth: number
  haunch: number
}
function shape(
  nose: number,
  chin: number,
  deck: number,
  apron: number,
  cowl: number,
  waist: number,
  header: number,
  roofEnd: number,
  rear: number,
  pillar: number,
  roofWidth: number,
  haunch: number,
): Section {
  return { nose, chin, deck, apron, cowl, waist, header, roofEnd, rear, pillar, roofWidth, haunch }
}
// prettier-ignore
export const profiles: Record<LegacyBodyId, Section> = {
  //              Front     Rear        Cowl   Belt   Glass and roof Z    B-post Width Flare
  frs:    shape(.68,.13,   .935,.155,   -.91,  .825,  -.164, .535, 1.61,   .413, .678, .079),
  s2000:  shape(.665,.135, .895,.16,    -.675, .805,  -.09,  0,    1.026,  .683, .746, .051),
  '135i': shape(.77,.14,   1.005,.16,   -.975, .916,  -.303, 0,    1.365,  .525, .768, .024),
  e46:    shape(.735,.13,  .945,.15,    -.994, .878,  -.363, .815, 1.477,  .514, .753, .027),
  e90:    shape(.75,.13,   .98,.15,    -1.082, .899,  -.401, .941, 1.648,  .152, .737, .041),
  r1s:    shape(1.192,.29, 1.31,.31,   -1.215,1.251,  -.474,2.182, 2.419,  .13,  .838, .021),
  z3m:    shape(.67,.13,   .91,.16,     -.488, .832,   .066,1.333, 1.803,  .734, .709, .073),
  prius:  shape(.755,.165, 1.16,.198,  -1.402, .858,  -.437, .938, 2.064,  .215, .737, .015),
  etron:  shape(.872,.226, 1.18,.255,  -1.218,1.119,  -.352,1.585, 2.216,  .145, .700, .033),
  miata:  shape(.625,.135, .86,.16,     -.619, .752,  -.057, 0,     .97,   .57,  .73,  .088),
  tundra: shape(1.31,.31,  1.33,.34,   -1.464,1.285,  -.827, .931, 1.086,  .045, .833, .028),
  z06: shape(.54,.115, .903,.18, -.805,.795, .003,.831,1.857,.788,.679,.093),
  evo9: shape(.776,.125, .96,.189, -1.175,.901, -.447,.824,1.527,.096,.749,.04),
  sti04: shape(.748,.145, .992,.235, -1.11,.91, -.4,.82,1.474,.174,.747,.04),
  gt310: shape(.567,.102, .928,.173, -.85,.84, -.12,.64,1.67,.44,.723,.08),
  nsx91: shape(.512,.135, .819,.184, -.99,.765, -.248,.49,1.65,.442,.709,.042),
  crown: shape(.772,.175, .92,.213, -1.324,.856, -.602,.745,1.527,.085,.745,.018),
}
export const mix = (a: number, b: number, t: number) => a + (b - a) * t
export const sat = (t: number) => Math.max(0, Math.min(1, t))
export function smooth(a: number, b: number, v: number) {
  const t = sat((v - a) / (b - a))
  return t * t * (3 - 2 * t)
}
function fallbackSection(spec: Vehicle): Section {
  const L = spec.length / 2
  const H = spec.height
  const tall = H > 1.56
  const low = H < 1.32
  const nose = Math.min(H * 0.62, tall ? 1.05 : low ? 0.62 : 0.76)
  const chin = tall ? 0.24 : low ? 0.12 : 0.15
  const deck = Math.min(H * 0.76, tall ? 1.2 : low ? 0.9 : 0.98)
  const apron = tall ? 0.27 : low ? 0.16 : 0.19
  const cowl = -L * (tall ? 0.47 : low ? 0.41 : 0.46)
  const waist = H * (tall ? 0.64 : 0.63)
  const header = -L * (tall ? 0.16 : low ? 0.08 : 0.17)
  const roofEnd = L * (tall ? 0.72 : 0.36)
  const rear = L * (tall ? 0.92 : 0.74)
  const pillar = tall ? 0.14 : 0.42
  const roofWidth = tall ? 0.8 : 0.73
  const haunch = low ? 0.065 : 0.032
  return shape(nose, chin, deck, apron, cowl, waist, header, roofEnd, rear, pillar, roofWidth, haunch)
}

export function design(vehicle: Vehicle) {
  const spec = bodySpec(vehicle)
  const { id } = spec
  const p = Object.hasOwn(profiles, id) ? profiles[id as LegacyBodyId] : fallbackSection(spec)
  const sporty =
    id === 'gt310' ||
    id === 'z06' ||
    id === 'miata' ||
    id === 'frs' ||
    id === 's2000' ||
    id === 'z3m' ||
    (!Object.hasOwn(profiles, id) && spec.height < 1.34)
  const truck = id === 'tundra' || (!Object.hasOwn(profiles, id) && spec.length > 5.2 && spec.height > 1.75),
    boxy = truck || id === 'r1s' || (!Object.hasOwn(profiles, id) && spec.height > 1.78),
    tall = boxy || id === 'etron' || (!Object.hasOwn(profiles, id) && spec.height > 1.56)
  const W = spec.width / 2,
    L = spec.length / 2,
    A = spec.wheelbase / 2,
    R = spec.tireRadius
  const arch = R + (boxy ? 0.092 : tall ? 0.065 : 0.044)
  return {
    ...p,
    spec,
    id,
    sporty,
    truck,
    boxy,
    tall,
    W,
    L,
    A,
    R,
    arch,
    H: id === 'r1s' ? 1.878 : spec.height,
    open: !p.roofEnd,
    four:
      id === 'sti04' ||
      id === 'evo9' ||
      id === 'crown' ||
      tall ||
      id === 'e90' ||
      id === 'prius' ||
      (!Object.hasOwn(profiles, id) && spec.length > 4.45),
  }
}
export type Design = ReturnType<typeof design>
