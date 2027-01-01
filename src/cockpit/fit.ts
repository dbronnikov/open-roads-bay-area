import type { Vehicle } from '../vehicles.ts'

// All offsets are measured in metres in the exterior's local frame, +Z aft.
// The column and cluster offsets are positive distances forward of the eye.
// Register a fit only after the corresponding wheel, cluster and dash exist.
export function seat(
  left: number,
  height: number,
  aft: number,
  reach: number,
  drop: number,
  diameter: number,
  cluster: number,
  tilt: number,
) {
  return { left, height, aft, reach, drop, diameter, cluster, tilt }
}
export type Seat = ReturnType<typeof seat>
// prettier-ignore
const seats: Record<string, Seat> = {
  nsx91:  seat(.374,.996,.125,.514,.311,.365,.736,.217),
  z3m:    seat(.361,1.094,.325,.522,.339,.375,.738,.266),
  gt310:  seat(.354,1.067,.238,.514,.328,.36,.737,.228),
  r1s:    seat(.413,1.537,-.083,.57,.36,.373,.824,.311),
  frs:    seat(.354,1.101,.21,.511,.327,.36,.733,.25),
  s2000:  seat(.355,1.071,.325,.519,.331,.36,.718,.226),
  '135i': seat(.368,1.182,.156,.54,.34,.368,.755,.256),
  e46:    seat(.37,1.157,.166,.533,.337,.373,.757,.266),
  e90:    seat(.372,1.203,.102,.548,.345,.367,.76,.248),
  prius:  seat(.365,1.236,.027,.534,.349,.37,.81,.36),
  etron:  seat(.392,1.376,.017,.552,.353,.375,.796,.301),
  miata:  seat(.346,1.049,.285,.503,.32,.354,.702,.217),
  z06:    seat(.369,1.04,.237,.511,.332,.365,.741,.213),
  evo9:   seat(.359,1.202,.105,.529,.338,.355,.749,.264),
  sti04:  seat(.361,1.206,.111,.546,.336,.375,.76,.245),
  crown:  seat(.398,1.196,.018,.561,.355,.388,.803,.317),
  tundra: seat(.417,1.641,-.108,.564,.372,.39,.827,.36),
}

export function registerSeat(id: string, fit: Seat): void {
  seats[id] = fit
}

export const fitFor = (spec: Vehicle): Seat | undefined => seats[spec.id === 'z3m99' ? 'z3m' : spec.id]
