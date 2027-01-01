// US-market inspirations. Dimensions in metres, mass in kg, power in hp.
// The dynamics are game tunes, including the simulated speed limit in mph.
export type LegacyVehicleId =
  | 'z3m99'
  | 'frs'
  | 's2000'
  | '135i'
  | 'e46'
  | 'e90'
  | 'r1s'
  | 'z3m'
  | 'prius'
  | 'etron'
  | 'miata'
  | 'tundra'
  | 'z06'
  | 'evo9'
  | 'crown'
  | 'sti04'
  | 'gt310'
  | 'nsx91'

export interface Vehicle {
  id: string
  localOnly?: boolean
  make: string
  model: string
  year: number
  color: string
  engine: string
  drive: 'RWD' | 'FWD' | 'AWD' | '4WD'
  feel: string
  length: number
  width: number
  height: number
  wheelbase: number
  track: number
  tireRadius: number
  mass: number
  power: number
  topSpeed: number // m/s
  turnRadius: number // outside front wheel at full lock
  launch: number // tire-limited thrust, m/s²
  pull: number // change in low-speed thrust as revs climb
  aero: number // drag coefficient × frontal area, m²
  brake: number // deceleration, m/s²
  regen: number // extra lift-off deceleration, m/s²
  steering: number // rack response, 1/s
  understeer: number // reduction of steering lock with speed
  grip: number // rate at which the tires pull the course toward the heading
  rotation: number // how readily the rear breaks loose
  roll: number
}

