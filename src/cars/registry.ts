// Unified single-source CarDefinition registry merging vehicle specs, Pacejka
// chassis tunes, powertrain profiles, Web Audio voices, cockpit fits, OEM factory
// paint palettes, categories, and auto-computed Performance Class (D..X + PI).
// Pure TypeScript (no DOM or Three.js top-level imports) so Vite builds AND
// Node 24 test scripts can import it directly.
import { mph, registerVehicleSpec, vehicles, type Vehicle } from '../vehicles.ts'
import { CHASSIS_TUNES, registerChassisTune, type ChassisTune } from '../sim.ts'
import { getProfile, registerPowertrainProfile, type PowertrainProfile } from '../drivetrain.ts'
import { registerVoice, voices, type Voice } from '../powertrain.ts'
import { fitFor, registerSeat, type Seat } from '../cockpit/fit.ts'
import { defaultTireCompound, isTireCompoundId, type TireCompoundId } from '../tires.ts'

export type CarCategory =
  | 'sports'
  | 'jdm'
  | 'euro'
  | 'muscle'
  | 'supercar'
  | 'ev'
  | 'everyday'
  | 'truck_suv'
  | 'utility'

export const CAR_CATEGORIES: readonly { id: CarCategory; label: string }[] = [
  { id: 'sports', label: 'Sports & Touge' },
  { id: 'jdm', label: 'JDM' },
  { id: 'euro', label: 'Euro' },
  { id: 'muscle', label: 'Muscle & Classic' },
  { id: 'supercar', label: 'Supercars' },
  { id: 'ev', label: 'EVs' },
  { id: 'everyday', label: 'Everyday' },
  { id: 'truck_suv', label: 'Trucks & SUVs' },
  { id: 'utility', label: 'Quirky / Utility' },
] as const

export type PerfClass = 'D' | 'C' | 'B' | 'A' | 'S' | 'X'

export const PERF_CLASS_ORDER: readonly PerfClass[] = ['D', 'C', 'B', 'A', 'S', 'X'] as const

export type PaintFinish = 'solid' | 'metallic' | 'pearl' | 'matte' | 'satin'

export interface PaintSwatch {
  name: string
  hex: string
  finish?: PaintFinish
  metalness?: number
  roughness?: number
  clearcoat?: number
  flake?: number
}

export type VisualSource = 'procedural' | 'glb'

export type AutomotiveSlot =
  | 'paint'
  | 'paint_secondary'
  | 'glass'
  | 'glass_clear'
  | 'chrome'
  | 'trim'
  | 'carbon'
  | 'tire'
  | 'rim'
  | 'brake_disc'
  | 'caliper'
  | 'light_head'
  | 'light_tail'
  | 'light_amber'
  | 'light_reverse'
  | 'interior'
  | 'undercarriage'
  | 'exhaust'

export interface CarGlbConfig {
  exteriorUrl: string
  forwardAxis?: '-z' | '+z' | '+x' | '-x'
  autoNormalize?: boolean
  scaleOverride?: number
  yOffset?: number
  materialMap?: Record<string, AutomotiveSlot>
  wheelNodes?: { fl?: string; fr?: string; rl?: string; rr?: string }
  caliperNodes?: { fl?: string; fr?: string; rl?: string; rr?: string }
  useProceduralWheels?: boolean
  caliperColor?: string
  haloOffset?: { x: number; y: number; z: number }
  hoodEye?: [number, number, number]
  hoodClipZ?: number
  maxHoodY?: number
}

export type GaugeStyle =
  | 'analog-sport'
  | 'analog-classic'
  | 'digital-sport'
  | 'ev-minimal'
  | 'ev-dual'
  | 'jdm-digital'
  | 'porsche-5dial'
  | 'jdm-retro'
  | 'muscle-classic'
  | 'supercar-f1'
  | 'suv-luxury'
  | 'kei-util'
  | 'bus-commercial'
  | 'hypercar-analog'

export type SeatLayout = 'lhd' | 'rhd' | 'center'

