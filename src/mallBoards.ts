import type { Batches } from './batch'
import type { Flat } from './ground'
import { mallEntries } from './mallEntries'
import type { Terrain } from './map'
import type { Block } from './storefronts'

// A suggested mall entrance is a navigation hint, never evidence for
// projecting an indoor shop's name onto the exterior. Keep the court.
export function mallBoards(batch: Batches, map: Terrain, decor: Flat, block: Block) {
  mallEntries.forEach(([x, z, yaw], i) => {
    const c = Math.cos(yaw), s = Math.sin(yaw)
    // Preserve the pedestrian court and its numbered approach.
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
      decor.lights.push([a + Math.sin(face), b + Math.cos(face), 6])
    }
  })
}
