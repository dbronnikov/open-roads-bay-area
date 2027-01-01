// Wave 5 Redo-C Bay Area Heroes Overhaul (`@wave3-builder` owned)
// Loads alphabetically AFTER heroWave1..4c.ts and cleanly upgrades the 4 early
// CAD-Forge Bay Area heroes in-place while preserving 100% bit-exact legacy
// Vehicle specs, CHASSIS_TUNES, drivetrains, and Web Audio voices:
//   - waymo_ipace: REAL 1:1 CC-BY-4.0 Jaguar I-PACE (David_Holiday / Objaverse 1.0)
//                  + sculpted flush 5th-Gen Waymo Roof LiDAR Dome & perimeter pods
//   - r1s:         Next-gen Catmull-Clark subdivided multi-panel Rivian R1S Quad-Motor
//   - r1t:         Next-gen Catmull-Clark subdivided multi-panel Rivian R1T Quad-Motor
//   - lucid_air:   Next-gen Catmull-Clark subdivided 0.197 Cd Lucid Air Sapphire
import {
  getCarDefinition,
  registerCars,
  type CarLicense,
  type GaugeStyle,
  type RegisterCarInput,
} from '../registry.ts'
import { seat } from '../../cockpit/fit.ts'

const extUrl = (id: string) => `./models/cars/${id}/exterior.glb`
const cpUrl = (id: string) => `./models/cars/${id}/cockpit.glb`

const glbPair = (
  id: string,
  caliperColor?: string,
  opts?: { hoodClipZ?: number; maxHoodY?: number },
) => ({
  exteriorUrl: extUrl(id),
  forwardAxis: '-z' as const,
  autoNormalize: false,
  caliperColor,
  ...opts,
})

const cp = (
  id: string,
  s: ReturnType<typeof seat>,
  gaugeStyle: GaugeStyle,
  accentColor: string,
  redline: number,
  maxSpeedMph: number,
  opts?: { hoodClipZ?: number; maxHoodY?: number },
) => ({
  glbUrl: cpUrl(id),
  seat: s,
  steeringWheelNode: 'steering_wheel',
  steeringAxis: 'z' as const,
  gaugeNode: 'gauge_cluster',
  centerScreenNode: 'center_screen',
  mirrorLeftNode: 'mirror_left',
  gaugeStyle,
  accentColor,
  redline,
  maxSpeedMph,
  hasShiftLights: false,
  ...opts,
})

interface RedoPatch {
  id: string
  caliperColor: string
  seat: ReturnType<typeof seat>
  gaugeStyle: GaugeStyle
  accentColor: string
  redline: number
  maxSpeedMph: number
  hoodClipZ?: number
  maxHoodY?: number
  license: CarLicense
}

const REDO_C_PATCHES: readonly RedoPatch[] = [
  {
    id: 'waymo_ipace',
    caliperColor: '#303642',
    seat: seat(0.38, 1.24, 0.22, 0.42, 0.22, 0.36, 0.63, 0.25),
    gaugeStyle: 'ev-dual',
    accentColor: '#34d499',
    redline: 14000,
    maxSpeedMph: 140,
    hoodClipZ: -0.95,
    maxHoodY: 1.18,
    license: {
      spdx: 'CC-BY-4.0',
      author: 'David_Holiday',
      title: 'Jaguar I-pace Concept (+ Open Roads 5th-Gen Waymo Sensor Rig)',
      sourceUrl: 'https://sketchfab.com/3d-models/jaguar-i-pace-concept-3ea106994ec9442eb4b72906026fa215',
    },
  },
  {
    id: 'r1s',
    caliperColor: '#e8b818',
    seat: seat(0.415, 1.56, -0.04, 0.57, 0.36, 0.373, 0.82, 0.31),
    gaugeStyle: 'ev-dual',
    accentColor: '#66d6b0',
    redline: 18000,
    maxSpeedMph: 140,
    license: {
      spdx: 'CC0-1.0',
      author: 'Open Roads Studio Sculpt',
      title: 'Rivian R1S Quad-Motor (Catmull-Clark Subdivided Studio Build)',
    },
  },
  {
    id: 'r1t',
    caliperColor: '#e8b818',
    seat: seat(0.415, 1.56, -0.08, 0.57, 0.36, 0.373, 0.82, 0.31),
    gaugeStyle: 'ev-dual',
    accentColor: '#78d4f0',
    redline: 16000,
    maxSpeedMph: 140,
    license: {
      spdx: 'CC0-1.0',
      author: 'Open Roads Studio Sculpt',
      title: 'Rivian R1T Quad-Motor (Catmull-Clark Subdivided Studio Build)',
    },
  },
  {
    id: 'lucid_air',
    caliperColor: '#2568c9',
    seat: seat(0.385, 1.16, 0.06, 0.53, 0.32, 0.36, 0.76, 0.25),
    gaugeStyle: 'ev-dual',
    accentColor: '#68c4ff',
    redline: 20000,
    maxSpeedMph: 220,
    license: {
      spdx: 'CC0-1.0',
      author: 'Open Roads Studio Sculpt',
      title: 'Lucid Air Sapphire (Catmull-Clark Subdivided Studio Build)',
    },
  },
]

function buildRedoEntries(): RegisterCarInput[] {
  const out: RegisterCarInput[] = []
  for (const patch of REDO_C_PATCHES) {
    const existing = getCarDefinition(patch.id)
    if (!existing) continue
    const clipOpts =
      patch.hoodClipZ !== undefined || patch.maxHoodY !== undefined
        ? { hoodClipZ: patch.hoodClipZ, maxHoodY: patch.maxHoodY }
        : undefined
    out.push({
      id: patch.id,
      vehicle: existing.vehicle,
      categories: existing.categories,
      featured: existing.featured,
      paints: existing.paints,
      source: 'glb',
      glb: glbPair(patch.id, patch.caliperColor, clipOpts),
      cockpit: cp(
        patch.id,
        patch.seat,
        patch.gaugeStyle,
        patch.accentColor,
        patch.redline,
        patch.maxSpeedMph,
        clipOpts,
      ),
      license: patch.license,
    })
  }
  return out
}

export const HERO_WAVE_5_REDO_C_IDS = REDO_C_PATCHES.map((p) => p.id)

export function registerCatalog(): void {
  registerCars(buildRedoEntries())
}

export default HERO_WAVE_5_REDO_C_IDS