export interface CockpitConfig {
  glbUrl?: string
  seat: Seat
  seatLayout?: SeatLayout
  hoodEye?: [number, number, number]
  hoodClipZ?: number
  maxHoodY?: number
  steeringWheelNode?: string
  steeringMaxRad?: number
  steeringAxis?: 'x' | 'y' | 'z'
  gaugeNode?: string
  centerScreenNode?: string
  mirrorLeftNode?: string
  mirrorRightNode?: string
  gaugeStyle?: GaugeStyle
  accentColor?: string
  redline?: number
  maxSpeedMph?: number
  hasShiftLights?: boolean
  materialMap?: Record<string, string>
}

export interface CarLicense {
  spdx: string
  author?: string
  sourceUrl?: string
  title?: string
}

export interface CarDefinition {
  id: string
  vehicle: Vehicle
  categories: readonly CarCategory[]
  perfClass: PerfClass
  pi: number
  paints: readonly PaintSwatch[]
  source: VisualSource
  hasCockpit: boolean
  glb?: CarGlbConfig
  cockpit?: CockpitConfig
  chassis?: ChassisTune
  powertrain?: PowertrainProfile
  voice?: Voice
  thumbUrl: string
  featured: number
  license?: CarLicense
}

export interface RegisterCarInput {
  id?: string
  vehicle: Vehicle
  categories: readonly CarCategory[]
  paints?: readonly PaintSwatch[]
  source?: VisualSource
  hasCockpit?: boolean
  perfClass?: PerfClass
  pi?: number
  glb?: CarGlbConfig
  cockpit?: CockpitConfig
  chassis?: ChassisTune
  powertrain?: PowertrainProfile
  voice?: Voice
  thumbUrl?: string
  featured?: number
  license?: CarLicense
}

export function computePerformanceRating(spec: Vehicle): { perfClass: PerfClass; pi: number } {
  const pwr = spec.power / Math.max(0.45, spec.mass / 1000) // hp / metric ton
  const topMph = spec.topSpeed * mph
  const pwrScore = Math.sqrt(Math.max(40, pwr)) * 21.5
  const speedScore = Math.max(0, topMph - 80) * 1.45
  const gripScore = Math.max(0, spec.grip - 7) * 20.5
  const launchScore = Math.max(0, spec.launch - 2.5) * 14.5
  const brakeScore = Math.max(0, spec.brake - 7) * 12.5
  const rollPenalty = Math.max(0, spec.roll - 1.1) * 32
  const raw = Math.round(pwrScore + speedScore + gripScore + launchScore + brakeScore - rollPenalty)
  const pi = Math.max(100, Math.min(999, raw))
  const perfClass: PerfClass =
    pi >= 900 ? 'X' : pi >= 800 ? 'S' : pi >= 700 ? 'A' : pi >= 600 ? 'B' : pi >= 500 ? 'C' : 'D'
  return { perfClass, pi }
}

const ratingCache = new WeakMap<Vehicle, { perfClass: PerfClass; pi: number }>()

export function getPerfClass(spec: Vehicle): { perfClass: PerfClass; pi: number } {
  const def = definitionsById.get(spec.id)
  if (def) return { perfClass: def.perfClass, pi: def.pi }
  let cached = ratingCache.get(spec)
  if (!cached) {
    cached = computePerformanceRating(spec)
    ratingCache.set(spec, cached)
  }
  return cached
}

// --- OEM Factory Paint Palettes & Categories for the 18 original cars ---

const LEGACY_META: Record<
  string,
  { categories: readonly CarCategory[]; paints: readonly PaintSwatch[]; featured: number }
