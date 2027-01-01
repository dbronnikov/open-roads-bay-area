import {
  hashPick,
  hashRange,
  hashUnit,
  toneColor,
  type ArchetypePalette,
  type BuildingArchetype,
  type BuildingContext,
  type BuildingMetrics,
  type WallContext,
} from '../contract.ts'
import { emitRecessedWindow, emitWainscot, emitWallBox, sampleRoofPads } from '../grammar.ts'
import {
  placeAcCondenser,
  placeAwningSlope,
  placeCanopyBlade,
  placeDownspout,
  placeMailbox,
  placePlanter,
  placeRoofVent,
  placeWallSconce,
} from '../microProps.ts'
import type { Plot } from '../../ground.ts'
import type { Lot } from '../../map.ts'

// Authentic South Bay / Milpitas California mobile-home park palettes
// (Friendly Village & Milpitas Mobile Home Park — ACESFilmic-balanced)
const MOBILE_HOME_PALETTES: readonly ArchetypePalette[] = [
  // 1. Sun-bleached cream siding + crisp white trim + coastal teal door & awning
  {
    wall: '#dfd4c2',
    accent: '#b4a795',
    trim: '#f4efe4',
    door: '#346166',
    garage: '#c4b8a6',
    frame: '#4c525a',
    awning: '#2f656a',
    signBg: '#3c424a',
    signGlow: '#ffd89a',
    coping: '#8b8379',
    wainscot: '#a79e90',
  },
  // 2. Pale coastal blue-gray + crisp white trim + burgundy shutters & slate awning
  {
    wall: '#bcc8d0',
    accent: '#7f919e',
    trim: '#eef1f4',
    door: '#7d4044',
    garage: '#9eaab2',
    frame: '#464f5a',
    awning: '#435a6e',
    signBg: '#39424d',
    signGlow: '#ffd89a',
    coping: '#75828c',
    wainscot: '#8e9ba4',
  },
  // 3. Mint-sage siding + ivory corner trim + deep eucalyptus/teal shutters & awning
  {
    wall: '#bfcdc0',
    accent: '#7f9485',
    trim: '#f1ede4',
    door: '#3a5a52',
    garage: '#9faea1',
    frame: '#464f4d',
    awning: '#3e6358',
    signBg: '#3a4440',
    signGlow: '#ffd89a',
    coping: '#768479',
    wainscot: '#91a194',
  },
  // 4. Warm sand/tan + soft cream trim + California burgundy shutters & awning
  {
    wall: '#d6c1a7',
    accent: '#9d846d',
    trim: '#efe5d6',
    door: '#7e403d',
    garage: '#b8a28b',
    frame: '#4d4644',
    awning: '#7b3c41',
    signBg: '#423938',
    signGlow: '#ffd89a',
    coping: '#806e60',
    wainscot: '#9e8b7a',
  },
  // 5. Sun-bleached buttercream + contrasting dark espresso corner trim + coastal teal/slate
  {
    wall: '#ded2b8',
    accent: '#8d8170',
    trim: '#554f4a',
    door: '#375a66',
    garage: '#bfb39b',
    frame: '#474950',
    awning: '#465868',
    signBg: '#3c3a3a',
    signGlow: '#ffd89a',
    coping: '#6e665f',
    wainscot: '#9d9281',
  },
  // 6. Pale coastal seafoam-gray + crisp white trim + coastal teal shutters & awning
  {
    wall: '#c5d0cd',
    accent: '#839592',
    trim: '#f2f4f2',
    door: '#315d65',
    garage: '#a5b2af',
    frame: '#4b5356',
    awning: '#32636b',
    signBg: '#394345',
    signGlow: '#ffd89a',
    coping: '#788684',
    wainscot: '#94a29f',
  },
  // 7. Warm desert sand/putty + contrasting dark slate corner trim + burgundy shutters & awning
  {
    wall: '#cfc3b4',
    accent: '#8f8479',
    trim: '#4c525c',
    door: '#804246',
    garage: '#b2a79a',
    frame: '#444a53',
    awning: '#763c43',
    signBg: '#3a3e46',
    signGlow: '#ffd89a',
    coping: '#6a6868',
    wainscot: '#958c82',
  },
  // 8. Soft California sand-cream + off-white trim + coastal slate shutters & awning
  {
    wall: '#dac8b6',
    accent: '#a28a78',
    trim: '#f3eadc',
    door: '#445568',
    garage: '#bda996',
    frame: '#4c4c54',
    awning: '#46586c',
    signBg: '#413d42',
    signGlow: '#ffd89a',
    coping: '#827166',
    wainscot: '#a59485',
  },
]

