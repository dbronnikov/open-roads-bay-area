// US-market inspirations. Dimensions in metres, mass in kg, power in hp.
// The dynamics are game tunes, including the simulated speed limit in mph.
export interface Vehicle {
  id: 'frs' | 's2000' | '135i' | 'e46' | 'e90' | 'r1s' | 'z3m' | 'prius' | 'etron' | 'miata' | 'tundra'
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
export const vehicles: readonly Vehicle[] = [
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
]

export const defaultVehicle = vehicles.find((v) => v.id === 's2000')!
