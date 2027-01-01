import * as T from 'three'
import type { Batches } from '../batch.ts'
import type { Vertex } from '../roof.ts'
import { hashUnit, toneColor, type SurfaceWriter, type WallContext, type WallEdge } from './contract.ts'
import { placeWallSconce } from './microProps.ts'

export type WindowStyle = 'residential' | 'storefront' | 'office' | 'clerestory'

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

/**
 * Emit a 3D wall-aligned architectural box directly into the merged cell Surface
 * using the right-handed wall frame (u = along wall right, h = height above base, t = outward).
 */
export function emitWallBox(
  surface: SurfaceWriter,
  pos: (u: number, h: number, t: number) => Vertex,
  u0: number,
  u1: number,
  h0: number,
  h1: number,
  t0: number,
  t1: number,
  hex: string,
  opts?: {
    frontShade?: number
    sideShade?: number
    topShade?: number
    bottomShade?: number
    skipBack?: boolean
    skipBottom?: boolean
    skipTop?: boolean
    skipFront?: boolean
    skipLeft?: boolean
    skipRight?: boolean
  },
) {
  const fCol = shadeTone(hex, opts?.frontShade ?? 1.0)
  const fLo = shadeTone(hex, (opts?.frontShade ?? 1.0) * 0.91)
  const sCol = shadeTone(hex, opts?.sideShade ?? 0.84)
  const sLo = shadeTone(hex, (opts?.sideShade ?? 0.84) * 0.88)
  const tCol = shadeTone(hex, opts?.topShade ?? 1.03)
  const bCol = shadeTone(hex, opts?.bottomShade ?? 0.56)

  const a0 = pos(u0, h0, t1),
    b0 = pos(u1, h0, t1),
    c0 = pos(u1, h1, t1),
    d0 = pos(u0, h1, t1)
  const a1 = pos(u0, h0, t0),
    b1 = pos(u1, h0, t0),
    c1 = pos(u1, h1, t0),
    d1 = pos(u0, h1, t0)

  if (!opts?.skipFront) surface.quad(a0, b0, c0, d0, fLo, fCol)
  if (!opts?.skipBack) surface.quad(b1, a1, d1, c1, sLo, sCol)
  // Right (+u) and Left (-u)
  if (!opts?.skipRight) surface.quad(b0, b1, c1, c0, sLo, sCol)
  if (!opts?.skipLeft) surface.quad(a1, a0, d0, d1, sLo, sCol)
  // Top (+h) and Bottom (-h)
  if (!opts?.skipTop) surface.quad(d0, c0, c1, d1, tCol, tCol)
  if (!opts?.skipBottom) surface.quad(a1, b1, b0, a0, bCol, bCol)
}

export interface RecessedWindowOptions {
  u: number
  cy: number
  width: number
  height: number
  style: WindowStyle
  frameColor: string
  trimColor: string
  glassColor: string
  shutterColor?: string
  isBright: boolean
  detailed: boolean
  seed: number
  shutters?: boolean
  kickplateColor?: string
  kickplateHeight?: number
}

/**
 * Emits a deeply recessed 3D architectural window assembly directly into the
 * cell's merged shell + glass meshes (zero extra draw calls, exact jamb thickness
 * at any aspect ratio, true shadow-casting lintel/sill/casing, PMREM glazing).
 */