const DARK_CORNER_TRIMS = new Set(['#554f4a', '#4c525c'])
const WARM_GLASS = ['#ffc78c', '#ffd99e', '#f0b17f', '#ffd096']
const COOL_GLASS = ['#54668a', '#425375', '#586480', '#485f76']
const VENT_TONES = ['#8f959c', '#7c828b', '#a2a7ad']
const PLANTER_TONES = ['#b97c62', '#cbbca8', '#8d9b8e']
const MAILBOX_TONES = ['#3d4350', '#4f5a64', '#6b5349', '#e2dfd8']

/** Mobile-home windows use subtle brushed-aluminum/white frames even on dark-corner-trim palettes. */
function windowTrimFor(palette: ArchetypePalette): string {
  return DARK_CORNER_TRIMS.has(palette.trim) ? '#e4e7ea' : palette.trim
}

/** Deterministically selects the single best entry wall (street-facing or long side facing yard >= 2.0m). */
function selectEntryEdgeIndex(ctx: BuildingContext): number {
  const { edges, frontEdge, porchEdge, map, metrics } = ctx
  let bestIdx = -1
  let bestScore = -Infinity

  for (let i = 0; i < edges.length; i++) {
    const e = edges[i]
    if (e.width < 3.0) continue
    const edgeYard = map.closest(e.mx, e.mz, 0).margin
    if (edgeYard < 2.0) continue

    const streetFacing = e.score > 0.42 && edgeYard < 31
    let score = Math.min(e.width, 14) * 1.35
    if (streetFacing) score += 50
    if (e === porchEdge) score += 12
    if (e === frontEdge) score += 8
    if (e.score > 0.42) score += 16
    else if (e.score > -0.25) score += 9
    if (edgeYard >= 2.5 && edgeYard < 24) score += 6
    score += hashUnit(metrics.seed, e.i, 17) * 2.0

    if (score > bestScore) {
      bestScore = score
      bestIdx = i
    }
  }
  return bestIdx
}

/**
 * Computes concave inside-corner geometry at the -half (left) and +half (right) ends
 * of wall edge `edgeIdx` in `lot.plan ?? lot.ring`.
 * Returns whether each end is a concave (re-entrant) corner and the miter multiplier
 * `1 / tan(extAngle / 2)` needed for outward-projecting trim to stay strictly clear.
 */
function edgeCornerConcavity(
  ctx: BuildingContext,
  planEdgeIdx: number,
): { leftConcave: boolean; rightConcave: boolean; leftMiter: number; rightMiter: number } {
  const plan = ctx.lot.plan ?? ctx.lot.ring
  const n = plan.length
  if (n < 3) return { leftConcave: false, rightConcave: false, leftMiter: 0, rightMiter: 0 }

  const areaSign = Math.sign(ctx.metrics.area) || 1
  // In houses.ts, vertex `i` sits at u = areaSign * half and vertex `(i+1)%n` sits at u = -areaSign * half.
  const vertAtRight = areaSign > 0 ? planEdgeIdx : (planEdgeIdx + 1) % n
  const vertAtLeft = areaSign > 0 ? (planEdgeIdx + 1) % n : planEdgeIdx

  function checkVertex(k: number): { concave: boolean; miter: number } {
    const prev = plan[(k + n - 1) % n]
    const curr = plan[k]
    const next = plan[(k + 1) % n]
    const e1x = curr[0] - prev[0]
    const e1z = curr[1] - prev[1]
    const e2x = next[0] - curr[0]
    const e2z = next[1] - curr[1]
    const l1 = Math.hypot(e1x, e1z)
    const l2 = Math.hypot(e2x, e2z)
    if (l1 < 1e-4 || l2 < 1e-4) return { concave: false, miter: 0 }
    const crossNorm = (e1x * e2z - e1z * e2x) / (l1 * l2)
    // Convex corners share areaSign; concave (re-entrant) corners oppose areaSign
    if (crossNorm * areaSign >= -0.06) return { concave: false, miter: 0 }
    const dot = Math.max(-0.96, Math.min(0.96, (e1x * e2x + e1z * e2z) / (l1 * l2)))
    const extAngle = Math.acos(-dot)
    const miter = Math.min(3.0, 1 / Math.max(0.25, Math.tan(extAngle * 0.5)))
    return { concave: true, miter }
  }

  const l = checkVertex(vertAtLeft)
  const r = checkVertex(vertAtRight)
  return { leftConcave: l.concave, rightConcave: r.concave, leftMiter: l.miter, rightMiter: r.miter }
}

