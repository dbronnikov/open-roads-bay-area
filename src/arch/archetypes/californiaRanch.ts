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
  emitRecessedGarage,
  emitRecessedWindow,
  emitWallBox,
  sampleRoofPads,
} from '../grammar.ts'
import {
  placeAcCondenser,
  placeDownspout,
  placeGableVent,
  placeMailbox,
  placePlanter,
  placeRoofVent,
  placeWallSconce,
} from '../microProps.ts'
import type { Lot } from '../../map.ts'

// Calibrated South Bay / Milpitas California residential palettes (ACESFilmic-balanced)
const RANCH_PALETTES: readonly ArchetypePalette[] = [
  {
    wall: '#d8c0aa',
    accent: '#9c7868',
    trim: '#f4e6d4',
    door: '#365868',
    garage: '#bfa99a',
    frame: '#3b3744',
    awning: '#8c4b3c',
    signBg: '#433c48',
    signGlow: '#ffd89a',
    coping: '#7b6c67',
    wainscot: '#a89385',
  },
  {
    wall: '#b8c4b8',
    accent: '#6f877f',
    trim: '#f0eadf',
    door: '#8f463d',
    garage: '#9aa49e',
    frame: '#383d46',
    awning: '#46645a',
    signBg: '#3b4449',
    signGlow: '#ffd89a',
    coping: '#6f7775',
    wainscot: '#8f9890',
  },
  {
    wall: '#b2b8cb',
    accent: '#6d7792',
    trim: '#e6e6eb',
    door: '#9b543c',
    garage: '#989eb2',
    frame: '#353848',
    awning: '#495a73',
    signBg: '#383f52',
    signGlow: '#ffd89a',
    coping: '#697082',
    wainscot: '#8c92a4',
  },
  {
    wall: '#d8b4a4',
    accent: '#ae7664',
    trim: '#f3dec9',
    door: '#3d4d5e',
    garage: '#bc9689',
    frame: '#3f3640',
    awning: '#9a523e',
    signBg: '#483b42',
    signGlow: '#ffd89a',
    coping: '#866960',
    wainscot: '#ad897d',
  },
  {
    wall: '#d6c8b6',
    accent: '#98887b',
    trim: '#f6eddb',
    door: '#355c60',
    garage: '#c5b7a1',
    frame: '#3b3942',
    awning: '#556e65',
    signBg: '#433e45',
    signGlow: '#ffd89a',
    coping: '#81776f',
    wainscot: '#a99b8d',
  },
  {
    wall: '#c7b8c0',
    accent: '#88748c',
    trim: '#ede0d6',
    door: '#445e6a',
    garage: '#a0909e',
    frame: '#3a3544',
    awning: '#6e5266',
    signBg: '#423a4b',
    signGlow: '#ffd89a',
    coping: '#756876',
    wainscot: '#9a8c96',
  },
  {
    wall: '#b0bec9',
    accent: '#597083',
    trim: '#f1e7db',
    door: '#8c4242',
    garage: '#96a9ae',
    frame: '#343c48',
    awning: '#465d6e',
    signBg: '#374250',
    signGlow: '#ffd89a',
    coping: '#677480',
    wainscot: '#8c99a3',
  },
  {
    wall: '#d8be98',
    accent: '#ad896e',
    trim: '#f5e1c2',
    door: '#5f4354',
    garage: '#b6947c',
    frame: '#3e3540',
    awning: '#8c5d42',
    signBg: '#4a3d42',
    signGlow: '#ffd89a',
    coping: '#826c5c',
    wainscot: '#a89077',
  },
]

const WARM_GLASS = ['#ffc487', '#ffd89c', '#efad7c', '#ffce93', '#f6b075']
const COOL_GLASS = ['#52648c', '#3c4d71', '#576181', '#445c74']
const LAWNS = ['#395f53', '#536b53', '#636b53', '#476759', '#596552']

