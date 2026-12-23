import type { Batches } from './batch'
import type { Flat } from './ground'
import type { Lots, Terrain } from './map'
import type { Block } from './storefronts'
import { stations } from './stations'
import { footprint } from './businessEvidence'
import { dixonRestaurant } from './dixonRestaurant'
import { dixonMedians } from './dixonSurface'

// Milpitas B-SG25-0092, station reface at 1885 N Milpitas. The record
// supports the brand but doesn't locate a particular logo, price or pylon.
// Wrap the existing canopy, keeping the underside, pumps and starts intact.
function forecourt(batch: Batches, map: Terrain, lots: Lots) {
  const site = stations.find((s) => s.address === '1885 N Milpitas Blvd')
  const canopy = site?.canopies[0]
  if (
    site?.brand !== 'Shell' ||
    site.shop?.id !== 923571203 ||
    canopy?.id !== 923571202 ||
    !lots.buildings.some((b) => b.osmId === 923571203 && footprint(b.ring) === 3966868839)
  )
    return
  const { x, z, angle, width: w, depth: d } = canopy
  const c = Math.cos(angle),
    s = Math.sin(angle)
  let grade = -Infinity
  for (const i of [-0.5, 0.5])
    for (const j of [-0.5, 0.5]) {
      grade = Math.max(grade, map.height(x + i * w * c + j * d * s, z - i * w * s + j * d * c))
    }
  const wrap = batch.frame(x, grade + 5.9, z, angle)
  wrap('box', 0, 0.664, 0, w + 0.113, 0.816, d + 0.113, '#fff1da')
  wrap('box', 0, 0.447, 0, w + 0.135, 0.41, d + 0.135, '#ffbf17', 0, true)
  wrap('box', 0, 0.283, 0, w + 0.15, 0.089, d + 0.15, '#d02925')
  for (const row of canopy.rows) {
    wrap('box', row, -0.31, 0, 0.61, 0.65, 0.61, '#f1e5d4')
    wrap('box', row, -0.58, 0, 0.625, 0.11, 0.63, '#ffba29')
  }
}

type Point = [number, number, number]
// The high returns on the field and station sides are crossarms. Poles
// are set back from the game's curb and signal bases. Sag is illustrative.
function skyline(batch: Batches, map: Terrain, decor: Flat, block: Block) {
  const poles: Point[] = [
    [-2455.45, -2429.52, 13.94],
    [-2422.34, -2442.76, 14.38],
    [-2359.74, -2467.98, 13.12],
    [-2354.31, -2469.68, 13.18],
  ]
  const yaw = 0.388
  const span = (p: Point, offset: number): Point => [
    p[0] + Math.sin(yaw) * offset,
    map.height(p[0], p[1]) + p[2] - 0.54,
    p[1] + Math.cos(yaw) * offset,
  ]
  for (const [i, p] of poles.entries()) {
    const [x, z, h] = p
    const add = batch.frame(x, map.height(x, z), z, yaw)
    add('cylinder', 0, h / 2 - 0.225, 0, 0.272, h + 0.45, 0.272, '#745442')
    add('box', 0, h - 0.91, 0, 0.148, 0.17, 3.11, '#654a45')
    for (const v of [-1.34, 0, 1.34]) {
      add('cylinder', 0, h - 0.716, v, 0.112, 0.315, 0.112, '#5d5651')
      add('cylinder', 0, h - 0.56, v, 0.187, 0.12, 0.187, '#959a90')
      if (i === 0) continue
      const a = span(poles[i - 1], v),
        b = span(p, v)
      const dist = Math.hypot(a[0] - b[0], a[2] - b[2]),
        count = Math.ceil(dist / 10)
      let prev = a
      for (let j = 1; j <= count; j++) {
        const t = j / count
        const next: Point = [
          a[0] + t * (b[0] - a[0]),
          a[1] + t * (b[1] - a[1]) - dist * 0.087 * t * (1 - t),
          a[2] + t * (b[2] - a[2]),
        ]
        batch.beam(prev, next, 0.034, '#4f4752', 'box')
        prev = next
      }
    }
    if (i !== 1) {
      add('box', 0, h - 3.42, 0, 0.146, 0.169, 2.48, '#64504a')
      for (const v of [-0.77, 0.77]) {
        add('cylinder', 0, h - 2.83, v, 0.56, 1.01, 0.56, '#929694')
        add('cylinder', 0, h - 2.35, v, 0.628, 0.115, 0.628, '#696b72')
      }
    }
    block(x, z, 0.28, 0.28)
    decor.shadows.push([x - 0.33, z, 0.63])
  }
  // A large pair of trees behind the southwest walk and a smaller
  // crown in the inside bend of the restaurant queue.
  for (const [x, z, w, h] of [
    [-2419.63, -2399.29, 10.1, 15.3],
    [-2406.41, -2381.2, 7.65, 13.8],
    [-2381.66, -2425.23, 5.8, 5.01],
  ]) {
    batch.shape('oak1', x, map.height(x, z) - 0.1, z, w, h, w, '#e3d9bd', x)
    block(x, z, 0.34, 0.34)
    decor.shadows.push([x - 1, z, w * 0.38])
  }
}

export function dixonLanding(batch: Batches, map: Terrain, lots: Lots, decor: Flat, block: Block) {
  if (!map.data.controls?.some((c) => c.group === 1688870645)) return
  dixonMedians(batch, map)
  dixonRestaurant(batch, map, lots, decor, block)
  forecourt(batch, map, lots)
  skyline(batch, map, decor, block)
}