/** Subtracts opening cutout intervals from [start, end] so horizontal siding seams never touch openings. */
function subtractIntervals(start: number, end: number, cutouts: readonly [number, number][]): [number, number][] {
  if (end - start < 0.35) return []
  const sorted = cutouts
    .filter(([a, b]) => b > start && a < end)
    .sort((x, y) => x[0] - y[0])
  const out: [number, number][] = []
  let cursor = start
  for (const [a, b] of sorted) {
    if (a > cursor + 0.35) out.push([cursor, a])
    if (b > cursor) cursor = b
  }
  if (end > cursor + 0.35) out.push([cursor, end])
  return out
}

function inPavingPlot(paving: readonly Plot[], x: number, z: number, pad: number): boolean {
  for (const p of paving) {
    if (p.grass) continue
    const reach = Math.max(p.w, p.d) * 0.5 + pad + 1
    if (Math.abs(p.x - x) > reach || Math.abs(p.z - z) > reach) continue
    const c = Math.cos(p.yaw)
    const s = Math.sin(p.yaw)
    const lx = (x - p.x) * c + (z - p.z) * s
    const lz = (z - p.z) * c - (x - p.x) * s
    if (Math.abs(lx) < p.w * 0.5 + pad && Math.abs(lz) < p.d * 0.5 + pad) return true
  }
  return false
}