> = {
  s2000: {
    featured: 1,
    categories: ['sports', 'jdm'],
    paints: [
      { name: 'Rio Yellow Pearl', hex: '#ffba13', finish: 'pearl' },
      { name: 'Grand Prix White', hex: '#f4f4ef', finish: 'solid' },
      { name: 'Laguna Blue Pearl', hex: '#1554b8', finish: 'pearl' },
      { name: 'New Formula Red', hex: '#dc1e26', finish: 'solid' },
      { name: 'Berlina Black', hex: '#15161d', finish: 'solid' },
      { name: 'Sebring Silver', hex: '#b8bfc9', finish: 'metallic' },
    ],
  },
  gt310: {
    featured: 2,
    categories: ['sports', 'euro', 'supercar'],
    paints: [
      { name: 'Carrara White', hex: '#f3f2ec', finish: 'solid' },
      { name: 'Guards Red', hex: '#db2224', finish: 'solid' },
      { name: 'Speed Yellow', hex: '#f2c214', finish: 'solid' },
      { name: 'Riviera Blue', hex: '#2b92d8', finish: 'solid' },
      { name: 'Meteor Grey', hex: '#626770', finish: 'metallic' },
      { name: 'Basalt Black', hex: '#17181f', finish: 'metallic' },
    ],
  },
  nsx91: {
    featured: 3,
    categories: ['sports', 'jdm', 'supercar'],
    paints: [
      { name: 'Formula Red', hex: '#ed2121', finish: 'solid' },
      { name: 'Grand Prix White', hex: '#f3f3ee', finish: 'solid' },
      { name: 'Berlina Black', hex: '#14151b', finish: 'solid' },
      { name: 'Sebring Silver', hex: '#b8c0cb', finish: 'metallic' },
      { name: 'Brooklands Green', hex: '#1b4538', finish: 'pearl' },
    ],
  },
  r1s: {
    featured: 4,
    categories: ['ev', 'truck_suv'],
    paints: [
      { name: 'Forest Green', hex: '#467d68', finish: 'metallic' },
      { name: 'Rivian Blue', hex: '#2880c8', finish: 'solid' },
      { name: 'Glacier White', hex: '#f0f2f4', finish: 'solid' },
      { name: 'El Cap Granite', hex: '#4f545e', finish: 'metallic' },
      { name: 'Launch Green', hex: '#687860', finish: 'metallic' },
      { name: 'Compass Yellow', hex: '#e8a81c', finish: 'solid' },
    ],
  },
  e46: {
    featured: 5,
    categories: ['sports', 'euro'],
    paints: [
      { name: 'Laguna Seca Blue', hex: '#468cff', finish: 'solid' },
      { name: 'Imola Red', hex: '#c81e2c', finish: 'solid' },
      { name: 'Silver Grey', hex: '#9ca3af', finish: 'metallic' },
      { name: 'Phoenix Yellow', hex: '#c9a628', finish: 'metallic' },
      { name: 'Carbon Black', hex: '#171b28', finish: 'metallic' },
      { name: 'Alpine White', hex: '#f2f1eb', finish: 'solid' },
    ],
  },
  evo9: {
    featured: 6,
    categories: ['sports', 'jdm'],
    paints: [
      { name: 'Electric Blue', hex: '#2254c6', finish: 'pearl' },
      { name: 'Rally Red', hex: '#d41e26', finish: 'solid' },
      { name: 'Wicked White', hex: '#f2f2ef', finish: 'solid' },
      { name: 'Graphite Gray', hex: '#545966', finish: 'pearl' },
      { name: 'Apex Silver', hex: '#b4bac4', finish: 'metallic' },
      { name: 'Tarmac Black', hex: '#17181e', finish: 'pearl' },
    ],
  },
  sti04: {
    featured: 7,
    categories: ['sports', 'jdm'],
    paints: [
      { name: 'World Rally Blue', hex: '#155cce', finish: 'pearl' },
      { name: 'Aspen White', hex: '#f3f3ef', finish: 'solid' },
      { name: 'Java Black Pearl', hex: '#17171f', finish: 'pearl' },
      { name: 'Platinum Silver', hex: '#b5bcc6', finish: 'metallic' },
    ],
  },
  z06: {
    featured: 8,
    categories: ['sports', 'muscle', 'supercar'],
    paints: [
      { name: 'Velocity Yellow', hex: '#f4bd09', finish: 'pearl' },
      { name: 'Victory Red', hex: '#d91e28', finish: 'solid' },
      { name: 'Le Mans Blue', hex: '#1e4696', finish: 'metallic' },
      { name: 'Atomic Orange', hex: '#e3581e', finish: 'metallic' },
      { name: 'Machine Silver', hex: '#adb3bd', finish: 'metallic' },
      { name: 'Black', hex: '#14151b', finish: 'solid' },
    ],
  },
  e90: {
    featured: 9,
    categories: ['sports', 'euro'],
    paints: [
      { name: 'Melbourne Red', hex: '#d32842', finish: 'metallic' },
      { name: 'Interlagos Blue', hex: '#21418c', finish: 'metallic' },
      { name: 'Space Gray', hex: '#6f7682', finish: 'metallic' },
      { name: 'Alpine White', hex: '#f4f3ee', finish: 'solid' },
      { name: 'Jerez Black', hex: '#161926', finish: 'metallic' },
      { name: 'Silverstone II', hex: '#b7c2d0', finish: 'metallic' },
    ],
  },
  miata: {
    featured: 10,
    categories: ['sports', 'jdm'],
    paints: [
      { name: 'Soul Red Crystal', hex: '#fb375d', finish: 'metallic' },
      { name: 'Ceramic Metallic', hex: '#d6d8de', finish: 'metallic' },
      { name: 'Machine Gray', hex: '#5b606b', finish: 'metallic' },
      { name: 'Snowflake White Pearl', hex: '#f0f1f3', finish: 'pearl' },
      { name: 'Jet Black Mica', hex: '#17181f', finish: 'metallic' },
    ],
  },
  frs: {
    featured: 11,
    categories: ['sports', 'jdm'],
    paints: [
      { name: 'Hot Lava', hex: '#ff642c', finish: 'metallic' },
      { name: 'Whiteout', hex: '#f2f2ee', finish: 'pearl' },
      { name: 'Ultramarine', hex: '#1e3a78', finish: 'metallic' },
      { name: 'Firestorm', hex: '#d62228', finish: 'solid' },
      { name: 'Argento', hex: '#adb4be', finish: 'metallic' },
      { name: 'Raven', hex: '#1a1c24', finish: 'metallic' },
    ],
  },
  z3m: {
    featured: 12,
    categories: ['sports', 'euro', 'utility'],
    paints: [
      { name: 'Techno Violet', hex: '#9662dc', finish: 'metallic' },
      { name: 'Laguna Seca Blue', hex: '#2f7de1', finish: 'solid' },
      { name: 'Imola Red', hex: '#c81e2a', finish: 'solid' },
      { name: 'Dakar Yellow II', hex: '#ebbf1e', finish: 'solid' },
      { name: 'Titanium Silver', hex: '#b9c0ca', finish: 'metallic' },
      { name: 'Cosmos Black', hex: '#171920', finish: 'metallic' },
    ],
  },
  z3m99: {
    featured: 13,
    categories: ['sports', 'euro', 'muscle'],
    paints: [
      { name: 'Estoril Blue', hex: '#2864b5', finish: 'metallic' },
      { name: 'Imola Red', hex: '#c81e2a', finish: 'solid' },
      { name: 'Boston Green', hex: '#1f4d3b', finish: 'metallic' },
      { name: 'Arctic Silver', hex: '#b8c0cb', finish: 'metallic' },
      { name: 'Cosmos Black', hex: '#161820', finish: 'metallic' },
    ],
  },
  '135i': {
    featured: 14,
    categories: ['sports', 'euro'],
    paints: [
      { name: 'Alpine White', hex: '#f3ede1', finish: 'solid' },
      { name: 'Le Mans Blue', hex: '#1c4896', finish: 'metallic' },
      { name: 'Space Gray', hex: '#686f7c', finish: 'metallic' },
      { name: 'Sedona Red', hex: '#8a202c', finish: 'metallic' },
      { name: 'Jet Black', hex: '#16171d', finish: 'solid' },
    ],
  },
  etron: {
    featured: 15,
    categories: ['ev', 'euro', 'truck_suv'],
    paints: [
      { name: 'Florett Silver', hex: '#acb7cb', finish: 'metallic' },
      { name: 'Glacier White', hex: '#edf0f4', finish: 'metallic' },
      { name: 'Antigua Blue', hex: '#24568a', finish: 'metallic' },
      { name: 'Mythos Black', hex: '#181a22', finish: 'metallic' },
      { name: 'Siam Beige', hex: '#9e9382', finish: 'metallic' },
    ],
  },
  prius: {
    featured: 16,
    categories: ['everyday', 'jdm'],
    paints: [
      { name: 'Sea Glass Pearl', hex: '#92cbd8', finish: 'pearl' },
      { name: 'Blizzard Pearl', hex: '#eff2f4', finish: 'pearl' },
      { name: 'Classic Silver', hex: '#a9b0b8', finish: 'metallic' },
      { name: 'Winter Gray', hex: '#535a66', finish: 'metallic' },
      { name: 'Barcelona Red', hex: '#b82430', finish: 'metallic' },
    ],
  },
  tundra: {
    featured: 17,
    categories: ['truck_suv', 'everyday', 'utility'],
    paints: [
      { name: 'Quicksand', hex: '#c99b64', finish: 'solid' },
      { name: 'Cement', hex: '#868d94', finish: 'solid' },
      { name: 'Super White', hex: '#f0f2f2', finish: 'solid' },
      { name: 'Cavalry Blue', hex: '#4a6e8c', finish: 'solid' },
      { name: 'Army Green', hex: '#485742', finish: 'solid' },
      { name: 'Midnight Black', hex: '#17191f', finish: 'metallic' },
    ],
  },
  crown: {
    featured: 18,
    categories: ['everyday', 'muscle', 'utility'],
    paints: [
      { name: 'Silver Birch', hex: '#bac5ce', finish: 'metallic' },
      { name: 'Performance White', hex: '#eff0ec', finish: 'solid' },
      { name: 'Dark Toreador Red', hex: '#781f2a', finish: 'metallic' },
      { name: 'Norsea Blue', hex: '#2c4868', finish: 'metallic' },
      { name: 'Black', hex: '#15171d', finish: 'solid' },
    ],
  },
}

