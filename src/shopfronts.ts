import { serraFront } from './serraFronts'
import { food } from './commerce'
import type { Batches } from './batch'
import type { Terrain, Lot } from './map'
import type { Flat } from './ground'
import { glazing } from './storefronts'
import { isMilmontWorks } from './milmontWorks.ts'
import { mccarthyRanch } from './mccarthyRanch'
import { modeledSuites } from './districtLoader'

type Block = (x: number, z: number, w: number, d: number, yaw?: number) => void
const ink = '#343446',
  ivory = '#fff0d2',
  sand = '#dfc3a5'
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
// Directory projections locate the approach and provide unlettered infill.
// No title or inferred chain palette may be drawn from those records.
export function storefronts(batch: Batches, map: Terrain, lots: Lot[], decor: Flat, block: Block) {
  glazing(batch)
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
      const office =
        /company|hotel|office|works|industrial|factory|research|financial|laboratory|engineer|storage|^it$/.test(
          m.kind,
        )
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
          add('box', u, 2.83, 0.68, Math.min(1.43, pitch - 0.25), 0.055, 0.22, '#ffe2b8', 0, true)
        }
        for (const f of [-1, 1]) {
          const u = f * (w * 0.5 - 0.094)
          add('box', u, 1.27, 0.38, 0.235, 3.88, 0.58, trim)
          add('box', u, 0.15, 0.41, 0.265, 1.08, 0.65, cap)
        }
        const depth = major ? 1.76 : style % 2 ? 1.23 : 0.96
        add('box', 0, 2.98, depth * 0.5 + 0.26, w, 0.24, depth + 0.17, cap)
        add('box', 0, 2.97, depth + 0.36, w, 0.18, 0.11, k % 2 === 0 ? stucco : trim)
        if (food.has(m.kind) && k % 4 === 0)
          for (let j = 0.22; j < w; j += 0.6)
            add('box', j - w / 2, 2.96, depth + 0.43, 0.21, 0.2, 0.04, ivory)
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
}
