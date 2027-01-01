import type * as T from 'three'
import {
  hashPick,
  hashRange,
  hashUnit,
  isOfficeSuiteKind,
  toneColor,
  type ArchetypePalette,
  type BuildingArchetype,
  type BuildingContext,
  type BuildingMetrics,
  type SurfaceWriter,
  type WallContext,
} from '../contract.ts'
import {
  emitParapet,
  emitPilaster,
  emitRecessedWindow,
  emitServiceDoor,
  emitWainscot,
  emitWallBox,
  roofEdgeMatchesWall,
  sampleRoofPads,
} from '../grammar.ts'
import {
  placeAcCondenser,
  placeBollard,
  placeCanopyBlade,
  placeDownspout,
  placeHvacRtu,
  placePlanter,
  placeRoofVent,
  placeSignCabinet,
  placeTrashBin,
  placeUtilityBox,
  placeWallSconce,
} from '../microProps.ts'
import type { Lot } from '../../map.ts'
import type { Vertex } from '../../roof.ts'

// Calibrated Silicon Valley tilt-up concrete & R&D office-flex palettes (ACESFilmic-balanced)
const TILT_UP_PALETTES: readonly ArchetypePalette[] = [
  {
    // Warm precast limestone concrete + anodized bronze-charcoal frames
    wall: '#c8bfb3',
    accent: '#82776e',
    trim: '#e4ddd2',
    door: '#3b424c',
    garage: '#8f8983',
    frame: '#333138',
    awning: '#465462',
    signBg: '#30323a',
    signGlow: '#ffe5bd',
    coping: '#67625f',
    wainscot: '#968d83',
  },
  {
    // Cool slate precast concrete + charcoal anodized aluminum frames
    wall: '#b8bcc2',
    accent: '#6f7986',
    trim: '#dcdfe4',
    door: '#373e4a',
    garage: '#818790',
    frame: '#2d333f',
    awning: '#3f4f61',
    signBg: '#2b313d',
    signGlow: '#d7efff',
    coping: '#5e6570',
    wainscot: '#868b94',
  },
  {
    // Dusty Milpitas putty precast + dark espresso-bronze trim
    wall: '#bfb6ac',
    accent: '#7f726a',
    trim: '#dfd7cc',
    door: '#423c3a',
    garage: '#89827c',
    frame: '#353032',
    awning: '#515a60',
    signBg: '#333034',
    signGlow: '#ffdfb0',
    coping: '#68605b',
    wainscot: '#8e847c',
  },
  {
    // Neutral architectural concrete + muted Silicon Valley slate-teal reveal
    wall: '#c6c3bc',
    accent: '#5d7379',
    trim: '#e4e1da',
    door: '#34464e',
    garage: '#868b8e',
    frame: '#2e3840',
    awning: '#3a555e',
    signBg: '#2a363e',
    signGlow: '#cceef5',
    coping: '#5d686e',
    wainscot: '#8d8c88',
  },
  {
    // Warm travertine precast + muted clay-rust reveal band
    wall: '#ccc0b2',
    accent: '#91675a',
    trim: '#e8dfd3',
    door: '#413b3c',
    garage: '#928880',
    frame: '#363236',
    awning: '#694e46',
    signBg: '#353033',
    signGlow: '#ffdda6',
    coping: '#6f625c',
    wainscot: '#9b8e82',
  },
  {
    // Pearl silver industrial concrete + graphite steel accents
    wall: '#c1c2c5',
    accent: '#767a84',
    trim: '#e1e2e6',
    door: '#3c414b',
    garage: '#8a8e96',
    frame: '#313640',
    awning: '#464d59',
    signBg: '#2e333d',
    signGlow: '#e6f0ff',
    coping: '#656973',
    wainscot: '#8e9097',
  },
  {
    // Warm pewter concrete + dusty foothill sage-slate reveal
    wall: '#c2c0b7',
    accent: '#6d7870',
    trim: '#e2e0d7',
    door: '#37423e',
    garage: '#878983',
    frame: '#313736',
    awning: '#46544e',
    signBg: '#2e3534',
    signGlow: '#f6e7c4',
    coping: '#636964',
    wainscot: '#8d8c85',
  },
]

const WARM_GLASS = ['#ffcf96', '#ffe0ad', '#f0be88', '#d9ebff', '#ffd69e']
const COOL_GLASS = ['#3f536e', '#34475e', '#46576d', '#3a4f59']
const SIGN_GLOW_SWATCHES = ['#dcefff', '#ffe3b5', '#c8e8f5', '#f5d9a8', '#d5efe6']
const RTU_COLORS = ['#a6adb6', '#98a0aa', '#b4b8bd', '#8f969e']

const MAX_CANOPY_MODULE_W = 5.2

const shadedCache = new Map<string, T.Color>()
function shadeTone(hex: string, factor: number): T.Color {
  const key = `${hex}@${Math.round(factor * 100)}`
  let c = shadedCache.get(key)
  if (!c) {
    c = toneColor(hex).clone().multiplyScalar(factor)
    shadedCache.set(key, c)
  }
  return c
}

interface LobbyPlanterAnchor {
  x: number
  z: number
  yaw: number
  w: number
  h: number
  d: number
}

interface LoadingCornerAnchor {
  x: number
  z: number
}

interface IndustrialLotHints {
  planters: LobbyPlanterAnchor[]
  trashBin?: { x: number; z: number; yaw: number }
  loadingCorners: LoadingCornerAnchor[]
  placedBollards: [number, number][]
  secondaryEntries: number
  dockEdgeIndices?: Set<number>
  totalDocks: number
  serviceDoors: number
  rearSconces: number
}

const lotHintsMap = new WeakMap<BuildingContext, IndustrialLotHints>()

function getLotHints(ctx: BuildingContext): IndustrialLotHints {
  let hints = lotHintsMap.get(ctx)
  if (!hints) {
    hints = {
      planters: [],
      loadingCorners: [],
      placedBollards: [],
      secondaryEntries: 0,
      totalDocks: 0,
      serviceDoors: 0,
      rearSconces: 0,
    }
    lotHintsMap.set(ctx, hints)
  }
  return hints
}

interface CornerClearance {
  leftConcave: boolean
  rightConcave: boolean
  leftMiter: number
  rightMiter: number
}

/**
 * Inspects both endpoints of `wall.edge` in the building's footprint polygon to
 * identify concave (reflex / inside) corners and compute exact exterior miter
 * factors (`1 / tan(extAngle / 2)`) so wainscot, horizontal bands, and corner
 * pilasters never produce cross-wall coplanar Z-fighting at inside corners.
 */
function edgeCornerClearance(ctx: BuildingContext, wall: WallContext): CornerClearance {
  const ring = ctx.lot.plan ?? ctx.lot.ring
  const n = ring.length
  const edgeIdx = wall.edge.i
  if (n < 3 || edgeIdx < 0 || edgeIdx >= n) {
    return { leftConcave: false, rightConcave: false, leftMiter: 1, rightMiter: 1 }
  }

  const a = ring[edgeIdx]
  const b = ring[(edgeIdx + 1) % n]
  const abx = b[0] - a[0]
  const abz = b[1] - a[1]
  const abLen = Math.hypot(abx, abz)
  if (abLen < 0.05) {
    return { leftConcave: false, rightConcave: false, leftMiter: 1, rightMiter: 1 }
  }

  // Find non-degenerate previous vertex before `a` and next vertex after `b`
  let prevIdx = (edgeIdx - 1 + n) % n
  for (let step = 0; step < n - 1; step++) {
    if (Math.hypot(ring[prevIdx][0] - a[0], ring[prevIdx][1] - a[1]) >= 0.05) break
    prevIdx = (prevIdx - 1 + n) % n
  }
  let nextIdx = (edgeIdx + 2) % n
  for (let step = 0; step < n - 1; step++) {
    if (Math.hypot(ring[nextIdx][0] - b[0], ring[nextIdx][1] - b[1]) >= 0.05) break
    nextIdx = (nextIdx + 1) % n
  }

  const prevV = ring[prevIdx]
  const nextV = ring[nextIdx]

  const evalCorner = (
    cornerX: number,
    cornerZ: number,
    otherOnWallX: number,
    otherOnWallZ: number,
    adjX: number,
    adjZ: number,
  ): { concave: boolean; miter: number } => {
    const wdx = otherOnWallX - cornerX
    const wdz = otherOnWallZ - cornerZ
    const wl = Math.hypot(wdx, wdz)
    const adx = adjX - cornerX
    const adz = adjZ - cornerZ
    const al = Math.hypot(adx, adz)
    if (wl < 0.05 || al < 0.05) return { concave: false, miter: 1 }
    const ux = wdx / wl
    const uz = wdz / wl
    const vx = adx / al
    const vz = adz / al
    // Corner is concave when the wall's outward normal (wall.s, wall.c) points toward the adjacent edge
    const outDot = wall.s * vx + wall.c * vz
    if (outDot <= 0.05) return { concave: false, miter: 1 }
    const cosTheta = Math.max(-0.98, Math.min(0.98, ux * vx + uz * vz))
    const tanHalf = Math.sqrt((1 - cosTheta) / (1 + cosTheta))
    const miter = Math.min(3.5, 1 / Math.max(0.28, tanHalf))
    return { concave: true, miter }
  }

  const startInfo = evalCorner(a[0], a[1], b[0], b[1], prevV[0], prevV[1])
  const endInfo = evalCorner(b[0], b[1], a[0], a[1], nextV[0], nextV[1])

  // Map polygon start/end vertices to wall-local -half (left) and +half (right) via exact wall frame projection
  const uStart = (a[0] - wall.edge.mx) * wall.c - (a[1] - wall.edge.mz) * wall.s
  if (uStart > 0) {
    return {
      leftConcave: endInfo.concave,
      rightConcave: startInfo.concave,
      leftMiter: endInfo.miter,
      rightMiter: startInfo.miter,
    }
  }
  return {
    leftConcave: startInfo.concave,
    rightConcave: endInfo.concave,
    leftMiter: startInfo.miter,
    rightMiter: endInfo.miter,
  }
}