const definitions: CarDefinition[] = []
const definitionsById = new Map<string, CarDefinition>()
const definitionsIndexById = new Map<string, number>()
let nextFeatured = 100

function defaultPaints(spec: Vehicle): PaintSwatch[] {
  return [
    { name: 'Factory Finish', hex: spec.color, finish: 'metallic' },
    { name: 'Pearl White', hex: '#f2f3f5', finish: 'pearl' },
    { name: 'Obsidian Black', hex: '#16171d', finish: 'metallic' },
    { name: 'Liquid Silver', hex: '#b4bcc8', finish: 'metallic' },
  ]
}

// Seed all 18 built-in legacy cars immediately so registry lookups never miss.
for (const v of vehicles) {
  const meta = LEGACY_META[v.id]
  const rating = computePerformanceRating(v)
  const def: CarDefinition = {
    id: v.id,
    vehicle: v,
    categories: meta?.categories ?? ['everyday'],
    perfClass: rating.perfClass,
    pi: rating.pi,
    paints: meta?.paints ?? defaultPaints(v),
    source: 'procedural',
    hasCockpit: !!fitFor(v),
    chassis: CHASSIS_TUNES[v.id],
    powertrain: getProfile(v),
    voice: voices[v.id],
    thumbUrl: `/data/car-thumbs/${v.id}.webp`,
    featured: meta?.featured ?? nextFeatured++,
  }
  definitionsIndexById.set(def.id, definitions.length)
  definitions.push(def)
  definitionsById.set(def.id, def)
}