export const californiaRanchArchetype: BuildingArchetype = {
  id: 'california-ranch',

  resolvePalette(_lot: Lot, metrics: BuildingMetrics): ArchetypePalette {
    return hashPick(RANCH_PALETTES, metrics.seed, 11)
  },

  decorateRoof(ctx: BuildingContext): void {
    const { lot, metrics, points, indices, perimeter, batch, shell, palette, canOwnRoofEdge } = ctx
    // Rare flat-roof mid-century California ranch gets a crisp low fascia parapet
    if (metrics.isFlatRoof && metrics.absArea > 60 && lot.type !== 'static_caravan') {
      emitParapet(shell, points, perimeter, canOwnRoofEdge, {
        height: 0.36,
        thickness: 0.24,
        wallColor: palette.wall,
        corniceColor: palette.trim,
        copingColor: palette.coping,
      })
    }

    // Authentic Bay Area rooftop attic exhaust vents / plumbing stacks sampled directly
    // on decoded LiDAR roof slopes so they sit flush without floating or poking eaves.
    if (metrics.absArea > 55 && hashUnit(metrics.seed, 701) < 0.78) {
      const pads = sampleRoofPads(points, indices, perimeter, {
        flatOnly: false,
        minInsetM: 1.05,
        minSpacingM: 3.4,
        maxCount: metrics.absArea > 165 ? 2 : 1,
        seed: metrics.seed ^ 0x411,
      })
      for (let i = 0; i < pads.length; i++) {
        const pad = pads[i]
        const rad = hashRange(0.32, 0.44, metrics.seed, 710 + i)
        const h = hashRange(0.34, 0.48, metrics.seed, 720 + i)
        placeRoofVent(batch, pad.x, pad.y - 0.05, pad.z, metrics.primaryYaw, rad, h, '#6e727c')
      }
    }
  },

  decorateWall(ctx: BuildingContext, wall: WallContext): void {
    const { lot, metrics, palette, batch, map, shell, lit, decor, frontageBlock, plant, hasFrontageSurvey } = ctx
    const { w, half, yaw, yard, isFront, isPorch, isStreetFacing, replaced, parkway, refaced, onDempsey, add, loc, pos, panel, headroom, pave, rnd } = wall
    const y = metrics.baseY
    const main = isFront && yard > 1.5 && yard < 25
    const entry = isPorch && yard > 1.45 && yard < 27
    const lawn = LAWNS[lot.osmId % LAWNS.length]

    let left = -half + 0.28
    let right = half - 0.28
    let side = 1
    let garageCenterU: number | undefined
    let garageWidth = 0
    let porchPlanterU: number | undefined

    // 1. Sculpted recessed residential garage portal + coach lanterns
    if (main && w > 5.15 && metrics.absArea > 70 && lot.type !== 'static_caravan') {
      const gw = Math.min(5.42, w - (entry ? 3.2 : 0.98))
      const edge = half - 0.46 - gw / 2
      side = headroom(-edge, gw) <= headroom(edge, gw) ? 1 : -1
      const gx = -side * edge
      const high = Math.min(2.36, headroom(gx, gw) - 0.26)
      if (high > 1.87) {
        const bottom = Math.min(-0.12, map.height(...loc(gx, 0)) - y - 0.13)
        emitRecessedGarage(shell, lit, batch, wall, {
          gx,
          gw,
          bottom,
          high,
          trimColor: palette.trim,
          accentColor: palette.accent,
          doorColor: palette.garage,
          frameColor: palette.frame,
          sconceColor: palette.frame,
          doubleBayDivider: (lot.osmId & 1) === 0,
        })
        pave(gx, gw + 0.42, '#8b8490', true)
        garageCenterU = gx
        garageWidth = gw
        if (side === 1) left = -half + gw + 0.86
        else right = half - gw - 0.86
      }
    }

    // 2. Sculpted front entry portico, stepped concrete stoop, paneled door & porch planter
    if (entry && right - left > 1.8) {
      const pw = Math.min(2.86, right - left - 0.12)
      const px = side === 1 ? left + pw * 0.5 : right - pw * 0.5
      const h = Math.min(2.68, headroom(px, pw) - 0.22)
      if (h > 2.15) {
        const span = Math.min(yard - 1.1, 1.32)
        frontageBlock(...loc(px, span / 2), pw, span + 0.09, yaw)
        // Stepped concrete porch stoop & crisp front tread
        add('box', px, -0.36, span / 2, pw, 0.99, span + 0.09, '#9f9694')
        add('box', px, 0.05, span + 0.08, Math.min(pw * 0.72, 1.55), 0.12, 0.24, '#aea6a2')
        if (!replaced && !parkway && !refaced) {
          // Recessed shaded entry alcove wall
          emitWallBox(shell, pos, px - pw * 0.48, px + pw * 0.48, -0.04, 2.48, 0.015, 0.05, '#685963', {
            skipBack: true,
            frontShade: 0.62,
          })
          // Profiled door frame casing + recessed wood/painted entry door
          emitWallBox(shell, pos, px - 0.64, px + 0.64, 0.08, 2.28, 0.05, 0.14, palette.trim, { skipBack: true })
          emitWallBox(shell, pos, px - 0.51, px + 0.51, 0.1, 2.16, 0.1, 0.155, palette.door, { skipBack: true })
          // Upper entry door glass transom lite
          panel(px, 1.84, 0.168, 0.74, 0.38, '#ffc98d', true, 0.68)
          // Brass door handle hardware
          add('box', px + 0.35, 1.08, 0.19, 0.055, 0.24, 0.065, '#ddb679')
        }
        // Tapered porch posts with stone/stucco base plinths & overhead fascia beam
        for (const k of [-1, 1]) {
          const cu = px + k * (pw / 2 - 0.15)
          add('box', cu, 0.38, span - 0.11, 0.24, 0.72, 0.24, palette.wainscot)
          add('box', cu, h * 0.5 + 0.28, span - 0.11, 0.14, Math.max(0.8, h - 0.56), 0.14, palette.trim)
        }
        add('box', px, h - 0.04, span * 0.5, pw + 0.18, 0.2, span + 0.38, palette.trim)
        add('box', px, h + 0.08, span * 0.5, pw + 0.22, 0.06, span + 0.42, palette.coping)
        // Warm recessed porch lantern (time-of-day signGlow diffuser)
        const [lx, ly, lz] = pos(px, h - 0.22, span * 0.54)
        placeWallSconce(batch, lx, ly, lz, yaw, 0.22, 0.2, 0.22, palette.frame, '#ffe49e')

        // Architectural porch planter box beside entry steps (kept clear of porch-side shrub row)
        if (!replaced && span > 0.85 && pw > 2.05) {
          const planterSide = side === 1 ? 1 : -1
          const candU = px + planterSide * (pw * 0.5 + 0.36)
          const sideShrubU = side * (-half + 0.2)
          if (Math.abs(candU) < half - 0.35 && Math.abs(candU - sideShrubU) > 0.9) {
            const [plx, plz] = loc(candU, Math.min(0.68, span * 0.65))
            if (map.closest(plx, plz, 0).margin > 1.2) {
              placePlanter(batch, plx, map.height(plx, plz), plz, yaw, 0.62, 0.54, 0.62, '#b68970')
              porchPlanterU = candU
            }
          }
        }
        pave(px, 1.12, '#8b848e')
        if (side === 1) left += pw + 0.14
        else right -= pw + 0.14
      }
    }

    // 3. Recessed 3D architectural windows across floors + story belt course + upper siding
    const floors = 3
    for (let floor = 0; floor < floors; floor++) {
      const l = floor === 0 ? left : -half + 0.33
      const r = floor === 0 ? right : half - 0.33
      const span = r - l
      if (span < 1.42) continue
      const count = Math.min(48, Math.max(1, Math.floor(span / (isStreetFacing ? 3.6 : 5.4))))
      const slot = span / count
      const cy = 2.7 * floor + 1.52
      const h = isStreetFacing ? 1.25 : 1.04
      for (let i = 0; i < count; i++) {
        const u = l + slot * (i + 0.5)
        const width = Math.min(isStreetFacing ? 2.78 : 1.85, slot * 0.66)
        if (headroom(u, width + 0.15) < cy + h * 0.5 + 0.18) continue
        // Preserve legacy RNG consumption order before skipping replaced/parkway/refaced faces
        const bright = rnd() < (isStreetFacing ? 0.46 : 0.24)
        const tint = (bright ? WARM_GLASS : COOL_GLASS)[Math.floor(rnd() * (bright ? WARM_GLASS.length : COOL_GLASS.length))]
        const wantShutters = width > 1.5 && slot - width > 0.8 && rnd() < 0.52
        if (parkway || refaced || replaced) continue

        emitRecessedWindow(shell, lit, wall, {
          u,
          cy,
          width,
          height: h,
          style: 'residential',
          frameColor: palette.frame,
          trimColor: palette.trim,
          glassColor: tint,
          shutterColor: palette.door,
          isBright: bright,
          detailed: isStreetFacing || onDempsey || yard < 18,
          seed: metrics.seed + wall.edgeIndex * 97 + floor * 31 + i * 7,
          shutters: isStreetFacing && wantShutters,
        })
      }

      // Second-story belly-band stringcourse & crisp clapboard accent siding
      if (!parkway && !refaced && !replaced && floor > 0 && span > 4 && headroom(0, span) > cy + 0.4) {
        if (isStreetFacing && (lot.osmId & 2) === 0) {
          const lines = Math.min(12, Math.floor((headroom(0, span) - cy + 1.05) / 0.214))
          for (let i = 1; i < lines; i++) panel(0, cy - 1.29 + i * 0.214, 0.022, w, 0.018, palette.accent)
        }
        emitWallBox(shell, pos, -half, half, cy - 1.37, cy - 1.22, 0.015, 0.105, palette.trim, { skipBack: true })
      }
    }

    // 4. Architectural louvered gable vent under high pitched peaks on front/side walls
    if (!replaced && !parkway && !refaced && !metrics.isFlatRoof && w >= 4.2 && isStreetFacing) {
      let peakH = 0
      let peakU = 0
      for (const [u0, u1, h0, h1] of wall.runs) {
        if (h0 > peakH) {
          peakH = h0
          peakU = u0
        }
        if (h1 > peakH) {
          peakH = h1
          peakU = u1
        }
      }
      const floorTop = metrics.stories >= 2 ? 5.15 : 2.55
      if (peakH > floorTop + 0.92 && Math.abs(peakU) < half - 0.85 && headroom(peakU, 0.9) >= peakH - 0.28) {
        const [gx, gy, gz] = pos(peakU, peakH - 0.62, 0.02)
        placeGableVent(batch, gx, gy, gz, yaw, 0.72, 0.56, palette.trim)
      }
    }

    // 5. Corner rain gutter downspout (tucked neatly against wall corner, deduplicated across adjacent walls)
    if (!replaced && !parkway && !refaced && ctx.state.downspoutCount < 2 && w > 3.6 && (isStreetFacing || yard < 16)) {
      const du = (hashUnit(metrics.seed, wall.edgeIndex, 31) < 0.5 ? -1 : 1) * (half - 0.22)
      const eaveH = headroom(du, 0.35)
      if (eaveH > 2.35 && eaveH < 9.5) {
        const [dx, dz] = loc(du, 0.015)
        const tooClose = ctx.state.downspouts.some(([ox, oz]) => (ox - dx) ** 2 + (oz - dz) ** 2 < 9.0)
        if (!tooClose) {
          const gY = map.height(dx, dz)
          const runH = y + eaveH - gY - 0.18
          if (runH > 2.0) {
            placeDownspout(batch, dx, gY, dz, yaw, runH, palette.trim)
            ctx.state.downspouts.push([dx, dz])
            ctx.state.downspoutCount++
          }
        }
      }
    }

    // 6. Discreet side/rear-yard AC condenser unit (never on front lawns or inner-L front walls!)
    if (
      !ctx.state.hasAcUnit &&
      !replaced &&
      !isFront &&
      !isPorch &&
      !isStreetFacing &&
      wall.edge.score < -0.1 &&
      w > 4.2 &&
      yard > 3.2 &&
      lot.type !== 'static_caravan' &&
      hashUnit(metrics.seed, wall.edgeIndex, 55) < 0.65
    ) {
      const au = hashRange(-half + 1.3, half - 1.3, metrics.seed, wall.edgeIndex, 57)
      const [ax, az] = loc(au, 0.62)
      const acMargin = map.closest(ax, az, 0).margin
      if (
        acMargin > 1.9 &&
        acMargin >= metrics.roadDist - 0.4 &&
        !map.parking?.contains(ax, az) &&
        !map.rail?.occupied(ax, az, 1.5)
      ) {
        placeAcCondenser(batch, ax, map.height(ax, az), az, yaw, '#9ba2a8')
        ctx.state.hasAcUnit = true
      }
    }

    // 7. Front yard lawn, foundation shrubs, residential fence divider & curbside mailbox
    if (!isStreetFacing || yard < 2.25 || w < 3.6) return
    if (yard < 25) {
      const [gx, gz] = loc(0, yard * 0.45)
      decor.paving.push({ x: gx, z: gz, w: w + 0.26, d: yard * 1.1, yaw: -yaw, color: lawn, grass: true })
    }
    if (right - left > 1.6) {
      for (let u = left + 0.53; u < right - 0.15; u += 0.96) {
        const sh = 0.82 + rnd() * 0.49
        if (porchPlanterU !== undefined && Math.abs(u - porchPlanterU) < 0.85) continue
        plant(...loc(u, 1.34), sh, 'shrub')
      }
    }
    if (entry && yard > 4.5 && w > 5.4) {
      const off = side * (-half + 0.2)
      for (let j = 0; j < 3; j++) plant(...loc(off, 1.5 + j * 0.87), 0.95 + 0.12 * j, 'shrub')
    }

    // Curbside mailbox tucked beside the driveway apron edge (strictly clear of road & driveway!)
    if (!ctx.state.hasMailbox && main && garageCenterU !== undefined && yard > 3.6 && yard < 17) {
      const mbU = garageCenterU + side * (garageWidth * 0.5 + 0.68)
      if (Math.abs(mbU) < half + 0.4) {
        const [rx, rz] = loc(mbU, 0)
        const roadGap = map.closest(rx, rz, 0).margin
        if (roadGap > 2.6 && roadGap < 18) {
          const [mx, mz] = loc(mbU, roadGap - 0.82)
          const hit = map.closest(mx, mz, 0)
          if (
            hit.margin >= 0.65 &&
            hit.margin <= 1.85 &&
            !map.parking?.contains(mx, mz) &&
            !map.rail?.occupied(mx, mz, 1.5) &&
            !hasFrontageSurvey?.(map, mx, mz)
          ) {
            placeMailbox(batch, mx, map.height(mx, mz), mz, yaw, hashPick(['#3d424f', '#594842', '#707780'], metrics.seed, 91))
            ctx.state.hasMailbox = true
          }
        }
      }
    }

    if (!main || yard < 4) return
    const fence = side * (half - 0.09)
    let length = Math.min(9.5, yard - 2.12)
    if (
      length > 1.1 &&
      rnd() < 0.72 &&
      map.closest(...loc(fence, length)).margin > 1.4 &&
      !hasFrontageSurvey?.(map, ...loc(fence, length))
    ) {
      const [fx, fz] = loc(fence, length)
      if (fx > 732 && fx < 1780 && Math.abs(fz + fx * 0.28 - 939) < 22) {
        const hit = map.closest(fx, fz)
        if (hit.seg.road.name === 'Yosemite Drive' && hit.d < 10.2) length = Math.max(0.6, length - (10.35 - hit.d))
      }
      const [u, v] = loc(fence, length * 0.5)
      const h = map.height(u, v)
      frontageBlock(u, v, 0.12, length, yaw)
      batch.shape('box', u, h + 0.39, v, 0.12, 1.27, length, '#a17c74', yaw)
      batch.shape('box', u, h + 1.03, v, 0.17, 0.085, length + 0.1, '#dcbda5', yaw)
    }
    if (yard > 4.3 && right - left > 2.1 && rnd() < 0.27) {
      const q = loc(fence * 0.82, Math.min(yard * 0.67, 7))
      plant(...q, 3.6 + rnd() * 4.8, 'cypress')
    }
  },

  decorateLot(_ctx: BuildingContext): void {
    // Side-yard AC units & curbside mailboxes are placed during wall traversal
    // where wall orientation & driveway offsets are already known.
  },
}