/**
 * Deterministically selects the primary rear/service edge(s) best suited for
 * loading docks on an industrial slab (longest non-street-facing rear edges)
 * so docks cluster realistically on a loading wing rather than wrapping all walls.
 */
function selectLoadingDockEdges(ctx: BuildingContext, isRdFlex: boolean): Set<number> {
  const { edges, map, metrics, lot } = ctx
  const chosen = new Set<number>()
  if (lot.type === 'hotel' || lot.type === 'storage_tank' || metrics.absArea < 420) return chosen

  const candidates: { idx: number; score: number }[] = []
  for (let i = 0; i < edges.length; i++) {
    const e = edges[i]
    if (e.width < 11.5 || e.score >= 0.35) continue
    const yard = map.closest(e.mx, e.mz, 0).margin
    if (yard < 2.0) continue
    if (e.score > 0.42 && yard < 31) continue
    if (isRdFlex && (e.score >= -0.12 || e.width < 14)) continue
    // Never assign loading docks to an edge with retail suite frontage
    const half = e.width * 0.5
    const hasRetailSuite = Boolean(
      lot.suites?.some((m) => {
        if (!m.front || isOfficeSuiteKind(m.kind)) return false
        const [fx, fz, fyaw] = m.front
        return (
          Math.sin(fyaw) * e.s + Math.cos(fyaw) * e.c >= 0.62 &&
          Math.abs((fx - e.mx) * e.s + (fz - e.mz) * e.c) < 2.6 &&
          Math.abs((fx - e.mx) * e.c - (fz - e.mz) * e.s) < half + 2.0
        )
      }),
    )
    if (hasRetailSuite) continue
    // Prefer long rear-facing walls (lower road-facing score + wider loading frontage)
    const rank = e.width * (1.15 - Math.max(-1, e.score) * 0.45)
    candidates.push({ idx: i, score: rank })
  }
  candidates.sort((a, b) => b.score - a.score)
  const maxWalls = !isRdFlex && metrics.absArea >= 2200 ? 2 : 1
  for (let k = 0; k < Math.min(maxWalls, candidates.length); k++) {
    chosen.add(candidates[k].idx)
  }
  return chosen
}

function pointInRing(px: number, pz: number, ring: readonly [number, number][]): boolean {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0]
    const zi = ring[i][1]
    const xj = ring[j][0]
    const zj = ring[j][1]
    if ((zi > pz) !== (zj > pz) && px < ((xj - xi) * (pz - zi)) / (zj - zi) + xi) {
      inside = !inside
    }
  }
  return inside
}

function isSafeGroundProp(
  ctx: BuildingContext,
  px: number,
  pz: number,
  minRoadMargin = 1.4,
  pad = 0.25,
): boolean {
  const { map, lot, hasFrontageSurvey } = ctx
  if (map.closest(px, pz, 0).margin < minRoadMargin + pad) return false
  const diag = pad * 0.72
  const probes: readonly [number, number][] = [
    [px, pz],
    [px + pad, pz],
    [px - pad, pz],
    [px, pz + pad],
    [px, pz - pad],
    [px + diag, pz + diag],
    [px + diag, pz - diag],
    [px - diag, pz + diag],
    [px - diag, pz - diag],
  ]
  for (const [qx, qz] of probes) {
    if (map.parking?.contains(qx, qz)) return false
    if (map.driveways.contains(qx, qz)) return false
    if (map.rail?.occupied(qx, qz, 1.5)) return false
    if (hasFrontageSurvey?.(map, qx, qz)) return false
  }
  // Ensure props never clip into concave L/U-shaped courtyard wings of the building footprint
  const ring = lot.plan ?? lot.ring
  if (ring.length >= 3) {
    const r = Math.min(0.32, Math.max(0.18, pad))
    if (
      pointInRing(px, pz, ring) ||
      pointInRing(px + r, pz, ring) ||
      pointInRing(px - r, pz, ring) ||
      pointInRing(px, pz + r, ring) ||
      pointInRing(px, pz - r, ring)
    ) {
      return false
    }
  }
  return true
}

/**
 * Subtracts cutout intervals from [start, end], returning clean surviving
 * segments at least `minSpan` wide so wainscot and reveal bands never slice
 * through loading docks, service doors, lobby portals, or pilaster plinths.
 */
function subtractIntervals(
  start: number,
  end: number,
  cuts: readonly [number, number][],
  minSpan = 0.8,
): [number, number][] {
  if (end - start < minSpan) return []
  const sorted = cuts
    .map(([a, b]): [number, number] => [Math.max(start, a), Math.min(end, b)])
    .filter(([a, b]) => b > a)
    .sort((x, y) => x[0] - y[0])
  const spans: [number, number][] = []
  let cursor = start
  for (const [a, b] of sorted) {
    if (a - cursor >= minSpan) spans.push([cursor, a])
    if (b > cursor) cursor = b
  }
  if (end - cursor >= minSpan) spans.push([cursor, end])
  return spans
}

/**
 * Emits a stepped geometric tilt-up pediment crown centered over the matched
 * entry roof segment, seated cleanly on top of emitParapet's coping plane
 * with non-coplanar horizontal insets and its own metallic coping cap.
 */
function emitEntryPedimentCrown(
  shell: SurfaceWriter,
  a: Vertex,
  p: Vertex,
  len: number,
  centerT: number,
  crownW: number,
  baseOffsetY: number,
  stepH: number,
  thickness: number,
  wallHex: string,
  copingHex: string,
) {
  const halfSpanT = (crownW * 0.5) / len
  const minMarginT = Math.min(0.22, 1.35 / len)
  if (halfSpanT + minMarginT >= 0.48) return
  const clampedCenter = Math.max(halfSpanT + minMarginT, Math.min(1 - halfSpanT - minMarginT, centerT))
  const t0 = clampedCenter - halfSpanT
  const t1 = clampedCenter + halfSpanT

  const dx = p[0] - a[0]
  const dz = p[2] - a[2]
  const ox = dz / len
  const oz = -dx / len
  const ix = -ox
  const iz = -oz

  const qa: Vertex = [a[0] + dx * t0, a[1] + (p[1] - a[1]) * t0, a[2] + dz * t0]
  const qp: Vertex = [a[0] + dx * t1, a[1] + (p[1] - a[1]) * t1, a[2] + dz * t1]

  const yBotA = qa[1] + baseOffsetY
  const yBotP = qp[1] + baseOffsetY
  const yTopA = yBotA + stepH
  const yTopP = yBotP + stepH

  const wallCol = toneColor(wallHex)
  const wallShade = shadeTone(wallHex, 0.86)
  const innerCol = shadeTone(wallHex, 0.74)
  const copingCol = toneColor(copingHex)
  const copingTop = shadeTone(copingHex, 1.05)
  const copingSoffit = shadeTone(copingHex, 0.56)

  // Body inset cleanly from parapet outer (0) and inner (thickness) planes -> zero coplanar overlap
  const outOff = 0.025
  const inOff = thickness - 0.025
  const oa0: Vertex = [qa[0] + ox * outOff, yBotA, qa[2] + oz * outOff]
  const op0: Vertex = [qp[0] + ox * outOff, yBotP, qp[2] + oz * outOff]
  const oa1: Vertex = [qa[0] + ox * outOff, yTopA, qa[2] + oz * outOff]
  const op1: Vertex = [qp[0] + ox * outOff, yTopP, qp[2] + oz * outOff]
  const ia0: Vertex = [qa[0] + ix * inOff, yBotA, qa[2] + iz * inOff]
  const ip0: Vertex = [qp[0] + ix * inOff, yBotP, qp[2] + iz * inOff]
  const ia1: Vertex = [qa[0] + ix * inOff, yTopA, qa[2] + iz * inOff]
  const ip1: Vertex = [qp[0] + ix * inOff, yTopP, qp[2] + iz * inOff]

  // Outer, inner, and two closed vertical step end-caps (bottom & top skipped cleanly)
  shell.quad(op0, oa0, oa1, op1, wallShade, wallCol)
  shell.quad(ia0, ip0, ip1, ia1, innerCol, wallShade)
  shell.quad(oa0, ia0, ia1, oa1, wallShade, wallCol)
  shell.quad(ip0, op0, op1, ip1, wallShade, wallCol)

  // Metallic coping cap sitting directly on yTop (distinct outer/inner/end planes, zero overlap)
  const capH = 0.07
  const capOut = 0.075
  const capIn = thickness + 0.01
  const capExt = 0.03 / len
  const ca: Vertex = [a[0] + dx * (t0 - capExt), a[1] + (p[1] - a[1]) * (t0 - capExt), a[2] + dz * (t0 - capExt)]
  const cp: Vertex = [a[0] + dx * (t1 + capExt), a[1] + (p[1] - a[1]) * (t1 + capExt), a[2] + dz * (t1 + capExt)]
  const cy0A = ca[1] + baseOffsetY + stepH
  const cy0P = cp[1] + baseOffsetY + stepH
  const cy1A = cy0A + capH
  const cy1P = cy0P + capH

  const coa0: Vertex = [ca[0] + ox * capOut, cy0A, ca[2] + oz * capOut]
  const cop0: Vertex = [cp[0] + ox * capOut, cy0P, cp[2] + oz * capOut]
  const coa1: Vertex = [ca[0] + ox * capOut, cy1A, ca[2] + oz * capOut]
  const cop1: Vertex = [cp[0] + ox * capOut, cy1P, cp[2] + oz * capOut]
  const cia0: Vertex = [ca[0] + ix * capIn, cy0A, ca[2] + iz * capIn]
  const cip0: Vertex = [cp[0] + ix * capIn, cy0P, cp[2] + iz * capIn]
  const cia1: Vertex = [ca[0] + ix * capIn, cy1A, ca[2] + iz * capIn]
  const cip1: Vertex = [cp[0] + ix * capIn, cy1P, cp[2] + iz * capIn]

  shell.quad(cop0, coa0, coa1, cop1, copingCol, copingCol)
  shell.quad(cia0, cip0, cip1, cia1, copingCol, copingCol)
  shell.quad(cop1, coa1, cia1, cip1, copingTop, copingTop)
  shell.quad(coa0, cop0, cip0, cia0, copingSoffit, copingSoffit)
  shell.quad(coa0, cia0, cia1, coa1, copingCol, copingCol)
  shell.quad(cip0, cop0, cop1, cip1, copingCol, copingCol)
}