/**
 * Register a new car OR upgrade an existing car ID in-place (e.g. upgrading a
 * procedural car to a high-fidelity GLB exterior + bespoke GLB cockpit).
 * Automatically registers its vehicle spec, chassis tune, powertrain, voice,
 * and cockpit seat fit so no other core files need editing.
 */
export function registerCar(input: RegisterCarInput): CarDefinition {
  const id = input.id ?? input.vehicle.id
  const vehicle: Vehicle = input.vehicle.id === id ? input.vehicle : { ...input.vehicle, id }
  registerVehicleSpec(vehicle)

  if (input.chassis) registerChassisTune(id, input.chassis)
  if (input.powertrain) registerPowertrainProfile(id, input.powertrain)
  if (input.voice) registerVoice(id, input.voice)
  if (input.cockpit?.seat) registerSeat(id, input.cockpit.seat)

  const existing = definitionsById.get(id)
  const rating = computePerformanceRating(vehicle)
  const source: VisualSource = input.source ?? (input.glb ? 'glb' : existing?.source ?? 'procedural')
  const paints = input.paints?.length ? input.paints : existing?.paints ?? defaultPaints(vehicle)
  const hasCockpit = input.hasCockpit ?? (!!input.cockpit || !!fitFor(vehicle))

  const def: CarDefinition = {
    id,
    vehicle,
    categories: input.categories.length ? input.categories : existing?.categories ?? ['everyday'],
    perfClass: input.perfClass ?? rating.perfClass,
    pi: input.pi ?? rating.pi,
    paints,
    source,
    hasCockpit,
    glb: input.glb ?? existing?.glb,
    cockpit: input.cockpit ?? existing?.cockpit,
    chassis: input.chassis ?? existing?.chassis ?? CHASSIS_TUNES[id],
    powertrain: input.powertrain ?? existing?.powertrain ?? getProfile(vehicle),
    voice: input.voice ?? existing?.voice ?? voices[id],
    thumbUrl: input.thumbUrl ?? existing?.thumbUrl ?? `/data/car-thumbs/${id}.webp`,
    featured: input.featured ?? existing?.featured ?? nextFeatured++,
    license: input.license ?? existing?.license,
  }

  const existingIdx = definitionsIndexById.get(id)
  if (existingIdx !== undefined) {
    definitions[existingIdx] = def
  } else {
    definitionsIndexById.set(id, definitions.length)
    definitions.push(def)
  }
  definitionsById.set(id, def)
  return def
}

