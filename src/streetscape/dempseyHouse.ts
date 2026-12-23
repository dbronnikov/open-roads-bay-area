import type { Add, Batches } from '../batch'
import type { Vertex } from '../roof'
import { east, south } from './dempseyPlan'

// Offset measured eave runs on the eight OSM house shells. Keep all
// detail above the existing foundation and confined to the near returns.
// Finish, battens, rain goods and window trim are an interpretation.
export function dempseyHouse(
  batch: Batches, add: Add, pos: (u: number, h: number, t: number) => Vertex,
  runs: number[][], width: number, trim: string, accent: string,
) {
  const back = (u: number) => {
    const [x, , z] = pos(u, 0, 0)
    return (x - 193.47) * south - (z - 1444.08) * east
  }
  const l = back(-width / 2), r = back(width / 2)
  if (Math.min(l, r) > 20 || width < 3.4) return
  const side = Math.abs(l - r) > .87 * width
  for (const [a, b, h, k] of runs) {
    if (b - a < .45 || Math.max(back(a), back(b)) > 23) continue
    // Sloping bargeboard, shadow at the bottom edge and a cap on the
    // horizontal returns. Work up to individual height discontinuities.
    const beam = (drop: number, depth: number, size: number, tint: string) =>
      batch.beam(pos(a, h - drop, depth), pos(b, k - drop, depth), size, tint, 'box')
    beam(.188, .316, .087, accent)
    beam(.102, .335, .082, trim)
    if (!side) continue
    // Stop battens short of any upper storey and above ground-floor glazing.
    if (Math.max(h, k) > 3.4 && Math.abs(h - k) > .75) {
      for (let u = a + .24; u < b - .09; u += .39) {
        const top = Math.min(3.35, h + (k - h) * (u - a) / (b - a) - .23)
        if (top > 2.59)
          add('box', u, (2.42 + top) / 2, .033, .054, top - 2.42, .072, trim)
      }
    }
    if (Math.min(h, k) > 2.73)
      add('box', (a + b) / 2, 2.41, .056, b - a, .092, .132, accent)
    add('box', (a + b) / 2, .2, .037, b - a, .17, .089, accent)
    const end = l < r ? a : b
    if (Math.abs(end) < width / 2 - .1 || back(end) > 16) continue
    const u = end - Math.sign(end) * .246
    const top = h + (k - h) * (u - a) / (b - a) - .28
    add('box', u, (top + .22) / 2, .11, .093, top - .22, .096, trim)
    batch.beam(pos(u, top, .11), pos(u, top + .145, .31), .098, trim, 'box')
    batch.beam(pos(u, .25, .11), pos(u, .16, .26), .093, trim, 'box')
    for (const y of [.45, top - .28]) add('box', u, y, .11, .123, .042, .132, accent)
  }
}