export const mph = 2.236936
export const vehicles: Vehicle[] = [
  {
    id: 'frs', make: 'Scion', model: 'FR-S', year: 2013, color: '#ff642c',
    engine: '2.0 L flat-four', drive: 'RWD',
    feel: 'Light steering and a playful rear end. Easy to slide and catch.',
    length: 4.24, width: 1.78, height: 1.29, wheelbase: 2.57, track: 1.53, tireRadius: 0.314,
    mass: 1251, power: 200, topSpeed: 136 / mph, turnRadius: 5.39,
    launch: 4.95, pull: 0.1, aero: 0.55, brake: 10.5, regen: 0,
    steering: 7.7, understeer: 0.0063, grip: 10.5, rotation: 1.18, roll: 1.08,
  },
  {
    id: 's2000', make: 'Honda', model: 'S2000', year: 2007, color: '#ffba13',
    engine: '2.2 L inline-four', drive: 'RWD',
    feel: 'Quick turn-in and a stronger kick as the revs climb.',
    length: 4.12, width: 1.75, height: 1.27, wheelbase: 2.4, track: 1.5, tireRadius: 0.318,
    mass: 1295, power: 237, topSpeed: 149 / mph, turnRadius: 5.4,
    launch: 5.64, pull: 0.17, aero: 0.62, brake: 11.5, regen: 0,
    steering: 7.1, understeer: 0.0059, grip: 12.2, rotation: 1.04, roll: 0.92,
  },
  {
    id: '135i', make: 'BMW', model: '135i Convertible', year: 2011, color: '#f3ede1',
    engine: '3.0 L turbo six', drive: 'RWD',
    feel: 'Strong pull off the line. Give the heavier nose time to settle.',
    length: 4.37, width: 1.75, height: 1.41, wheelbase: 2.66, track: 1.51, tireRadius: 0.321,
    mass: 1650, power: 300, topSpeed: 150 / mph, turnRadius: 5.35,
    launch: 6.22, pull: -0.08, aero: 0.68, brake: 10.4, regen: 0,
    steering: 5.65, understeer: 0.0071, grip: 11.3, rotation: 0.96, roll: 1.35,
  },
  {
    id: 'e46', make: 'BMW', model: 'E46 M3', year: 2005, color: '#468cff',
    engine: '3.2 L inline-six', drive: 'RWD',
    feel: 'Balanced through bends. Feed in throttle to bring the tail around.',
    length: 4.49, width: 1.78, height: 1.37, wheelbase: 2.73, track: 1.52, tireRadius: 0.331,
    mass: 1549, power: 333, topSpeed: 155 / mph, turnRadius: 5.5,
    launch: 6.02, pull: 0.1, aero: 0.66, brake: 11.85, regen: 0,
    steering: 6.75, understeer: 0.0055, grip: 12.8, rotation: 1.09, roll: 1,
  },
  {
    id: 'e90', make: 'BMW', model: 'E90 M3', year: 2009, color: '#d32842',
    engine: '4.0 L V8', drive: 'RWD',
    feel: 'Stable at speed with strong brakes and a hard top-end rush.',
    length: 4.58, width: 1.82, height: 1.45, wheelbase: 2.76, track: 1.54, tireRadius: 0.337,
    mass: 1690, power: 414, topSpeed: 155 / mph, turnRadius: 5.85,
    launch: 6.38, pull: 0.15, aero: 0.69, brake: 12.1, regen: 0,
    steering: 6.1, understeer: 0.0052, grip: 13.55, rotation: 1.12, roll: 1.05,
  },
  {
    id: 'r1s', make: 'Rivian', model: 'R1S Quad Motor', year: 2026, color: '#467d68',
    engine: 'Four electric motors', drive: 'AWD',
    feel: 'Instant launch and strong lift-off braking. Plan for wide turns.',
    length: 5.1, width: 2.08, height: 1.94, wheelbase: 3.08, track: 1.72, tireRadius: 0.417,
    mass: 3150, power: 1025, topSpeed: 131 / mph, turnRadius: 6.55,
    launch: 11.35, pull: -0.1, aero: 0.93, brake: 10, regen: 2.05,
    steering: 5.3, understeer: 0.0066, grip: 14.2, rotation: 0.54, roll: 1.55,
  },
  {
    id: 'z3m', make: 'BMW', model: 'Z3 M Coupe', year: 2002, color: '#9662dc',
    engine: '3.2 L inline-six', drive: 'RWD',
    feel: 'Short wheelbase and a lively tail. Catch slides early.',
    length: 4.03, width: 1.74, height: 1.28, wheelbase: 2.46, track: 1.48, tireRadius: 0.318,
    mass: 1420, power: 315, topSpeed: 155 / mph, turnRadius: 5.2,
    launch: 6.23, pull: 0.1, aero: 0.68, brake: 11.15, regen: 0,
    steering: 8.15, understeer: 0.00545, grip: 10.9, rotation: 1.36, roll: 1.12,
  },
  {
    id: 'prius', make: 'Toyota', model: 'Prius', year: 2012, color: '#92cbd8',
    engine: '1.8 L hybrid', drive: 'FWD',
    feel: 'Gentle acceleration and a tight U-turn. Runs wide under power.',
    length: 4.48, width: 1.75, height: 1.49, wheelbase: 2.7, track: 1.52, tireRadius: 0.317,
    mass: 1380, power: 134, topSpeed: 112 / mph, turnRadius: 5.21,
    launch: 3.56, pull: -0.14, aero: 0.56, brake: 8.65, regen: 0.47,
    steering: 4.8, understeer: 0.0087, grip: 10.25, rotation: 0.47, roll: 1.65,
  },
  {
    id: 'etron', make: 'Audi', model: 'e-tron', year: 2019, color: '#acb7cb',
    engine: 'Dual electric motors', drive: 'AWD',
    feel: 'Smooth electric punch and planted, deliberate changes of direction.',
    length: 4.9, width: 1.94, height: 1.63, wheelbase: 2.93, track: 1.65, tireRadius: 0.379,
    mass: 2610, power: 402, topSpeed: 124 / mph, turnRadius: 6.1,
    launch: 6.08, pull: -0.05, aero: 0.74, brake: 9.6, regen: 1.1,
    steering: 4.65, understeer: 0.0076, grip: 13.85, rotation: 0.43, roll: 1.4,
  },
  {
    id: 'miata', make: 'Mazda', model: 'MX-5 Miata', year: 2019, color: '#fb375d',
    engine: '2.0 L inline-four', drive: 'RWD',
    feel: 'The lightest car here. Turns on a dime with a little body roll.',
    length: 3.92, width: 1.74, height: 1.23, wheelbase: 2.31, track: 1.5, tireRadius: 0.3,
    mass: 1061, power: 181, topSpeed: 135 / mph, turnRadius: 4.7,
    launch: 5.13, pull: 0.06, aero: 0.58, brake: 10.95, regen: 0,
    steering: 8.8, understeer: 0.00615, grip: 11.65, rotation: 0.97, roll: 1.48,
  },
  {
    id: 'tundra', make: 'Toyota', model: 'Tundra', year: 2020, color: '#c99b64',
    engine: '5.7 L V8 CrewMax', drive: '4WD',
    feel: 'Long wheelbase, wide turns and plenty of lean. Brake early.',
    length: 5.81, width: 2.03, height: 1.94, wheelbase: 3.7, track: 1.73, tireRadius: 0.406,
    mass: 2558, power: 381, topSpeed: 107 / mph, turnRadius: 6.71,
    launch: 4.94, pull: -0.11, aero: 1.28, brake: 8.05, regen: 0,
    steering: 3.7, understeer: 0.0093, grip: 8.75, rotation: 0.72, roll: 2.55,
  },
  {
    id: 'z06', make: 'Chevrolet', model: 'Corvette Z06', year: 2006, color: '#f4bd09',
    engine: '7.0 L LS7 V8', drive: 'RWD',
    feel: 'A low stance, strong brakes and enough torque to spin the rear tires.',
    length: 4.46, width: 1.928, height: 1.245, wheelbase: 2.685, track: 1.613, tireRadius: 0.32485,
    mass: 1420, power: 505, topSpeed: 198 / mph, turnRadius: 5.94,
    launch: 7.49, pull: 0.058, aero: 0.63, brake: 12.86, regen: 0,
    steering: 7.6, understeer: 0.0048, grip: 14.5, rotation: 1.26, roll: 0.81,
  },
  {
    id: 'evo9', make: 'Mitsubishi', model: 'Lancer Evolution IX', year: 2006, color: '#2254c6',
    engine: '2.0 L turbo four', drive: 'AWD',
    feel: 'Short gearing and strong traction on exit. Let the turbo build through the bend.',
    length: 4.534, width: 1.77, height: 1.45, wheelbase: 2.625, track: 1.515, tireRadius: 0.32165,
    mass: 1485, power: 286, topSpeed: 155 / mph, turnRadius: 5.9,
    launch: 6.7, pull: 0.15, aero: 0.735, brake: 11.78, regen: 0,
    steering: 8.21, understeer: 0.0057, grip: 14.15, rotation: 0.86, roll: 0.98,
  },
  {
    id: 'crown', make: 'Ford', model: 'Crown Victoria LX', year: 2011, color: '#bac5ce',
    engine: '4.6 L V8', drive: 'RWD',
    feel: 'A long, soft cruiser. Allow for body roll and brake well before the corner.',
    length: 5.385, width: 1.963, height: 1.443, wheelbase: 2.913, track: 1.61, tireRadius: 0.3509,
    mass: 1873, power: 239, topSpeed: 110 / mph, turnRadius: 6.14,
    launch: 4.17, pull: -0.082, aero: 0.76, brake: 9.06, regen: 0,
    steering: 4.37, understeer: 0.0086, grip: 9.24, rotation: 1.06, roll: 1.94,
  },
  {
    id: 'z3m99', make: 'BMW', model: 'Z3 M Coupe', year: 1999, color: '#2864b5',
    engine: '3.2 L S52 inline-six', drive: 'RWD',
    feel: 'Short gearing and a lively rear axle. Softer power delivery than the 2002.',
    length: 4.025, width: 1.74, height: 1.28, wheelbase: 2.459, track: 1.457, tireRadius: 0.317,
    mass: 1420, power: 240, topSpeed: 137 / mph, turnRadius: 5.2,
    launch: 5.37, pull: 0.055, aero: 0.68, brake: 10.97, regen: 0,
    steering: 7.98, understeer: 0.00555, grip: 10.9, rotation: 1.24, roll: 1.15,
  },
  {
    id: 'sti04', localOnly: true, make: 'Subaru', model: 'Impreza WRX STi', year: 2004, color: '#155cce',
    engine: '2.5 L turbo flat-four', drive: 'AWD',
    feel: 'Short gearing and strong midrange. Ease off before turn-in, then use all four tires on exit.',
    length: 4.415, width: 1.74, height: 1.43, wheelbase: 2.54, track: 1.4875, tireRadius: 0.31715,
    mass: 1480, power: 300, topSpeed: 145 / mph, turnRadius: 5.4,
    launch: 5.93, pull: 0.115, aero: 0.729, brake: 11.35, regen: 0,
    steering: 7.78, understeer: 0.00612, grip: 13.97, rotation: 0.91, roll: 1.04,
  },
  {
    id: 'gt310', localOnly: true, make: 'Porsche', model: '911 GT3 (997.2)', year: 2010, color: '#f3f2ec',
    engine: '3.8 L flat-six', drive: 'RWD',
    feel: 'Quick turn-in and strong traction. Brake straight and feed in power as the wheel unwinds.',
    length: 4.481, width: 1.808, height: 1.28, wheelbase: 2.355, track: 1.5105, tireRadius: 0.32355,
    mass: 1395, power: 435, topSpeed: 194 / mph, turnRadius: 5.45,
    launch: 6.65, pull: 0.084, aero: 0.619, brake: 13.22, regen: 0,
    steering: 8.05, understeer: 0.00491, grip: 14.86, rotation: 1.144, roll: 0.78,
  },
  {
    id: 'nsx91', localOnly: true, make: 'Acura', model: 'NSX', year: 1991, color: '#ed2121',
    engine: '3.0 L VTEC V6', drive: 'RWD',
    feel: 'Low, mid-engined coupe. Turn in smoothly and let the V6 rev on exit.',
    length: 4.405, width: 1.81, height: 1.17, wheelbase: 2.53, track: 1.52, tireRadius: 0.30435,
    mass: 1365, power: 270, topSpeed: 168 / mph, turnRadius: 5.8,
    launch: 5.32, pull: 0.106, aero: 0.57, brake: 10.65, regen: 0,
    steering: 6.98, understeer: 0.0054, grip: 12.65, rotation: 1.15, roll: 0.84,
  },
]

const vehicleIndexById = new Map<string, number>(vehicles.map((v, i) => [v.id, i]))

// Register or update a vehicle spec in-place in O(1) so 100-200+ car fleets share one live array.
export function registerVehicleSpec(spec: Vehicle): void {
  const idx = vehicleIndexById.get(spec.id)
  if (idx !== undefined) {
    vehicles[idx] = spec
  } else {
    vehicleIndexById.set(spec.id, vehicles.length)
    vehicles.push(spec)
  }
}

// New cars require explicit ranking approval before local times can be posted.
export const localOnly = (id: string) => vehicles.some(v => v.id === id && v.localOnly)

export const defaultVehicle = vehicles.find((v) => v.id === 's2000')!
