import * as T from 'three'
import type { Add, Batches, Plant } from '../batch.ts'
import { food } from '../commerce.ts'
import type { Flat } from '../ground.ts'
import type { Lot, Terrain } from '../map.ts'
import type { Vertex } from '../roof.ts'

/**
 * Frozen architectural archetype contract shared by Step 2a pilots and
 * Step 2b parallel California archetype & micro-clutter modules.
 */
export type ArchetypeId =
  | 'california-ranch'
  | 'strip-retail'
  | 'tilt-up-industrial'
  | 'garden-apartments'
  | 'civic-campus'
  | 'mobile-home'

/**
 * Canonical instanced kit part keys registered into Batches.parts by
 * registerMicroPropKit(). Local coordinate convention for wall-mounted parts:
 *   +X = along wall right, +Y = up, +Z = outward from wall face into yard/street.
 * Local coordinate convention for ground/roof-mounted parts:
 *   Y = 0 at resting base plane, +Y = up, +Z = primary front face.
 */
export const KIT_PARTS = {
  awningSlope: 'kitAwningSlope',
  canopyBlade: 'kitCanopyBlade',
  hvacRtu: 'kitHvacRtu',
  roofVent: 'kitRoofVent',
  acCondenser: 'kitAcCondenser',
  signBox: 'kitSignBox',
  signGlow: 'kitSignGlow',
  bladeSign: 'kitBladeSign',
  wallSconce: 'kitWallSconce',
  curbSegment: 'kitCurbSegment',
  wheelStop: 'kitWheelStop',
  bollard: 'kitBollard',
  hydrant: 'kitHydrant',
  utilityBox: 'kitUtilityBox',
  mailbox: 'kitMailbox',
  trashBin: 'kitTrashBin',
  downspout: 'kitDownspout',
  planterBox: 'kitPlanterBox',
  gableVent: 'kitGableVent',
} as const

export type KitPartKey = (typeof KIT_PARTS)[keyof typeof KIT_PARTS]

export type Point2 = [number, number]
export type BlockFn = (x: number, z: number, w: number, d: number, yaw: number) => void
export type GrowFn = (x: number, z: number, h: number, kind: Plant) => void

/**
 * Pure stateless deterministic 32-bit hash (Murmur3 finalizer).
 * Isolated from legacy cell RNG so archetype changes never shift tree/lamp streams.
 */
export function hash32(a: number, b = 0, c = 0): number {
  let h = (a | 0) ^ 0x9e3779b9
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d)
  h ^= Math.imul((b | 0) + 0x85ebca6b, 0xc2b2ae35)
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b)
  h ^= Math.imul((c | 0) + 0x27d4eb2f, 0x165667b1)
  h ^= h >>> 16
  return h >>> 0
}

export function hashUnit(a: number, b = 0, c = 0): number {
  return hash32(a, b, c) / 4294967296
}

export function hashPick<V>(items: readonly V[], a: number, b = 0, c = 0): V {
  return items[hash32(a, b, c) % items.length]
}

export function hashRange(min: number, max: number, a: number, b = 0, c = 0): number {
  return min + (max - min) * hashUnit(a, b, c)
}

const OFFICE_SUITE_RE =
  /company|hotel|office|works|industrial|factory|research|financial|laboratory|engineer|storage|^it$/

/** Shared predicate identifying non-retail office/industrial directory suites (which shopfronts.ts does not infill). */
export function isOfficeSuiteKind(kind: string): boolean {
  return OFFICE_SUITE_RE.test(kind)
}

const toneCache = new Map<string, T.Color>()
export function toneColor(hex: string): T.Color {
  let c = toneCache.get(hex)
  if (!c) {
    c = new T.Color(hex)
    toneCache.set(hex, c)
  }
  return c
}

export interface SurfaceWriter {
  tri(a: Vertex, b: Vertex, c: Vertex, color: T.Color, last?: T.Color): void
  quad(a: Vertex, b: Vertex, c: Vertex, d: Vertex, color: T.Color, top?: T.Color): void
}