export function emitRecessedWindow(
  shell: SurfaceWriter,
  lit: SurfaceWriter,
  wall: WallContext,
  opts: RecessedWindowOptions,
) {
  if (wall.replaced || wall.parkway || wall.refaced) return
  const { pos } = wall
  const {
    u,
    cy,
    width,
    height,
    style,
    frameColor,
    trimColor,
    glassColor,
    isBright,
    detailed,
    seed,
  } = opts
  const l = u - width * 0.5
  const r = u + width * 0.5
  const low = cy - height * 0.5
  const hi = cy + height * 0.5

  const isStorefront = style === 'storefront'
  const isOffice = style === 'office'
  const casingW = isStorefront ? 0.095 : isOffice ? 0.085 : 0.105
  const revealDepth = detailed ? (isStorefront ? 0.17 : 0.135) : 0.09
  const glassT = 0.042

  // 1. Deeply shadowed 3D inner reveal jambs (non-overlapping with outer casing / lintel / sill!)
  const revealCol = shadeTone(frameColor, 0.58)
  const soffitCol = shadeTone(frameColor, 0.42)
  // Left inner jamb (faces +u)
  shell.quad(pos(l, low, revealDepth), pos(l, low, glassT), pos(l, hi, glassT), pos(l, hi, revealDepth), revealCol, soffitCol)
  // Right inner jamb (faces -u)
  shell.quad(pos(r, low, glassT), pos(r, low, revealDepth), pos(r, hi, revealDepth), pos(r, hi, glassT), revealCol, soffitCol)

  // 2. Raised 3D outer casing surround (zero coplanar overlap with reveal jambs, lintel, or sill)
  const outerCol = isStorefront || isOffice ? frameColor : trimColor
  if (!detailed) {
    // Lean recessed casing for rear/side walls: top soffit + flat outer trim ring + projecting sill
    shell.quad(pos(l, hi, glassT), pos(r, hi, glassT), pos(r, hi, revealDepth), pos(l, hi, revealDepth), soffitCol, soffitCol)
    const trimCol = toneColor(outerCol)
    const trimLo = shadeTone(outerCol, 0.88)
    shell.quad(pos(l - casingW, low, revealDepth), pos(l, low, revealDepth), pos(l, hi + casingW, revealDepth), pos(l - casingW, hi + casingW, revealDepth), trimLo, trimCol)
    shell.quad(pos(r, low, revealDepth), pos(r + casingW, low, revealDepth), pos(r + casingW, hi + casingW, revealDepth), pos(r, hi + casingW, revealDepth), trimLo, trimCol)
    shell.quad(pos(l, hi, revealDepth), pos(r, hi, revealDepth), pos(r, hi + casingW, revealDepth), pos(l, hi + casingW, revealDepth), trimCol, trimCol)
    // Sill top face forms the recessed inner sill bed cleanly at h = low
    emitWallBox(shell, pos, l - casingW - 0.02, r + casingW + 0.02, low - 0.085, low, 0.015, revealDepth + 0.04, trimColor, {
      skipBack: true,
      skipBottom: true,
      topShade: 0.84,
    })
  } else {
    // Full 3D projecting side jambs: skip inner faces (reveal already emitted) & terminate cleanly at [low, hi]
    emitWallBox(shell, pos, l - casingW, l, low, hi, 0.015, revealDepth, outerCol, {
      skipBack: true,
      skipRight: true,
      skipBottom: true,
      skipTop: true,
    })
    emitWallBox(shell, pos, r, r + casingW, low, hi, 0.015, revealDepth, outerCol, {
      skipBack: true,
      skipLeft: true,
      skipBottom: true,
      skipTop: true,
    })
    const headExtra = !isStorefront ? 0.055 : 0.015
    const headH = isStorefront ? 0.13 : 0.14
    // Head lintel underside forms the deep shadowed head soffit directly at h = hi (no duplicate quad!)
    emitWallBox(
      shell,
      pos,
      l - casingW - headExtra,
      r + casingW + headExtra,
      hi,
      hi + headH,
      0.015,
      revealDepth + 0.045,
      outerCol,
      { skipBack: true, bottomShade: 0.42 },
    )

    // Projecting sill (residential & office) or storefront kickplate bulkhead (top forms sill bed cleanly at h = low)
    if (isStorefront && opts.kickplateHeight && opts.kickplateHeight > 0.12) {
      const kh = opts.kickplateHeight
      emitWallBox(
        shell,
        pos,
        l - casingW,
        r + casingW,
        low - kh,
        low - 0.045,
        0.015,
        revealDepth + 0.03,
        opts.kickplateColor ?? trimColor,
        { skipBack: true, skipBottom: true, skipTop: true, frontShade: 0.92 },
      )
      emitWallBox(shell, pos, l - casingW, r + casingW, low - 0.045, low, 0.015, revealDepth + 0.04, frameColor, {
        skipBack: true,
        skipBottom: true,
        topShade: 0.78,
      })
    } else {
      const sillProj = revealDepth + 0.095
      const sillExtra = casingW + 0.065
      emitWallBox(shell, pos, l - sillExtra, r + sillExtra, low - 0.1, low, 0.015, sillProj, trimColor, {
        skipBack: true,
        topShade: 0.86,
        bottomShade: 0.48,
      })
    }
  }

  // 3. Recessed reflective PMREM glazing pane (warm lit at dusk/night, dark sky reflection in daylight)
  const gCol = toneColor(glassColor)
  const gLow = gCol.clone().multiplyScalar(isBright ? 0.56 : 0.68)
  lit.quad(pos(l, low, glassT), pos(r, low, glassT), pos(r, hi, glassT), pos(l, hi, glassT), gLow, gCol)

  // 4. Optional partially lowered interior window shade / blind behind mullions
  if (detailed && style !== 'clerestory') {
    const blindRoll = hashUnit(seed, Math.round(u * 13), Math.round(cy * 17))
    if (blindRoll < 0.68) {
      const blindDrop = height * (0.14 + 0.28 * hashUnit(seed, 31, Math.round(u * 19)))
      const blindHex = isBright ? '#dfb486' : '#585c70'
      const bTop = shadeTone(blindHex, 0.92)
      const bBot = shadeTone(blindHex, 0.72)
      lit.quad(
        pos(l + 0.02, hi - blindDrop, glassT + 0.01),
        pos(r - 0.02, hi - blindDrop, glassT + 0.01),
        pos(r - 0.02, hi - 0.01, glassT + 0.01),
        pos(l + 0.02, hi - 0.01, glassT + 0.01),
        bBot,
        bTop,
      )
    }
  }

  // 5. Recessed sash mullions & horizontal transom / meeting rail
  const mullT = glassT + 0.036
  const mullCol = isStorefront || isOffice ? frameColor : isBright ? frameColor : trimColor
  const mCol = toneColor(mullCol)
  const mLo = shadeTone(mullCol, 0.85)
  const panes = !detailed
    ? width > 1.15
      ? 2
      : 1
    : isStorefront
      ? Math.max(2, Math.min(4, Math.round(width / 1.45)))
      : width > 2.2
        ? 3
        : width > 0.95
          ? 2
          : 1
  for (let i = 1; i < panes; i++) {
    const mu = l + (width * i) / panes
    const mw = isStorefront ? 0.036 : 0.028
    if (detailed) {
      emitWallBox(shell, pos, mu - mw, mu + mw, low, hi, glassT, mullT, mullCol, {
        skipBack: true,
        skipTop: true,
        skipBottom: true,
      })
    } else {
      shell.quad(pos(mu - mw, low, mullT), pos(mu + mw, low, mullT), pos(mu + mw, hi, mullT), pos(mu - mw, hi, mullT), mLo, mCol)
    }
  }
  // Horizontal transom / meeting rail
  if (detailed && height > 0.9) {
    const barY = isStorefront ? hi - Math.min(0.56, height * 0.22) : cy + height * 0.16
    const bh = isStorefront ? 0.032 : 0.022
    shell.quad(pos(l, barY - bh, mullT + 0.004), pos(r, barY - bh, mullT + 0.004), pos(r, barY + bh, mullT + 0.004), pos(l, barY + bh, mullT + 0.004), mLo, mCol)
  }

  // 6. Optional articulated exterior louvered shutters on wide residential front windows
  if (opts.shutters && opts.shutterColor && detailed) {
    const sw = Math.min(0.36, Math.max(0.24, width * 0.16))
    for (const side of [-1, 1] as const) {
      const su0 = side < 0 ? l - casingW - sw - 0.02 : r + casingW + 0.02
      const su1 = su0 + sw
      emitWallBox(shell, pos, su0, su1, low - 0.02, hi + 0.04, 0.02, 0.078, opts.shutterColor, {
        skipBack: true,
        frontShade: 0.92,
      })
    }
  }
}

