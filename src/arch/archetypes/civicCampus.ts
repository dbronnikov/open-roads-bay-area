import type * as T from 'three'
import type { Lot } from '../../map.ts'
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
  type Point2,
  type WallContext,
  type WallEdge,
} from '../contract.ts'
import {
  emitParapet,
  emitPilaster,
  emitRecessedWindow,
  emitServiceDoor,
  emitWainscot,
  emitWallBox,
  sampleRoofPads,
  type WindowStyle,
} from '../grammar.ts'
import {
  placeAwningSlope,
  placeBollard,
  placeCanopyBlade,
  placeDownspout,
  placeGableVent,
  placeHvacRtu,
  placePlanter,
  placeRoofVent,
  placeSignCabinet,
  placeTrashBin,
  placeUtilityBox,
  placeWallSconce,
} from '../microProps.ts'

type CivicSubtype = 'school' | 'sanctuary' | 'civic'

function getCivicSubtype(lot: Lot): CivicSubtype {
  if (lot.type === 'church' || lot.type === 'temple') return 'sanctuary'
  if (
    lot.type === 'school' ||
    lot.type === 'kindergarten' ||
    lot.type === 'college' ||
    lot.type === 'university' ||
    lot.type === 'grandstand'
  ) {
    return 'school'
  }
  return 'civic'
}

// Calibrated Milpitas / South Bay school & campus classroom wing palettes
// (warm sandstone & buff stucco, brick-terracotta/slate wainscot, crisp cream trim, deep civic blue/forest/bronze metal)
const SCHOOL_PALETTES: readonly ArchetypePalette[] = [
  {
    wall: '#d4c3ac',
    accent: '#9c7d68',
    trim: '#f0e6d6',
    door: '#2f4d66',
    garage: '#8a827b',
    frame: '#333b48',
    awning: '#32526e',
    signBg: '#2c3a4c',
    signGlow: '#ffe2ad',
    coping: '#6e6966',
    wainscot: '#9b6b5a',
  },
  {
    wall: '#d0c4b2',
    accent: '#8a7e72',
    trim: '#ede5d7',
    door: '#345848',
    garage: '#85807c',
    frame: '#363b3e',
    awning: '#335c4b',
    signBg: '#2d3c36',
    signGlow: '#ffdfb0',
    coping: '#6d6b68',
    wainscot: '#8f6c5c',
  },
  {
    wall: '#d9c9b4',
    accent: '#9a7a6a',
    trim: '#f2e9da',
    door: '#6c3c3a',
    garage: '#8f847c',
    frame: '#3b3638',
    awning: '#733e3c',
    signBg: '#3a3134',
    signGlow: '#ffdca4',
    coping: '#756862',
    wainscot: '#977464',
  },
  {
    wall: '#cac2b6',
    accent: '#7c7e86',
    trim: '#eae5dc',
    door: '#344c63',
    garage: '#7f838a',
    frame: '#323842',
    awning: '#3a556a',
    signBg: '#2d3744',
    signGlow: '#d9efff',
    coping: '#666b74',
    wainscot: '#787d86',
  },
  {
    wall: '#d5c7b2',
    accent: '#8c7b69',
    trim: '#efe7d8',
    door: '#47413c',
    garage: '#8a8278',
    frame: '#3d3834',
    awning: '#4c4640',
    signBg: '#383430',
    signGlow: '#ffe3b2',
    coping: '#6e6860',
    wainscot: '#8f7d6e',
  },
]

// Dignified California church & temple sanctuary palettes
// (warm travertine/limestone stucco, terracotta/honed-stone wainscot, alabaster trim, bronze/deep sanctuary accents)
const SANCTUARY_PALETTES: readonly ArchetypePalette[] = [
  {
    wall: '#ddd1bf',
    accent: '#a28a76',
    trim: '#f3ebdc',
    door: '#4d3a34',
    garage: '#94877d',
    frame: '#3e3532',
    awning: '#5e3b3a',
    signBg: '#3b3230',
    signGlow: '#ffda98',
    coping: '#7a6c63',
    wainscot: '#a07966',
  },
  {
    wall: '#d7cab7',
    accent: '#8e8276',
    trim: '#f0e7d8',
    door: '#35495c',
    garage: '#8c867e',
    frame: '#353a42',
    awning: '#394e61',
    signBg: '#303945',
    signGlow: '#ffe3ae',
    coping: '#6f6c68',
    wainscot: '#8a827a',
  },
  {
    wall: '#dfd5c5',
    accent: '#988672',
    trim: '#f4eee2',
    door: '#3b5145',
    garage: '#958d82',
    frame: '#3a3b37',
    awning: '#42594a',
    signBg: '#333b35',
    signGlow: '#ffe0a2',
    coping: '#767067',
    wainscot: '#9e8470',
  },
]

// Public / municipal / civic & institutional palettes
// (architectural limestone/sandstone, slate/granite wainscot, crisp cream/stone trim, civic steel-blue & bronze metal)
const CIVIC_PALETTES: readonly ArchetypePalette[] = [
  {
    wall: '#cfc6b9',
    accent: '#7d8088',
    trim: '#eee8dd',
    door: '#314b64',
    garage: '#82858c',
    frame: '#303743',
    awning: '#34506a',
    signBg: '#2b3646',
    signGlow: '#d7eeff',
    coping: '#656a74',
    wainscot: '#757c86',
  },
  {
    wall: '#d4cabd',
    accent: '#8c7f74',
    trim: '#f0e9de',
    door: '#443e3a',
    garage: '#88817b',
    frame: '#393634',
    awning: '#4c4640',
    signBg: '#343230',
    signGlow: '#ffe4b4',
    coping: '#6e6964',
    wainscot: '#8a7e75',
  },
  {
    wall: '#c8c5be',
    accent: '#747d84',
    trim: '#e9e8e2',
    door: '#33524c',
    garage: '#7d8388',
    frame: '#30383e',
    awning: '#365650',
    signBg: '#2c3939',
    signGlow: '#ffe0ac',
    coping: '#646c72',
    wainscot: '#707980',
  },
]

const WARM_GLASS = ['#ffc98e', '#ffdda4', '#f2b884', '#ffd29a']
const COOL_GLASS = ['#4d6185', '#3b4e70', '#54627e', '#435b73']
const LOBBY_GLASS_BRIGHT = '#ffd79b'
const LOBBY_GLASS_CALM = '#647696'

const LINTEL_HEIGHT = 0.14
const FLAT_TOP_CLEAR = 0.28 // >= 0.26m strictly above window lintel top
const PITCHED_TOP_CLEAR = 0.34 // >= 0.26m and clear of 0.24m overhanging fascia soffit

const shadedToneCache = new Map<string, T.Color>()
function shadedTone(hex: string, factor: number): T.Color {
  const key = `${hex}@${Math.round(factor * 100)}`
  let c = shadedToneCache.get(key)
  if (!c) {
    c = toneColor(hex).clone().multiplyScalar(factor)
    shadedToneCache.set(key, c)
  }
  return c
}

function pointSegDist2D(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax
  const dz = bz - az
  const l2 = dx * dx + dz * dz
  if (l2 < 1e-8) return Math.hypot(px - ax, pz - az)
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2))
  return Math.hypot(px - (ax + t * dx), pz - (az + t * dz))
}

function pointInPoly2D(px: number, pz: number, poly: readonly Point2[]): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i]
    const [xj, zj] = poly[j]
    if (zi > pz !== zj > pz && px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-12) + xi) {
      inside = !inside
    }
  }
  return inside
}

function minPolyEdgeDist2D(px: number, pz: number, poly: readonly Point2[]): number {
  let best = Infinity
  for (let i = 0; i < poly.length; i++) {
    const [ax, az] = poly[i]
    const [bx, bz] = poly[(i + 1) % poly.length]
    const d = pointSegDist2D(px, pz, ax, az, bx, bz)
    if (d < best) best = d
  }
  return best
}