/**
 * Derived physical & semantic metrics from OSM footprints, LiDAR roof meshes,
 * aerial roof colors, and business directory manifests.
 */
export interface BuildingMetrics {
  osmId: number
  seed: number
  area: number
  absArea: number
  perimeterLength: number
  centroidX: number
  centroidZ: number
  baseY: number
  footY: number
  eaveMinY: number
  eaveMaxY: number
  ridgeMaxY: number
  flatRoofRatio: number
  isFlatRoof: boolean
  stories: number
  primaryYaw: number
  hasSuites: boolean
  suiteCount: number
  isFoodVenue: boolean
  isOfficeSuite: boolean
  roadDist: number
  roadName: string
  isHome: boolean
}

export function computeBuildingMetrics(
  lot: Lot,
  points: Vertex[],
  indices: Uint16Array,
  perimeter: number,
  map: Terrain,
): BuildingMetrics {
  const plan = lot.plan ?? lot.ring
  const baseY = lot.base!
  let cx = 0
  let cz = 0
  let footY = baseY
  let area = 0
  let perimeterLength = 0
  let longestEdge = -1
  let primaryYaw = 0

  for (let i = 0; i < plan.length; i++) {
    const [x, z] = plan[i]
    const [u, v] = plan[(i + 1) % plan.length]
    cx += x
    cz += z
    const h = map.height(x, z)
    if (h < footY) footY = h
    area += (x * v - z * u) * 0.5
    const len = Math.hypot(u - x, v - z)
    perimeterLength += len
    if (len > longestEdge) {
      longestEdge = len
      primaryYaw = Math.atan2(z - v, u - x)
    }
  }
  cx /= plan.length
  cz /= plan.length
  footY -= 1.5

  let eaveMinY = Infinity
  let eaveMaxY = -Infinity
  let ridgeMaxY = -Infinity
  for (let i = 0; i < perimeter; i++) {
    const h = points[i][1] - baseY
    if (h < eaveMinY) eaveMinY = h
    if (h > eaveMaxY) eaveMaxY = h
  }
  for (let i = 0; i < points.length; i++) {
    const h = points[i][1] - baseY
    if (h > ridgeMaxY) ridgeMaxY = h
  }
  if (!Number.isFinite(eaveMinY)) eaveMinY = 3.2
  if (!Number.isFinite(eaveMaxY)) eaveMaxY = eaveMinY
  if (!Number.isFinite(ridgeMaxY)) ridgeMaxY = eaveMaxY

  let flatArea = 0
  let roofPlanArea = 0
  for (let i = 0; i < indices.length; i += 3) {
    const a = points[indices[i]]
    const p = points[indices[i + 1]]
    const q = points[indices[i + 2]]
    const nx = (p[1] - a[1]) * (q[2] - a[2]) - (p[2] - a[2]) * (q[1] - a[1])
    const ny = (p[2] - a[2]) * (q[0] - a[0]) - (p[0] - a[0]) * (q[2] - a[2])
    const nz = (p[0] - a[0]) * (q[1] - a[1]) - (p[1] - a[1]) * (q[0] - a[0])
    const horiz = Math.abs(ny)
    const xz = Math.hypot(nx, nz)
    if (horiz < 0.55 * xz) continue
    const mag = Math.hypot(xz, horiz)
    roofPlanArea += horiz * 0.5
    if (horiz > 0.985 * mag) flatArea += horiz * 0.5
  }
  const flatRoofRatio = roofPlanArea > 1e-3 ? flatArea / roofPlanArea : 0
  const isFlatRoof = flatRoofRatio > 0.72 && eaveMaxY >= 2.5

  const suites = lot.suites
  const hasSuites = Boolean(suites && suites.length > 0)
  const isHome = Boolean(lot.home) && !hasSuites
  const rawHeight = lot.survey ?? lot.height ?? (lot.levels ?? (isHome ? 1 : 2)) * 3.2
  const stories = isHome
    ? Math.max(1, Math.min(3, rawHeight >= 5.75 ? 2 : 1))
    : Math.max(1, Math.min(12, Math.round(rawHeight / 3.4)))

  let isFoodVenue = false
  let isOfficeSuite = false
  if (suites) {
    let officeCount = 0
    for (const s of suites) {
      if (food.has(s.kind)) isFoodVenue = true
      if (isOfficeSuiteKind(s.kind)) {
        officeCount++
      }
    }
    isOfficeSuite = officeCount === suites.length && suites.length > 0
  }

  const nearest = map.closest(cx, cz, 0)

  return {
    osmId: lot.osmId,
    seed: hash32(lot.osmId, 0x51a7),
    area,
    absArea: Math.abs(area),
    perimeterLength,
    centroidX: cx,
    centroidZ: cz,
    baseY,
    footY,
    eaveMinY,
    eaveMaxY,
    ridgeMaxY,
    flatRoofRatio,
    isFlatRoof,
    stories,
    primaryYaw,
    hasSuites,
    suiteCount: suites?.length ?? 0,
    isFoodVenue,
    isOfficeSuite,
    roadDist: nearest.margin,
    roadName: nearest.seg.road.name,
    isHome,
  }
}