export interface RecessedGarageOptions {
  gx: number
  gw: number
  bottom: number
  high: number
  trimColor: string
  accentColor: string
  doorColor: string
  frameColor: string
  sconceColor: string
  doubleBayDivider: boolean
}

/**
 * Emits a sculpted deep-recessed residential garage portal with jamb casing,
 * projecting lintel beam, recessed sectional door panels, top transom lites,
 * and flanking architectural coach sconces.
 */
export function emitRecessedGarage(
  shell: SurfaceWriter,
  lit: SurfaceWriter,
  batch: Batches,
  wall: WallContext,
  opts: RecessedGarageOptions,
) {
  if (wall.replaced || wall.parkway || wall.refaced) return
  const { pos, yaw } = wall
  const { gx, gw, bottom, high, trimColor, accentColor, doorColor, frameColor, sconceColor } = opts
  const l = gx - gw * 0.5
  const r = gx + gw * 0.5
  const jambDepth = 0.23
  const doorT = 0.055

  // 1. Recessed shadow reveal jambs (non-overlapping with outer jambs & header soffit!)
  const innerCol = shadeTone(frameColor, 0.5)
  const soffitCol = shadeTone(frameColor, 0.38)
  shell.quad(pos(l, bottom, jambDepth), pos(l, bottom, doorT), pos(l, high, doorT), pos(l, high, jambDepth), innerCol, soffitCol)
  shell.quad(pos(r, bottom, doorT), pos(r, bottom, jambDepth), pos(r, high, jambDepth), pos(r, high, doorT), innerCol, soffitCol)

  // 2. Sculpted outer garage portal jamb columns & projecting header beam (zero coplanar faces)
  emitWallBox(shell, pos, l - 0.16, l, bottom, high, 0.015, jambDepth, trimColor, {
    skipBack: true,
    skipRight: true,
    skipBottom: true,
    skipTop: true,
  })
  emitWallBox(shell, pos, r, r + 0.16, bottom, high, 0.015, jambDepth, trimColor, {
    skipBack: true,
    skipLeft: true,
    skipBottom: true,
    skipTop: true,
  })
  emitWallBox(shell, pos, l - 0.22, r + 0.22, high, high + 0.19, 0.015, jambDepth + 0.09, trimColor, {
    skipBack: true,
    bottomShade: 0.38,
  })

  // 3. Recessed garage door leaf with vertical gradient & sectional panel reveals
  const dCol = toneColor(doorColor)
  const dLow = dCol.clone().multiplyScalar(0.68)
  shell.quad(pos(l, bottom, doorT), pos(r, bottom, doorT), pos(r, high, doorT), pos(l, high, doorT), dLow, dCol)
  // Horizontal sectional panel shadow grooves
  for (let j = 1; j <= 3; j++) {
    const gy = high - j * 0.54
    if (gy <= bottom + 0.22) break
    emitWallBox(shell, pos, l + 0.03, r - 0.03, gy - 0.018, gy + 0.018, doorT, doorT + 0.025, accentColor, {
      skipBack: true,
      frontShade: 0.72,
    })
  }
  // Vertical carriage panel stiles
  const cols = gw > 4.2 ? 4 : 2
  for (let i = 1; i < cols; i++) {
    const su = l + (gw * i) / cols
    emitWallBox(shell, pos, su - 0.02, su + 0.02, bottom + 0.08, high - 0.54, doorT, doorT + 0.02, accentColor, {
      skipBack: true,
      frontShade: 0.78,
    })
  }
  // Optional center masonry/trim divider column on wide two-car garages
  if (gw > 4.2 && opts.doubleBayDivider) {
    emitWallBox(shell, pos, gx - 0.06, gx + 0.06, bottom, high, doorT, jambDepth - 0.04, trimColor, {
      skipBack: true,
      skipTop: true,
      skipBottom: true,
    })
  }

  // 4. Recessed top transom glass lites (rendered into lit glass mesh for sky reflection!)
  const liteCount = gw > 4.3 ? 8 : 4
  const liteSpan = gw - 0.3
  const paneCol = toneColor('#4a546d')
  const paneLow = paneCol.clone().multiplyScalar(0.55)
  for (let j = 0; j < liteCount; j++) {
    const lu = gx + ((j + 0.5) / liteCount - 0.5) * liteSpan
    const lw = liteSpan / liteCount - 0.1
    if (lw < 0.16) continue
    // Dark recessed lite bezel
    emitWallBox(shell, pos, lu - lw * 0.5 - 0.02, lu + lw * 0.5 + 0.02, high - 0.43, high - 0.14, doorT, doorT + 0.026, frameColor, {
      skipBack: true,
      frontShade: 0.65,
    })
    lit.quad(
      pos(lu - lw * 0.5, high - 0.41, doorT + 0.03),
      pos(lu + lw * 0.5, high - 0.41, doorT + 0.03),
      pos(lu + lw * 0.5, high - 0.16, doorT + 0.03),
      pos(lu - lw * 0.5, high - 0.16, doorT + 0.03),
      paneLow,
      paneCol,
    )
  }

  // 5. Flanking coach lanterns via instanced kit sconce + time-of-day glow (guarded within wall bounds & eave headroom)
  for (const side of [-1, 1] as const) {
    const su = gx + side * (gw * 0.5 + 0.24)
    if (Math.abs(su) > wall.half - 0.16) continue
    if (wall.headroom(su, 0.24) < high - 0.05) continue
    const [sx, sy, sz] = pos(su, high - 0.3, 0.02)
    placeWallSconce(batch, sx, sy, sz, yaw, 0.18, 0.34, 0.2, sconceColor, '#ffd592')
  }
}