function isClearCampusGround(
  ctx: BuildingContext,
  x: number,
  z: number,
  minRoadMargin: number,
  checkFootprint = false,
  propRadius = 0.48,
): boolean {
  const { map, lot, decor } = ctx
  if (map.closest(x, z, 0).margin < minRoadMargin) return false
  if (map.parking) {
    if (map.parking.contains(x, z)) return false
    for (const sx of [-propRadius, propRadius]) {
      for (const sz of [-propRadius, propRadius]) {
        if (map.parking.contains(x + sx, z + sz)) return false
      }
    }
  }
  if (map.driveways.contains(x, z, 0.85 + propRadius)) return false
  if (map.rail?.occupied(x, z, 1.5)) return false
  if (ctx.hasFrontageSurvey?.(map, x, z)) return false
  // Stay strictly clear of any non-grass paved walkways or driveways recorded on the cell
  for (const p of decor.paving) {
    if (p.grass) continue
    const pc = Math.cos(p.yaw)
    const ps = Math.sin(p.yaw)
    const dx = x - p.x
    const dz = z - p.z
    if (
      Math.abs(dx * pc + dz * ps) <= p.w * 0.5 + propRadius + 0.12 &&
      Math.abs(dz * pc - dx * ps) <= p.d * 0.5 + propRadius + 0.12
    ) {
      return false
    }
  }
  if (checkFootprint) {
    const poly = lot.plan ?? lot.ring
    if (pointInPoly2D(x, z, poly) || minPolyEdgeDist2D(x, z, poly) < Math.max(0.55, propRadius)) {
      return false
    }
  }
  return true
}

interface CornerGeometry {
  leftConcave: boolean
  rightConcave: boolean
  leftMiter: number
  rightMiter: number
}

/**
 * Determines whether the left (u = -half) and right (u = +half) ends of a wall
 * edge form concave (inside) polygon corners and computes conservative miter
 * scale factors so wainscots, spandrels, pilasters, windows, and sun-visors
 * never collide across perpendicular or acute inside corners.
 */
function analyzeWallCorners(ctx: BuildingContext, wall: WallContext): CornerGeometry {
  const poly = ctx.lot.plan ?? ctx.lot.ring
  const n = poly.length
  if (n < 3) return { leftConcave: false, rightConcave: false, leftMiter: 1, rightMiter: 1 }

  const idx = wall.edge.i
  const p0 = poly[idx]
  const p1 = poly[(idx + 1) % n]
  if (!p0 || !p1) return { leftConcave: false, rightConcave: false, leftMiter: 1, rightMiter: 1 }

  const nextNonDegenerate = (startIdx: number, step: 1 | -1, ref: Point2): Point2 | undefined => {
    for (let k = 1; k < n; k++) {
      const q = poly[(startIdx + step * k + n * 2) % n]
      if (Math.hypot(q[0] - ref[0], q[1] - ref[1]) >= 0.05) return q
    }
    return undefined
  }

  const prevP = nextNonDegenerate(idx, -1, p0)
  const nextP = nextNonDegenerate((idx + 1) % n, 1, p1)
  if (!prevP || !nextP) return { leftConcave: false, rightConcave: false, leftMiter: 1, rightMiter: 1 }

  // Determine which polygon endpoint maps to u = -half vs u = +half along (c, -s)
  const edgeAlongU = (p1[0] - p0[0]) * wall.c - (p1[1] - p0[1]) * wall.s
  const leftStart = edgeAlongU >= 0 ? p0 : p1
  const leftOther = edgeAlongU >= 0 ? prevP : nextP
  const rightStart = edgeAlongU >= 0 ? p1 : p0
  const rightOther = edgeAlongU >= 0 ? nextP : prevP

  const evalEnd = (start: Point2, other: Point2, awayU: number): { concave: boolean; miter: number } => {
    const dx = other[0] - start[0]
    const dz = other[1] - start[1]
    const len = Math.hypot(dx, dz)
    if (len < 0.05) return { concave: false, miter: 1 }
    const ux = dx / len
    const uz = dz / len
    // Component pointing outward along wall normal (s, c)
    const out = ux * wall.s + uz * wall.c
    if (out <= 0.08) return { concave: false, miter: 1 }
    // Component continuing away from wall center along awayU * (c, -s)
    const along = ux * (awayU * wall.c) + uz * (-awayU * wall.s)
    const miter = Math.min(3.0, Math.max(1.0, (1 - along) / out))
    return { concave: true, miter }
  }

  const left = evalEnd(leftStart, leftOther, -1)
  const right = evalEnd(rightStart, rightOther, 1)
  return {
    leftConcave: left.concave,
    rightConcave: right.concave,
    leftMiter: left.miter,
    rightMiter: right.miter,
  }
}

interface PilasterSpec {
  u: number
  width: number
  depth: number
  maxHalf: number
  isEntryPier: boolean
}

interface BayClearance {
  left: number
  right: number
  width: number
  center: number
}

function hasRetailSuiteOnEdge(ctx: BuildingContext, edge: WallEdge): boolean {
  const suites = ctx.lot.suites
  if (!suites || suites.length === 0) return false
  const half = edge.width * 0.5
  return suites.some((m) => {
    if (!m.front || isOfficeSuiteKind(m.kind)) return false
    const [fx, fz, fyaw] = m.front
    const align = Math.sin(fyaw) * edge.s + Math.cos(fyaw) * edge.c
    if (align < 0.62) return false
    const perp = Math.abs((fx - edge.mx) * edge.s + (fz - edge.mz) * edge.c)
    const along = Math.abs((fx - edge.mx) * edge.c - (fz - edge.mz) * edge.s)
    return perp < 2.6 && along < half + 2.0
  })
}

const blockedFrontStates = new WeakSet<BuildingContext['state']>()
const frontEntryCenterByState = new WeakMap<BuildingContext['state'], number>()

function computeBayGrid(w: number, subtype: CivicSubtype, prominent: boolean): { bayCount: number; bayPitch: number } {
  const spacing =
    subtype === 'sanctuary'
      ? prominent
        ? 4.6
        : 5.4
      : subtype === 'school'
        ? prominent
          ? 4.8
          : 5.8
        : prominent
          ? 5.0
          : 6.0
  const bayCount = w >= 5.6 ? Math.max(2, Math.min(14, Math.round(w / spacing))) : 1
  return { bayCount, bayPitch: w / bayCount }
}

/**
 * Deterministically picks at most one quiet rear/side wall per building for the
 * recessed institutional service door so large multi-wing schools do not spawn
 * redundant service doors and security sconces on every rear facet.
 */
function isPrimaryServiceWall(ctx: BuildingContext, wall: WallContext): boolean {
  if (wall.isFront || wall.isStreetFacing || wall.w < 8.5) return false
  let bestIdx = -1
  let bestRank = -Infinity
  for (let i = 0; i < ctx.edges.length; i++) {
    const e = ctx.edges[i]
    if (e === ctx.frontEdge || e.width < 8.5) continue
    const eYard = ctx.map.closest(e.mx, e.mz, 0).margin
    if (e.score > 0.42 && eYard < 31) continue
    const rank = e.width - e.score * 6.0
    if (rank > bestRank) {
      bestRank = rank
      bestIdx = i
    }
  }
  return wall.edgeIndex === bestIdx
}

interface EntryPortalResult {
  centerU: number
  portalTop: number
  doorW: number
  canopyW: number
  canopyTop: number
  hasCanopy: boolean
  spanL: number
  spanR: number
}