interface LoadingDockOptions {
  u: number
  dw: number
  yBottom: number
  yTop: number
  frameColor: string
  doorColor: string
  detailed: boolean
  hasVisionLites: boolean
}

/**
 * Emits a recessed industrial roll-up loading dock portal directly into the
 * merged cell shell + lit meshes: deep shadow jambs, dark steel dock header &
 * weather seals, ribbed corrugated roll-up door leaf, heavy-duty rubber dock
 * bumpers, and optional upper vision strip — with zero coplanar Z-fighting.
 */
function emitLoadingDockDoor(
  shell: SurfaceWriter,
  lit: SurfaceWriter,
  wall: WallContext,
  opts: LoadingDockOptions,
) {
  if (wall.replaced || wall.parkway || wall.refaced) return
  const { pos } = wall
  const { u, dw, yBottom, yTop, frameColor, doorColor, detailed, hasVisionLites } = opts
  const l = u - dw * 0.5
  const r = u + dw * 0.5
  const jambDepth = 0.22
  const doorT = 0.05

  // 1. Deeply shadowed inner concrete/steel dock reveal jambs (non-overlapping with outer seals)
  const revealCol = shadeTone(frameColor, 0.52)
  const soffitCol = shadeTone(frameColor, 0.36)
  shell.quad(pos(l, yBottom, jambDepth), pos(l, yBottom, doorT), pos(l, yTop, doorT), pos(l, yTop, jambDepth), revealCol, soffitCol)
  shell.quad(pos(r, yBottom, doorT), pos(r, yBottom, jambDepth), pos(r, yTop, jambDepth), pos(r, yTop, doorT), revealCol, soffitCol)

  // 2. Dark steel outer dock weather-seal jambs + overhanging industrial dock header hood
  emitWallBox(shell, pos, l - 0.16, l, yBottom, yTop, 0.015, jambDepth, frameColor, {
    skipBack: true,
    skipRight: true,
    skipBottom: true,
    skipTop: true,
    frontShade: 0.78,
  })
  emitWallBox(shell, pos, r, r + 0.16, yBottom, yTop, 0.015, jambDepth, frameColor, {
    skipBack: true,
    skipLeft: true,
    skipBottom: true,
    skipTop: true,
    frontShade: 0.78,
  })
  emitWallBox(shell, pos, l - 0.2, r + 0.2, yTop, yTop + 0.24, 0.015, jambDepth + 0.08, frameColor, {
    skipBack: true,
    frontShade: 0.74,
    bottomShade: 0.36,
  })

  // 3. Recessed corrugated sectional roll-up steel door leaf
  const dCol = toneColor(doorColor)
  const dLow = shadeTone(doorColor, 0.72)
  shell.quad(pos(l, yBottom, doorT), pos(r, yBottom, doorT), pos(r, yTop, doorT), pos(l, yTop, doorT), dLow, dCol)

  // Horizontal roll-up slat / section grooves
  const ribStep = detailed ? 0.56 : 0.78
  const ribCol = shadeTone(frameColor, 0.7)
  for (let s = 1; s <= 5; s++) {
    const ry = yTop - s * ribStep
    if (ry <= yBottom + 0.28) break
    if (detailed) {
      emitWallBox(shell, pos, l + 0.02, r - 0.02, ry - 0.016, ry + 0.016, doorT, doorT + 0.022, frameColor, {
        skipBack: true,
        frontShade: 0.72,
      })
    } else {
      shell.quad(
        pos(l + 0.02, ry - 0.018, doorT + 0.01),
        pos(r - 0.02, ry - 0.018, doorT + 0.01),
        pos(r - 0.02, ry + 0.018, doorT + 0.01),
        pos(l + 0.02, ry + 0.018, doorT + 0.01),
        ribCol,
        ribCol,
      )
    }
  }

  // Heavy rubber bottom dock weather-strip apron
  if (yTop - yBottom > 0.7) {
    emitWallBox(shell, pos, l + 0.01, r - 0.01, yBottom, yBottom + 0.13, doorT, doorT + 0.026, '#262930', {
      skipBack: true,
      skipBottom: true,
    })
  }

  if (!detailed) return

  // 4. Heavy-duty black rubber dock bumpers seated strictly inside outer jamb widths
  const bumperBot = Math.max(yBottom + 0.24, 0.34)
  const bumperTop = Math.min(yTop - 0.4, bumperBot + 0.58)
  if (bumperTop > bumperBot + 0.25) {
    emitWallBox(shell, pos, l - 0.14, l - 0.02, bumperBot, bumperTop, jambDepth, jambDepth + 0.1, '#23262c', {
      skipBack: true,
    })
    emitWallBox(shell, pos, r + 0.02, r + 0.14, bumperBot, bumperTop, jambDepth, jambDepth + 0.1, '#23262c', {
      skipBack: true,
    })
  }

  // 5. Optional crisp industrial upper vision-strip glazing lites (strictly above first rib)
  if (hasVisionLites && dw >= 2.4 && yTop - yBottom >= 2.4) {
    const liteCount = dw >= 3.0 ? 3 : 2
    const span = dw - 0.6
    const liteW = Math.min(0.62, span / liteCount - 0.18)
    if (liteW >= 0.32) {
      const paneCol = toneColor('#44546d')
      const paneLow = shadeTone('#44546d', 0.58)
      const ly0 = yTop - 0.44
      const ly1 = yTop - 0.2
      for (let k = 0; k < liteCount; k++) {
        const lu = u + ((k + 0.5) / liteCount - 0.5) * span
        emitWallBox(shell, pos, lu - liteW * 0.5 - 0.02, lu + liteW * 0.5 + 0.02, ly0 - 0.02, ly1 + 0.02, doorT, doorT + 0.024, frameColor, {
          skipBack: true,
          frontShade: 0.64,
        })
        lit.quad(
          pos(lu - liteW * 0.5, ly0, doorT + 0.028),
          pos(lu + liteW * 0.5, ly0, doorT + 0.028),
          pos(lu + liteW * 0.5, ly1, doorT + 0.028),
          pos(lu - liteW * 0.5, ly1, doorT + 0.028),
          paneLow,
          paneCol,
        )
      }
    }
  }
}

