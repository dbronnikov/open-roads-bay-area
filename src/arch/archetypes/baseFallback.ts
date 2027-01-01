import {
  hashPick,
  hashRange,
  type ArchetypeId,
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
import { placeCanopyBlade, placeDownspout, placeHvacRtu, placeRoofVent } from '../microProps.ts'
import type { Lot } from '../../map.ts'

const FALLBACK_PALETTES: Record<Exclude<ArchetypeId, 'california-ranch' | 'strip-retail'>, readonly ArchetypePalette[]> = {
  'tilt-up-industrial': [
    {
      wall: '#bab7b5',
      accent: '#787b86',
      trim: '#dddad5',
      door: '#424752',
      garage: '#777b85',
      frame: '#333845',
      awning: '#465466',
      signBg: '#323743',
      signGlow: '#dcefff',
      coping: '#676b74',
      wainscot: '#868486',
    },
    {
      wall: '#c4bcb2',
      accent: '#827b78',
      trim: '#e4dfd7',
      door: '#3d4550',
      garage: '#7a787e',
      frame: '#343844',
      awning: '#4a5a68',
      signBg: '#343944',
      signGlow: '#ffe5bd',
      coping: '#6d6969',
      wainscot: '#8e8681',
    },
  ],
  'garden-apartments': [
    {
      wall: '#d8c3ad',
      accent: '#8d7367',
      trim: '#f0e3d1',
      door: '#3d5a64',
      garage: '#a5958c',
      frame: '#3a3642',
      awning: '#556c64',
      signBg: '#3c3844',
      signGlow: '#ffd898',
      coping: '#796c66',
      wainscot: '#a38f82',
    },
    {
      wall: '#c7c2b9',
      accent: '#7a7c87',
      trim: '#ece8df',
      door: '#7c453e',
      garage: '#989598',
      frame: '#373a44',
      awning: '#4c5f6c',
      signBg: '#383d48',
      signGlow: '#ffdca0',
      coping: '#6e7078',
      wainscot: '#928e8a',
    },
  ],
  'civic-campus': [
    {
      wall: '#d2c5b4',
      accent: '#8e7c71',
      trim: '#ece3d6',
      door: '#3a5164',
      garage: '#8f8682',
      frame: '#363b46',
      awning: '#415b6d',
      signBg: '#333b48',
      signGlow: '#ffe2ad',
      coping: '#746c68',
      wainscot: '#9b8d82',
    },
  ],
  'mobile-home': [
    {
      wall: '#d4c9bc',
      accent: '#8a827b',
      trim: '#ede7dc',
      door: '#455e66',
      garage: '#ada49c',
      frame: '#3d3c44',
      awning: '#6e7b82',
      signBg: '#42424a',
      signGlow: '#ffd896',
      coping: '#7e7874',
      wainscot: '#9c958e',
    },
    {
      wall: '#c4cdd0',
      accent: '#73828a',
      trim: '#eaedf0',
      door: '#7e4a44',
      garage: '#9ba6ac',
      frame: '#3a404a',
      awning: '#556c78',
      signBg: '#3c434d',
      signGlow: '#ffd896',
      coping: '#727b82',
      wainscot: '#8f999e',
    },
  ],
}

const WARM_GLASS = ['#ffc487', '#ffd89c', '#efad7c', '#ffce93']
const COOL_GLASS = ['#52648c', '#3c4d71', '#576181', '#445c74']

/**
 * Shared Step 2a base-grammar implementation for reserved Step 2b archetype slots.
 * Gives tilt-up industrial, garden apartments, civic campuses, and mobile homes
 * immediate recessed windows, flat-roof parapets, rooftop HVAC/vents, and downspouts
 * while remaining cleanly swappable by dedicated Step 2b modules.
 */
export function createBaseFallbackArchetype(
  id: Exclude<ArchetypeId, 'california-ranch' | 'strip-retail'>,
): BuildingArchetype {
  const isIndustrial = id === 'tilt-up-industrial'
  const isMobileHome = id === 'mobile-home'

  return {
    id,

    resolvePalette(_lot: Lot, metrics: BuildingMetrics): ArchetypePalette {
      return hashPick(FALLBACK_PALETTES[id], metrics.seed, 19)
    },

    decorateRoof(ctx: BuildingContext): void {
      const { metrics, points, indices, perimeter, batch, shell, palette, canOwnRoofEdge } = ctx
      if (!isMobileHome && (metrics.isFlatRoof || metrics.flatRoofRatio > 0.55)) {
        emitParapet(shell, points, perimeter, canOwnRoofEdge, {
          height: isIndustrial ? 0.95 : 0.68,
          thickness: 0.32,
          wallColor: palette.wall,
          corniceColor: palette.trim,
          copingColor: palette.coping,
        })
        if (metrics.absArea > 120) {
          const maxRtu = Math.max(1, Math.min(isIndustrial ? 6 : 3, Math.floor(metrics.absArea / 320) + 1))
          const pads = sampleRoofPads(points, indices, perimeter, {
            flatOnly: true,
            minInsetM: 2.1,
            minSpacingM: 6.2,
            maxCount: maxRtu,
            seed: metrics.seed ^ 0x621,
          })
          for (let i = 0; i < pads.length; i++) {
            const p = pads[i]
            const w = hashRange(2.0, 2.8, metrics.seed, 630 + i)
            const h = hashRange(1.05, 1.45, metrics.seed, 640 + i)
            const d = hashRange(1.5, 2.0, metrics.seed, 650 + i)
            placeHvacRtu(batch, p.x, p.y - 0.03, p.z, metrics.primaryYaw, w, h, d, '#a7aeb6')
          }
        }
      } else if (metrics.absArea > 45) {
        const pads = sampleRoofPads(points, indices, perimeter, {
          flatOnly: false,
          minInsetM: 0.95,
          minSpacingM: 3.5,
          maxCount: 1,
          seed: metrics.seed ^ 0x677,
        })
        for (const p of pads) placeRoofVent(batch, p.x, p.y - 0.05, p.z, metrics.primaryYaw, 0.36, 0.4, '#737882')
      }
    },

    decorateWall(ctx: BuildingContext, wall: WallContext): void {
      const { lot, metrics, palette, batch, map, shell, lit } = ctx
      const { w, half, yaw, yard, isStreetFacing, hasSuiteFrontage, replaced, parkway, refaced, loc, pos, headroom, rnd } = wall
      const y = metrics.baseY

      if (!replaced && !parkway && !refaced && !hasSuiteFrontage && !isMobileHome && w >= 6) {
        const yBot = Math.min(-0.1, map.height(...loc(0, 0)) - y - 0.25)
        emitWainscot(shell, wall, -half + 0.04, half - 0.04, yBot, 0.72 - yBot, 0.06, palette.wainscot, palette.trim)
        if (isIndustrial && w >= 9) {
          const bays = Math.max(2, Math.min(10, Math.round(w / 7.5)))
          for (let i = 0; i <= bays; i++) {
            const pu = -half + (w * i) / bays + (i === 0 ? 0.24 : i === bays ? -0.24 : 0)
            const topH = headroom(pu, 0.5)
            if (topH > 3.2) {
              emitPilaster(shell, wall, pu, yBot, topH - 0.06, 0.38, 0.1, palette.accent, palette.wainscot, palette.trim)
            }
          }
        }
      }

      const floors = isMobileHome ? 1 : Math.min(12, Math.ceil((lot.survey ?? lot.height ?? (lot.levels ?? 2) * 3.3) / 3.2))
      for (let floor = 0; floor < floors; floor++) {
        const l = -half + 0.42
        const r = half - 0.42
        const span = r - l
        if (span < 1.45) continue
        const spacing = isMobileHome ? 3.8 : isIndustrial ? 4.8 : isStreetFacing ? 3.6 : 5.0
        const count = Math.min(48, Math.max(1, Math.floor(span / spacing)))
        const slot = span / count
        const cy = (isMobileHome ? 2.6 : 3.25) * floor + (isMobileHome ? 1.42 : 1.62)
        const h = isMobileHome ? 1.05 : isIndustrial ? 1.48 : 1.56
        for (let i = 0; i < count; i++) {
          const u = l + slot * (i + 0.5)
          const width = Math.min(isMobileHome ? 1.65 : 4.2, slot * (isIndustrial ? 0.72 : 0.68))
          if (headroom(u, width + 0.18) < cy + h * 0.5 + 0.2) continue
          const bright = rnd() < (isStreetFacing ? 0.42 : 0.22)
          const tint = (bright ? WARM_GLASS : COOL_GLASS)[Math.floor(rnd() * (bright ? WARM_GLASS.length : COOL_GLASS.length))]
          if (parkway || refaced || replaced || (hasSuiteFrontage && floor === 0)) continue

          emitRecessedWindow(shell, lit, wall, {
            u,
            cy,
            width,
            height: h,
            style: isMobileHome ? 'residential' : isIndustrial ? 'office' : 'office',
            frameColor: palette.frame,
            trimColor: palette.trim,
            glassColor: tint,
            isBright: bright,
            detailed: isStreetFacing || yard < 20,
            seed: metrics.seed + wall.edgeIndex * 89 + floor * 29 + i * 7,
          })
        }
        if (!parkway && !refaced && !replaced && floor > 0 && span > 4 && headroom(0, span) > cy + 0.4) {
          emitWallBox(shell, pos, -half, half, cy - 1.36, cy - 1.2, 0.015, 0.095, palette.accent, { skipBack: true })
        }
      }

      if (!parkway && !refaced && !replaced && !hasSuiteFrontage && !isMobileHome) {
        if (isStreetFacing && w > 8 && yard > 2.2 && headroom(0, 3.6) > 3.7) {
          const [ax, ay, az] = pos(0, 3.05, 0.02)
          placeCanopyBlade(batch, ax, ay, az, yaw, Math.min(4.2, w * 0.36), 0.78, Math.min(1.2, yard - 0.9), palette.frame)
        } else if (!isStreetFacing && isIndustrial && w > 10 && headroom(0, 1.6) > 3.0) {
          const yBot = Math.min(-0.04, map.height(...loc(0, 0)) - y - 0.08)
          emitServiceDoor(shell, batch, wall, 0, yBot, palette.frame, '#505660', palette.frame)
        }
        if (ctx.state.downspoutCount < 2 && w >= 6.5) {
          const du = half - 0.48
          const eaveH = headroom(du, 0.4)
          if (eaveH > 2.6 && eaveH < 12) {
            const [dx, dz] = loc(du, 0.02)
            const gY = map.height(dx, dz)
            if (y + eaveH - gY > 2.2) {
              placeDownspout(batch, dx, gY, dz, yaw, y + eaveH - gY - 0.15, palette.coping)
              ctx.state.downspoutCount++
            }
          }
        }
      }
    },

    decorateLot(_ctx: BuildingContext): void {},
  }
}