/**
 * Emits a dignified recessed institutional double glazed storefront entry portal
 * with strict zero-coplanar geometry, threshold plinth, outer frame surround,
 * optional glazed transom, aluminum push bars, and welcoming lobby glazing,
 * centered strictly within the clear pilaster-free bay bounds [bayL, bayR].
 */
function emitInstitutionalEntryPortal(
  ctx: BuildingContext,
  wall: WallContext,
  bay: BayClearance,
  entryHead: number,
  isFlat: boolean,
  subtype: CivicSubtype,
): EntryPortalResult | undefined {
  const { metrics, palette, shell, lit, map, batch } = ctx
  const { pos, loc, yaw, half, yard, headroom } = wall
  const y = metrics.baseY

  const u = bay.center
  const topClear = isFlat ? FLAT_TOP_CLEAR : PITCHED_TOP_CLEAR
  const y0 = 0.06
  const maxHeaderTop = entryHead - topClear
  const maxPortalTop = maxHeaderTop - 0.16
  const leafH = Math.min(2.24, maxPortalTop - y0)
  if (leafH < 1.94) return undefined

  // Threshold plinth spans doorW + 0.42m; reserve clean margin inside [bay.left, bay.right]
  // and leave room for flanking sconces when bay width comfortably accommodates them.
  const maxPortalDoorW = bay.width - 0.48
  if (maxPortalDoorW < 1.62) return undefined
  const doorW = Math.min(2.64, bay.width >= 2.66 ? Math.max(1.86, bay.width - 0.78) : maxPortalDoorW)

  // Only add an overhead transom when there is also clean vertical headroom above it for an entry canopy/awning
  const transomSpace = maxPortalTop - (y0 + leafH)
  const hasTransom = transomSpace >= 1.12
  const transomH = hasTransom ? Math.min(0.52, transomSpace - 0.72) : 0
  const doorTop = y0 + leafH
  const portalTop = hasTransom ? doorTop + 0.08 + transomH : doorTop

  const l = u - doorW * 0.5
  const r = u + doorW * 0.5
  const frameW = 0.11
  const reveal = 0.18
  const glassT = 0.055
  const yBot = Math.min(-0.14, map.height(...loc(u, 0)) - y - 0.22)

  let spanL = l - frameW - 0.12
  let spanR = r + frameW + 0.12

  // 1. Precast threshold plinth grounding the portal cleanly on flat or sloped grade
  emitWallBox(shell, pos, l - frameW - 0.1, r + frameW + 0.1, yBot, y0, 0.015, reveal + 0.1, palette.trim, {
    skipBack: true,
    skipBottom: true,
    topShade: 0.94,
  })

  // 2. Deeply shadowed inner reveal jambs (strictly disjoint from outer frame & header soffit)
  const revCol = shadedTone(palette.frame, 0.56)
  const revTop = shadedTone(palette.frame, 0.42)
  shell.quad(pos(l, y0, reveal), pos(l, y0, glassT), pos(l, portalTop, glassT), pos(l, portalTop, reveal), revCol, revTop)
  shell.quad(pos(r, y0, glassT), pos(r, y0, reveal), pos(r, portalTop, reveal), pos(r, portalTop, glassT), revCol, revTop)

  // 3. Outer architectural portal frame jambs + projecting entablature header
  const surroundCol = subtype === 'sanctuary' ? palette.trim : palette.frame
  emitWallBox(shell, pos, l - frameW, l, y0, portalTop, 0.015, reveal, surroundCol, {
    skipBack: true,
    skipRight: true,
    skipBottom: true,
    skipTop: true,
  })
  emitWallBox(shell, pos, r, r + frameW, y0, portalTop, 0.015, reveal, surroundCol, {
    skipBack: true,
    skipLeft: true,
    skipBottom: true,
    skipTop: true,
  })
  emitWallBox(shell, pos, l - frameW - 0.08, r + frameW + 0.08, portalTop, portalTop + 0.16, 0.015, reveal + 0.06, surroundCol, {
    skipBack: true,
    bottomShade: 0.4,
  })

  // 4. Glazed double storefront door leaves (outer stiles, center astragal, kickplates, push bars, glazing)
  const stileW = 0.045
  const astragalHalf = 0.042
  emitWallBox(shell, pos, l, l + stileW, y0, doorTop, glassT, glassT + 0.038, palette.frame, {
    skipBack: true,
    skipLeft: true,
    skipBottom: true,
    skipTop: true,
  })
  emitWallBox(shell, pos, r - stileW, r, y0, doorTop, glassT, glassT + 0.038, palette.frame, {
    skipBack: true,
    skipRight: true,
    skipBottom: true,
    skipTop: true,
  })
  emitWallBox(shell, pos, u - astragalHalf, u + astragalHalf, y0, doorTop, glassT, glassT + 0.046, palette.frame, {
    skipBack: true,
    skipBottom: true,
    skipTop: true,
  })

  const lobbyLit = hashUnit(metrics.seed, wall.edgeIndex, 511) < 0.72
  const glassCol = toneColor(lobbyLit ? LOBBY_GLASS_BRIGHT : LOBBY_GLASS_CALM)
  const glassLo = shadedTone(lobbyLit ? LOBBY_GLASS_BRIGHT : LOBBY_GLASS_CALM, lobbyLit ? 0.62 : 0.72)

  const leaves: readonly [number, number][] = [
    [l + stileW, u - astragalHalf],
    [u + astragalHalf, r - stileW],
  ]
  const kickTop = y0 + 0.34
  const railBot = y0 + 0.96
  const railTop = y0 + 1.05
  const topRailBot = doorTop - 0.09

  for (const [leafL, leafR] of leaves) {
    // Solid anodized / painted door kickplate
    emitWallBox(shell, pos, leafL, leafR, y0, kickTop, glassT, glassT + 0.034, palette.door, {
      skipBack: true,
      skipBottom: true,
      skipLeft: true,
      skipRight: true,
      frontShade: 0.9,
    })
    // Mid lock rail + raised metallic horizontal panic push-bar
    emitWallBox(shell, pos, leafL, leafR, railBot, railTop, glassT, glassT + 0.038, palette.frame, {
      skipBack: true,
      skipLeft: true,
      skipRight: true,
    })
    emitWallBox(shell, pos, leafL + 0.07, leafR - 0.07, railBot + 0.025, railTop - 0.025, glassT + 0.044, glassT + 0.08, '#c8ccd2', {
      skipBack: true,
    })
    // Top door rail
    emitWallBox(shell, pos, leafL, leafR, topRailBot, doorTop, glassT, glassT + 0.034, palette.frame, {
      skipBack: true,
      skipTop: true,
      skipLeft: true,
      skipRight: true,
    })
    // Lower and upper recessed door glazing panes (strictly non-overlapping with rails)
    lit.quad(pos(leafL, kickTop, glassT), pos(leafR, kickTop, glassT), pos(leafR, railBot, glassT), pos(leafL, railBot, glassT), glassLo, glassCol)
    lit.quad(pos(leafL, railTop, glassT), pos(leafR, railTop, glassT), pos(leafR, topRailBot, glassT), pos(leafL, topRailBot, glassT), glassLo, glassCol)
  }

  // 5. Optional glazed overhead transom with slim aluminum mullions
  if (hasTransom) {
    const transBot = doorTop + 0.08
    emitWallBox(shell, pos, l, r, doorTop, transBot, glassT, reveal - 0.025, palette.frame, {
      skipBack: true,
      skipLeft: true,
      skipRight: true,
    })
    lit.quad(pos(l, transBot, glassT), pos(r, transBot, glassT), pos(r, portalTop, glassT), pos(l, portalTop, glassT), glassLo, glassCol)
    const transPanes = doorW > 2.2 ? 3 : 2
    for (let m = 1; m < transPanes; m++) {
      const mu = l + (doorW * m) / transPanes
      emitWallBox(shell, pos, mu - 0.026, mu + 0.026, transBot, portalTop, glassT + 0.005, glassT + 0.036, palette.frame, {
        skipBack: true,
        skipBottom: true,
        skipTop: true,
      })
    }
  }

  // 6. Proportional entry canopy (<= 5.4m) or pitched entrance awning strictly within clear bay & headroom
  const canopyW = Math.min(5.4, bay.width - 0.08, doorW + 1.24)
  const canopyD = Math.min(1.52, Math.max(0.92, yard - 0.92))
  const useAwning =
    subtype === 'sanctuary' ||
    ctx.lot.type === 'kindergarten' ||
    !isFlat ||
    hashUnit(metrics.seed, wall.edgeIndex, 523) < 0.34
  const canopyY = portalTop + 0.2
  const availCanopyHead = headroom(u, canopyW + 0.2)
  const preferredRise = useAwning ? 0.66 : 0.68
  const minRise = 0.48
  const canopyTopLimit = availCanopyHead - (isFlat ? 0.24 : 0.32)
  let hasCanopy = false
  let canopyTop = portalTop + 0.16

  if (canopyW >= 1.85 && canopyD >= 0.78 && canopyTopLimit - canopyY >= minRise) {
    const rise = Math.min(preferredRise, canopyTopLimit - canopyY)
    const [ax, ay, az] = pos(u, canopyY, 0.02)
    if (useAwning) {
      placeAwningSlope(batch, ax, ay, az, yaw, canopyW, rise, canopyD, palette.awning)
    } else {
      placeCanopyBlade(batch, ax, ay, az, yaw, canopyW, rise, canopyD, palette.frame)
    }
    hasCanopy = true
    canopyTop = canopyY + rise
    spanL = Math.min(spanL, u - canopyW * 0.5 - 0.04)
    spanR = Math.max(spanR, u + canopyW * 0.5 + 0.04)
  }

  // 7. Flanking architectural wall sconces strictly clear of both entry pilasters & wall corners
  const sconceY = Math.min(portalTop - 0.24, 2.26)
  const sconceOff = doorW * 0.5 + 0.27
  for (const side of [-1, 1] as const) {
    const su = u + side * sconceOff
    if (su - 0.12 < bay.left || su + 0.12 > bay.right) continue
    if (Math.abs(su) > half - 0.26) continue
    if (headroom(su, 0.32) < sconceY + 0.4) continue
    const [sx, sy, sz] = pos(su, sconceY, 0.02)
    placeWallSconce(batch, sx, sy, sz, yaw, 0.2, 0.34, 0.2, palette.frame, '#ffe1a0')
    spanL = Math.min(spanL, su - 0.12)
    spanR = Math.max(spanR, su + 0.12)
  }

  // 8. Concrete entry walkway (on street-facing yards) + flanking entry planters strictly clear of walkway, parking & drives
  const walkW = Math.min(doorW + 0.22, 2.5)
  if (wall.isStreetFacing && yard > 2.2 && yard < 22) {
    const [wx, wz] = loc(u, Math.min(yard * 0.45, 4.5))
    if (!map.parking?.contains(wx, wz) && !map.rail?.occupied(wx, wz, 1.5)) {
      wall.pave(u, walkW, '#9b958e')
    }
  }
  if (yard > 2.3) {
    const pSize = subtype === 'sanctuary' || metrics.absArea > 900 ? 0.84 : 0.74
    const pHeight = subtype === 'sanctuary' || metrics.absArea > 900 ? 0.64 : 0.56
    const pRadius = pSize * 0.5 + 0.06
    const minOffClearOfWalk = walkW * 0.5 + pSize * 0.5 + 0.12
    const maxPlanterOff = Math.min(u - bay.left, bay.right - u) + 0.14
    const planterOff = Math.min(maxPlanterOff, Math.max(minOffClearOfWalk, doorW * 0.5 + 0.56))
    if (planterOff >= minOffClearOfWalk) {
      const planterCol = subtype === 'sanctuary' ? palette.trim : palette.wainscot
      for (const side of [-1, 1] as const) {
        const pu = u + side * planterOff
        if (Math.abs(pu) > half - 0.52) continue
        const [px, pz] = loc(pu, 0.78)
        if (isClearCampusGround(ctx, px, pz, 1.35, true, pRadius)) {
          placePlanter(batch, px, map.height(px, pz), pz, yaw, pSize, pHeight, pSize, planterCol)
        }
      }
    }
  }

  return { centerU: u, portalTop, doorW, canopyW, canopyTop, hasCanopy, spanL, spanR }
}