export interface ParapetOptions {
  height: number
  thickness: number
  wallColor: string
  copingColor: string
  corniceColor: string
  /** Primary front OSM wall edge matched geometrically against decoded LiDAR roof edges. */
  frontEdge?: WallEdge
  pedimentBoost?: number
}

/**
 * Tests whether a decoded LiDAR roof perimeter edge aligns geometrically with
 * a given OSM wall edge (independent of plan vs roof winding or split roof vertices).
 */
export function roofEdgeMatchesWall(a: Vertex, p: Vertex, wall: WallEdge): boolean {
  const dx = p[0] - a[0]
  const dz = p[2] - a[2]
  const len = Math.hypot(dx, dz)
  if (len < 0.35) return false
  const ox = dz / len
  const oz = -dx / len
  if (ox * wall.s + oz * wall.c < 0.86) return false
  const rmx = (a[0] + p[0]) * 0.5
  const rmz = (a[2] + p[2]) * 0.5
  const perp = Math.abs((rmx - wall.mx) * wall.s + (rmz - wall.mz) * wall.c)
  if (perp > 0.45) return false
  const along = Math.abs((rmx - wall.mx) * wall.c - (rmz - wall.mz) * wall.s)
  return along <= wall.width * 0.5 + 0.5
}

/**
 * Walks a flat commercial/retail building's decoded LiDAR roof perimeter and
 * extrudes a true 3D architectural parapet wall, stepped exterior cornice band,
 * metallic coping cap, interior roof return wall, and closed pediment end-caps.
 */
