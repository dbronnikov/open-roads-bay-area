import type { Batches } from './batch'
import type { Merchant } from './commerce'
import type { Flat } from './ground'
import { mallEntries } from './mallEntries'
import type { Terrain } from './map'
import { sign } from './signs'
import type { Block } from './storefronts'

// Prefer recognizable anchors and a mix of uses. Only mapped tenants at
// the specified door qualify, even if the directory changes in a refresh.
const anchors = [
  ["Dick's Sporting Goods", 'Old Navy', "Levi's Outlet", 'Jollibee'],
  ['H&M', 'Sephora', 'Coach', 'Olive Garden'],
  ['Burlington', 'Marshalls', 'Banana Republic', 'ASICS'],
  ['Nike Factory Store', 'Adidas', 'LEGOLAND Discovery Center', 'Dining Pavilion'],
  ["Dave & Buster's", 'Lids', 'American Eagle Outfitters', 'Ume Tea'],
  ["Kohl's", 'Hot Topic', 'The Escape Game', 'GameStop'],
]

export function mallBoards(batch: Batches, map: Terrain, decor: Flat, block: Block, list: Merchant[]) {
  mallEntries.forEach(([x, z, yaw, color], i) => {
    const tenants = list.filter((m) => m.door === i + 1 && !m.approx)
    if (!tenants.length) return
    const order = (m: Merchant) => {
      const rank = anchors[i].indexOf(m.name)
      return rank >= 0 ? rank : 4 + Math.hypot(x - m.x, z - m.z)
    }
    tenants.sort((a, b) => order(a) - order(b))
    const names = [...new Set(tenants.map((m) => m.name.toUpperCase()))].slice(0, 4)
    const y = map.height(x, z)
    const add = batch.frame(x, y, z, yaw)
    const c = Math.cos(yaw),
      s = Math.sin(yaw)
    // Twin backlit cabinets sit between the entrance number and the two
    // masonry piers. Everything is above the canopy, clear of the road.
    for (const side of [-1, 1]) {
      const u = side * 10.42
      const offset = side === -1 ? 0 : 2
      const rows = names.slice(offset, offset + 2)
      if (!rows.length) continue
      const a = x + c * u + s * 2.08,
        b = z - s * u + c * 2.08
      add('box', u, 6.21, 1.58, 7.41, 2.75, 0.96, '#242436')
      add('box', u, 7.47, 2.09, 7.2, 0.14, 0.07, color, 0, true)
      add('box', u, 4.94, 2.09, 7.2, 0.06, 0.07, '#ffdca1', 0, true)
      if (rows.length > 1) add('box', u, 6.2, 2.09, 6.76, 0.024, 0.04, '#ab9a94', 0, true)
      rows.forEach((title, j) =>
        sign(
          batch,
          a,
          y + 6.2 + ((rows.length - 1) / 2 - j) * 1.15,
          b,
          yaw,
          7.18,
          1.08,
          title,
          '#242436',
          '#fff2d5',
          'bold',
          false,
        ),
      )
      decor.lights.push([a + 1.45 * s, b + 1.45 * c, 4.5])
    }
    // Entry 6 opens onto the pedestrian court between the cinema and
    // Outback. Repeat its directory where drivers can see it from the lot.
    if (i === 5) {
      function pave(u: number, d: number, w: number, depth: number, tone: string) {
        decor.paving.push({ x: x + u * c + d * s, z: z - u * s + d * c, w, d: depth, yaw: -yaw, color: tone })
      }
      pave(-9.6, 23.6, 41.7, 48, '#978783')
      pave(28.4, 38.8, 46.4, 19.9, '#978783')
      pave(41.8, 15.4, 8.2, 30.8, '#978783')
      pave(0, 23.6, 13.7, 48, '#b8a79b')
      pave(22, 38.8, 56.9, 9.5, '#b8a79b')
      for (let j = 1; j <= 6; j++) pave(0, 5 * j, 13.7, 0.19, '#947d72')
      for (let j = 1; j <= 4; j++) pave(4.5 * j, 38.8, 0.2, 9.5, '#947d72')

      const a = x + 32 * c + 37 * s,
        b = z - 32 * s + 37 * c
      const face = yaw + Math.PI / 2 + 0.27
      const base = map.height(a, b)
      const post = batch.frame(a, base, b, face)
      block(a, b, 6.75, 1.27, face)
      post('box', 0, 0.23, 0, 6.75, 1.22, 1.27, '#805349')
      post('box', 0, 0.87, 0, 6.92, 0.19, 1.36, '#e3c69c')
      post('box', 0, 3.58, 0, 6.53, 5.41, 0.86, '#28273a')
      for (const k of [-1, 1]) {
        post('box', k * 3.12, 3.65, 0, 0.36, 5.67, 1.06, '#c29879')
        post('box', k * 3.12, 3.65, 0.55, 0.062, 5.55, 0.049, '#ffe0ac', 0, true)
      }
      post('box', 0, 6.5, 0, 6.89, 0.31, 1.29, '#e2c39e')
      const row = (h: number, rise: number, title: string, bg: string, fg = '#fff3d7') =>
        sign(
          batch,
          a + Math.sin(face) * 0.46,
          base + h,
          b + Math.cos(face) * 0.46,
          face,
          5.78,
          rise,
          title,
          bg,
          fg,
          'bold',
          false,
        )
      row(5.82, 0.91, 'G R E A T  M A L L', '#f3d6b5', '#242436')
      row(4.68, 1.38, 'ENTRY 6   →', color)
      row(2.44, 2.96, names.join('|'), '#28273a')
      decor.lights.push([a + Math.sin(face), b + Math.cos(face), 6])
    }
  })
}
