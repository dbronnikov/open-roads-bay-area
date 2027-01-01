// Wave 5 Batch Redo-B Catalog — upgrades 5 original legacy procedural cars (`tundra`,
// `etron`, `135i`, `z3m`, `z3m99`) in-place to 1:1 GLBs + bespoke interactive 3D cockpits.
// Loads alphabetically AFTER `heroWave1..4c.ts` and preserves 100% bit-exact legacy
// Vehicle physics specs, CHASSIS_TUNES, drivetrains, audio voices, featured order & paints.
// Ownership: `@wave2-builder` ONLY.
import { registerCars, type GaugeStyle, type RegisterCarInput } from '../registry.ts'
import { vehicles, type Vehicle } from '../../vehicles.ts'
import { seat } from '../../cockpit/fit.ts'

const extUrl = (id: string) => `./models/cars/${id}/exterior.glb`
const cpUrl = (id: string) => `./models/cars/${id}/cockpit.glb`

const legacyVehicle = (id: string): Vehicle => {
  const hit = vehicles.find((v) => v.id === id)
  if (!hit) throw new Error(`Missing legacy vehicle ${id}`)
  return hit
}

const glbPair = (
  id: string,
  caliperColor?: string,
  opts?: { hoodEye?: [number, number, number]; hoodClipZ?: number; maxHoodY?: number },
) => ({
  exteriorUrl: extUrl(id),
  forwardAxis: '-z' as const,
  autoNormalize: false,
  caliperColor,
  hoodEye: opts?.hoodEye,
  hoodClipZ: opts?.hoodClipZ,
  maxHoodY: opts?.maxHoodY,
})

const cp = (
  id: string,
  s: ReturnType<typeof seat>,
  gaugeStyle: GaugeStyle,
  accentColor: string,
  redline: number,
  maxSpeedMph: number,
  opts?: { hasShiftLights?: boolean; hoodClipZ?: number; maxHoodY?: number },
) => ({
  glbUrl: cpUrl(id),
  seat: s,
  hoodClipZ: opts?.hoodClipZ,
  maxHoodY: opts?.maxHoodY,
  steeringWheelNode: 'steering_wheel',
  steeringAxis: 'z' as const,
  gaugeNode: 'gauge_cluster',
  centerScreenNode: 'center_screen',
  mirrorLeftNode: 'mirror_left',
  gaugeStyle,
  accentColor,
  redline,
  maxSpeedMph,
  hasShiftLights: opts?.hasShiftLights ?? false,
})

export const HERO_WAVE_5_REDO_B: readonly RegisterCarInput[] = [
  {
    id: 'tundra',
    vehicle: legacyVehicle('tundra'),
    categories: ['truck_suv', 'everyday', 'utility'],
    featured: 17,
    source: 'glb',
    glb: glbPair('tundra', '#484d54', { hoodClipZ: -1.48, maxHoodY: 1.48 }),
    cockpit: cp('tundra', seat(0.417, 1.641, -0.108, 0.564, 0.372, 0.39, 0.827, 0.36), 'suv-luxury', '#d49a52', 6000, 140, { hoodClipZ: -1.48, maxHoodY: 1.48 }),
    license: {
      spdx: 'CC-BY-4.0',
      author: 'David_Holiday',
      title: 'Toyota Tundra 2017',
      sourceUrl: 'https://sketchfab.com/3d-models/toyota-tundra-2017-1f879c34f81b467ab9afd5ecb9b1253d',
    },
  },
  {
    id: 'etron',
    vehicle: legacyVehicle('etron'),
    categories: ['ev', 'euro', 'truck_suv'],
    featured: 15,
    source: 'glb',
    glb: glbPair('etron', '#e86820', { hoodClipZ: -1.42, maxHoodY: 1.24 }),
    cockpit: cp('etron', seat(0.392, 1.376, 0.017, 0.552, 0.353, 0.375, 0.796, 0.301), 'ev-dual', '#48c8f0', 14000, 150, { hoodClipZ: -1.42, maxHoodY: 1.24 }),
    license: {
      spdx: 'CC-BY-4.0',
      author: 'lplp32',
      title: '2020 Audi E-Tron',
      sourceUrl: 'https://sketchfab.com/3d-models/2020-audi-e-tron-4602d4d118b24577881e21c63eaa5340',
    },
  },
  {
    id: '135i',
    vehicle: legacyVehicle('135i'),
    categories: ['sports', 'euro'],
    featured: 14,
    source: 'glb',
    glb: glbPair('135i', '#383d46', { hoodClipZ: -0.92, maxHoodY: 1.04 }),
    cockpit: cp('135i', seat(0.368, 1.182, 0.156, 0.54, 0.34, 0.368, 0.755, 0.256), 'analog-sport', '#ff7a28', 7000, 160, { hoodClipZ: -0.92, maxHoodY: 1.04 }),
    license: {
      spdx: 'CC0-1.0',
      author: 'Open Roads Studio Sculpt',
      title: '2011 BMW 135i Convertible (E88) Catmull-Clark Studio Sculpture',
    },
  },
  {
    id: 'z3m',
    vehicle: legacyVehicle('z3m'),
    categories: ['sports', 'euro', 'utility'],
    featured: 12,
    source: 'glb',
    glb: glbPair('z3m', '#c82026', { hoodClipZ: -0.62, maxHoodY: 0.96 }),
    cockpit: cp('z3m', seat(0.361, 1.094, 0.325, 0.522, 0.339, 0.375, 0.738, 0.266), 'analog-sport', '#ff7a28', 8000, 180, { hasShiftLights: true, hoodClipZ: -0.62, maxHoodY: 0.96 }),
    license: {
      spdx: 'CC0-1.0',
      author: 'Open Roads Studio Sculpt',
      title: '2002 BMW Z3 M Coupe (S54) Catmull-Clark Studio Sculpture',
    },
  },
  {
    id: 'z3m99',
    vehicle: legacyVehicle('z3m99'),
    categories: ['sports', 'euro', 'muscle'],
    featured: 13,
    source: 'glb',
    glb: glbPair('z3m99', '#505660', { hoodClipZ: -0.62, maxHoodY: 0.96 }),
    cockpit: cp('z3m99', seat(0.361, 1.094, 0.325, 0.522, 0.339, 0.375, 0.738, 0.266), 'analog-sport', '#ff7a28', 7000, 160, { hoodClipZ: -0.62, maxHoodY: 0.96 }),
    license: {
      spdx: 'CC0-1.0',
      author: 'Open Roads Studio Sculpt',
      title: '1999 BMW Z3 M Coupe (S52) Catmull-Clark Studio Sculpture',
    },
  },
]

export function registerCatalog(): void {
  registerCars(HERO_WAVE_5_REDO_B)
}

export default HERO_WAVE_5_REDO_B