export function emitParapet(
  shell: SurfaceWriter,
  points: Vertex[],
  perimeter: number,
  canOwnEdge: (edgeIdx: number) => boolean,
  opts: ParapetOptions,
) {
  const wallCol = toneColor(opts.wallColor)
  const wallShade = shadeTone(opts.wallColor, 0.84)
  const innerCol = shadeTone(opts.wallColor, 0.72)
  const corniceCol = toneColor(opts.corniceColor)
  const corniceTop = shadeTone(opts.corniceColor, 1.03)
  const corniceSoffit = shadeTone(opts.corniceColor, 0.54)
  const copingCol = toneColor(opts.copingColor)
  const copingTop = shadeTone(opts.copingColor, 1.05)
  const copingSoffit = shadeTone(opts.copingColor, 0.56)

  const thickness = opts.thickness
  const lip = 0.11
  const capLip = lip + 0.03
  const capH = 0.075

  // Precompute owned edges and their target parapet heights so raised front
  // pediments and open transitions emit closed vertical end-caps cleanly.
  const edgeHeights = new Float32Array(perimeter)
  for (let i = 0; i < perimeter; i++) {
    if (!canOwnEdge(i)) continue
    const a = points[i]
    const p = points[(i + 1) % perimeter]
    const len = Math.hypot(p[0] - a[0], p[2] - a[2])
    if (len < 0.35 || Math.abs(p[1] - a[1]) > 0.18) continue
    const isBoosted = Boolean(opts.pedimentBoost && opts.frontEdge && roofEdgeMatchesWall(a, p, opts.frontEdge))
    edgeHeights[i] = opts.height + (isBoosted ? opts.pedimentBoost! : 0)
  }

  for (let i = 0; i < perimeter; i++) {
    const h = edgeHeights[i]
    if (h <= 0) continue
    const j = (i + 1) % perimeter
    const a = points[i]
    const p = points[j]
    const dx = p[0] - a[0]
    const dz = p[2] - a[2]
    const len = Math.hypot(dx, dz)

    // All roofs in roofs.bin have positive winding -> outward horizontal normal is (dz/len, -dx/len)
    const ox = dz / len
    const oz = -dx / len
    const ix = -ox
    const iz = -oz

    const topA = a[1] + h
    const topP = p[1] + h

    // 1. Outer raised stucco parapet wall (facing outward)
    shell.quad(
      [p[0], p[1] - 0.05, p[2]],
      [a[0], a[1] - 0.05, a[2]],
      [a[0], topA, a[2]],
      [p[0], topP, p[2]],
      wallShade,
      wallCol,
    )

    // 2. Inner parapet return wall facing roof deck (solid sunken commercial roof!)
    const ia0: Vertex = [a[0] + ix * thickness, a[1] - 0.05, a[2] + iz * thickness]
    const ip0: Vertex = [p[0] + ix * thickness, p[1] - 0.05, p[2] + iz * thickness]
    const ia1: Vertex = [a[0] + ix * thickness, topA, a[2] + iz * thickness]
    const ip1: Vertex = [p[0] + ix * thickness, topP, p[2] + iz * thickness]
    shell.quad(ia0, ip0, ip1, ia1, innerCol, wallShade)

    // 3. Projecting stepped cornice molding near top of parapet (front + top + soffit)
    const cBotA = topA - 0.24
    const cBotP = topP - 0.24
    const cTopA = topA - 0.06
    const cTopP = topP - 0.06
    const oa0: Vertex = [a[0] + ox * lip, cBotA, a[2] + oz * lip]
    const op0: Vertex = [p[0] + ox * lip, cBotP, p[2] + oz * lip]
    const oa1: Vertex = [a[0] + ox * lip, cTopA, a[2] + oz * lip]
    const op1: Vertex = [p[0] + ox * lip, cTopP, p[2] + oz * lip]
    shell.quad(op0, oa0, oa1, op1, corniceCol, corniceCol)
    shell.quad(op1, oa1, [a[0], cTopA, a[2]], [p[0], cTopP, p[2]], corniceTop, corniceTop)
    shell.quad([p[0], cBotP, p[2]], [a[0], cBotA, a[2]], oa0, op0, corniceSoffit, corniceSoffit)

    // 4. Sheet-metal coping cap spanning outer overhang, top deck, underside drip & inner lip
    const coa0: Vertex = [a[0] + ox * capLip, topA - 0.02, a[2] + oz * capLip]
    const cop0: Vertex = [p[0] + ox * capLip, topP - 0.02, p[2] + oz * capLip]
    const coa1: Vertex = [a[0] + ox * capLip, topA + capH, a[2] + oz * capLip]
    const cop1: Vertex = [p[0] + ox * capLip, topP + capH, p[2] + oz * capLip]
    const cia0: Vertex = [a[0] + ix * (thickness + 0.03), topA - 0.02, a[2] + iz * (thickness + 0.03)]
    const cip0: Vertex = [p[0] + ix * (thickness + 0.03), topP - 0.02, p[2] + iz * (thickness + 0.03)]
    const cia1: Vertex = [a[0] + ix * (thickness + 0.03), topA + capH, a[2] + iz * (thickness + 0.03)]
    const cip1: Vertex = [p[0] + ix * (thickness + 0.03), topP + capH, p[2] + iz * (thickness + 0.03)]
    shell.quad(cop0, coa0, coa1, cop1, copingCol, copingCol)
    shell.quad([p[0], topP - 0.02, p[2]], [a[0], topA - 0.02, a[2]], coa0, cop0, copingSoffit, copingSoffit)
    shell.quad(cop1, coa1, cia1, cip1, copingTop, copingTop)
    shell.quad(cia0, cip0, cip1, cia1, copingCol, copingCol)

    // 5. Closed vertical end-caps where a raised pediment or partial parapet meets a lower/absent neighbor
    const prevH = edgeHeights[(i + perimeter - 1) % perimeter]
    if (h > prevH + 0.04) {
      const lowA = a[1] + prevH
      shell.quad(
        [a[0], lowA, a[2]],
        [a[0] + ix * thickness, lowA, a[2] + iz * thickness],
        [a[0] + ix * thickness, topA + capH, a[2] + iz * thickness],
        [a[0], topA + capH, a[2]],
        wallShade,
        wallCol,
      )
    }
    const nextH = edgeHeights[j]
    if (h > nextH + 0.04) {
      const lowP = p[1] + nextH
      shell.quad(
        [p[0] + ix * thickness, lowP, p[2] + iz * thickness],
        [p[0], lowP, p[2]],
        [p[0], topP + capH, p[2]],
        [p[0] + ix * thickness, topP + capH, p[2] + iz * thickness],
        wallShade,
        wallCol,
      )
    }
  }
}