export function registerCars(inputs: readonly RegisterCarInput[]): CarDefinition[] {
  return inputs.map(registerCar)
}

export function getCarDefinition(id: string): CarDefinition | undefined {
  return definitionsById.get(id)
}

export function getAllCarDefinitions(): readonly CarDefinition[] {
  return definitions
}

export function getVehicles(): readonly Vehicle[] {
  return vehicles
}

export function getAllMakes(): { make: string; count: number }[] {
  const counts = new Map<string, number>()
  for (const def of definitions) {
    counts.set(def.vehicle.make, (counts.get(def.vehicle.make) ?? 0) + 1)
  }
  return [...counts.entries()]
    .map(([make, count]) => ({ make, count }))
    .sort((a, b) => a.make.localeCompare(b.make))
}

export function getCarsByCategory(category: CarCategory): CarDefinition[] {
  return definitions.filter((d) => d.categories.includes(category))
}

export function getCarsByMake(make: string): CarDefinition[] {
  const target = make.toLowerCase()
  return definitions.filter((d) => d.vehicle.make.toLowerCase() === target)
}

export function getCarPaints(id: string): readonly PaintSwatch[] {
  const def = definitionsById.get(id)
  if (def) return def.paints
  const v = vehicles.find((item) => item.id === id)
  return v ? defaultPaints(v) : []
}

// --- Persistent Per-Car OEM Paint Selection (shared between Garage & Driving) ---

const PAINT_STORAGE_KEY = 'open-roads.paint'
const paintListeners = new Set<(carId: string, hex: string) => void>()
const memoryPaints = new Map<string, string>()

