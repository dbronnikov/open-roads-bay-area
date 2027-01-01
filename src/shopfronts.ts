import { serraFront } from './serraFronts'
import { food } from './commerce'
import type { Batches } from './batch'
import type { Terrain, Lot } from './map'
import type { Flat } from './ground'
import { glazing } from './storefronts'
import { isMilmontWorks } from './milmontWorks.ts'
import { mccarthyRanch } from './mccarthyRanch'
import { modeledSuites } from './districtLoader'
import { isOfficeSuiteKind } from './arch/contract'
import {
  placeAwningSlope,
  placeBladeSign,
  placeBollard,
  placeCanopyBlade,
  placePlanter,
  placeSignCabinet,
  placeTrashBin,
  registerMicroPropKit,
} from './arch/microProps'
import { SignAtlasBatcher } from './arch/signAtlas'

type Block = (x: number, z: number, w: number, d: number, yaw?: number) => void
const ink = '#343446',
  ivory = '#fff0d2'
const awningSwatches = ['#9b4439', '#326367', '#7b3c46', '#3d536c', '#3f634d', '#5c4b44']
const signGlowSwatches = ['#ffd48f', '#ffe6b8', '#f5b584', '#c9ecff', '#bfe8d8', '#f4c8a2']
const finishes = [
  ['#c89d7c', '#794847', '#ecd6bb'],
  ['#b98a77', '#53374a', '#ead0a6'],
  ['#e1c4a5', '#9d5141', '#ece1cb'],
  ['#8b8382', '#404756', '#cac6bd'],
  ['#dbb391', '#3e5d65', '#ffe3bb'],
  ['#bd9988', '#66524d', '#dfd2c2'],
]
function hash(s: string) {
  let k = 3
  for (const l of s) k = (Math.imul(k, 31) + l.charCodeAt(0)) | 0
  return k >>> 0
}
// Directory projections locate the approach and render real OSM business names
// onto backlit fascia sign cabinets via per-cell CanvasTexture atlases.
export function storefronts(batch: Batches, map: Terrain, lots: Lot[], decor: Flat, block: Block) {
  glazing(batch)
  registerMicroPropKit(batch)
  const signAtlas = new SignAtlasBatcher(batch)
  for (const lot of lots) {
    if (lot.osmId === 39042000 && !lot.omitted && lot.suites?.length) {
      mccarthyRanch(batch, map, lot, decor, block)
      continue
    }
    for (const m of lot.suites ?? []) {
      if (!m.front || modeledSuites.has(m)) continue
      const [x, z, yaw, w] = m.front
      if (serraFront(batch, lot)) {
        // Keep the same directory threshold, paving and contact envelope.
        const s = Math.sin(yaw), c = Math.cos(yaw)
        block(x + s * 0.31, z + c * 0.31, w, 0.62, yaw)
        decor.paving.push({ x: x + s * 0.94, z: z + c * 0.94, w, d: 1.9, yaw: -yaw, color: '#ad9d93' })
        continue
      }
      const k = hash(m.id),
        style = hash(m.center ?? String(lot.osmId)) % finishes.length
      const [stucco, cap, trim] = finishes[style]
      const s = Math.sin(yaw),
        c = Math.cos(yaw),
        y = map.height(x, z),
        add = batch.frame(x, y, z, yaw)
      // Two bespoke Milpitas Square galleries already have a deep canopy.
      if (lot.osmId === 129081203 || lot.osmId === 129081204) continue
      const height = (lot.base ?? y) - y + (lot.survey ?? lot.height ?? 6)
      const office = isOfficeSuiteKind(m.kind)
      if (!office && isMilmontWorks(lot)) {
        // Keep the exact v18 contact and apron but omit the retail display.
        block(x + s * 0.31, z + c * 0.31, w, 0.62, yaw)
        decor.paving.push({ x: x + s * 0.94, z: z + c * 0.94, w, d: 1.9, yaw: -yaw, color: '#ad9d93' })
        continue
      }
      const major = w > 13 && height > 5.9 && !office
      const h = office ? 3.95 : major ? 5.74 : Math.max(4.35, Math.min(5.2, height - 0.24))
      const span = Math.min(w - 0.36, 12)
      if (!office) {
        block(x + s * 0.31, z + c * 0.31, w, 0.62, yaw)
        decor.paving.push({ x: x + s * 0.94, z: z + c * 0.94, w, d: 1.9, yaw: -yaw, color: '#ad9d93' })
        // The Community Center keeps the same apron and wall contact.
        if (lot.osmId === 174702114) continue
        // A solid reveal masks procedural windows behind the shop glass.
        add('box', 0, (h - 1) / 2, 0.12, w, h + 1, 0.34, stucco)
        add('box', 0, 1.33, 0.32, w - 0.22, 2.93, 0.12, ink)
        const bays = Math.max(1, Math.floor((w - 0.26) / 2.7))
        const pitch = (w - 0.26) / bays
        const door = k % 3 === 1 ? Math.floor(bays / 2) : k % 3 === 0 ? 0 : bays - 1
        for (let j = 0; j < bays; j++) {
          const u = (j + 0.5 - bays * 0.5) * pitch
          const entry = door === j
          const display = entry
            ? 3
            : food.has(m.kind)
              ? 8 + ((k + j) % 3)
              : m.kind === 'clothes'
                ? 4 + (j % 2)
                : [0, 1, 6, 2, 7][(k + j) % 5]
          batch.shape(
            'display' + display,
            x + c * u + s * 0.408,
            y + (entry ? 1.3 : 1.51),
            z - s * u + c * 0.408,
            pitch - 0.12,
            entry ? 2.7 : 2.34,
            1,
            '#fff',
            yaw,
          )
          if (!entry) add('box', u, 0.19, 0.44, pitch - 0.06, 0.32, 0.22, trim)
          if (j > 0) add('box', u - pitch * 0.5, 1.41, 0.415, 0.09, 2.85, 0.13, ink)
          add('box', u, 2.94, 0.68, Math.min(1.43, pitch - 0.25), 0.055, 0.22, '#ffe2b8', 0, true)
        }
        const doorU = (door + 0.5 - bays * 0.5) * pitch
        for (const f of [-1, 1]) {
          const u = f * (w * 0.5 - 0.094)
          add('box', u, 1.27, 0.38, 0.235, 3.88, 0.58, trim)
          add('box', u, 0.15, 0.41, 0.265, 1.08, 0.65, cap)
        }
        const depth = major ? 1.65 : style % 2 ? 1.2 : 0.98
        const isFood = food.has(m.kind)
        const useSlopeAwning = !major && (isFood || style % 2 === 0)
        const awningCol = awningSwatches[(style + (k % 2)) % awningSwatches.length]
        if (useSlopeAwning) {
          // Sculpted instanced fabric retail/cafe awning across the storefront bays
          const awGroups = Math.max(1, Math.min(4, Math.round(w / 5.2)))
          const awPitch = (w - 0.36) / awGroups
          for (let g = 0; g < awGroups; g++) {
            const gu = (g + 0.5 - awGroups * 0.5) * awPitch
            const ax = x + c * gu + s * 0.28
            const az = z - s * gu + c * 0.28
            placeAwningSlope(batch, ax, y + 2.86, az, yaw, awPitch - 0.14, 0.78, depth, awningCol)
          }
        } else {
          // Cantilevered contemporary aluminum sunshade canopy split into proportional bay modules
          // so steel tie-rods & wall plates never stretch on wide major anchor storefronts.
          const canopyGroups = w > 5.4 ? Math.max(2, Math.min(6, Math.round(w / 4.6))) : 1
          const canopyPitch = Math.max(1.2, w - 0.28) / canopyGroups
          const strutRise = major ? 0.54 : 0.68
          for (let g = 0; g < canopyGroups; g++) {
            const gu = (g + 0.5 - canopyGroups * 0.5) * canopyPitch
            const ax = x + c * gu + s * 0.28
            const az = z - s * gu + c * 0.28
            placeCanopyBlade(batch, ax, y + 2.94, az, yaw, Math.max(1.1, canopyPitch - 0.08), strutRise, depth, ink)
          }
          if (isFood && k % 4 === 0) {
            for (let j = 0.22; j < w; j += 0.6)
              add('box', j - w / 2, 3.06, depth + 0.31, 0.21, 0.16, 0.04, ivory)
          }
        }
        // Architectural illuminated fascia sign cabinet with real OSM business name atlas
        if (h >= 4.25 && w >= 3.2) {
          const signW = Math.min(w - 1.1, major ? 8.2 : 4.2)
          const signH = major ? 0.88 : 0.62
          const signY = major ? h - 0.96 : Math.min(h - 0.42, 4.08)
          const sx = x + s * (major ? 0.66 : 0.28)
          const sz = z + c * (major ? 0.66 : 0.28)
          const glowCol = signGlowSwatches[k % signGlowSwatches.length]
          const hasAtlasSign = signAtlas.add({
            id: m.id,
            name: m.name,
            kind: m.kind,
            x: sx,
            y: y + signY,
            z: sz,
            yaw,
            width: signW,
            height: signH,
            depth: 0.24,
          })
          placeSignCabinet(batch, sx, y + signY, sz, yaw, signW, signH, 0.24, ink, glowCol, hasAtlasSign)
        }
        // Projecting pedestrian blade sign hanging cleanly below the canopy line clear of end pilasters
        if (!major && w >= 6.8 && k % 2 === 0) {
          const bu = (k % 4 === 0 ? -1 : 1) * (w * 0.5 - 0.34)
          placeBladeSign(batch, x + c * bu + s * 0.34, y + 2.5, z - s * bu + c * 0.34, yaw, 0.42, 0.72, ink, signGlowSwatches[(k + 2) % signGlowSwatches.length])
        }
        const safePropAt = (px: number, pz: number) =>
          map.closest(px, pz, 0).margin > 0.7 &&
          !map.parking?.contains(px, pz) &&
          !map.driveways.contains(px, pz) &&
          !map.rail?.occupied(px, pz, 1.5)
        // Sidewalk apron micro-clutter tucked cleanly within the storefront reveal envelope (never blocking entry door!)
        if (w >= 7.2) {
          for (const f of [-1, 1] as const) {
            const pu = f * (w * 0.5 - 0.54)
            if (Math.abs(pu - doorU) < 1.35) continue
            const px = x + c * pu + s * 0.68
            const pz = z - s * pu + c * 0.68
            if (safePropAt(px, pz)) {
              placePlanter(batch, px, map.height(px, pz), pz, yaw, 0.72, 0.56, 0.72, trim)
            }
          }
          if (w >= 9.5 && k % 3 === 0) {
            const tu = (k % 2 ? 1 : -1) * (w * 0.5 - 1.48)
            if (Math.abs(tu - doorU) >= 1.35) {
              const tx = x + c * tu + s * 0.68
              const tz = z - s * tu + c * 0.68
              if (safePropAt(tx, tz)) {
                placeTrashBin(batch, tx, map.height(tx, tz), tz, yaw, ink)
              }
            }
          }
        }
        if (major) {
          for (const f of [-1, 1] as const) {
            const bu = f * 2.2
            const bx = x + c * bu + s * 0.84
            const bz = z - s * bu + c * 0.84
            if (safePropAt(bx, bz)) {
              placeBollard(batch, bx, map.height(bx, bz), bz, '#c7973c', 0.94, 0.19)
            }
          }
        }
        add('box', 0, h, 0.17, w + 0.04, 0.17, 0.78, cap)
        if (style === 2 || style === 0) {
          add('hip', 0, h + 0.07, -0.23, w, 0.48, 1.79, cap)
          for (const j of [0, 1, 2])
            add('box', 0, h + 0.13 + 0.11 * j, 0.63 - 0.21 * j, w - 0.37 * j, 0.045, 0.067, '#704046')
        }
        if (major) {
          const wide = Math.min(w - 0.6, span + 1.6)
          add('box', 0, h - 0.98, 0.4, wide, 2.4, 0.54, trim)
          add('box', 0, h + 0.2, 0.4, wide + 0.35, 0.22, 0.98, cap)
          for (const f of [-1, 1]) add('box', f * (wide * 0.5 - 0.14), h - 1, 0.73, 0.18, 2.3, 0.15, cap)
        }
      }
    }
  }
  signAtlas.finish()
}