/**
 * Architectural vertical stucco pilaster with plinth base and stepped capital.
 */
export function emitPilaster(
  shell: SurfaceWriter,
  wall: WallContext,
  u: number,
  yBottom: number,
  yTop: number,
  width: number,
  depth: number,
  shaftColor: string,
  plinthColor: string,
  capColor: string,
) {
  if (wall.replaced || wall.parkway || wall.refaced || yTop - yBottom < 1.6) return
  const { pos } = wall
  const hw = width * 0.5
  const plinthTop = Math.min(yTop - 0.6, yBottom + 0.92)
  // Plinth base
  emitWallBox(shell, pos, u - hw - 0.04, u + hw + 0.04, yBottom, plinthTop, 0.01, depth + 0.045, plinthColor, {
    skipBack: true,
    skipBottom: true,
  })
  // Main pilaster shaft
  emitWallBox(shell, pos, u - hw, u + hw, plinthTop, yTop - 0.16, 0.01, depth, shaftColor, {
    skipBack: true,
    skipBottom: true,
  })
  // Stepped capital block
  emitWallBox(shell, pos, u - hw - 0.05, u + hw + 0.05, yTop - 0.16, yTop, 0.01, depth + 0.055, capColor, {
    skipBack: true,
  })
}

/**
 * Ground-level textured masonry wainscot + sloped cap band along a commercial wall.
 */
