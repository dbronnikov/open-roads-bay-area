import {
  hashPick,
  hashRange,
  hashUnit,
  type ArchetypePalette,
  type BuildingArchetype,
  type BuildingContext,
  type BuildingMetrics,
  type WallContext,
} from '../contract.ts'
import {
  emitParapet,
  emitPilaster,
  emitRecessedWindow,
  emitServiceDoor,
  emitWainscot,
  emitWallBox,
  sampleRoofPads,
} from '../grammar.ts'
import {
  placeAwningSlope,
  placeBladeSign,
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

// Calibrated Bay Area strip-retail & neighborhood plaza palettes
const STRIP_RETAIL_PALETTES: readonly ArchetypePalette[] = [
  {
    wall: '#d1bca7',
    accent: '#9b7b6b',
    trim: '#eee0cc',
    door: '#424754',
    garage: '#787176',
    frame: '#363642',
    awning: '#9e4438',
    signBg: '#343642',
    signGlow: '#ffd18a',
    coping: '#756660',
    wainscot: '#8f796c',
  },
  {
    wall: '#c8bfb5',
    accent: '#7f787d',
    trim: '#ebe5da',
    door: '#3b4852',
    garage: '#727680',
    frame: '#323844',
    awning: '#2f6568',
    signBg: '#2e3844',
    signGlow: '#ffdfb0',
    coping: '#676b73',
    wainscot: '#7e7978',
  },
  {
    wall: '#d9c5ae',
    accent: '#a96e59',
    trim: '#f2e5d2',
    door: '#4c3e45',
    garage: '#82736d',
    frame: '#38343e',
    awning: '#7d3b46',
    signBg: '#3b333d',
    signGlow: '#ffca7e',
    coping: '#7f6258',
    wainscot: '#997a6b',
  },
  {
    wall: '#b8b7bf',
    accent: '#6e7282',
    trim: '#e1e2e7',
    door: '#383f4d',
    garage: '#6b707c',
    frame: '#2f3440',
    awning: '#40536b',
    signBg: '#2d323e',
    signGlow: '#d7f1ff',
    coping: '#5e6370',
    wainscot: '#767985',
  },
  {
    wall: '#cbb7a5',
    accent: '#8a6f60',
    trim: '#ebe0cf',
    door: '#384f46',
    garage: '#7c706a',
    frame: '#36383e',
    awning: '#3e624c',
    signBg: '#313a36',
    signGlow: '#ffe09b',
    coping: '#6d625a',
    wainscot: '#887467',
  },
  {
    wall: '#d6c6b3',
    accent: '#917f70',
    trim: '#f0e6d8',
    door: '#463e3c',
    garage: '#837972',
    frame: '#38353a',
    awning: '#5c4b44',
    signBg: '#383335',
    signGlow: '#ffd494',
    coping: '#726962',
    wainscot: '#94857a',
  },
  {
    wall: '#c2bab3',
    accent: '#7d7379',
    trim: '#e7e0d8',
    door: '#3c4558',
    garage: '#74727a',
    frame: '#343642',
    awning: '#364d6e',
    signBg: '#303645',
    signGlow: '#ffe3b5',
    coping: '#68646c',
    wainscot: '#837a7c',
  },
]

const WARM_GLASS = ['#ffc487', '#ffd89c', '#efad7c', '#ffce93', '#f6b075']
const COOL_GLASS = ['#52648c', '#3c4d71', '#576181', '#445c74']
const SIGN_GLOW_SWATCHES = ['#ffd38c', '#ffe6b8', '#f5b17e', '#c9ecff', '#f3c6a0', '#b8e8d8']

export const stripRetailArchetype: BuildingArchetype = {
  id: 'strip-retail',

  resolvePalette(lot: Lot, metrics: BuildingMetrics): ArchetypePalette {
    // Keep suites belonging to the same shopping center cohesive when center id exists
    const centerKey = lot.suites?.[0]?.center
    let key = metrics.seed
    if (centerKey) {
      let h = 2166136261
      for (let i = 0; i < centerKey.length; i++) {
        h = Math.imul(h ^ centerKey.charCodeAt(i), 16777619)
      }
      key = h >>> 0
    }
    return hashPick(STRIP_RETAIL_PALETTES, key, 23)
  },

  decorateRoof(ctx: BuildingContext): void {
    const { metrics, points, indices, perimeter, frontEdge, batch, shell, palette, canOwnRoofEdge } = ctx

    // 1. Stepped 3D architectural parapet wall, cornice & sheet-metal coping on flat commercial roofs
    if (metrics.isFlatRoof || metrics.flatRoofRatio > 0.52) {
      const parapetH = hashRange(0.78, 1.18, metrics.seed, 301)
      emitParapet(shell, points, perimeter, canOwnRoofEdge, {
        height: parapetH,
        thickness: 0.34,
        wallColor: palette.wall,
        corniceColor: palette.trim,
        copingColor: palette.coping,
        frontEdge,
        pedimentBoost: frontEdge && frontEdge.width > 8 ? 0.34 : 0,
      })

      // 2. Rooftop packaged HVAC RTUs + exhaust fans sampled strictly inside decoded roof triangles
      if (metrics.absArea > 90) {
        const maxRtu = Math.max(1, Math.min(9, Math.floor(metrics.absArea / 240) + 1))
        const rtuPads = sampleRoofPads(points, indices, perimeter, {
          flatOnly: true,
          minInsetM: 1.9,
          minSpacingM: 6.0,
          maxCount: maxRtu,
          seed: metrics.seed ^ 0x913,
        })
        for (let i = 0; i < rtuPads.length; i++) {
          const pad = rtuPads[i]
          const w = hashRange(1.85, 2.55, metrics.seed, 320 + i)
          const h = hashRange(1.02, 1.38, metrics.seed, 330 + i)
          const d = hashRange(1.38, 1.82, metrics.seed, 340 + i)
          const col = hashPick(['#aeb4bc', '#9ea5ae', '#b9bcc0'], metrics.seed, 350 + i)
          placeHvacRtu(batch, pad.x, pad.y - 0.03, pad.z, metrics.primaryYaw, w, h, d, col)
        }

        // Pair RTU clusters with 1–2 smaller commercial roof exhaust hoods
        const ventPads = sampleRoofPads(points, indices, perimeter, {
          flatOnly: true,
          minInsetM: 1.3,
          minSpacingM: 4.0,
          maxCount: 2,
          seed: metrics.seed ^ 0x577,
        })
        for (let i = 0; i < ventPads.length; i++) {
          const v = ventPads[i]
          if (rtuPads.some((r) => (r.x - v.x) ** 2 + (r.z - v.z) ** 2 < 4.5)) continue
          placeRoofVent(batch, v.x, v.y - 0.03, v.z, metrics.primaryYaw, 0.5, 0.56, '#8c929b')
        }
      }
    }
  },

  decorateWall(ctx: BuildingContext, wall: WallContext): void {
    const { lot, metrics, palette, batch, map, shell, lit } = ctx
    const { w, half, yaw, yard, isStreetFacing, hasSuiteFrontage, replaced, parkway, refaced, loc, pos, headroom, rnd } = wall
    const y = metrics.baseY
    const commercialFront = isStreetFacing && w > 5.8
    const useFabricAwning = metrics.isFoodVenue || (!metrics.isOfficeSuite && hashUnit(metrics.seed, 401) < 0.54)

    // Unified structural bay grid: pilasters sit strictly on bay dividers, and ground/upper
    // windows + awnings + service doors center cleanly INSIDE bays (zero pilaster-window overlaps!).
    const bayCount = w >= 6.4 ? Math.max(2, Math.min(10, Math.round(w / (commercialFront ? 5.2 : 5.8)))) : 1
    const bayPitch = w / bayCount
    const serviceBayIdx = !commercialFront && !hasSuiteFrontage && bayCount >= 2 ? Math.floor(bayCount / 2) : -1
    const plannedDoorU =
      !parkway && !refaced && !replaced && !hasSuiteFrontage && !commercialFront && w >= 6.4
        ? serviceBayIdx >= 0
          ? -half + (serviceBayIdx + 0.5) * bayPitch
          : 0
        : undefined
    const hasServiceDoor = plannedDoorU !== undefined && headroom(plannedDoorU, 1.8) > 2.95

    // 1. Ground-level masonry wainscot plinth along non-suite walls (cut cleanly around rear service door!)
    let wainscotTop = 0
    if (!replaced && !parkway && !refaced && !hasSuiteFrontage && w >= 3.2) {
      const groundH = Math.min(0.8, headroom(0, w - 0.4) - 2.2)
      if (groundH >= 0.45) {
        const yBot = Math.min(-0.1, map.height(...loc(0, 0)) - y - 0.25)
        if (hasServiceDoor && plannedDoorU !== undefined) {
          const gap = 0.64
          emitWainscot(shell, wall, -half + 0.04, plannedDoorU - gap, yBot, groundH - yBot, 0.075, palette.wainscot, palette.trim)
          emitWainscot(shell, wall, plannedDoorU + gap, half - 0.04, yBot, groundH - yBot, 0.075, palette.wainscot, palette.trim)
        } else {
          emitWainscot(shell, wall, -half + 0.04, half - 0.04, yBot, groundH - yBot, 0.075, palette.wainscot, palette.trim)
        }
        wainscotTop = groundH + 0.09
      }
    }

    // 2. Structural bay pilasters
    if (!replaced && !parkway && !refaced && w >= 6.4) {
      for (let i = 0; i <= bayCount; i++) {
        // Keep interior pilasters clear of shopfronts.ts ground displays on suite-owned walls
        if (hasSuiteFrontage && i > 0 && i < bayCount) continue
        const pu = -half + i * bayPitch + (i === 0 ? 0.22 : i === bayCount ? -0.22 : 0)
        const topH = headroom(pu, 0.55)
        if (topH < 2.8) continue
        const yBot = hasSuiteFrontage ? 3.2 : Math.min(-0.1, map.height(...loc(pu, 0)) - y - 0.25)
        emitPilaster(shell, wall, pu, yBot, topH - 0.06, 0.4, 0.135, palette.trim, palette.wainscot, palette.trim)
      }
    }

    // 3. Recessed commercial windows aligned to the unified bay grid
    const floors = Math.min(12, Math.ceil((lot.survey ?? lot.height ?? (lot.levels ?? 2) * 3.3) / 3.2))
    let serviceDoorBayU: number | undefined
    const hasSignBand = !hasSuiteFrontage && commercialFront && yard > 1.85 && headroom(0, w) > 4.6

    for (let floor = 0; floor < floors; floor++) {
      const tall = commercialFront && floor === 0
      // Ground storefront glazing begins strictly ABOVE wainscot cap (zero bar slicing through glass!)
      const groundLow = Math.max(0.66, wainscotTop + 0.04)
      const upperFloorBase = hasSignBand ? 3.72 : 3.35

      for (let i = 0; i < bayCount; i++) {
        const u = -half + (i + 0.5) * bayPitch
        const maxWinW = Math.max(0.8, bayPitch - 0.96)
        const width = Math.min(commercialFront ? 4.4 : 3.4, maxWinW * (tall ? 0.94 : 0.84))
        if (width < 0.9) continue
        const availHead = headroom(u, width + 0.22)
        // Adapt ground-floor storefront window height cleanly to low-eave single-story strip centers
        const h =
          floor === 0
            ? tall
              ? Math.min(2.02, availHead - groundLow - 0.16)
              : Math.min(1.56, availHead - groundLow - 0.2)
            : 1.5
        if (h < 0.95) continue
        const cy = floor === 0 ? groundLow + h * 0.5 : upperFloorBase * floor + 1.62
        if (availHead < cy + h * 0.5 + 0.16) continue
        // Preserve deterministic RNG draw cadence
        const bright = rnd() < (isStreetFacing ? 0.46 : 0.22)
        const tint = (bright ? WARM_GLASS : COOL_GLASS)[Math.floor(rnd() * (bright ? WARM_GLASS.length : COOL_GLASS.length))]
        if (parkway || refaced || replaced) continue
        // On suite-owned walls, shopfronts.ts owns ground floor + parapet fascia up to ~5.8m
        if (hasSuiteFrontage && cy - h * 0.5 < 5.75) continue
        // Reserve the dedicated center bay on side/rear walls strictly for the recessed service door
        if (floor === 0 && i === serviceBayIdx) {
          serviceDoorBayU = u
          continue
        }

        emitRecessedWindow(shell, lit, wall, {
          u,
          cy,
          width,
          height: h,
          style: tall ? 'storefront' : floor === 0 ? 'clerestory' : 'office',
          frameColor: palette.frame,
          trimColor: palette.trim,
          glassColor: tint,
          isBright: bright,
          detailed: commercialFront || yard < 24,
          seed: metrics.seed + wall.edgeIndex * 113 + floor * 37 + i * 11,
          kickplateColor: palette.wainscot,
          kickplateHeight: tall && wainscotTop < 0.1 ? 0.52 : 0,
        })
      }

      // Horizontal architectural spandrel band between commercial stories (shallower than pilasters!)
      const bandY = upperFloorBase * floor + 0.26
      if (
        !parkway &&
        !refaced &&
        !replaced &&
        floor > 0 &&
        (!hasSuiteFrontage || bandY >= 5.75) &&
        w > 4 &&
        headroom(0, w - 0.6) > bandY + 0.6
      ) {
        emitWallBox(shell, pos, -half + 0.06, half - 0.06, bandY, bandY + 0.16, 0.015, 0.085, palette.accent, {
          skipBack: true,
        })
      }
    }

    // 4. Sculpted storefront awnings, illuminated unlettered sign cabinets, blade signs & sidewalk props
    //    (Non-suite commercial fronts; suite-owned walls receive matching kit upgrades in shopfronts.ts!)
    if (!parkway && !refaced && !replaced && !hasSuiteFrontage && commercialFront && yard > 1.85 && headroom(0, w) > 3.65) {
      const canopyDepth = Math.min(1.28, Math.max(0.82, yard - 0.85))
      const awningY = 2.94

      for (let g = 0; g < bayCount; g++) {
        const gu = -half + (g + 0.5) * bayPitch
        const awW = Math.min(bayPitch - 0.54, 4.8)
        if (awW < 1.6 || headroom(gu, awW) < 3.65) continue
        const [ax, ay, az] = pos(gu, awningY, 0.02)
        if (useFabricAwning) {
          placeAwningSlope(batch, ax, ay, az, yaw, awW, 0.68, canopyDepth, palette.awning)
        } else {
          placeCanopyBlade(batch, ax, ay + 0.16, az, yaw, awW, 0.74, canopyDepth, palette.frame)
        }

        // Unlettered backlit architectural fascia sign cabinet seated cleanly in the sign band
        // (strictly above awning top ~3.62m and strictly below 2nd-floor window sill ~4.59m!)
        const signTopClear = headroom(gu, awW * 0.72)
        if (signTopClear > 4.6 && (g % 2 === 0 || bayCount <= 2)) {
          const signW = Math.min(awW * 0.76, 3.6)
          const signH = 0.56
          const [sx, sy, sz] = pos(gu, 4.02, 0.02)
          const glowCol = hashPick(SIGN_GLOW_SWATCHES, metrics.seed, wall.edgeIndex, 420 + g)
          placeSignCabinet(batch, sx, sy, sz, yaw, signW, signH, 0.24, palette.signBg, glowCol)
        }
      }

      // Projecting pedestrian blade sign hanging cleanly below canopy on a bay pilaster
      if (w > 9.5 && yard > 2.2) {
        const bu = -half + bayPitch
        if (headroom(bu, 0.8) > 3.55) {
          const [bx, by, bz] = pos(bu, 2.52, 0.14)
          placeBladeSign(batch, bx, by, bz, yaw, 0.44, 0.74, palette.frame, palette.signGlow)
        }
      }

      // Ground-level storefront setback micro-clutter (strictly inside sidewalk setback, zero road encroachment!)
      if (yard > 2.7) {
        const safeAt = (u: number, t: number) => {
          const [px, pz] = loc(u, t)
          return (
            map.closest(px, pz, 0).margin > 1.25 &&
            !map.parking?.contains(px, pz) &&
            !map.rail?.occupied(px, pz, 1.5)
          )
        }
        // Flanking precast planters (kept cleanly clear of corner bollards at ±(half - 0.35))
        for (const side of [-1, 1] as const) {
          const pu = side * Math.max(1.4, half - 1.32)
          if (safeAt(pu, 0.72)) {
            const [px, pz] = loc(pu, 0.72)
            placePlanter(batch, px, map.height(px, pz), pz, yaw, 0.86, 0.64, 0.86, palette.trim)
          }
        }
        // Commercial sidewalk litter bin near one end of frontage (separated from planters)
        const tu = (hashUnit(metrics.seed, wall.edgeIndex, 470) < 0.5 ? -1 : 1) * Math.max(0.8, half - 2.55)
        if (w > 9.2 && safeAt(tu, 0.75)) {
          const [tx, tz] = loc(tu, 0.75)
          placeTrashBin(batch, tx, map.height(tx, tz), tz, yaw, palette.frame)
        }
        // Protective safety bollards guarding storefront corners
        if (w > 11) {
          for (const side of [-1, 1] as const) {
            const bu = side * (half - 0.35)
            if (safeAt(bu, 0.65)) {
              const [bx, bz] = loc(bu, 0.65)
              placeBollard(batch, bx, map.height(bx, bz), bz, '#c9973b', 0.92, 0.19)
            }
          }
        }
      }
    }

    // 5. Rear / Side commercial wall articulation (anti-blank-box!): service door strictly in its own bay!
    if (!parkway && !refaced && !replaced && !hasSuiteFrontage && !commercialFront && w >= 6.4) {
      const doorU = serviceDoorBayU ?? 0
      if (headroom(doorU, 1.8) > 2.95) {
        const yBot = Math.min(-0.04, map.height(...loc(doorU, 0)) - y - 0.08)
        emitServiceDoor(shell, batch, wall, doorU, yBot, palette.frame, '#565c66', palette.frame)
        // Optional safety bollards flanking rear delivery door when clear of road/parking
        if (yard > 2.4) {
          for (const k of [-1, 1] as const) {
            const [bx, bz] = loc(doorU + k * 0.92, 0.52)
            if (map.closest(bx, bz, 0).margin > 1.3 && !map.parking?.contains(bx, bz) && !map.rail?.occupied(bx, bz, 1.5)) {
              placeBollard(batch, bx, map.height(bx, bz), bz, '#c9973b', 0.94, 0.19)
            }
          }
        }
      }

      // Commercial wall-pack security sconce centered on non-door bays
      if (w > 12) {
        for (const bi of [0, bayCount - 1]) {
          if (bi === serviceBayIdx) continue
          const su = -half + (bi + 0.5) * bayPitch
          if (headroom(su, 0.6) > 3.5) {
            const [sx, sy, sz] = pos(su, 3.18, 0.02)
            placeWallSconce(batch, sx, sy, sz, yaw, 0.26, 0.2, 0.17, palette.frame, '#ffdfa0')
          }
        }
      }

      // Tucked utility electrical cabinet along rear/side service wall (max 1 per building)
      if (!ctx.state.hasUtilityBox && yard > 2.6) {
        const uu = half - 1.55
        const [ux, uz] = loc(uu, 0.56)
        if (map.closest(ux, uz, 0).margin > 1.55 && !map.parking?.contains(ux, uz) && !map.rail?.occupied(ux, uz, 1.5)) {
          placeUtilityBox(batch, ux, map.height(ux, uz), uz, yaw, 0.92, 1.15, 0.68, '#5a665f')
          ctx.state.hasUtilityBox = true
        }
      }
    }

    // 6. Galvanized roof scupper downspouts along long commercial walls (deduplicated across corners)
    if (!parkway && !refaced && !replaced && ctx.state.downspoutCount < 3 && w >= 7) {
      const du = (wall.edgeIndex % 2 === 0 ? -1 : 1) * (half - 0.55)
      const eaveH = headroom(du, 0.4)
      if (eaveH > 2.8 && eaveH < 12) {
        const [dx, dz] = loc(du, 0.02)
        const tooClose = ctx.state.downspouts.some(([ox, oz]) => (ox - dx) ** 2 + (oz - dz) ** 2 < 9.0)
        if (!tooClose) {
          const gY = map.height(dx, dz)
          const runH = y + eaveH - gY - 0.15
          if (runH > 2.2) {
            placeDownspout(batch, dx, gY, dz, yaw, runH, palette.coping)
            ctx.state.downspouts.push([dx, dz])
            ctx.state.downspoutCount++
          }
        }
      }
    }
  },

  decorateLot(_ctx: BuildingContext): void {
    // Storefront micro-clutter is placed during wall traversal against verified setback envelopes.
  },
}
