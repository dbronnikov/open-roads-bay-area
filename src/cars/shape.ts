import type { Vehicle } from '../vehicles'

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
export const profiles:Record<Vehicle['id'],Section> = {
  //              Front     Rear        Cowl   Belt   Glass and roof Z    B-post Width Flare
  frs:    shape(.68,.13,   .935,.155,   -.91,  .825,  -.164, .535, 1.61,   .413, .678, .079),
  s2000:  shape(.665,.135, .895,.16,    -.675, .805,  -.09,  0,    1.026,  .683, .746, .051),
  '135i': shape(.77,.14,   1.005,.16,   -.975, .916,  -.303, 0,    1.365,  .525, .768, .024),
  e46:    shape(.735,.13,  .945,.15,    -.994, .878,  -.363, .815, 1.477,  .514, .753, .027),
  e90:    shape(.75,.13,   .98,.15,    -1.082, .899,  -.401, .941, 1.648,  .152, .737, .041),
  r1s:    shape(1.2,.28,   1.24,.305,  -1.328,1.187,  -.711,2.14,  2.382,  .105, .834, .021),
  z3m:    shape(.67,.13,   .91,.16,     -.622, .802,  -.066,1.446, 1.809,  .592, .72,  .108),
  prius:  shape(.69,.16,   1.07,.19,   -1.402, .858,  -.382, .48,  2.084,  .085, .71,  .015),
  etron:  shape(.92,.19,   1.09,.22,   -1.273,1.045,  -.498,1.384, 2.208,  .108, .765, .033),
  miata:  shape(.625,.135, .86,.16,     -.619, .752,  -.057, 0,     .97,   .57,  .73,  .088),
  tundra: shape(1.31,.31,  1.33,.34,   -1.464,1.285,  -.827, .931, 1.086,  .045, .833, .028),
}
export const mix = (a: number, b: number, t: number) => a + (b - a) * t
export const sat = (t: number) => Math.max(0, Math.min(1, t))
export function smooth(a: number, b: number, v: number) {
  const t = sat((v - a) / (b - a))
  return t * t * (3 - 2 * t)
}
export function design(spec: Vehicle) {
  const { id } = spec,
    p = profiles[id]
  const sporty = id === 'miata' || id === 'frs' || id === 's2000' || id === 'z3m'
  const truck = id === 'tundra',
    boxy = truck || id === 'r1s',
    tall = boxy || id === 'etron'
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
    H: spec.height,
    open: !p.roofEnd,
    four: tall || id === 'e90' || id === 'prius',
  }
}
export type Design = ReturnType<typeof design>