export const tiltUpIndustrialArchetype: BuildingArchetype = {
  id: 'tilt-up-industrial',

  resolvePalette(lot: Lot, metrics: BuildingMetrics): ArchetypePalette {
    const centerKey = lot.suites?.[0]?.center
    let key = metrics.seed
    if (centerKey) {
      let h = 2166136261
      for (let i = 0; i < centerKey.length; i++) {
        h = Math.imul(h ^ centerKey.charCodeAt(i), 16777619)
      }
      key = h >>> 0
    }
    return hashPick(TILT_UP_PALETTES, key, 29)
  },

  decorateRoof(ctx: BuildingContext): void {
    const { lot, metrics, points, indices, perimeter, frontEdge, batch, shell, palette, canOwnRoofEdge } = ctx
    const isTank = lot.type === 'storage_tank'

    // Match houses.ts parapet crown gate exactly (metrics.isFlatRoof || metrics.flatRoofRatio > 0.55)
    if (metrics.isFlatRoof || metrics.flatRoofRatio > 0.55) {
      const areaBoost = metrics.absArea > 1400 ? 0.14 : 0
      const parapetH = isTank ? 0.45 : hashRange(0.95, 1.3, metrics.seed, 201) + areaBoost
      const thickness = isTank ? 0.24 : 0.36

      // Verify frontEdge geometrically against decoded flat roof edges via roofEdgeMatchesWall
      let hasMatchedFront = false
      let pedimentSeg: { a: Vertex; p: Vertex; len: number; centerT: number } | undefined
      if (!isTank && frontEdge && frontEdge.width >= 8) {
        for (let i = 0; i < perimeter; i++) {
          if (!canOwnRoofEdge(i)) continue
          const a = points[i]
          const p = points[(i + 1) % perimeter]
          const dx = p[0] - a[0]
          const dz = p[2] - a[2]
          const len = Math.hypot(dx, dz)
          if (len < 0.35 || Math.abs(p[1] - a[1]) > 0.18) continue
          if (!roofEdgeMatchesWall(a, p, frontEdge)) continue
          hasMatchedFront = true
          if (len >= 10 && (!pedimentSeg || len > pedimentSeg.len)) {
            const centerT = ((frontEdge.mx - a[0]) * dx + (frontEdge.mz - a[2]) * dz) / (len * len)
            pedimentSeg = { a, p, len, centerT }
          }
        }
      }

      const pedimentBoost = hasMatchedFront ? hashRange(0.36, 0.54, metrics.seed, 207) : 0

      emitParapet(shell, points, perimeter, canOwnRoofEdge, {
        height: parapetH,
        thickness,
        wallColor: palette.wall,
        corniceColor: palette.trim,
        copingColor: palette.coping,
        frontEdge: hasMatchedFront ? frontEdge : undefined,
        pedimentBoost,
      })

      // Geometric stepped entry-front pediment crown above the primary front parapet
      if (pedimentSeg && metrics.absArea >= 240) {
        const crownW = Math.min(8.6, Math.max(4.2, pedimentSeg.len * 0.34))
        const stepH = hashRange(0.42, 0.6, metrics.seed, 213)
        emitEntryPedimentCrown(
          shell,
          pedimentSeg.a,
          pedimentSeg.p,
          pedimentSeg.len,
          pedimentSeg.centerT,
          crownW,
          parapetH + pedimentBoost + 0.075,
          stepH,
          thickness,
          palette.wall,
          palette.coping,
        )
      }

      // Industrial rooftop HVAC RTU clusters & roof exhaust vents scaled smoothly to roof area
      if (!isTank && metrics.absArea > 110) {
        const maxRtu = Math.max(1, Math.min(10, Math.round(Math.sqrt(metrics.absArea) / 8.5)))
        const rtuPads = sampleRoofPads(points, indices, perimeter, {
          flatOnly: true,
          minInsetM: 2.3,
          minSpacingM: metrics.absArea > 2000 ? 7.2 : 6.0,
          maxCount: maxRtu,
          seed: metrics.seed ^ 0x62b,
        })
        const bigSlab = metrics.absArea > 1200
        for (let i = 0; i < rtuPads.length; i++) {
          const pad = rtuPads[i]
          const w = hashRange(bigSlab ? 2.35 : 1.95, bigSlab ? 3.45 : 2.75, metrics.seed, 230 + i)
          const h = hashRange(bigSlab ? 1.22 : 1.05, bigSlab ? 1.68 : 1.42, metrics.seed, 250 + i)
          const d = hashRange(bigSlab ? 1.7 : 1.45, bigSlab ? 2.4 : 1.98, metrics.seed, 270 + i)
          const col = hashPick(RTU_COLORS, metrics.seed, 290 + i)
          placeHvacRtu(batch, pad.x, pad.y - 0.03, pad.z, metrics.primaryYaw, w, h, d, col)
        }

        const maxVents = Math.max(1, Math.min(5, Math.floor(Math.sqrt(metrics.absArea) / 13) + 1))
        const ventPads = sampleRoofPads(points, indices, perimeter, {
          flatOnly: true,
          minInsetM: 1.5,
          minSpacingM: 3.4,
          maxCount: Math.min(18, rtuPads.length + maxVents * 2),
          seed: metrics.seed ^ 0x7b3,
        })
        let placedVents = 0
        for (let i = 0; i < ventPads.length && placedVents < maxVents; i++) {
          const v = ventPads[i]
          if (rtuPads.some((r) => (r.x - v.x) ** 2 + (r.z - v.z) ** 2 < 4.4)) continue
          const rad = hashRange(0.5, 0.7, metrics.seed, 310 + i)
          const vh = hashRange(0.54, 0.74, metrics.seed, 330 + i)
          placeRoofVent(batch, v.x, v.y - 0.03, v.z, metrics.primaryYaw, rad, vh, '#858b94')
          placedVents++
        }
      }
    } else if (!isTank && metrics.absArea > 60) {
      // Rare sloped-roof industrial shed: discreet exhaust roof vents
      const pads = sampleRoofPads(points, indices, perimeter, {
        flatOnly: false,
        minInsetM: 1.15,
        minSpacingM: 4.2,
        maxCount: Math.min(3, Math.max(1, Math.floor(metrics.absArea / 220) + 1)),
        seed: metrics.seed ^ 0x677,
      })
      for (let i = 0; i < pads.length; i++) {
        const p = pads[i]
        placeRoofVent(batch, p.x, p.y - 0.05, p.z, metrics.primaryYaw, 0.44, 0.48, '#767c86')
      }
    }
  },

  decorateWall(ctx: BuildingContext, wall: WallContext): void {
    const { lot, metrics, palette, batch, map, shell, lit } = ctx
    const { w, half, yaw, yard, isFront, isStreetFacing, hasSuiteFrontage, replaced, parkway, refaced, loc, pos, headroom } = wall

    if (replaced || parkway || refaced) return
    if (lot.type === 'storage_tank') return

    const y = metrics.baseY
    const detailed = isStreetFacing || yard < 20
    const rawHeight = lot.survey ?? lot.height ?? (lot.levels ?? 2) * 3.5
    const isRdFlex =
      lot.type === 'office' ||
      lot.type === 'hotel' ||
      metrics.isOfficeSuite ||
      ((lot.levels ?? 0) >= 2 && lot.type !== 'warehouse')
    const isMultiStoryOffice = isRdFlex || (lot.levels ?? 0) >= 2 || rawHeight >= 10.2
    const isFrontFace = isStreetFacing && w >= 5.2

    const hints = getLotHints(ctx)
    if (!hints.dockEdgeIndices) {
      hints.dockEdgeIndices = selectLoadingDockEdges(ctx, isRdFlex)
    }

    // 1. Unified structural tilt-up concrete panel bay grid + corner concavity analysis
    const corners = edgeCornerClearance(ctx, wall)
    const leftWainscotInset = corners.leftConcave ? Math.max(0.14, 0.105 * corners.leftMiter + 0.038) : 0.04
    const rightWainscotInset = corners.rightConcave ? Math.max(0.14, 0.105 * corners.rightMiter + 0.038) : 0.04
    const leftBandInset = corners.leftConcave ? Math.max(0.125, 0.082 * corners.leftMiter + 0.035) : 0.06
    const rightBandInset = corners.rightConcave ? Math.max(0.125, 0.082 * corners.rightMiter + 0.035) : 0.06

    const isComplexCampus = ctx.edges.length >= 20
    const targetSpacing = (isRdFlex ? 5.8 : 6.4) + (isComplexCampus ? 1.2 : 0)
    const bayCount = w >= 4.0 ? Math.max(1, Math.min(isComplexCampus ? 14 : 18, Math.round(w / targetSpacing))) : 1
    const bayPitch = w / bayCount
    const hasPilasters = w >= 8.5 && bayCount >= 2 && (isStreetFacing || yard < 20 || w >= 14)

    // Primary hero front lobby bay (always on isFront; allow at most 1 perpendicular
    // corner-street secondary entry on large R&D/industrial campuses so stepped facades stay clean)
    const isCornerSecondaryFront =
      !isFront &&
      isFrontFace &&
      metrics.absArea >= 1400 &&
      w >= 14 &&
      hints.secondaryEntries < 1 &&
      (!ctx.frontEdge || Math.abs(wall.s * ctx.frontEdge.s + wall.c * ctx.frontEdge.c) < 0.45)
    const hasEntryBay =
      !hasSuiteFrontage &&
      yard > 1.85 &&
      ((isFront && w >= 5.2) || isCornerSecondaryFront)
    if (isCornerSecondaryFront && hasEntryBay) hints.secondaryEntries++
    const entryBayIdx = hasEntryBay ? Math.floor(bayCount / 2) : -1

    // Helper: pilaster presence, center u, and structural dimensions at boundary idx (0..bayCount)
    // Skip exterior corner pilasters on concave inside corners so adjacent walls never collide;
    // inset convex corner pilaster centers strictly past capital half-width so nothing overhangs ±half.
    const isEntryBoundary = (idx: number) =>
      entryBayIdx >= 0 && (idx === entryBayIdx || idx === entryBayIdx + 1)
    const hasPilasterAt = (idx: number): boolean => {
      if (!hasPilasters) return false
      if (hasSuiteFrontage && idx > 0 && idx < bayCount) return false
      if (idx === 0 && corners.leftConcave) return false
      if (idx === bayCount && corners.rightConcave) return false
      return true
    }
    const pilasterWidthAt = (idx: number) => (isEntryBoundary(idx) ? 0.48 : 0.38)
    const pilasterDepthAt = (idx: number) => (isEntryBoundary(idx) ? 0.155 : 0.125)
    const pilasterCenterU = (idx: number) => {
      if (idx === 0) {
        const inset = Math.max(0.26, pilasterWidthAt(0) * 0.5 + 0.065)
        return -half + inset
      }
      if (idx === bayCount) {
        const inset = Math.max(0.26, pilasterWidthAt(bayCount) * 0.5 + 0.065)
        return half - inset
      }
      return -half + idx * bayPitch
    }

    // Strict inner clear span [innerL, innerR] inside bay i so NO opening ever hits a pilaster or concave corner
    const bayInnerBounds = (i: number): [number, number] => {
      const bl = -half + i * bayPitch
      const br = bl + bayPitch
      const leftEdge = hasPilasterAt(i)
        ? pilasterCenterU(i) + pilasterWidthAt(i) * 0.5 + 0.1
        : bl + (i === 0 ? Math.max(0.24, leftWainscotInset + 0.12) : 0.24)
      const rightEdge = hasPilasterAt(i + 1)
        ? pilasterCenterU(i + 1) - pilasterWidthAt(i + 1) * 0.5 - 0.1
        : br - (i === bayCount - 1 ? Math.max(0.24, rightWainscotInset + 0.12) : 0.24)
      return [leftEdge, rightEdge]
    }

    // 2. Plan loading dock bays & personnel service door on selected rear/service walls
    const dockBays = new Set<number>()
    let serviceBayIdx = -1
    const maxDocksPerBuilding = isRdFlex ? 2 : metrics.absArea > 4000 ? 8 : metrics.absArea > 1400 ? 5 : 3
    const remainingDockBudget = maxDocksPerBuilding - hints.totalDocks
    const canHaveLoadingDocks =
      !hasSuiteFrontage &&
      !isStreetFacing &&
      remainingDockBudget > 0 &&
      hints.dockEdgeIndices.has(wall.edgeIndex) &&
      bayCount >= 2

    const maxServiceDoors = metrics.absArea > 2000 ? 2 : 1
    if (canHaveLoadingDocks) {
      const wallMaxDocks = isRdFlex
        ? Math.min(2, remainingDockBudget)
        : Math.min(5, remainingDockBudget, Math.max(1, Math.floor(bayCount * 0.5)))
      // Reserve one end bay for a steel personnel service door (within building cap)
      const reservedServiceBay =
        bayCount >= 2 && hints.serviceDoors < maxServiceDoors
          ? wall.edgeIndex % 2 === 0
            ? 0
            : bayCount - 1
          : -1
      const startBay = reservedServiceBay === 0 ? 1 : 0
      const endBay = reservedServiceBay === bayCount - 1 ? bayCount - 2 : bayCount - 1
      const availCount = endBay - startBay + 1
      const chosenCount = Math.min(wallMaxDocks, Math.max(0, availCount))
      if (chosenCount > 0) {
        const clusterStart = startBay + Math.floor((availCount - chosenCount) * 0.5)
        for (let b = clusterStart; b < clusterStart + chosenCount; b++) {
          const [il, ir] = bayInnerBounds(b)
          const iw = ir - il
          const bu = (il + ir) * 0.5
          const dw = Math.min(3.4, iw - 0.52)
          if (dw >= 2.25 && headroom(bu, dw + 0.45) >= 3.35) {
            dockBays.add(b)
          }
        }
        hints.totalDocks += dockBays.size
      }
      if (reservedServiceBay >= 0) {
        const [il, ir] = bayInnerBounds(reservedServiceBay)
        const su = (il + ir) * 0.5
        if (ir - il >= 1.5 && headroom(su, 1.6) > 2.95) {
          serviceBayIdx = reservedServiceBay
        }
      }
    }

    // Fallback personnel service door on secondary/smaller non-street-facing walls (capped per building)
    if (
      serviceBayIdx < 0 &&
      dockBays.size === 0 &&
      hints.serviceDoors < maxServiceDoors &&
      !hasSuiteFrontage &&
      !isStreetFacing &&
      w >= 8.5
    ) {
      const candBay = Math.floor(bayCount / 2)
      const [il, ir] = bayInnerBounds(candBay)
      const su = (il + ir) * 0.5
      if (ir - il >= 1.5 && headroom(su, 1.6) > 2.95) {
        serviceBayIdx = candBay
      }
    }

    // 3. Emit structural precast concrete bay pilasters (never slicing openings, concave corners, or shopfronts)
    if (hasPilasters) {
      for (let i = 0; i <= bayCount; i++) {
        if (!hasPilasterAt(i)) continue
        const pu = pilasterCenterU(i)
        const pw = pilasterWidthAt(i)
        const pd = pilasterDepthAt(i)
        const topH = headroom(pu, pw + 0.16)
        const yBot = hasSuiteFrontage ? 5.75 : Math.min(-0.1, map.height(...loc(pu, 0)) - y - 0.25)
        if (topH - yBot < 1.8) continue
        const shaftColor = isEntryBoundary(i) ? palette.trim : palette.accent
        emitPilaster(shell, wall, pu, yBot, topH - 0.06, pw, pd, shaftColor, palette.wainscot, palette.trim)
      }
    }

    // 4. Ground-level precast concrete wainscot cleanly split around EVERY dock, service door, entry bay, pilaster & concave corner
    let wainscotTop = 0
    const minWallHead = headroom(0, Math.max(0.6, w - 0.4))
    if (!hasSuiteFrontage && w >= 3.6) {
      const groundH = Math.min(0.82, minWallHead - 2.35)
      if (groundH >= 0.44) {
        const cuts: [number, number][] = []
        if (hasPilasters) {
          for (let i = 0; i <= bayCount; i++) {
            if (!hasPilasterAt(i)) continue
            const pu = pilasterCenterU(i)
            const phw = pilasterWidthAt(i) * 0.5 + 0.065
            cuts.push([pu - phw, pu + phw])
          }
        }
        if (entryBayIdx >= 0) {
          const [il, ir] = bayInnerBounds(entryBayIdx)
          cuts.push([il - 0.05, ir + 0.05])
        }
        for (const db of dockBays) {
          const [il, ir] = bayInnerBounds(db)
          const bu = (il + ir) * 0.5
          const dw = Math.min(3.4, ir - il - 0.52)
          cuts.push([bu - dw * 0.5 - 0.24, bu + dw * 0.5 + 0.24])
        }
        if (serviceBayIdx >= 0) {
          const [il, ir] = bayInnerBounds(serviceBayIdx)
          const su = (il + ir) * 0.5
          cuts.push([su - 0.68, su + 0.68])
        }

        const spans = subtractIntervals(-half + leftWainscotInset, half - rightWainscotInset, cuts, 0.8)
        for (const [u0, u1] of spans) {
          const midU = (u0 + u1) * 0.5
          const minGrade = Math.min(
            map.height(...loc(u0, 0)),
            map.height(...loc(midU, 0)),
            map.height(...loc(u1, 0)),
          )
          const spanBot = Math.min(-0.1, minGrade - y - 0.3)
          emitWainscot(shell, wall, u0, u1, spanBot, groundH - spanBot, 0.065, palette.wainscot, palette.trim)
        }
        wainscotTop = groundH + 0.09
      }
    }

    // Track highest ground/upper element & opening half-width per bay for clean canopy, sign, reveal & downspout placement
    const bayTopClearY = new Float32Array(bayCount)
    const bayOpeningHalfW = new Float32Array(bayCount)
    let highestWindowTop = 0
    let entryInfo:
      | { u: number; innerL: number; innerR: number; hi: number; availHead: number; canopyTopY: number }
      | undefined
    let signCutInterval: [number, number] | undefined
    let signBandYRange: [number, number] | undefined

    // 5. Recessed roll-up loading dock doors + shared protective yellow bollards + overhead dock sconces
    if (dockBays.size > 0) {
      const orderedDocks = [...dockBays].sort((a, b) => a - b)
      const wallBollardUs: number[] = []
      const placeDockBollard = (bolU: number) => {
        if (Math.abs(bolU) > half - 0.22) return
        if (wallBollardUs.some((ou) => Math.abs(ou - bolU) < 1.1)) return
        const [bx, bz] = loc(bolU, 0.62)
        if (!isSafeGroundProp(ctx, bx, bz, 1.35, 0.18)) return
        placeBollard(batch, bx, map.height(bx, bz), bz, '#d4a12a', 0.98, 0.21)
        wallBollardUs.push(bolU)
        hints.placedBollards.push([bx, bz])
      }

      for (let idx = 0; idx < orderedDocks.length; idx++) {
        const db = orderedDocks[idx]
        const [il, ir] = bayInnerBounds(db)
        const bu = (il + ir) * 0.5
        const dw = Math.min(3.4, ir - il - 0.52)
        const availHead = headroom(bu, dw + 0.45)
        const yTop = Math.min(3.45, availHead - 0.45)
        if (dw < 2.25 || yTop < 2.7) continue
        const minGrade = Math.min(map.height(...loc(bu - dw * 0.5, 0)), map.height(...loc(bu + dw * 0.5, 0)))
        const yBottom = Math.min(-0.08, minGrade - y - 0.14)
        const hasVision = hashUnit(metrics.seed, wall.edgeIndex * 53 + db, 601) < 0.48

        emitLoadingDockDoor(shell, lit, wall, {
          u: bu,
          dw,
          yBottom,
          yTop,
          frameColor: palette.frame,
          doorColor: palette.garage,
          detailed: isStreetFacing || yard < 14,
          hasVisionLites: hasVision,
        })
        bayTopClearY[db] = Math.max(bayTopClearY[db], yTop + 0.28)
        bayOpeningHalfW[db] = Math.max(bayOpeningHalfW[db], dw * 0.5 + 0.22)

        // Overhead industrial dock wall-pack sconce (max 3 per dock wall, evenly spaced)
        const emitDockLight = orderedDocks.length <= 2 ? idx === 0 || orderedDocks.length === 1 : idx % 2 === 0
        if (emitDockLight && availHead > yTop + 0.66) {
          const [sx, sy, sz] = pos(bu, yTop + 0.44, 0.02)
          placeWallSconce(batch, sx, sy, sz, yaw, 0.28, 0.2, 0.18, palette.frame, '#ffe5b0')
          bayTopClearY[db] = Math.max(bayTopClearY[db], yTop + 0.6)
        }

        // Protective yellow bollards flanking docks cleanly (shared pier bollards between adjacent bays)
        if (yard >= 2.2) {
          const hasPrevAdj = idx > 0 && orderedDocks[idx - 1] === db - 1
          const hasNextAdj = idx + 1 < orderedDocks.length && orderedDocks[idx + 1] === db + 1
          if (!hasPrevAdj) {
            placeDockBollard(bu - (dw * 0.5 + 0.36))
          }
          if (hasNextAdj) {
            placeDockBollard(pilasterCenterU(db + 1))
          } else {
            placeDockBollard(bu + (dw * 0.5 + 0.36))
          }
        }
      }

      // Record convex loading-wall outer corners for tasteful lot-perimeter corner bollards in decorateLot
      if (yard >= 2.6 && w >= 12) {
        for (const side of [-1, 1] as const) {
          if ((side < 0 && corners.leftConcave) || (side > 0 && corners.rightConcave)) continue
          const [cx, cz] = loc(side * (half - 0.38), 0.72)
          hints.loadingCorners.push({ x: cx, z: cz })
        }
      }
    }

    // 6. Recessed steel personnel service door in its dedicated bay
    if (serviceBayIdx >= 0) {
      const [il, ir] = bayInnerBounds(serviceBayIdx)
      const su = (il + ir) * 0.5
      if (headroom(su, 1.6) > 2.95) {
        const yBot = Math.min(-0.04, map.height(...loc(su, 0)) - y - 0.08)
        emitServiceDoor(shell, batch, wall, su, yBot, palette.frame, palette.door, palette.frame)
        hints.serviceDoors++
        bayTopClearY[serviceBayIdx] = Math.max(bayTopClearY[serviceBayIdx], yBot + 2.7)
        bayOpeningHalfW[serviceBayIdx] = Math.max(bayOpeningHalfW[serviceBayIdx], 0.68)
      }
    }

    // 7. Recessed Silicon Valley office-flex / ribbon / storefront / clerestory glazing
    const storyPitch = 3.65
    const floors = isMultiStoryOffice
      ? Math.min(10, Math.max(1, Math.floor((rawHeight - 0.5) / 3.55)))
      : isFrontFace && minWallHead >= 6.4
        ? 2
        : 1

    const pickGlass = (floor: number, bayIdx: number): { bright: boolean; tint: string } => {
      const roll = hashUnit(metrics.seed, wall.edgeIndex * 131 + floor * 37 + bayIdx, 709)
      const bright = roll < (isStreetFacing ? 0.44 : 0.22)
      const tint = hashPick(bright ? WARM_GLASS : COOL_GLASS, metrics.seed, wall.edgeIndex * 89 + floor * 19, bayIdx + 733)
      return { bright, tint }
    }

    // Floor 0 glazing across non-dock, non-service-door bays
    for (let i = 0; i < bayCount; i++) {
      if (dockBays.has(i) || i === serviceBayIdx) continue
      const [il, ir] = bayInnerBounds(i)
      const innerW = ir - il
      const u = (il + ir) * 0.5
      const maxWinW = innerW - 0.36
      if (maxWinW < 0.85) continue

      if (i === entryBayIdx) {
        // Hero recessed full-height corporate lobby / office-flex entry storefront
        const width = Math.min(4.8, maxWinW * 0.96)
        const availHead = headroom(u, width + 0.36)
        const kickH = 0.36
        const low = 0.4
        const h = Math.min(2.26, availHead - low - 0.3)
        if (h >= 1.3 && availHead >= low + h + 0.22) {
          const cy = low + h * 0.5
          const hi = low + h
          if (!hasSuiteFrontage || low >= 5.75) {
            const { bright, tint } = pickGlass(0, i)
            emitRecessedWindow(shell, lit, wall, {
              u,
              cy,
              width,
              height: h,
              style: 'storefront',
              frameColor: palette.frame,
              trimColor: palette.trim,
              glassColor: tint,
              isBright: bright,
              detailed: true,
              seed: metrics.seed + wall.edgeIndex * 107 + i * 13,
              kickplateColor: palette.wainscot,
              kickplateHeight: kickH,
            })
            bayTopClearY[i] = Math.max(bayTopClearY[i], hi + 0.16)
            bayOpeningHalfW[i] = Math.max(bayOpeningHalfW[i], width * 0.5 + 0.18)
            highestWindowTop = Math.max(highestWindowTop, hi + 0.16)
            entryInfo = { u, innerL: il, innerR: ir, hi, availHead, canopyTopY: hi + 0.16 }
          }
        }
        continue
      }

      // Standard non-entry ground bay: reserve high clerestories strictly for single-story warehouses
      // so multi-story buildings never collide Floor-0 clerestories with Floor 1+ office ribbon glazing.
      const isWarehouseRear = !isFrontFace && !isRdFlex
      const isWarehouseSideStreet =
        isFrontFace && !isFront && !isRdFlex && minWallHead >= 4.8 && hashUnit(metrics.seed, wall.edgeIndex, 743) < 0.55
      const useHighClerestory = floors === 1 && (isWarehouseRear || isWarehouseSideStreet)

      if (useHighClerestory) {
        const width = Math.min(4.4, maxWinW * 0.86)
        const availHead = headroom(u, width + 0.36)
        const h = Math.min(1.02, availHead - 3.0)
        if (h >= 0.72) {
          const cy = Math.min(availHead - 0.92, Math.max(3.55, availHead * 0.62))
          const low = cy - h * 0.5
          const hi = cy + h * 0.5
          if (low >= Math.max(2.3, wainscotTop + 0.3) && availHead >= hi + 0.24 && (!hasSuiteFrontage || low >= 5.75)) {
            const { bright, tint } = pickGlass(0, i)
            emitRecessedWindow(shell, lit, wall, {
              u,
              cy,
              width,
              height: h,
              style: 'clerestory',
              frameColor: palette.frame,
              trimColor: palette.trim,
              glassColor: tint,
              isBright: bright,
              detailed: isStreetFacing || yard < 14,
              seed: metrics.seed + wall.edgeIndex * 107 + i * 13,
            })
            bayTopClearY[i] = Math.max(bayTopClearY[i], hi + 0.16)
            bayOpeningHalfW[i] = Math.max(bayOpeningHalfW[i], width * 0.5 + 0.18)
            highestWindowTop = Math.max(highestWindowTop, hi + 0.16)
          }
        }
      } else {
        // Recessed Silicon Valley office-flex horizontal ribbon window
        const width = Math.min(4.6, maxWinW * 0.92)
        const availHead = headroom(u, width + 0.36)
        const groundLow = Math.max(0.98, wainscotTop + 0.12)
        const h = Math.min(1.56, availHead - groundLow - 0.26)
        if (h >= 0.86) {
          const cy = groundLow + h * 0.5
          const hi = groundLow + h
          if (availHead >= hi + 0.22 && (!hasSuiteFrontage || groundLow >= 5.75)) {
            const { bright, tint } = pickGlass(0, i)
            emitRecessedWindow(shell, lit, wall, {
              u,
              cy,
              width,
              height: h,
              style: 'office',
              frameColor: palette.frame,
              trimColor: palette.trim,
              glassColor: tint,
              isBright: bright,
              detailed: isStreetFacing || yard < 12,
              seed: metrics.seed + wall.edgeIndex * 107 + i * 13,
            })
            bayTopClearY[i] = Math.max(bayTopClearY[i], hi + 0.16)
            bayOpeningHalfW[i] = Math.max(bayOpeningHalfW[i], width * 0.5 + 0.18)
            highestWindowTop = Math.max(highestWindowTop, hi + 0.16)
          }
        }
      }
    }

    // 8. Entry brow canopy (proportional modules <= 5.4m), illuminated sign cabinet & sconces
    const floor1SillBottom = floors >= 2 ? (isMultiStoryOffice ? storyPitch + 0.72 : 3.92) : Infinity
    if (entryInfo && !hasSuiteFrontage && yard > 1.85) {
      const { u: eu, innerL, innerR, hi, availHead } = entryInfo
      const canopyY = hi + 0.22
      const strutRise = 0.6
      const canopyDepth = Math.min(1.42, Math.max(0.84, yard - 0.9))
      const totalSpan = Math.min(innerR - innerL - 0.1, 8.8)

      if (totalSpan >= 1.75 && availHead > canopyY + strutRise + 0.18 && canopyY + strutRise < floor1SillBottom - 0.12) {
        if (totalSpan <= MAX_CANOPY_MODULE_W) {
          const [ax, ay, az] = pos(eu, canopyY, 0.02)
          placeCanopyBlade(batch, ax, ay, az, yaw, totalSpan, strutRise, canopyDepth, palette.frame)
        } else {
          const modCount = Math.ceil(totalSpan / 4.8)
          const modPitch = totalSpan / modCount
          const modW = Math.min(MAX_CANOPY_MODULE_W, modPitch - 0.08)
          for (let m = 0; m < modCount; m++) {
            const mu = eu + (m + 0.5 - modCount * 0.5) * modPitch
            const [ax, ay, az] = pos(mu, canopyY, 0.02)
            placeCanopyBlade(batch, ax, ay, az, yaw, modW, strutRise, canopyDepth, palette.frame)
          }
        }
        entryInfo.canopyTopY = canopyY + strutRise
        bayTopClearY[entryBayIdx] = Math.max(bayTopClearY[entryBayIdx], entryInfo.canopyTopY + 0.06)
      }

      // Unlettered architectural illuminated sign cabinet cleanly seated above the entry canopy
      const signH = floors === 1 && availHead >= 5.2 ? 0.6 : 0.52
      const signW = Math.min(innerR - innerL - 0.42, 4.2)
      const signBotMin = entryInfo.canopyTopY + 0.16
      const signCenterY =
        floors === 1
          ? Math.min(availHead - 0.72, Math.max(signBotMin + signH * 0.5, 4.05))
          : signBotMin + signH * 0.5
      const signTop = signCenterY + signH * 0.5
      const signBot = signCenterY - signH * 0.5
      if (
        signW >= 1.5 &&
        signBot >= signBotMin - 0.01 &&
        availHead >= signTop + 0.3 &&
        signTop <= floor1SillBottom - 0.14
      ) {
        const [sx, sy, sz] = pos(eu, signCenterY, 0.02)
        const glowCol = hashPick(SIGN_GLOW_SWATCHES, metrics.seed, wall.edgeIndex, 811)
        placeSignCabinet(batch, sx, sy, sz, yaw, signW, signH, 0.24, palette.signBg, glowCol)
        bayTopClearY[entryBayIdx] = Math.max(bayTopClearY[entryBayIdx], signTop + 0.08)
        signCutInterval = [eu - signW * 0.5 - 0.18, eu + signW * 0.5 + 0.18]
        signBandYRange = [signBot - 0.06, signTop + 0.06]
      }

      // Architectural entry wall sconces flanking the hero front lobby bay
      if (isFront && yard > 1.6) {
        const sconceY = Math.min(hi - 0.24, 2.38)
        if (entryBayIdx >= 0 && hasPilasterAt(entryBayIdx) && hasPilasterAt(entryBayIdx + 1)) {
          for (const bIdx of [entryBayIdx, entryBayIdx + 1]) {
            const su = pilasterCenterU(bIdx)
            const pd = pilasterDepthAt(bIdx)
            if (headroom(su, 0.35) > sconceY + 0.45) {
              const [sx, sy, sz] = pos(su, sconceY, pd + 0.005)
              placeWallSconce(batch, sx, sy, sz, yaw, 0.22, 0.34, 0.18, palette.frame, '#ffe4b0')
            }
          }
        } else if (innerR - innerL >= 2.8) {
          for (const side of [-1, 1] as const) {
            const su = eu + side * (Math.min(4.8, (innerR - innerL - 0.36) * 0.96) * 0.5 + 0.26)
            if (Math.abs(su) < half - 0.2 && headroom(su, 0.35) > sconceY + 0.45) {
              const [sx, sy, sz] = pos(su, sconceY, 0.02)
              placeWallSconce(batch, sx, sy, sz, yaw, 0.22, 0.34, 0.18, palette.frame, '#ffe4b0')
            }
          }
        }
      }

      // Record front lobby planter & plaza bin candidates for decorateLot
      if (isFront && yard >= 2.8 && w >= 8.5) {
        const halfInner = (innerR - innerL) * 0.5
        const targetOffset = halfInner + 0.28
        for (const side of [-1, 1] as const) {
          const pu = Math.max(-half + 0.58, Math.min(half - 0.58, eu + side * targetOffset))
          if (Math.abs(pu - eu) < Math.min(1.35, halfInner * 0.38)) continue
          const [px, pz] = loc(pu, 0.8)
          hints.planters.push({ x: px, z: pz, yaw, w: 0.94, h: 0.66, d: 0.94 })
        }
        if (w >= 14 && yard >= 3.2) {
          const binSide = hashUnit(metrics.seed, wall.edgeIndex, 845) < 0.5 ? -1 : 1
          const tu = eu + binSide * Math.min(targetOffset + 1.55, half - 1.1)
          if (Math.abs(tu) < half - 0.7 && Math.abs(tu - eu) > 2.4) {
            const [tx, tz] = loc(tu, 0.82)
            hints.trashBin = { x: tx, z: tz, yaw }
          }
        }
      }
    }

    // Precompute pilaster cutouts for horizontal bands so bands terminate cleanly against
    // structural pilasters with zero coplanar overlap on stepped or split-level roofs.
    const pilasterBandCuts: [number, number][] = []
    if (hasPilasters) {
      for (let i = 0; i <= bayCount; i++) {
        if (!hasPilasterAt(i)) continue
        const pu = pilasterCenterU(i)
        const hw = pilasterWidthAt(i) * 0.5 + 0.055
        pilasterBandCuts.push([pu - hw, pu + hw])
      }
    }

    // 9. Upper-story recessed office ribbon windows & clean horizontal inter-story concrete spandrel bands
    let highestSpandrelTop = 0
    for (let floor = 1; floor < floors; floor++) {
      const h = isMultiStoryOffice ? 1.44 : 1.24
      const cy = isMultiStoryOffice ? storyPitch * floor + 1.56 : 4.66
      const low = cy - h * 0.5
      const hi = cy + h * 0.5
      const upperDetailed = floor === 1 && isStreetFacing

      for (let i = 0; i < bayCount; i++) {
        const [il, ir] = bayInnerBounds(i)
        const innerW = ir - il
        const u = (il + ir) * 0.5
        const maxWinW = innerW - 0.36
        if (maxWinW < 0.85) continue
        const width = Math.min(4.6, maxWinW * 0.92)
        const availHead = headroom(u, width + 0.36)
        if (availHead < hi + 0.24) continue
        if (hasSuiteFrontage && low < 5.75) continue
        // Ensure upper window sill stays cleanly above every lower element in this bay across all upper floors
        if (low - 0.12 < bayTopClearY[i] + 0.1) continue

        const { bright, tint } = pickGlass(floor, i)
        emitRecessedWindow(shell, lit, wall, {
          u,
          cy,
          width,
          height: h,
          style: 'office',
          frameColor: palette.frame,
          trimColor: palette.trim,
          glassColor: tint,
          isBright: bright,
          detailed: upperDetailed,
          seed: metrics.seed + wall.edgeIndex * 107 + floor * 31 + i * 13,
        })
        bayTopClearY[i] = Math.max(bayTopClearY[i], hi + 0.16)
        bayOpeningHalfW[i] = Math.max(bayOpeningHalfW[i], width * 0.5 + 0.18)
        highestWindowTop = Math.max(highestWindowTop, hi + 0.16)
      }

      // Horizontal precast spandrel band between stories (split cleanly around pilasters, concave corners & entry sign!)
      const bandY = isMultiStoryOffice ? storyPitch * floor + 0.22 : 3.74
      const bandTop = bandY + 0.16
      const wantSpandrelBand = isStreetFacing || floor === 1 || yard < 14
      if (wantSpandrelBand && (!hasSuiteFrontage || bandY >= 5.75) && w >= 5.0 && minWallHead > bandTop + 0.45) {
        const bandCuts: [number, number][] = [...pilasterBandCuts]
        if (
          signCutInterval &&
          signBandYRange &&
          bandTop > signBandYRange[0] &&
          bandY < signBandYRange[1]
        ) {
          bandCuts.push(signCutInterval)
        }
        const bandSpans = subtractIntervals(-half + leftBandInset, half - rightBandInset, bandCuts, 0.9)
        for (const [u0, u1] of bandSpans) {
          emitWallBox(shell, pos, u0, u1, bandY, bandTop, 0.014, 0.072, palette.accent, { skipBack: true })
        }
        if (bandSpans.length > 0) highestSpandrelTop = Math.max(highestSpandrelTop, bandTop)
      }
    }

    // 10. Signature Silicon Valley tilt-up horizontal parapet reveal band & vertical panel score joints
    let highestElementTop = Math.max(highestWindowTop, highestSpandrelTop)
    for (let i = 0; i < bayCount; i++) {
      if (bayTopClearY[i] > highestElementTop) highestElementTop = bayTopClearY[i]
    }
    const topBandY = minWallHead - 0.46
    const topBandTop = topBandY + 0.18
    const canEmitTopBand =
      w >= 5.5 &&
      minWallHead >= 4.2 &&
      topBandY >= highestElementTop + 0.16 &&
      (!hasSuiteFrontage || topBandY >= 5.75) &&
      (!signBandYRange || topBandY > signBandYRange[1] + 0.06)

    if (canEmitTopBand) {
      const topSpans = subtractIntervals(-half + leftBandInset, half - rightBandInset, pilasterBandCuts, 0.9)
      for (const [u0, u1] of topSpans) {
        emitWallBox(shell, pos, u0, u1, topBandY, topBandTop, 0.014, 0.056, palette.accent, { skipBack: true })
      }
      // Subtle companion recessed shadow reveal strip on detailed street-facing elevations
      const subBandY = topBandY - 0.22
      if (
        detailed &&
        isFrontFace &&
        subBandY >= highestElementTop + 0.14 &&
        (!hasSuiteFrontage || subBandY >= 5.75) &&
        (!signBandYRange || subBandY > signBandYRange[1] + 0.06)
      ) {
        for (const [u0, u1] of topSpans) {
          emitWallBox(shell, pos, u0, u1, subBandY, subBandY + 0.065, 0.014, 0.044, palette.trim, {
            skipBack: true,
            frontShade: 0.88,
          })
        }
      }
    }

    // 11. Rear/side service wall security sconce (capped <= 2 per building) & tucked utility / condenser cabinets
    let rearSconceBay = -1
    if (!hasSuiteFrontage && !isStreetFacing && w >= 16 && dockBays.size === 0 && hints.rearSconces < 2) {
      const bi = wall.edgeIndex % 2 === 0 ? 0 : bayCount - 1
      if (bi !== serviceBayIdx) {
        const [il, ir] = bayInnerBounds(bi)
        const su = (il + ir) * 0.5
        if (headroom(su, 0.5) > 3.55) {
          const [sx, sy, sz] = pos(su, 3.16, 0.02)
          placeWallSconce(batch, sx, sy, sz, yaw, 0.26, 0.2, 0.17, palette.frame, '#ffe0a4')
          hints.rearSconces++
          rearSconceBay = bi
        }
      }
    }

    // Subtle vertical concrete tilt-up panel joint reveals strictly in solid concrete zones
    if (detailed && (isStreetFacing || yard < 14) && !hasSuiteFrontage && w >= 6.0 && minWallHead >= 4.4) {
      const topLimit = canEmitTopBand ? topBandY - 0.28 : minWallHead - 0.3
      const maxVertReveals = Math.min(bayCount, 8)
      for (let i = 0; i < maxVertReveals; i++) {
        const [il, ir] = bayInnerBounds(i)
        const bu = (il + ir) * 0.5
        const sconceClear = i === rearSconceBay ? 3.45 : 0
        const rv0 = Math.max(wainscotTop + 0.08, bayTopClearY[i] + 0.2, highestSpandrelTop + 0.08, sconceClear)
        const rv1 = Math.min(topLimit, headroom(bu, 0.2) - 0.3)
        if (rv1 - rv0 >= 1.1) {
          emitWallBox(shell, pos, bu - 0.024, bu + 0.024, rv0, rv1, 0.012, 0.034, palette.accent, {
            skipBack: true,
            frontShade: 0.78,
          })
        }
      }
    }

    if (!hasSuiteFrontage && !isStreetFacing && yard > 2.6 && w >= 7.0) {
      // Pick an end bay that isn't a loading dock or service door for utility cabinet / condenser
      const serviceEndBay = !dockBays.has(bayCount - 1) && serviceBayIdx !== bayCount - 1
        ? bayCount - 1
        : !dockBays.has(0) && serviceBayIdx !== 0
          ? 0
          : -1
      if (serviceEndBay >= 0) {
        const [il, ir] = bayInnerBounds(serviceEndBay)
        const utilU = (il + ir) * 0.5
        if (!ctx.state.hasUtilityBox) {
          const [ux, uz] = loc(utilU, 0.58)
          if (isSafeGroundProp(ctx, ux, uz, 1.45, 0.5)) {
            placeUtilityBox(batch, ux, map.height(ux, uz), uz, yaw, 0.96, 1.18, 0.72, '#53625a')
            ctx.state.hasUtilityBox = true
          }
        } else if (!ctx.state.hasAcUnit && metrics.absArea < 900 && wall.edge.score < -0.1) {
          const [ax, az] = loc(utilU, 0.64)
          const acHit = map.closest(ax, az, 0)
          const acAlign =
            ((acHit.x - ax) * wall.s + (acHit.z - az) * wall.c) /
            Math.max(0.01, Math.hypot(acHit.x - ax, acHit.z - az))
          if (!(acHit.margin < 15 && acAlign > 0.25) && isSafeGroundProp(ctx, ax, az, 1.55, 0.46)) {
            placeAcCondenser(batch, ax, map.height(ax, az), az, yaw, '#969da6')
            ctx.state.hasAcUnit = true
          }
        }
      }
    }

    // 12. Cleanly deduplicated galvanized roof scupper downspouts via ctx.state.downspouts
    const maxDownspouts = metrics.absArea > 1800 ? 4 : metrics.absArea > 600 ? 3 : 2
    if (!hasSuiteFrontage && ctx.state.downspoutCount < maxDownspouts && w >= 7.0) {
      const prefSide = wall.edgeIndex % 2 === 0 ? -1 : 1
      for (const side of [prefSide, -prefSide] as const) {
        const edgeBay = side < 0 ? 0 : bayCount - 1
        if (dockBays.has(edgeBay) || edgeBay === entryBayIdx || edgeBay === serviceBayIdx) continue
        const [il, ir] = bayInnerBounds(edgeBay)
        const bayMid = (il + ir) * 0.5
        const openHW = bayOpeningHalfW[edgeBay]
        // Compute exact clear margin between outer corner/pilaster and the bay's window casing
        const outerLimit = side < 0 ? il - 0.02 : ir + 0.02
        const openingLimit = openHW > 0 ? bayMid + side * openHW : bayMid + side * ((ir - il) * 0.32)
        const gap = Math.abs(outerLimit - openingLimit)
        if (openHW > 0 && gap < 0.18) continue
        const cornerSafeInset = side < 0 ? leftWainscotInset + 0.12 : rightWainscotInset + 0.12
        const du =
          openHW > 0
            ? (outerLimit + openingLimit) * 0.5
            : side * (half - Math.max(hasPilasters ? 0.62 : 0.34, cornerSafeInset))
        const eaveH = headroom(du, 0.36)
        if (eaveH <= 2.8 || eaveH >= 14.5) continue
        const [dx, dz] = loc(du, 0.02)
        const minDistSq = metrics.absArea > 1500 ? 16.0 : 9.0
        if (ctx.state.downspouts.some(([ox, oz]) => (ox - dx) ** 2 + (oz - dz) ** 2 < minDistSq)) continue
        const gY = map.height(dx, dz)
        const runH = y + eaveH - gY - 0.15
        if (runH > 2.2) {
          placeDownspout(batch, dx, gY, dz, yaw, runH, palette.coping)
          ctx.state.downspouts.push([dx, dz])
          ctx.state.downspoutCount++
          break
        }
      }
    }
  },

  decorateLot(ctx: BuildingContext): void {
    const hints = lotHintsMap.get(ctx)
    if (!hints) return
    lotHintsMap.delete(ctx)

    const { batch, map, palette } = ctx

    // 1. Precast concrete planters flanking the primary front R&D / corporate lobby
    const placedPlanters: [number, number][] = []
    for (const p of hints.planters) {
      if (placedPlanters.length >= 2) break
      if (!isSafeGroundProp(ctx, p.x, p.z, 1.4, 0.5)) continue
      if (placedPlanters.some(([ox, oz]) => (ox - p.x) ** 2 + (oz - p.z) ** 2 < 2.25)) continue
      placePlanter(batch, p.x, map.height(p.x, p.z), p.z, p.yaw, p.w, p.h, p.d, palette.trim)
      placedPlanters.push([p.x, p.z])
    }

    // 2. Discreet charcoal architectural litter receptacle offset cleanly from lobby planters
    if (hints.trashBin) {
      const tb = hints.trashBin
      const clearOfPlanters = placedPlanters.every(([ox, oz]) => (ox - tb.x) ** 2 + (oz - tb.z) ** 2 >= 2.25)
      if (clearOfPlanters && isSafeGroundProp(ctx, tb.x, tb.z, 1.4, 0.34)) {
        placeTrashBin(batch, tb.x, map.height(tb.x, tb.z), tb.z, tb.yaw, palette.frame)
      }
    }

    // 3. Protective safety yellow bollards guarding loading-wall outer corners (deduplicated)
    let cornerBollards = 0
    for (const c of hints.loadingCorners) {
      if (cornerBollards >= 4) break
      if (!isSafeGroundProp(ctx, c.x, c.z, 1.4, 0.18)) continue
      if (hints.placedBollards.some(([ox, oz]) => (ox - c.x) ** 2 + (oz - c.z) ** 2 < 1.21)) continue
      placeBollard(batch, c.x, map.height(c.x, c.z), c.z, '#d4a12a', 0.98, 0.21)
      hints.placedBollards.push([c.x, c.z])
      cornerBollards++
    }
  },
}