/**
 * Emits a clean shaded horizontal aluminum sun-visor fin above a recessed window
 * with zero coplanar overlap against the lintel (1.5cm vertical separation + projecting brackets).
 */
function emitSunVisorFin(
  shell: BuildingContext['shell'],
  pos: WallContext['pos'],
  u: number,
  width: number,
  winTop: number,
  availHead: number,
  isFlat: boolean,
  visorColor: string,
): void {
  const visorY0 = winTop + LINTEL_HEIGHT + 0.02
  const visorY1 = visorY0 + 0.07
  const topClear = isFlat ? FLAT_TOP_CLEAR : PITCHED_TOP_CLEAR
  if (availHead < visorY1 + topClear) return

  const l = u - width * 0.5 - 0.11
  const r = u + width * 0.5 + 0.11
  if (availHead < visorY1 + topClear) return
  emitWallBox(shell, pos, l, r, visorY0, visorY1, 0.015, 0.54, visorColor, {
    skipBack: true,
    topShade: 1.02,
    bottomShade: 0.36,
    frontShade: 0.88,
  })
  // Compact cantilevered side gusset brackets (in front of 0.18m lintel, strictly below visorY0)
  if (width >= 1.45) {
    for (const bu of [l + 0.1, r - 0.1]) {
      emitWallBox(shell, pos, bu - 0.028, bu + 0.028, winTop + 0.04, visorY0, 0.2, 0.44, visorColor, {
        skipBack: true,
        skipTop: true,
        skipBottom: true,
        frontShade: 0.78,
      })
    }
  }
}

