// Wave 5 Batch Redo-A Catalog — Upgrades 5 Original-18 Legacy Procedural Cars In-Place to
// 1:1 GLB Exteriors + Bespoke Interactive 3D Cockpits:
//   - s2000 (2007 Honda S2000 AP2 — flagship starter car Catmull-Clark subdivided open-top sculpture)
//   - gt310 (2010 Porsche 911 GT3 997.2 — CC-BY-4.0 Antonis_zks via Objaverse 1.0)
//   - z06   (2006 Chevrolet Corvette C6 Z06 — CC-BY-4.0 David_Holiday via Objaverse 1.0)
//   - e90   (2009 BMW E90 M3 Sedan — CC-BY-4.0 rifdanzz via Objaverse 1.0)
//   - frs   (2013 Scion FR-S — CC-BY-4.0 RoninVR via Objaverse 1.0)
//
// CRITICAL: Loads alphabetically AFTER heroWave1..4c.ts and preserves 100% bit-exact legacy
// Vehicle specs, localOnly flags, CHASSIS_TUNES, powertrain profiles, audio voices, and
// OEM factory paint palettes so handling tests and existing race records stay bit-exact!
// Pure TypeScript (zero DOM/Three.js top-level imports; Vite + Node 24 safe).
import { registerCars, type CockpitConfig, type GaugeStyle, type RegisterCarInput } from '../registry.ts'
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
  hoodEye?: [number, number, number],
  hoodClipZ?: number,
  maxHoodY?: number,
) => ({
  exteriorUrl: extUrl(id),
  forwardAxis: '-z' as const,
  autoNormalize: false,
  caliperColor,
  hoodEye,
  hoodClipZ,
  maxHoodY,
})

const cp = (
  id: string,
  s: ReturnType<typeof seat>,
  gaugeStyle: GaugeStyle,
  accentColor: string,
  redline: number,
  maxSpeedMph: number,
  hasShiftLights = false,
  hoodClipZ?: number,
  maxHoodY?: number,
): CockpitConfig => ({
  glbUrl: cpUrl(id),
  seat: s,
  hoodClipZ,
  maxHoodY,
  steeringWheelNode: 'steering_wheel',
  steeringAxis: 'z' as const,
  gaugeNode: 'gauge_cluster',
  centerScreenNode: 'center_screen',
  mirrorLeftNode: 'mirror_left',
  mirrorRightNode: 'mirror_right',
  gaugeStyle,
  accentColor,
  redline,
  maxSpeedMph,
  hasShiftLights,
})

export const HERO_WAVE_5_REDO_A: readonly RegisterCarInput[] = [
  {
    id: 's2000',
    vehicle: legacyVehicle('s2000'),
    categories: ['sports', 'jdm'],
    featured: 1,
    source: 'glb',
    glb: glbPair('s2000', '#d01e26'),
    cockpit: cp('s2000', seat(0.355, 1.071, 0.325, 0.519, 0.331, 0.36, 0.718, 0.226), 'jdm-digital', '#ff7018', 8200, 160, true),
    license: {
      spdx: 'CC0-1.0',
      author: 'Open Roads Studio (Catmull-Clark Subdiv Forge)',
      title: '2007 Honda S2000 (AP2 Roadster)',
    },
  },
  {
    id: 'gt310',
    vehicle: legacyVehicle('gt310'),
    categories: ['sports', 'euro', 'supercar'],
    featured: 2,
    source: 'glb',
    glb: glbPair('gt310', '#e6b810'),
    cockpit: cp('gt310', seat(0.354, 1.067, 0.238, 0.514, 0.328, 0.36, 0.737, 0.228), 'porsche-5dial', '#f2c214', 8500, 210, true),
    license: {
      spdx: 'CC-BY-4.0',
      author: 'Antonis_zks',
      title: 'Porsche 911 GT3 RS 4_0 997',
      sourceUrl: 'https://sketchfab.com/3d-models/porsche-911-gt3-rs-4-0-997-95226a73526b46e680b091f1caf6191f',
    },
  },
  {
    id: 'z06',
    vehicle: legacyVehicle('z06'),
    categories: ['sports', 'muscle', 'supercar'],
    featured: 8,
    source: 'glb',
    glb: glbPair('z06', '#d81e24'),
    cockpit: cp('z06', seat(0.369, 1.04, 0.237, 0.511, 0.332, 0.365, 0.741, 0.213), 'analog-sport', '#f4bd09', 7000, 200, true),
    license: {
      spdx: 'CC-BY-4.0',
      author: 'David_Holiday',
      title: 'Corvette C6',
      sourceUrl: 'https://sketchfab.com/3d-models/corvette-c6-eea6bce4104f4ce7997317d03b973da2',
    },
  },
  {
    id: 'e90',
    vehicle: legacyVehicle('e90'),
    categories: ['sports', 'euro'],
    featured: 9,
    source: 'glb',
    glb: glbPair('e90', '#cc2028'),
    cockpit: cp('e90', seat(0.372, 1.203, 0.102, 0.548, 0.345, 0.367, 0.76, 0.248), 'analog-sport', '#ff7828', 8400, 180, true),
    license: {
      spdx: 'CC-BY-4.0',
      author: 'rifdanzz',
      title: 'BMW 320i E90 Low Polly',
      sourceUrl: 'https://sketchfab.com/3d-models/bmw-320i-e90-low-polly-28f0bc2f0083417a8e521150529034d6',
    },
  },
  {
    id: 'frs',
    vehicle: legacyVehicle('frs'),
    categories: ['sports', 'jdm'],
    featured: 11,
    source: 'glb',
    glb: glbPair('frs', '#d82026'),
    cockpit: cp('frs', seat(0.354, 1.101, 0.21, 0.511, 0.327, 0.36, 0.733, 0.25), 'analog-sport', '#ff5a24', 7400, 160, false),
    license: {
      spdx: 'CC-BY-4.0',
      author: 'RoninVR',
      title: 'Scion FR-S 2015',
      sourceUrl: 'https://sketchfab.com/3d-models/scion-fr-s-2015-3a68c66a5e3a451cb78f90fef59becc7',
    },
  },
]

let registered = false
export function registerCatalog() {
  if (registered) return
  registered = true
  registerCars(HERO_WAVE_5_REDO_A)
}

export default HERO_WAVE_5_REDO_A

// Safe against Vite's hoisted eager `import.meta.glob('./catalog/*.ts')` circular init
try {
  registerCatalog()
} catch {
  registered = false
  queueMicrotask(registerCatalog)
}