export const mobileHomeArchetype: BuildingArchetype = {
  id: 'mobile-home',

  resolvePalette(_lot: Lot, metrics: BuildingMetrics): ArchetypePalette {
    return hashPick(MOBILE_HOME_PALETTES, metrics.seed, 37)
  },

  decorateRoof(ctx: BuildingContext): void {
    const { metrics, points, indices, perimeter, batch } = ctx
    // Compact manufactured-home plumbing & exhaust stacks only (never commercial parapets or RTUs)
    if (metrics.absArea <= 45 || hashUnit(metrics.seed, 701) >= 0.86) return

    const maxVents = metrics.absArea > 165 && hashUnit(metrics.seed, 703) < 0.65 ? 2 : 1
    const pads = sampleRoofPads(points, indices, perimeter, {
      flatOnly: false,
      minInsetM: 0.9,
      minSpacingM: 3.4,
      maxCount: maxVents,
      seed: metrics.seed ^ 0x593,
    })
    for (let i = 0; i < pads.length; i++) {
      const pad = pads[i]
      const rad = hashRange(0.24, 0.34, metrics.seed, 710 + i)
      const h = hashRange(0.28, 0.4, metrics.seed, 720 + i)
      const ventCol = hashPick(VENT_TONES, metrics.seed, 730 + i)
      placeRoofVent(batch, pad.x, pad.y - 0.05, pad.z, metrics.primaryYaw, rad, h, ventCol)
    }
  },

  decorateWall(ctx: BuildingContext, wall: WallContext): void {
    if (wall.replaced || wall.parkway || wall.refaced) return

    const { metrics, palette, batch, map, shell, lit, frontageBlock, hasFrontageSurvey } = ctx
    const { w, half, yaw, yard, isStreetFacing, hasSuiteFrontage, loc, pos, headroom, pave } = wall
    const y = metrics.baseY
    const detailed = isStreetFacing || yard < 16
    const winTrim = windowTrimFor(palette)
    const openings: [number, number][] = []

    const entryEdgeIdx = selectEntryEdgeIndex(ctx)
    const isEntryWall = !hasSuiteFrontage && wall.edgeIndex === entryEdgeIdx && yard >= 2.0 && w >= 3.0
    const { leftConcave, rightConcave, leftMiter, rightMiter } = edgeCornerConcavity(ctx, wall.edge.i)

    // Resolve entry door & compact porch geometry up front so skirting & windows split cleanly around it
    let hasEntry = false
    let doorU = 0
    let doorW = 0.88
    let doorH = 1.94
    let landingTop = 0.28
    let porchW = 1.68
    let porchHalf = 0.84
    let stepDepth = 0.86
    let stepFoot = -0.32
    let treadTop = 0.14

    if (isEntryWall) {
      porchW = Math.min(2.05, Math.max(1.36, w - 1.1))
      porchHalf = porchW * 0.5
      const maxOffset = Math.max(0, half - porchHalf - 0.26)
      let preferredU = 0
      if (w >= 7.2) {
        // Place side-entry porch toward the end of the long side closest to the park street
        const dLeft = map.closest(...loc(-half + 1.5, 0), 0).margin
        const dRight = map.closest(...loc(half - 1.5, 0), 0).margin
        const frontDir = dLeft <= dRight ? -1 : 1
        preferredU = frontDir * Math.min(maxOffset, w * 0.22)
      } else if (maxOffset > 0.25) {
        const sideSign = hashUnit(metrics.seed, wall.edgeIndex, 203) < 0.5 ? -1 : 1
        preferredU = sideSign * Math.min(maxOffset, 0.72)
      }

      const candidates = [preferredU, 0, -preferredU]
      let bestU = preferredU
      let bestHead = -1
      for (const cu of candidates) {
        const clamped = Math.max(-maxOffset, Math.min(maxOffset, cu))
        const hAvail = headroom(clamped, 1.35)
        if (hAvail > bestHead) {
          bestHead = hAvail
          bestU = clamped
        }
        if (hAvail >= 2.55) break
      }

      if (bestHead >= 2.24) {
        doorU = bestU
        stepDepth = Math.min(0.96, Math.max(0.68, yard - 1.12))
        const gradeAtWall = map.height(...loc(doorU, 0.22)) - y
        const gradeAtStep = map.height(...loc(doorU, stepDepth + 0.14)) - y
        stepFoot = Math.min(-0.28, Math.min(gradeAtWall, gradeAtStep) - 0.24)

        // Leave 0.09m head casing + >=0.22m clearance below eave soffit
        const maxDoorTop = bestHead - 0.31
        // On tight eaves (2.50..2.75m), keep door & landing compact so an aluminum porch canopy still fits
        const desiredDoorH = bestHead < 2.75 ? 1.88 : 1.96
        const targetLanding = Math.max(0.14, Math.min(0.32, gradeAtWall + 0.3))
        landingTop = Math.max(0.14, Math.min(targetLanding, maxDoorTop - desiredDoorH))
        doorH = Math.min(desiredDoorH, maxDoorTop - landingTop)
        treadTop = Math.max(stepFoot + 0.12, Math.min(landingTop - 0.08, Math.max(gradeAtStep + 0.11, landingTop - 0.15)))

        if (doorH >= 1.72) {
          hasEntry = true
        }
      }
    }

    // 1. Base ribbed-skirting perimeter band (~0.42–0.52m tall), cleanly split around entry porch/steps
    //    and inset cleanly at concave inside corners so perpendicular skirting caps never Z-fight.
    const skirtH = hashRange(0.42, 0.52, metrics.seed, 101)
    const wallGroundBot =
      Math.min(
        map.height(...loc(-half + 0.12, 0)),
        map.height(...loc(0, 0)),
        map.height(...loc(half - 0.12, 0)),
      ) -
      y -
      0.22
    const yBot = Math.min(-0.12, wallGroundBot)
    const skirtDepth = 0.042
    const skirtCapDepth = skirtDepth + 0.035
    const skirtInsetL = leftConcave ? Math.min(0.45, Math.max(0.115, skirtCapDepth * leftMiter + 0.035)) : 0.03
    const skirtInsetR = rightConcave ? Math.min(0.45, Math.max(0.115, skirtCapDepth * rightMiter + 0.035)) : 0.03
    let skirtCapTop = 0
    let hasLeftSkirt = false
    let hasRightSkirt = false
    if (w >= 1.9 && headroom(0, w - 0.2) >= 2.0) {
      const skirtL = -half + skirtInsetL
      const skirtR = half - skirtInsetR
      if (hasEntry) {
        const leftEnd = doorU - porchHalf - 0.04
        const rightStart = doorU + porchHalf + 0.04
        if (leftEnd - skirtL >= 0.8) {
          emitWainscot(shell, wall, skirtL, leftEnd, yBot, skirtH - yBot, skirtDepth, palette.wainscot, palette.trim)
          hasLeftSkirt = true
        }
        if (skirtR - rightStart >= 0.8) {
          emitWainscot(shell, wall, rightStart, skirtR, yBot, skirtH - yBot, skirtDepth, palette.wainscot, palette.trim)
          hasRightSkirt = true
        }
      } else if (skirtR - skirtL >= 0.8) {
        emitWainscot(shell, wall, skirtL, skirtR, yBot, skirtH - yBot, skirtDepth, palette.wainscot, palette.trim)
        hasLeftSkirt = true
        hasRightSkirt = true
      }
      if (hasLeftSkirt || hasRightSkirt) {
        skirtCapTop = skirtH + 0.085
      }
    }

    // 2. Slim vertical corner trim strips on convex exterior corners only (never colliding inside concave corners)
    const cornerW = 0.11
    if (w >= 2.2) {
      for (const side of [-1, 1] as const) {
        if (side < 0 ? leftConcave : rightConcave) continue
        const hasCornerSkirt = side < 0 ? hasLeftSkirt : hasRightSkirt
        const cornerBot = hasCornerSkirt ? skirtCapTop : yBot
        const cu0 = side < 0 ? -half + 0.02 : half - 0.02 - cornerW
        const cu1 = cu0 + cornerW
        const cornerEave = headroom((cu0 + cu1) * 0.5, cornerW + 0.04)
        const cornerTop = cornerEave - 0.24
        if (cornerTop - cornerBot >= 1.15) {
          emitWallBox(shell, pos, cu0, cu1, cornerBot, cornerTop, 0.012, 0.044, palette.trim, {
            skipBack: true,
            skipBottom: true,
            skipTop: true,
          })
        }
      }
    }

    // 3. Entry door, grounded porch landing & step, shallow porch canopy, coach sconce & planter
    if (hasEntry) {
      const dl = doorU - doorW * 0.5
      const dr = doorU + doorW * 0.5
      const db = landingTop
      const dt = landingTop + doorH
      const doorHeadTop = dt + 0.09

      // Grounded porch landing deck + lower front step tread (skipBack prevents any wall/deck coplanar overlap)
      frontageBlock(...loc(doorU, stepDepth * 0.5), porchW, stepDepth + 0.26, yaw)
      emitWallBox(shell, pos, doorU - porchHalf, doorU + porchHalf, stepFoot, landingTop, 0.015, stepDepth, '#9a9188', {
        skipBack: true,
        skipBottom: true,
        topShade: 0.96,
      })
      const treadHalf = Math.min(0.58, porchHalf * 0.72)
      emitWallBox(
        shell,
        pos,
        doorU - treadHalf,
        doorU + treadHalf,
        stepFoot,
        treadTop,
        stepDepth,
        stepDepth + 0.24,
        '#aba39a',
        { skipBack: true, skipBottom: true, topShade: 0.98 },
      )

      // Compact residential entry door casing, recessed inner reveal jambs, door leaf & upper glass lite
      const revealCol = toneColor(palette.frame).clone().multiplyScalar(0.56)
      const soffitCol = toneColor(palette.frame).clone().multiplyScalar(0.42)
      shell.quad(pos(dl, db, 0.105), pos(dl, db, 0.058), pos(dl, dt, 0.058), pos(dl, dt, 0.105), revealCol, soffitCol)
      shell.quad(pos(dr, db, 0.058), pos(dr, db, 0.105), pos(dr, dt, 0.105), pos(dr, dt, 0.058), revealCol, soffitCol)

      emitWallBox(shell, pos, dl - 0.08, dl, db, dt, 0.015, 0.105, winTrim, {
        skipBack: true,
        skipRight: true,
        skipTop: true,
        skipBottom: true,
      })
      emitWallBox(shell, pos, dr, dr + 0.08, db, dt, 0.015, 0.105, winTrim, {
        skipBack: true,
        skipLeft: true,
        skipTop: true,
        skipBottom: true,
      })
      emitWallBox(shell, pos, dl - 0.1, dr + 0.1, dt, doorHeadTop, 0.015, 0.125, winTrim, {
        skipBack: true,
        bottomShade: 0.44,
      })
      emitWallBox(shell, pos, dl, dr, db, dt, 0.015, 0.058, palette.door, {
        skipBack: true,
        skipLeft: true,
        skipRight: true,
        skipTop: true,
        skipBottom: true,
        frontShade: 0.94,
      })
      // Upper storm/entry door transom lite + brass lever handle
      const liteTop = dt - 0.18
      const liteBot = dt - 0.58
      emitWallBox(shell, pos, doorU - 0.24, doorU + 0.24, liteBot - 0.03, liteTop + 0.03, 0.06, 0.076, winTrim, {
        skipBack: true,
      })
      const doorLit = hashUnit(metrics.seed, wall.edgeIndex, 221) < 0.55
      const liteCol = toneColor(doorLit ? '#ffd396' : '#4a5c7a')
      const liteLow = liteCol.clone().multiplyScalar(doorLit ? 0.62 : 0.7)
      lit.quad(
        pos(doorU - 0.2, liteBot, 0.08),
        pos(doorU + 0.2, liteBot, 0.08),
        pos(doorU + 0.2, liteTop, 0.08),
        pos(doorU - 0.2, liteTop, 0.08),
        liteLow,
        liteCol,
      )
      emitWallBox(shell, pos, dr - 0.14, dr - 0.09, db + 0.84, db + 1.0, 0.06, 0.095, '#d2bc88', {
        skipBack: true,
      })

      // Shallow porch awning / aluminum carport canopy strictly within headroom & yard clearance
      const canopyW = Math.min(porchW + 0.36, 2.55, w - 0.56)
      const canopyDepth = Math.min(1.16, Math.max(0.76, yard - 0.96))
      const canopyEave = headroom(doorU, canopyW + 0.12)
      const soffitMax = canopyEave - 0.22
      const availBand = soffitMax - doorHeadTop
      if (canopyW >= 1.45 && canopyDepth >= 0.72 && availBand >= 0.23) {
        const useBlade = hashUnit(metrics.seed, wall.edgeIndex, 240) < 0.58
        if (useBlade) {
          const strutRise = Math.min(0.42, availBand - 0.015)
          const [cx, cy, cz] = pos(doorU, doorHeadTop + 0.015, 0.02)
          const canopyCol = hashUnit(metrics.seed, 241) < 0.52 ? winTrim : palette.awning
          placeCanopyBlade(batch, cx, cy, cz, yaw, canopyW, strutRise, canopyDepth, canopyCol)
        } else {
          // Ensure sloped awning soffit clears door head lintel by >=1.5cm and top stays <= soffitMax
          const awnH = Math.min(0.5, (availBand - 0.015) / 0.8)
          const awnY = soffitMax - awnH
          if (awnH >= 0.28 && awnY >= dt + 0.015 && awnY + 0.2 * awnH >= doorHeadTop + 0.015) {
            const [ax, ay, az] = pos(doorU, awnY, 0.02)
            placeAwningSlope(batch, ax, ay, az, yaw, canopyW, awnH, canopyDepth, palette.awning)
          } else {
            const strutRise = Math.min(0.42, availBand - 0.015)
            const [cx, cy, cz] = pos(doorU, doorHeadTop + 0.015, 0.02)
            placeCanopyBlade(batch, cx, cy, cz, yaw, canopyW, strutRise, canopyDepth, palette.awning)
          }
        }
      }

      // Entry coach sconce beside latch side (falls back to opposite side if near wall corner)
      let sconceSide: -1 | 1 = 1
      let sconceU = doorU + (doorW * 0.5 + 0.24)
      if (sconceU > half - 0.22) {
        sconceSide = -1
        sconceU = doorU - (doorW * 0.5 + 0.24)
      }
      if (Math.abs(sconceU) < half - 0.2 && headroom(sconceU, 0.24) >= dt + 0.14) {
        const sconceY = Math.min(dt - 0.2, landingTop + 1.62)
        const [sx, sy, sz] = pos(sconceU, sconceY, 0.02)
        placeWallSconce(batch, sx, sy, sz, yaw, 0.15, 0.28, 0.17, palette.frame, '#ffdca0')
      }

      // Compact terracotta/cream porch planter beside porch landing (strictly clear of road/parking)
      const planterSide = -sconceSide
      const planterU = doorU + planterSide * (porchHalf + 0.32)
      const planterT = Math.min(0.52, stepDepth * 0.62)
      if (Math.abs(planterU) < half - 0.42) {
        const [plx, plz] = loc(planterU, planterT)
        if (
          map.closest(plx, plz, 0).margin > 1.2 &&
          !map.parking?.contains(plx, plz) &&
          !map.rail?.occupied(plx, plz, 1.5) &&
          !hasFrontageSurvey?.(map, plx, plz)
        ) {
          placePlanter(
            batch,
            plx,
            map.height(plx, plz),
            plz,
            yaw,
            0.52,
            0.46,
            0.52,
            hashPick(PLANTER_TONES, metrics.seed, 260),
          )
        }
      }

      // Short concrete entry walk only when directly fronting a nearby street
      if (isStreetFacing && yard >= 2.0 && yard <= 8.5) {
        const [wx, wz] = loc(doorU, yard * 0.5)
        if (!map.parking?.contains(wx, wz) && !map.rail?.occupied(wx, wz, 1.5)) {
          pave(doorU, 0.96, '#948e88')
        }
      }

      openings.push([doorU - porchHalf - 0.12, doorU + porchHalf + 0.12])
    }

    // 4. Compact single-story residential windows adapted to low 2.3–2.9m eaves (>= 0.22m top clearance)
    const wallInnerL = -half + (leftConcave ? Math.max(0.32, 0.24 * leftMiter + 0.12) : 0.24)
    const wallInnerR = half - (rightConcave ? Math.max(0.32, 0.24 * rightMiter + 0.12) : 0.24)
    const windowSpans: [number, number][] = hasEntry
      ? [
          [wallInnerL, doorU - porchHalf - 0.3],
          [doorU + porchHalf + 0.3, wallInnerR],
        ]
      : [[wallInnerL, wallInnerR]]

    const wantFrontAwnings = isStreetFacing && yard > 1.8 && detailed && hashUnit(metrics.seed, 320) < 0.42
    const lintelH = detailed ? 0.14 : 0.105

    for (let si = 0; si < windowSpans.length; si++) {
      const [spanL, spanR] = windowSpans[si]
      const spanW = spanR - spanL
      if (spanW < 1.2) continue

      const slotTarget = isStreetFacing || hasEntry ? 3.15 : 4.25
      const count = Math.min(isStreetFacing ? 5 : 4, Math.max(1, Math.floor(spanW / slotTarget)))
      const slot = spanW / count

      for (let i = 0; i < count; i++) {
        const u = spanL + slot * (i + 0.5)
        const maxW = isStreetFacing ? 2.1 : 1.46
        const winW = Math.min(maxW, slot * (isStreetFacing ? 0.62 : 0.54))
        if (winW < 0.74) continue

        // Detailed residential lintels span winW + 0.32m; query winW + 0.34m so downhill corners clear >= 0.22m
        const availHead = headroom(u, winW + 0.34)
        // Guarantee >= 0.22m clearance ABOVE the 3D window lintel (so soffit & fascia never clip!)
        const maxWinHi = availHead - 0.22 - lintelH
        const sillMin = Math.max(skirtCapTop + 0.18, 0.88)
        if (maxWinHi - sillMin < 0.72) continue

        const targetH = isStreetFacing ? 1.08 : 0.94
        const winH = Math.min(targetH, maxWinHi - sillMin)
        const preferredLow = Math.max(sillMin, 0.98)
        const low = Math.min(preferredLow, maxWinHi - winH)
        const hi = low + winH
        const cy = low + winH * 0.5

        const winSeed = metrics.seed + wall.edgeIndex * 89 + si * 41 + i * 13
        const bright = hashUnit(winSeed, 1) < (isStreetFacing ? 0.44 : 0.22)
        const glassColor = hashPick(bright ? WARM_GLASS : COOL_GLASS, winSeed, 2)

        // Occasional shutters on street-facing fronts when horizontal clearance is ample
        const shuttersAllowed =
          detailed &&
          isStreetFacing &&
          !wantFrontAwnings &&
          winW >= 1.1 &&
          slot - winW >= 0.82 &&
          u - winW * 0.5 - 0.46 > spanL &&
          u + winW * 0.5 + 0.46 < spanR
        const shutters = shuttersAllowed && hashUnit(winSeed, 3) < 0.46

        emitRecessedWindow(shell, lit, wall, {
          u,
          cy,
          width: winW,
          height: winH,
          style: 'residential',
          frameColor: palette.frame,
          trimColor: winTrim,
          glassColor,
          shutterColor: palette.door,
          isBright: bright,
          detailed,
          seed: winSeed,
          shutters,
        })

        // Optional retro sloped window awning on street-facing fronts strictly clear of lintel & eave
        if (wantFrontAwnings) {
          const awnW = winW + 0.28
          const awnY = hi + lintelH + 0.015
          const awnHead = headroom(u, awnW + 0.06)
          const awnH = Math.min(0.42, awnHead - 0.22 - awnY)
          const awnDepth = Math.min(0.62, Math.max(0.44, yard - 1.15))
          if (
            awnH >= 0.26 &&
            awnDepth >= 0.42 &&
            u - awnW * 0.5 > spanL + 0.04 &&
            u + awnW * 0.5 < spanR - 0.04
          ) {
            const [ax, ay, az] = pos(u, awnY, 0.02)
            placeAwningSlope(batch, ax, ay, az, yaw, awnW, awnH, awnDepth, palette.awning)
          }
        }

        const openPad = shutters ? 0.48 : 0.19
        openings.push([u - winW * 0.5 - openPad, u + winW * 0.5 + openPad])
      }
    }

    // 5. Subtle horizontal mid-wall siding seam cleanly segmented between corner trim & openings
    if (detailed && w >= 2.8) {
      const midEave = headroom(0, w - 0.5)
      const seamY = Math.min(1.36, Math.max(skirtCapTop + 0.26, midEave * 0.48))
      if (midEave >= seamY + 0.42) {
        const seamStart = -half + (leftConcave ? Math.max(0.145, 0.04 * leftMiter + 0.04) : 0.145)
        const seamEnd = half - (rightConcave ? Math.max(0.145, 0.04 * rightMiter + 0.04) : 0.145)
        const solidSpans = subtractIntervals(seamStart, seamEnd, openings)
        for (const [su0, su1] of solidSpans) {
          if (headroom((su0 + su1) * 0.5, su1 - su0) < seamY + 0.35) continue
          emitWallBox(shell, pos, su0, su1, seamY - 0.02, seamY + 0.02, 0.012, 0.034, palette.accent, {
            skipBack: true,
            frontShade: 0.92,
          })
        }
      }
    }

    // 6. Discreet non-street-facing side/rear AC condenser (max 1 per mobile home; checks secondary/corner streets too)
    if (
      !ctx.state.hasAcUnit &&
      !isStreetFacing &&
      !hasEntry &&
      wall.edge.score < 0.25 &&
      w >= 3.2 &&
      yard >= 2.2 &&
      hashUnit(metrics.seed, wall.edgeIndex, 55) < 0.64
    ) {
      const au = hashRange(-half + 0.95, half - 0.95, metrics.seed, wall.edgeIndex, 57)
      const [ax, az] = loc(au, 0.56)
      const acHit = map.closest(ax, az, 0)
      const acAlign =
        ((acHit.x - ax) * wall.s + (acHit.z - az) * wall.c) /
        Math.max(0.01, Math.hypot(acHit.x - ax, acHit.z - az))
      const facesNearbyStreet = acHit.margin < 15 && acAlign > 0.25
      if (
        acHit.margin > 1.6 &&
        !facesNearbyStreet &&
        !map.parking?.contains(ax, az) &&
        !map.rail?.occupied(ax, az, 1.5) &&
        !hasFrontageSurvey?.(map, ax, az)
      ) {
        placeAcCondenser(batch, ax, map.height(ax, az), az, yaw, '#9ba2a8')
        ctx.state.hasAcUnit = true
      }
    }

    // 7. 1–2 corner downspouts deduplicated via ctx.state.downspouts (clear of corner trim & openings)
    if (ctx.state.downspoutCount < 2 && w >= 3.2 && (detailed || hasEntry)) {
      const firstSide: -1 | 1 = hashUnit(metrics.seed, wall.edgeIndex, 81) < 0.5 ? -1 : 1
      for (const side of [firstSide, -firstSide] as const) {
        const isSideConcave = side < 0 ? leftConcave : rightConcave
        const du = side * (half - (isSideConcave ? 0.28 : 0.22))
        if (openings.some(([o0, o1]) => du > o0 - 0.1 && du < o1 + 0.1)) continue
        const eaveH = headroom(du, 0.28)
        if (eaveH <= 2.2 || eaveH >= 6.2) continue
        const [dx, dz] = loc(du, 0.022)
        const tooClose = ctx.state.downspouts.some(([ox, oz]) => (ox - dx) ** 2 + (oz - dz) ** 2 < 9.0)
        if (tooClose) continue
        const gY = map.height(dx, dz)
        const runH = y + eaveH - gY - 0.24
        if (runH >= 1.85) {
          placeDownspout(batch, dx, gY, dz, yaw, runH, palette.trim)
          ctx.state.downspouts.push([dx, dz])
          ctx.state.downspoutCount++
          break
        }
      }
    }
  },

  decorateLot(ctx: BuildingContext): void {
    if (ctx.state.hasMailbox) return

    const { edges, map, batch, metrics, decor, hasFrontageSurvey } = ctx
    // Find the closest street-facing frontage edge within curbside setback range
    const candidates = edges
      .filter((e) => e.score > 0.42 && e.width >= 2.8)
      .map((e) => ({ edge: e, yard: map.closest(e.mx, e.mz, 0).margin }))
      .filter((c) => c.yard >= 2.0 && c.yard <= 18.0)
      .sort((a, b) => a.yard - b.yard)

    if (!candidates.length) return

    const { edge: e } = candidates[0]
    const firstSide: -1 | 1 = hashUnit(metrics.seed, 901) < 0.5 ? -1 : 1
    const offsetMag = Math.max(0.55, Math.min(e.width * 0.5 - 0.5, e.width * 0.34))

    for (const side of [firstSide, -firstSide] as const) {
      const mbU = side * offsetMag
      const rx = e.mx + mbU * e.c
      const rz = e.mz - mbU * e.s
      const roadGap = map.closest(rx, rz, 0).margin
      if (roadGap < 2.0 || roadGap > 18.0) continue

      const t = roadGap - 0.85
      if (t < 1.05) continue
      const mx = rx + t * e.s
      const mz = rz + t * e.c
      const hit = map.closest(mx, mz, 0)
      if (
        hit.margin >= 0.65 &&
        hit.margin <= 1.85 &&
        !map.driveways.contains(mx, mz) &&
        !inPavingPlot(decor.paving, mx, mz, 0.55) &&
        !map.parking?.contains(mx, mz) &&
        !map.rail?.occupied(mx, mz, 1.5) &&
        !hasFrontageSurvey?.(map, mx, mz)
      ) {
        const col = hashPick(MAILBOX_TONES, metrics.seed, 911)
        placeMailbox(batch, mx, map.height(mx, mz), mz, e.yaw, col)
        ctx.state.hasMailbox = true
        return
      }
    }
  },
}