export const civicCampusArchetype: BuildingArchetype = {
  id: 'civic-campus',

  resolvePalette(lot: Lot, metrics: BuildingMetrics): ArchetypePalette {
    const subtype = getCivicSubtype(lot)
    if (subtype === 'sanctuary') return hashPick(SANCTUARY_PALETTES, metrics.seed, 31)
    if (subtype === 'school') return hashPick(SCHOOL_PALETTES, metrics.seed, 29)
    return hashPick(CIVIC_PALETTES, metrics.seed, 37)
  },

  decorateRoof(ctx: BuildingContext): void {
    const { lot, metrics, points, indices, perimeter, frontEdge, batch, shell, palette, canOwnRoofEdge } = ctx
    const subtype = getCivicSubtype(lot)
    const isFlat = metrics.isFlatRoof || metrics.flatRoofRatio > 0.55

    if (isFlat) {
      // Crisp stepped civic parapet with geometric front-entry pediment boost
      const compactWing = metrics.absArea < 160 || metrics.eaveMaxY < 3.4
      const parapetH = compactWing
        ? hashRange(0.56, 0.72, metrics.seed, 601)
        : subtype === 'sanctuary'
          ? hashRange(0.84, 1.12, metrics.seed, 601)
          : hashRange(0.74, 1.02, metrics.seed, 601)
      const pedimentBoost =
        frontEdge && frontEdge.width > 6.5 && lot.type !== 'grandstand'
          ? subtype === 'sanctuary'
            ? 0.42
            : subtype === 'civic'
              ? 0.38
              : compactWing
                ? 0.24
                : 0.32
          : 0

      emitParapet(shell, points, perimeter, canOwnRoofEdge, {
        height: parapetH,
        thickness: compactWing ? 0.3 : 0.34,
        wallColor: palette.wall,
        corniceColor: palette.trim,
        copingColor: palette.coping,
        frontEdge,
        pedimentBoost,
      })

      // Rooftop packaged HVAC RTUs + exhaust vents strictly inside flat roof deck
      if (metrics.absArea > 90 && lot.type !== 'grandstand') {
        const capRtu = subtype === 'sanctuary' ? 3 : 5
        const maxRtu = Math.max(1, Math.min(capRtu, Math.floor(metrics.absArea / 460) + 1))
        const rtuPads = sampleRoofPads(points, indices, perimeter, {
          flatOnly: true,
          minInsetM: 2.0,
          minSpacingM: 6.4,
          maxCount: maxRtu,
          seed: metrics.seed ^ 0x733,
        })
        for (let i = 0; i < rtuPads.length; i++) {
          const pad = rtuPads[i]
          const rw = hashRange(1.9, 2.6, metrics.seed, 620 + i)
          const rh = hashRange(1.0, 1.38, metrics.seed, 630 + i)
          const rd = hashRange(1.42, 1.88, metrics.seed, 640 + i)
          const col = hashPick(['#aeb4bc', '#9ea5ae', '#b6babf'], metrics.seed, 650 + i)
          placeHvacRtu(batch, pad.x, pad.y - 0.03, pad.z, metrics.primaryYaw, rw, rh, rd, col)
        }

        if (metrics.absArea > 260) {
          const ventPads = sampleRoofPads(points, indices, perimeter, {
            flatOnly: true,
            minInsetM: 1.35,
            minSpacingM: 4.5,
            maxCount: metrics.absArea > 1200 ? 2 : 1,
            seed: metrics.seed ^ 0x79b,
          })
          for (const v of ventPads) {
            if (rtuPads.some((r) => (r.x - v.x) ** 2 + (r.z - v.z) ** 2 < 5.3)) continue
            placeRoofVent(batch, v.x, v.y - 0.03, v.z, metrics.primaryYaw, 0.46, 0.52, '#878d96')
          }
        }
      }
    } else if (metrics.absArea > 45) {
      // Pitched-roof schools, kindergartens & church sanctuaries: attic/mechanical roof vents
      const pads = sampleRoofPads(points, indices, perimeter, {
        flatOnly: false,
        minInsetM: 1.05,
        minSpacingM: 3.8,
        maxCount: metrics.absArea > 360 ? 2 : 1,
        seed: metrics.seed ^ 0x7c5,
      })
      for (let i = 0; i < pads.length; i++) {
        const pad = pads[i]
        const rad = hashRange(0.36, 0.48, metrics.seed, 670 + i)
        const vh = hashRange(0.4, 0.52, metrics.seed, 680 + i)
        placeRoofVent(batch, pad.x, pad.y - 0.05, pad.z, metrics.primaryYaw, rad, vh, '#737882')
      }
    }
  },

  decorateWall(ctx: BuildingContext, wall: WallContext): void {
    const { lot, metrics, palette, batch, map, shell, lit } = ctx
    const {
      w,
      half,
      c,
      yaw,
      yard,
      isFront,
      isStreetFacing,
      hasSuiteFrontage,
      replaced,
      parkway,
      refaced,
      loc,
      pos,
      headroom,
      rnd,
    } = wall
    const y = metrics.baseY
    const blocked = parkway || refaced || replaced
    const subtype = getCivicSubtype(lot)
    const isGrandstand = lot.type === 'grandstand'
    const isFlat = metrics.isFlatRoof || metrics.flatRoofRatio > 0.55
    const topClear = isFlat ? FLAT_TOP_CLEAR : PITCHED_TOP_CLEAR
    const prominent = isStreetFacing || isFront
    const detailed = isStreetFacing || yard < 20
    const isSouthFacing = c > 0.35

    if (isFront && (blocked || hasSuiteFrontage)) {
      blockedFrontStates.add(ctx.state)
    }

    // Analyze left/right polygon corners to prevent inside-corner Z-fighting & convex-corner overhang
    const corners = analyzeWallCorners(ctx, wall)
    const wainLeft = -half + (corners.leftConcave ? Math.min(half * 0.45, 0.15 * corners.leftMiter) : 0.04)
    const wainRight = half - (corners.rightConcave ? Math.min(half * 0.45, 0.15 * corners.rightMiter) : 0.04)
    const spandrelLeft = -half + (corners.leftConcave ? Math.min(half * 0.45, 0.13 * corners.leftMiter) : 0.06)
    const spandrelRight = half - (corners.rightConcave ? Math.min(half * 0.45, 0.13 * corners.rightMiter) : 0.06)

    // 1. Unified colonnade / structural pilaster bay grid + exact clear horizontal bay bounds
    const { bayCount, bayPitch } = computeBayGrid(w, subtype, prominent)
    const centerBayIdx = Math.floor(bayCount / 2)

    const secondaryCornerEntry =
      !isFront && isStreetFacing && w >= 15.0 && (metrics.absArea > 1400 || !ctx.frontEdge || ctx.frontEdge.width < 6.8)
    const candidateEntry =
      !blocked &&
      !hasSuiteFrontage &&
      !isGrandstand &&
      w >= 6.8 &&
      yard > 2.0 &&
      (isFront || secondaryCornerEntry)

    // Precompute exact pilaster placements first so every bay's clear bounds [bayL, bayR]
    // account for convex-corner insets, wider entry piers, and skipped concave-corner piers.
    const hasPilasters = !blocked && !isGrandstand && w >= 6.2 && bayCount >= 2 && (prominent || detailed || w >= 11.5)
    const pilStep = prominent || detailed ? 1 : 2
    const pilasters: (PilasterSpec | undefined)[] = new Array(bayCount + 1).fill(undefined)

    const buildPilasters = (activeEntryIdx: number) => {
      for (let i = 0; i <= bayCount; i++) {
        pilasters[i] = undefined
        if (!hasPilasters) continue
        if (hasSuiteFrontage && i > 0 && i < bayCount) continue
        if (pilStep > 1 && i > 0 && i < bayCount && i % pilStep !== 0) continue
        // Skip corner pilasters on concave inside corners to avoid cross-wall Z-fighting
        if (i === 0 && corners.leftConcave) continue
        if (i === bayCount && corners.rightConcave) continue

        const isEntryPier = activeEntryIdx >= 0 && (i === activeEntryIdx || i === activeEntryIdx + 1)
        const pilW = isEntryPier ? 0.46 : subtype === 'sanctuary' ? 0.42 : 0.38
        const pilDepth = isEntryPier ? 0.16 : 0.135
        const maxHalf = pilW * 0.5 + 0.05 // covers capital width (hw + 0.05) and plinth (hw + 0.04)
        // On convex corners, inset center cleanly so plinth & capital never overhang past ±half
        const cornerCenterInset = Math.max(0.26, maxHalf + 0.025)
        const pu =
          i === 0 ? -half + cornerCenterInset : i === bayCount ? half - cornerCenterInset : -half + i * bayPitch
        const topH = headroom(pu, 0.56)
        const pilTop = topH - (isFlat ? 0.06 : 0.26)
        if (pilTop < 2.2) continue
        pilasters[i] = { u: pu, width: pilW, depth: pilDepth, maxHalf, isEntryPier }
      }
    }

    const computeClearBays = (): BayClearance[] => {
      const bays: BayClearance[] = []
      const leftConcaveClear = corners.leftConcave ? Math.min(half * 0.45, 0.28 * corners.leftMiter) : 0.14
      const rightConcaveClear = corners.rightConcave ? Math.min(half * 0.45, 0.28 * corners.rightMiter) : 0.14
      for (let i = 0; i < bayCount; i++) {
        const leftPil = pilasters[i]
        const rightPil = pilasters[i + 1]
        const left = leftPil
          ? leftPil.u + leftPil.maxHalf + 0.04
          : i === 0
            ? -half + leftConcaveClear
            : -half + i * bayPitch + 0.1
        const right = rightPil
          ? rightPil.u - rightPil.maxHalf - 0.04
          : i === bayCount - 1
            ? half - rightConcaveClear
            : -half + (i + 1) * bayPitch - 0.1
        const width = Math.max(0, right - left)
        bays.push({ left, right, width, center: (left + right) * 0.5 })
      }
      return bays
    }

    buildPilasters(candidateEntry ? centerBayIdx : -1)
    let clearBays = computeClearBays()
    const entryBayBounds = clearBays[centerBayIdx]
    const entryHead =
      candidateEntry && entryBayBounds.width >= 2.1
        ? headroom(entryBayBounds.center, Math.min(entryBayBounds.width, 3.2))
        : 0
    const hasEntry = candidateEntry && entryBayBounds.width >= 2.1 && entryHead >= 2.16 + topClear + 0.16
    if (candidateEntry && !hasEntry) {
      buildPilasters(-1)
      clearBays = computeClearBays()
    }
    const entryBayIdx = hasEntry ? centerBayIdx : -1
    const activeEntryBay = hasEntry ? clearBays[entryBayIdx] : undefined

    // Determine whether this wall is the building's primary rear/side service door wall (max 1 per building)
    const candidateService =
      !blocked &&
      !hasSuiteFrontage &&
      !hasEntry &&
      !isGrandstand &&
      bayCount >= 2 &&
      isPrimaryServiceWall(ctx, wall)
    const serviceBayBounds = clearBays[centerBayIdx]
    const hasServiceDoor =
      candidateService &&
      serviceBayBounds.width >= 1.5 &&
      headroom(serviceBayBounds.center, 1.8) >= 2.95
    const serviceBayIdx = hasServiceDoor ? centerBayIdx : -1
    const serviceDoorU = serviceBayBounds.center

    // Track horizontal spans occupied by pilasters, doors, canopies, sconces, windows & visors
    // so corner downspouts never slice through any wall feature.
    const occupiedSpans: [number, number][] = []
    for (const pil of pilasters) {
      if (pil) occupiedSpans.push([pil.u - pil.maxHalf - 0.02, pil.u + pil.maxHalf + 0.02])
    }

    // 2. Emit dignified institutional entry portal (before wainscot so exact cutout width is known)
    let entryInfo: EntryPortalResult | undefined
    if (hasEntry && activeEntryBay) {
      entryInfo = emitInstitutionalEntryPortal(ctx, wall, activeEntryBay, entryHead, isFlat, subtype)
      if (entryInfo) {
        occupiedSpans.push([entryInfo.spanL, entryInfo.spanR])
        if (isFront) frontEntryCenterByState.set(ctx.state, entryInfo.centerU)
      }
    }
    const entryU = entryInfo ? entryInfo.centerU : clearBays[centerBayIdx].center

    // 3. Continuous masonry / brick-tone wainscot (split cleanly around entry/service doors & inset at concave corners)
    let wainscotTop = 0
    let wainGroundH = 0
    if (!blocked && !hasSuiteFrontage && !isGrandstand && w >= 3.6 && wainRight - wainLeft >= 1.2) {
      const minWallHead = headroom(0, Math.max(1.0, w - 0.6))
      const groundH =
        minWallHead >= 3.35
          ? subtype === 'sanctuary'
            ? 0.84
            : 0.76
          : minWallHead >= 2.85
            ? 0.6
            : minWallHead >= 2.4
              ? 0.46
              : 0
      if (groundH >= 0.45) {
        const yBot = Math.min(-0.14, map.height(...loc(0, 0)) - y - 0.25)
        const wainDepth = 0.07
        if (entryInfo) {
          const cutHalf = entryInfo.doorW * 0.5 + 0.25
          emitWainscot(shell, wall, wainLeft, entryInfo.centerU - cutHalf, yBot, groundH - yBot, wainDepth, palette.wainscot, palette.trim)
          emitWainscot(shell, wall, entryInfo.centerU + cutHalf, wainRight, yBot, groundH - yBot, wainDepth, palette.wainscot, palette.trim)
        } else if (hasServiceDoor) {
          const cutHalf = 0.66
          emitWainscot(shell, wall, wainLeft, serviceDoorU - cutHalf, yBot, groundH - yBot, wainDepth, palette.wainscot, palette.trim)
          emitWainscot(shell, wall, serviceDoorU + cutHalf, wainRight, yBot, groundH - yBot, wainDepth, palette.wainscot, palette.trim)
        } else {
          emitWainscot(shell, wall, wainLeft, wainRight, yBot, groundH - yBot, wainDepth, palette.wainscot, palette.trim)
        }
        wainGroundH = groundH
        wainscotTop = groundH + 0.09
      }
    }

    // 4. Emit precomputed structural colonnade pilasters (zero convex overhang, skipped at concave corners)
    for (let i = 0; i <= bayCount; i++) {
      const pil = pilasters[i]
      if (!pil) continue
      const topH = headroom(pil.u, 0.56)
      const pilTop = topH - (isFlat ? 0.06 : 0.26)
      if (pilTop < 2.2) continue
      let pilYBot = hasSuiteFrontage ? 3.2 : Math.min(-0.14, map.height(...loc(pil.u, 0)) - y - 0.25)
      // Ensure pilaster plinth top (pilYBot + 0.92) never shares a coplanar plane with wainscot top or cap
      if (!hasSuiteFrontage && wainGroundH > 0) {
        pilYBot = Math.min(pilYBot, wainGroundH - 1.0)
      }
      const shaftCol = prominent || pil.isEntryPier ? palette.trim : palette.accent
      emitPilaster(shell, wall, pil.u, pilYBot, pilTop, pil.width, pil.depth, shaftCol, palette.wainscot, palette.trim)
    }

    // 5. Institutional fascia sign cabinet on taller street-facing / front civic entries (strictly inside clear entry bay)
    let entrySignTop = 0
    if (entryInfo && activeEntryBay && !hasSuiteFrontage && yard > 1.9) {
      const signW = Math.min(4.2, activeEntryBay.width - 0.14, Math.max(1.8, entryInfo.canopyW * 0.84))
      const signH = 0.54
      const signCy = entryInfo.canopyTop + 0.22 + signH * 0.5
      const signTop = signCy + signH * 0.5
      if (signW >= 1.6 && headroom(entryInfo.centerU, signW + 0.2) >= signTop + topClear) {
        const [sx, sy, sz] = pos(entryInfo.centerU, signCy, 0.02)
        placeSignCabinet(batch, sx, sy, sz, yaw, signW, signH, 0.24, palette.signBg, palette.signGlow)
        entrySignTop = signTop
      }
    }

    // 6. Classroom / sanctuary / civic rhythmic recessed windows + spandrels + sun-visor fins
    const rawH = lot.survey ?? lot.height ?? (lot.levels ?? 1) * 3.4
    const refH = Math.max(metrics.eaveMaxY, rawH)
    const floorPitch =
      metrics.eaveMaxY >= 5.5 && metrics.eaveMaxY < 6.6
        ? 3.18
        : subtype === 'sanctuary'
          ? 3.55
          : 3.42
    const floors = isGrandstand ? 1 : Math.max(1, Math.min(10, Math.floor((refH - 1.6) / floorPitch) + 1))
    const groundSillMin = Math.max(0.92, wainscotTop > 0 ? wainscotTop + 0.16 : 0.92)
    let highestWindowTop = entrySignTop > 0 ? entrySignTop : entryInfo ? entryInfo.canopyTop : 0

    for (let floor = 0; floor < floors; floor++) {
      if (w < 2.2) continue
      const floorBase = floor * floorPitch

      // Horizontal architectural spandrel band between multi-story levels (inset at concave corners, shallower than pilasters!)
      if (!blocked && floor > 0 && w >= 4.8 && spandrelRight - spandrelLeft >= 1.4) {
        const bandY = floorBase + 0.12
        if ((!hasSuiteFrontage || bandY >= 5.75) && headroom(0, w - 0.6) > bandY + 0.72) {
          if (floor === 1 && entryInfo && activeEntryBay && (entrySignTop > 0 || entryInfo.canopyTop > bandY - 0.1)) {
            const leftEnd = activeEntryBay.left
            const rightStart = activeEntryBay.right
            if (leftEnd - spandrelLeft >= 0.45) {
              emitWallBox(shell, pos, spandrelLeft, leftEnd, bandY, bandY + 0.16, 0.015, 0.085, palette.accent, {
                skipBack: true,
              })
            }
            if (spandrelRight - rightStart >= 0.45) {
              emitWallBox(shell, pos, rightStart, spandrelRight, bandY, bandY + 0.16, 0.015, 0.085, palette.accent, {
                skipBack: true,
              })
            }
          } else {
            emitWallBox(shell, pos, spandrelLeft, spandrelRight, bandY, bandY + 0.16, 0.015, 0.085, palette.accent, {
              skipBack: true,
            })
          }
        }
      }

      for (let i = 0; i < bayCount; i++) {
        const bay = clearBays[i]
        const u = bay.center
        // Reserve 0.20m each side inside [bay.left, bay.right] so detailed sills (+0.17m) & lintels (+0.16m) clear pilasters cleanly
        const maxWinW = Math.max(0, bay.width - 0.4)
        const width =
          subtype === 'sanctuary'
            ? Math.min(2.35, maxWinW * 0.68)
            : subtype === 'school'
              ? Math.min(3.55, maxWinW * 0.92)
              : Math.min(3.35, maxWinW * 0.88)
        if (width < 0.76) continue

        // Query headroom across full detailed lintel span (width + 0.34m covers ±0.16m clerestory lintel overhang)
        const availHead = headroom(u, width + 0.34)
        const maxGlazingTop = availHead - topClear - LINTEL_HEIGHT

        let low: number
        let h: number
        let style: WindowStyle

        if (isGrandstand) {
          low = Math.max(1.8, maxGlazingTop - 0.85)
          h = Math.min(0.82, maxGlazingTop - low)
          style = 'clerestory'
        } else if (floor === 0) {
          const availSpan = maxGlazingTop - groundSillMin
          if (availSpan < 0.52) continue

          const tightEave = availHead < 3.15 || availSpan < 1.18
          const rearSchoolClerestory = subtype === 'school' && !prominent && availSpan >= 0.62

          if (tightEave) {
            // Low-eave single-story wing polish: switch cleanly to high clerestory band well below soffit
            style = 'clerestory'
            h = Math.min(0.86, availSpan)
            low = Math.max(groundSillMin, maxGlazingTop - h - 0.04)
            h = Math.min(h, maxGlazingTop - low)
          } else if (rearSchoolClerestory) {
            style = 'clerestory'
            const preferredSill = Math.max(groundSillMin, 1.56)
            const clericSpan = maxGlazingTop - preferredSill
            if (clericSpan >= 0.58) {
              h = Math.min(0.94, clericSpan)
              low = preferredSill
            } else {
              h = Math.min(0.88, availSpan)
              low = Math.max(groundSillMin, maxGlazingTop - h - 0.04)
            }
          } else {
            style = 'office'
            const targetH = subtype === 'sanctuary' ? 1.88 : subtype === 'civic' ? 1.58 : 1.52
            h = Math.min(targetH, availSpan)
            low = groundSillMin
          }
        } else {
          // Upper stories (shrinks cleanly to clerestory on tight upper eaves rather than clipping!)
          low = floorBase + 0.78
          if (floor === 1 && i === entryBayIdx && entryInfo) {
            const entryObstacleTop = Math.max(entrySignTop, entryInfo.canopyTop)
            if (entryObstacleTop > 0) low = Math.max(low, entryObstacleTop + 0.28)
          }
          const availSpan = maxGlazingTop - low
          if (availSpan < 0.54) continue
          if (availSpan < 1.06) {
            style = 'clerestory'
            h = Math.min(0.86, availSpan)
          } else {
            style = 'office'
            const targetH = subtype === 'sanctuary' ? 1.72 : 1.52
            h = Math.min(targetH, availSpan)
          }
        }

        if (h < 0.52) continue
        const cy = low + h * 0.5
        const winTop = low + h
        // Hard invariant check: lintel top strictly >= 0.26m below availHead
        if (winTop + LINTEL_HEIGHT > availHead - 0.26) continue

        // Deterministic glazing illumination & tint via seeded lot PRNG
        const bright = rnd() < (isStreetFacing ? 0.44 : 0.24)
        const glassList = bright ? WARM_GLASS : COOL_GLASS
        const tint = glassList[Math.floor(rnd() * glassList.length)]

        if (blocked) continue
        if (hasSuiteFrontage && cy - h * 0.5 < 5.75) continue
        if (floor === 0 && i === entryBayIdx && entryInfo) continue
        if (floor === 0 && i === serviceBayIdx) continue

        emitRecessedWindow(shell, lit, wall, {
          u,
          cy,
          width,
          height: h,
          style,
          frameColor: palette.frame,
          trimColor: palette.trim,
          glassColor: tint,
          isBright: bright,
          detailed,
          seed: metrics.seed + wall.edgeIndex * 101 + floor * 37 + i * 13,
        })
        occupiedSpans.push([u - width * 0.5 - 0.19, u + width * 0.5 + 0.19])
        if (winTop + LINTEL_HEIGHT > highestWindowTop) highestWindowTop = winTop + LINTEL_HEIGHT

        // Clean shaded horizontal sun-visor fins on south/street-facing multi-story institutional facades
        const visorLeftClear = corners.leftConcave ? Math.min(half * 0.45, 0.58 * corners.leftMiter) : 0.06
        const visorRightClear = corners.rightConcave ? Math.min(half * 0.45, 0.58 * corners.rightMiter) : 0.06
        const allowSunVisor =
          !isGrandstand &&
          subtype !== 'sanctuary' &&
          floors >= 2 &&
          detailed &&
          (isStreetFacing || isSouthFacing) &&
          style === 'office' &&
          !(floor === 0 && i === entryBayIdx) &&
          u - width * 0.5 - 0.11 >= -half + visorLeftClear &&
          u + width * 0.5 + 0.11 <= half - visorRightClear &&
          (!hasSuiteFrontage || winTop + LINTEL_HEIGHT >= 5.75) &&
          (floor + 1 >= floors || winTop + LINTEL_HEIGHT + 0.22 < (floor + 1) * floorPitch + 0.1)
        if (allowSunVisor) {
          emitSunVisorFin(shell, pos, u, width, winTop, availHead, isFlat, palette.frame)
        }
      }
    }

    // 7. Rear/side recessed institutional service door in its dedicated bay
    if (hasServiceDoor && !blocked && !hasSuiteFrontage) {
      const yBot = Math.min(-0.04, map.height(...loc(serviceDoorU, 0)) - y - 0.08)
      emitServiceDoor(shell, batch, wall, serviceDoorU, yBot, palette.frame, '#525862', palette.frame)
      occupiedSpans.push([serviceDoorU - 0.68, serviceDoorU + 0.68])
    }

    // 8. Gable end louvered accent vents on pitched-roof schools, kindergartens & church sanctuaries
    if (!blocked && !isFlat && w >= 4.4 && (prominent || yard < 28) && wall.runs.length > 0) {
      let peakH = -Infinity
      let peakU = 0
      let minRunH = Infinity
      for (const [u0, u1, h0, h1] of wall.runs) {
        if (h0 > peakH) {
          peakH = h0
          peakU = u0
        }
        if (h1 > peakH) {
          peakH = h1
          peakU = u1
        }
        if (h0 < minRunH) minRunH = h0
        if (h1 < minRunH) minRunH = h1
      }
      // Verify genuine pitched gable peak well above eave line and well above highest wall windows
      if (peakH - minRunH >= 0.95 && Math.abs(peakU) < half - 0.95) {
        const ventW = subtype === 'sanctuary' ? 0.94 : 0.78
        const ventH = subtype === 'sanctuary' ? 0.78 : 0.62
        const rakeHead = headroom(peakU, ventW + 0.28)
        const ventCy = rakeHead - 0.28 - ventH * 0.5
        const minVentBot = Math.max(minRunH + 0.2, highestWindowTop + 0.28)
        if (ventCy - ventH * 0.5 >= minVentBot && ventCy + ventH * 0.5 <= rakeHead - 0.24) {
          const [gx, gy, gz] = pos(peakU, ventCy, 0.02)
          placeGableVent(batch, gx, gy, gz, yaw, ventW, ventH, palette.trim)
        }
      }
    }

    // 9. Tucked utility electrical cabinet along a quiet rear/side institutional wall (max 1 per larger campus building)
    if (
      !ctx.state.hasUtilityBox &&
      !blocked &&
      !hasSuiteFrontage &&
      !prominent &&
      !isGrandstand &&
      metrics.absArea > 320 &&
      w >= 8.5 &&
      yard > 2.8 &&
      hashUnit(metrics.seed, 751) < 0.58
    ) {
      const uu = half - 1.65
      const [ux, uz] = loc(uu, 0.64)
      if (isClearCampusGround(ctx, ux, uz, 1.65, true, 0.48)) {
        placeUtilityBox(batch, ux, map.height(ux, uz), uz, yaw, 0.92, 1.15, 0.68, '#55645b')
        ctx.state.hasUtilityBox = true
      }
    }

    // 10. Clean corner downspouts deduplicated via ctx.state.downspouts (strictly clear of windows, canopies, pilasters & concave corners)
    if (!blocked && ctx.state.downspoutCount < 3 && w >= 6.5) {
      const prefSide = wall.edgeIndex % 2 === 0 ? -1 : 1
      for (const side of [prefSide, -prefSide] as const) {
        if (side < 0 ? corners.leftConcave : corners.rightConcave) continue
        const cornerPil = side < 0 ? pilasters[0] : pilasters[bayCount]
        const du = cornerPil
          ? cornerPil.u - side * (cornerPil.maxHalf + 0.12)
          : side * (half - 0.3)
        if (Math.abs(du) > half - 0.22) continue
        // Verify downspout (width 0.135m + margin) never intersects any window sill/lintel, canopy, entry or pilaster
        const hitsFeature = occupiedSpans.some(([oL, oR]) => du + 0.1 > oL && du - 0.1 < oR)
        if (hitsFeature) continue
        const eaveH = headroom(du, 0.4)
        if (eaveH <= 2.4 || eaveH >= 13.5) continue
        const [dx, dz] = loc(du, 0.02)
        const tooClose = ctx.state.downspouts.some(([ox, oz]) => (ox - dx) ** 2 + (oz - dz) ** 2 < 9.0)
        if (tooClose) continue
        const gY = map.height(dx, dz)
        const runH = y + eaveH - gY - (isFlat ? 0.15 : 0.26)
        if (runH > 2.0) {
          placeDownspout(batch, dx, gY, dz, yaw, runH, palette.coping)
          ctx.state.downspouts.push([dx, dz])
          ctx.state.downspoutCount++
          break
        }
      }
    }
  },

  decorateLot(ctx: BuildingContext): void {
    const { lot, metrics, frontEdge, palette, batch, map } = ctx
    if (!frontEdge || frontEdge.width < 6.8 || lot.type === 'grandstand') return
    if (blockedFrontStates.has(ctx.state) || hasRetailSuiteOnEdge(ctx, frontEdge)) return

    const { mx, mz, width: w, s, c, yaw } = frontEdge
    const half = w * 0.5
    const yard = map.closest(mx, mz, 0).margin
    if (yard < 3.2 || yard > 30) return

    const subtype = getCivicSubtype(lot)
    const { bayCount, bayPitch } = computeBayGrid(w, subtype, true)
    const fallbackEntryU = -half + (Math.floor(bayCount / 2) + 0.5) * bayPitch
    const entryU = frontEntryCenterByState.get(ctx.state) ?? fallbackEntryU
    const loc = (u: number, t: number): Point2 => [mx + u * c + t * s, mz - u * s + t * c]

    // 1. Flanking outer campus plaza planter pair framing deeper entry approaches (strictly within ±(half - 0.65) & clear of walkways/parking/drives)
    if (yard > 5.4 && w >= 9.5) {
      const plazaT = Math.min(3.4, yard - 2.1)
      const maxSymSpread = Math.min(half - 0.65 - entryU, entryU + half - 0.65)
      const planterSpread = Math.min(maxSymSpread, Math.max(2.2, bayPitch * 0.54))
      if (plazaT >= 2.1 && planterSpread >= 2.05) {
        const pCol = subtype === 'sanctuary' ? palette.trim : palette.wainscot
        for (const side of [-1, 1] as const) {
          const pu = entryU + side * planterSpread
          if (Math.abs(pu) > half - 0.65) continue
          const [px, pz] = loc(pu, plazaT)
          if (isClearCampusGround(ctx, px, pz, 1.55, true, 0.52)) {
            placePlanter(batch, px, map.height(px, pz), pz, yaw, 0.9, 0.66, 0.9, pCol)
          }
        }
      }
    }

    // 2. Tasteful protective campus entry / drop-off bollards strictly clear of walkways, drives, parking & asphalt
    if (w >= 9.5 && yard > 3.2 && yard < 24) {
      const bollardT = Math.min(2.15, yard - 1.65)
      if (bollardT >= 1.35) {
        const bollardCol = subtype === 'school' ? '#b88d44' : palette.frame
        const offsets = w >= 15 ? [2.15, 3.85] : [2.15]
        for (const off of offsets) {
          for (const side of [-1, 1] as const) {
            const bu = entryU + side * off
            if (Math.abs(bu) > half - 0.55) continue
            const [bx, bz] = loc(bu, bollardT)
            if (isClearCampusGround(ctx, bx, bz, 1.55, true, 0.24)) {
              placeBollard(batch, bx, map.height(bx, bz), bz, bollardCol, 0.9, 0.18)
            }
          }
        }
      }
    }

    // 3. Tidy institutional campus litter bin tucked off to one side of larger campus approaches (strictly within ±(half - 0.65))
    if (metrics.absArea > 450 && yard > 3.6 && yard < 26 && w >= 11) {
      const prefSide = hashUnit(metrics.seed, 719) < 0.5 ? -1 : 1
      for (const side of [prefSide, -prefSide] as const) {
        const tu = entryU + side * Math.min(3.2, bayPitch * 0.72)
        if (Math.abs(tu) > half - 0.65) continue
        const [tx, tz] = loc(tu, 1.48)
        if (isClearCampusGround(ctx, tx, tz, 1.6, true, 0.4)) {
          placeTrashBin(batch, tx, map.height(tx, tz), tz, yaw, palette.frame)
          break
        }
      }
    }
  },
}