export function emitWainscot(
  shell: SurfaceWriter,
  wall: WallContext,
  u0: number,
  u1: number,
  yBottom: number,
  height: number,
  depth: number,
  wainscotColor: string,
  capColor: string,
) {
  if (wall.replaced || wall.parkway || wall.refaced || u1 - u0 < 0.8) return
  const { pos } = wall
  const yTop = yBottom + height
  emitWallBox(shell, pos, u0, u1, yBottom, yTop, 0.01, depth, wainscotColor, {
    skipBack: true,
    skipBottom: true,
    frontShade: 0.9,
  })
  emitWallBox(shell, pos, u0 - 0.02, u1 + 0.02, yTop, yTop + 0.085, 0.01, depth + 0.035, capColor, {
    skipBack: true,
  })
}

/**
 * Recessed commercial steel rear/side service door with overhead wall-pack sconce.
 */
export function emitServiceDoor(
  shell: SurfaceWriter,
  batch: Batches,
  wall: WallContext,
  u: number,
  yBottom: number,
  frameColor: string,
  doorColor: string,
  sconceColor: string,
) {
  if (wall.replaced || wall.parkway || wall.refaced) return
  const { pos, yaw } = wall
  const w = 1.06
  const h = 2.16
  const l = u - w * 0.5
  const r = u + w * 0.5
  const reveal = 0.14
  // Outer steel jamb surround + threshold step
  emitWallBox(shell, pos, l - 0.08, l, yBottom, yBottom + h + 0.08, 0.015, reveal, frameColor, { skipBack: true, skipBottom: true })
  emitWallBox(shell, pos, r, r + 0.08, yBottom, yBottom + h + 0.08, 0.015, reveal, frameColor, { skipBack: true, skipBottom: true })
  emitWallBox(shell, pos, l - 0.1, r + 0.1, yBottom + h, yBottom + h + 0.11, 0.015, reveal + 0.03, frameColor, { skipBack: true })
  // Recessed steel door leaf + kickplate + panic bar handle
  emitWallBox(shell, pos, l, r, yBottom, yBottom + h, 0.015, 0.055, doorColor, { skipBack: true, skipBottom: true, frontShade: 0.86 })
  emitWallBox(shell, pos, l + 0.05, r - 0.05, yBottom + 0.02, yBottom + 0.34, 0.055, 0.072, '#8b9099', { skipBack: true })
  emitWallBox(shell, pos, l + 0.14, r - 0.14, yBottom + 0.96, yBottom + 1.03, 0.055, 0.105, '#c2c6cc', { skipBack: true })
  // Overhead commercial wall-pack security sconce
  const [sx, sy, sz] = pos(u, yBottom + h + 0.34, 0.02)
  placeWallSconce(batch, sx, sy, sz, yaw, 0.28, 0.22, 0.18, sconceColor, '#ffe2a6')
}