export interface ArchetypePalette {
  wall: string
  accent: string
  trim: string
  door: string
  garage: string
  frame: string
  awning: string
  signBg: string
  signGlow: string
  coping: string
  wainscot: string
}

export interface WallEdge {
  mx: number
  mz: number
  width: number
  s: number
  c: number
  yaw: number
  score: number
  projection: number
  i: number
}

export interface WallContext {
  edge: WallEdge
  edgeIndex: number
  w: number
  half: number
  s: number
  c: number
  yaw: number
  yard: number
  isFront: boolean
  isPorch: boolean
  isStreetFacing: boolean
  hasSuiteFrontage: boolean
  replaced: boolean
  parkway: boolean
  refaced: boolean
  onDempsey: boolean
  add: Add
  loc: (u: number, t: number) => Point2
  pos: (u: number, h: number, t: number) => Vertex
  panel: (
    u: number,
    h: number,
    t: number,
    width: number,
    height: number,
    color: string,
    light?: boolean,
    shade?: number,
  ) => void
  runs: number[][]
  headroom: (u: number, span: number) => number
  pave: (u: number, width: number, col: string, garage?: boolean) => void
  rnd: () => number
}

export interface BuildingContext {
  lot: Lot
  metrics: BuildingMetrics
  palette: ArchetypePalette
  archetypeId: ArchetypeId
  points: Vertex[]
  indices: Uint16Array
  perimeter: number
  edges: WallEdge[]
  frontEdge?: WallEdge
  porchEdge?: WallEdge
  batch: Batches
  map: Terrain
  shell: SurfaceWriter
  lit: SurfaceWriter
  decor: Flat
  block: BlockFn
  frontageBlock: BlockFn
  plant: GrowFn
  hasFrontageSurvey?: (map: Terrain, x: number, z: number) => boolean
  canOwnRoofEdge: (edgeIdx: number) => boolean
  /** Shared per-building side counter to avoid duplicating side yard props across walls. */
  state: {
    hasAcUnit: boolean
    hasMailbox: boolean
    hasUtilityBox: boolean
    downspoutCount: number
    downspouts: [number, number][]
  }
}

export interface BuildingArchetype {
  readonly id: ArchetypeId
  /** Resolve calibrated material/color palette for a lot. */
  resolvePalette(lot: Lot, metrics: BuildingMetrics): ArchetypePalette
  /** Emit parapets, coping, and rooftop HVAC / vents on decoded LiDAR roof geometry. */
  decorateRoof(ctx: BuildingContext): void
  /** Emit recessed windows, doors, garage portals, pilasters, awnings, signage, and wall trim. */
  decorateWall(ctx: BuildingContext, wall: WallContext): void
  /** Optional perimeter / lot-edge clutter pass after all wall edges finish. */
  decorateLot(ctx: BuildingContext): void
}