function readPaintStore(): Record<string, string> {
  if (typeof localStorage === 'undefined') return {}
  try {
    const raw = localStorage.getItem(PAINT_STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {}
  } catch {
    return {}
  }
}

export function getSavedPaint(carId: string): string | undefined {
  const mem = memoryPaints.get(carId)
  if (mem) return mem
  const saved = readPaintStore()[carId]
  if (typeof saved === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(saved)) {
    memoryPaints.set(carId, saved)
    return saved
  }
  return undefined
}

export function setSavedPaint(carId: string, hex: string): void {
  if (!hex) return
  memoryPaints.set(carId, hex)
  if (typeof localStorage !== 'undefined') {
    try {
      const store = readPaintStore()
      store[carId] = hex
      localStorage.setItem(PAINT_STORAGE_KEY, JSON.stringify(store))
    } catch {
      // Private browsing may disallow localStorage.
    }
  }
  for (const listener of paintListeners) {
    try {
      listener(carId, hex)
    } catch (err) {
      console.error('Paint change listener failed', err)
    }
  }
}

export function resolveCarPaint(spec: Vehicle): string {
  return getSavedPaint(spec.id) ?? spec.color
}

export function resolveCarPaintSwatch(spec: Vehicle, hex?: string): PaintSwatch {
  const target = (hex ?? resolveCarPaint(spec)).toLowerCase()
  const swatches = getCarPaints(spec.id)
  const exact = swatches.find((s) => s.hex.toLowerCase() === target)
  if (exact) return exact
  return { name: 'Custom Finish', hex: hex ?? resolveCarPaint(spec), finish: 'metallic' }
}

export function onPaintChange(listener: (carId: string, hex: string) => void): () => void {
  paintListeners.add(listener)
  return () => {
    paintListeners.delete(listener)
  }
}

// --- Persistent Per-Car Tire Compound Selection (Sim mode) ---

const TIRE_STORAGE_KEY = 'open-roads.tires'
const memoryTires = new Map<string, TireCompoundId>()

function readTireStore(): Record<string, string> {
  if (typeof localStorage === 'undefined') return {}
  try {
    const raw = localStorage.getItem(TIRE_STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {}
  } catch {
    return {}
  }
}

export function getOemTire(spec: Vehicle): TireCompoundId {
  const def = definitionsById.get(spec.id)
  return def?.chassis?.oemTire ?? defaultTireCompound(spec, def?.categories)
}

export function getSavedTire(carId: string): TireCompoundId | undefined {
  const mem = memoryTires.get(carId)
  if (mem) return mem
  const saved = readTireStore()[carId]
  if (isTireCompoundId(saved)) {
    memoryTires.set(carId, saved)
    return saved
  }
  return undefined
}

export function setSavedTire(carId: string, compound: TireCompoundId | null): void {
  if (compound === null) {
    memoryTires.delete(carId)
  } else {
    memoryTires.set(carId, compound)
  }
  if (typeof localStorage !== 'undefined') {
    try {
      const store = readTireStore()
      if (compound === null) delete store[carId]
      else store[carId] = compound
      localStorage.setItem(TIRE_STORAGE_KEY, JSON.stringify(store))
    } catch {
      // Private browsing may disallow localStorage.
    }
  }
}

export function resolveCarTire(spec: Vehicle): {
  compound: TireCompoundId
  oem: TireCompoundId
  isOem: boolean
} {
  const oem = getOemTire(spec)
  const saved = getSavedTire(spec.id)
  const compound = saved ?? oem
  return { compound, oem, isOem: compound === oem }
}

// Auto-discover any modular car catalog packs dropped in src/cars/catalog/*.ts
// during Vite browser builds while remaining a safe no-op under Node 24 tests.
// Invoke exported registerCatalog() / default array synchronously after registry
// initialization so catalog cars are available on tick 0 (e.g. /?car=model3p and
// localStorage reload persistence). Use try/catch instead of `'glob' in import.meta`
// because Vite macro-expands `import.meta.glob(...)` at build time while leaving
// `'glob' in import.meta` false at runtime in Chrome.
try {
  const packs = import.meta.glob<{
    registerCatalog?: () => void
    default?: readonly RegisterCarInput[]
  }>('./catalog/*.ts', { eager: true })
  for (const key of Object.keys(packs).sort()) {
    const mod = packs[key]
    if (typeof mod.registerCatalog === 'function') {
      mod.registerCatalog()
    } else if (Array.isArray(mod.default)) {
      registerCars(mod.default)
    }
  }
} catch {
  // Node 24 native TS execution has no import.meta.glob; safe no-op.
}