export interface RoofSamplePad {
  x: number
  y: number
  z: number
  normalY: number
  triArea: number
}

function pointSegDist2D(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax
  const dz = bz - az
  const l2 = dx * dx + dz * dz
  if (l2 < 1e-8) return Math.hypot(px - ax, pz - az)
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2))
  return Math.hypot(px - (ax + t * dx), pz - (az + t * dz))
}

/**
 * Samples guaranteed-interior surface points directly on decoded LiDAR roof
 * triangles, enforcing strict clearance from every perimeter edge so rooftop
 * HVAC RTUs and vents sit flush on L-shaped/concave roofs and never float or overhang.
 */
export function sampleRoofPads(
  points: Vertex[],
  indices: Uint16Array,
  perimeter: number,
  opts: {
    flatOnly: boolean
    minInsetM: number
    minSpacingM: number
    maxCount: number
    seed: number
  },
): RoofSamplePad[] {
  const candidates: RoofSamplePad[] = []
  const minNormalY = opts.flatOnly ? 0.985 : 0.72
  const minTriArea = opts.flatOnly ? 4.0 : 2.2

  function minPerimeterClearance(x: number, z: number): number {
    let best = Infinity
    for (let i = 0; i < perimeter; i++) {
      const a = points[i]
      const b = points[(i + 1) % perimeter]
      const d = pointSegDist2D(x, z, a[0], a[2], b[0], b[2])
      if (d < best) best = d
    }
    return best
  }

  for (let i = 0; i < indices.length; i += 3) {
    const a = points[indices[i]]
    const p = points[indices[i + 1]]
    const q = points[indices[i + 2]]
    const nx = (p[1] - a[1]) * (q[2] - a[2]) - (p[2] - a[2]) * (q[1] - a[1])
    const ny = (p[2] - a[2]) * (q[0] - a[0]) - (p[0] - a[0]) * (q[2] - a[2])
    const nz = (p[0] - a[0]) * (q[1] - a[1]) - (p[1] - a[1]) * (q[0] - a[0])
    const mag = Math.hypot(nx, ny, nz)
    if (mag < 1e-5) continue
    const normalY = Math.abs(ny) / mag
    const triArea = Math.abs(ny) * 0.5
    if (normalY < minNormalY || triArea < minTriArea) continue

    // Try centroid plus 3 inward-biased barycentric probes on large roof triangles
    const barys: [number, number, number][] =
      triArea > 28
        ? [
            [0.333, 0.333, 0.334],
            [0.56, 0.22, 0.22],
            [0.22, 0.56, 0.22],
            [0.22, 0.22, 0.56],
          ]
        : [[0.333, 0.333, 0.334]]

    for (const [u, v, w] of barys) {
      const x = a[0] * u + p[0] * v + q[0] * w
      const y = a[1] * u + p[1] * v + q[1] * w
      const z = a[2] * u + p[2] * v + q[2] * w
      if (minPerimeterClearance(x, z) >= opts.minInsetM) {
        candidates.push({ x, y, z, normalY, triArea })
      }
    }
  }

  if (!candidates.length) return []

  // Deterministic shuffle weighted toward larger roof triangles
  candidates.sort((a, b) => {
    const ka = b.triArea * 0.04 + hashUnit(opts.seed, Math.round(b.x * 3), Math.round(b.z * 3))
    const kb = a.triArea * 0.04 + hashUnit(opts.seed, Math.round(a.x * 3), Math.round(a.z * 3))
    return ka - kb
  })

  const chosen: RoofSamplePad[] = []
  const minSp2 = opts.minSpacingM * opts.minSpacingM
  for (const c of candidates) {
    if (chosen.length >= opts.maxCount) break
    if (chosen.some((o) => (o.x - c.x) ** 2 + (o.z - c.z) ** 2 < minSp2)) continue
    chosen.push(c)
  }
  return chosen
}
