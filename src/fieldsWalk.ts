import { Color } from 'three'
import type { Batches } from './batch'
import type { Terrain } from './map'
import type { Vertex } from './roof'
import type { Panels } from './fieldsFront'

// Milpitas GIS pavement edges 20905–20914, 35316 and landscape 15385.
// V offsets are fit outside v18's varying 3, 4 and 5 lane road widths.
// The two VTA centerlines, piers and the signal corner stay outside.
const line = [
  // U, outer gutter, median curb, landscaped back edge
  [-8, -31.45, -43.16, -47.5],
  [0, -30.78, -43.08, -47.35],
  [6, -29.24, -43.36, -47.15],
  [23, -28.63, -43.24, -46.64],
  [41, -28.02, -43.03, -46.2],
  [50, -27.85, -44.15, -45.86],
  [56, -26.93, -44.5, -45.66],
  [60, -26.13, -44.47, -45.54],
  [69.5, -25.81, -44.16, -45.29],
  [72, -25.72, -44.08, -45.22],
  [76.7, -25.56, -43.9, -45.03],
  [82, -25.38, -43.71, -44.78],
  [86, -24.56, -43.57, -44.57],
  [90, -23.66, -43.42, -44.42],
  [99, -23.19, -43.1, -44.14],
  [114, -22.65, -42.48, -43.72],
  [127.98, -22.19, -41.94, -43.05],
  [134, -21.91, -41.7, -42.81],
]

export function fieldsWalk(
  batch: Batches,
  map: Terrain,
  shell: Panels,
  pt: (u: number, v: number, h: number) => Vertex,
) {
  function ground(u: number, v: number, h: number): Vertex {
    const [x, , z] = pt(u, v, 0)
    return [x, map.height(x, z) + h, z]
  }
  const color = (t: string, gain = 1) => new Color(t).multiplyScalar(gain)
  const concrete = '#c0b5a7',
    joint = '#6e6965',
    soil = '#695448',
    grass = '#69794b'
  // Short ruled bands follow grade. Roll both ends down to the game's
  // painted surface, with a recessed gutter and a bevel on each curb.
  for (let i = 1; i < line.length; i++) {
    const prev = line[i - 1],
      next = line[i],
      count = Math.ceil((next[0] - prev[0]) / 2.5)
    const station = (t: number) => prev.map((x, j) => x + ((next[j] - x) * t) / count)
    for (let j = 0; j < count; j++) {
      const [u, s, m, r] = station(j),
        [w, t, n, q] = station(j + 1)
      const fade = (x: number) => Math.min(1, (x + 8) / 4, (134 - x) / 4)
      const band = (a: number, b: number, aa: number, bb: number, h: number, k: number, tint: string, shade = 1) => {
        const low = color(tint, shade),
          high = color(tint)
        shell.quad(
          ground(u, a, h * fade(u)),
          ground(u, b, k * fade(u)),
          ground(w, bb, k * fade(w)),
          ground(w, aa, h * fade(w)),
          low,
          high,
        )
      }
      for (const side of [-1, 1]) {
        const a = side > 0 ? s : m,
          b = side > 0 ? t : n
        const edge = (v: number, z: number, h: number, k: number, tint: string, shade = 1) =>
          band(a + side * v, a + side * z, b + side * v, b + side * z, h, k, tint, shade)
        edge(0, 0.23, 0.03, 0.052, '#807a77', 0.7)
        edge(0.23, 0.26, 0.052, 0.177, concrete, 0.44)
        edge(0.26, 0.51, 0.177, 0.17, '#d6cebe')
        edge(0.51, 0.59, 0.17, 0.15, joint)
      }
      band(m - 0.59, r, n - 0.59, q, 0.15, 0.12, soil, 0.74)
      band(r, r - 0.08, q, q - 0.08, 0.12, -0.06, grass)
      const slab = (j + 2 * i) % 3 === 2 ? '#ada399' : '#b8ada2'
      band(s + 0.59, s + 2.94, t + 0.59, t + 2.94, 0.153, 0.17, slab, 0.93)
      band(s + 2.94, s + 3.07, t + 2.94, t + 3.07, 0.17, 0.175, joint)
      // Recess the landscaped strip where it meets the wider forecourt.
      const back = (x: number) => -15.7 + Math.max(0, Math.min(1, (x - 55) / 11)) * -1.1
      const a = back(u),
        b = back(w)
      if (u < 56) {
        band(s + 3.07, a, t + 3.07, b, 0.17, 0.17, grass)
        band(a, a + 0.3, b, b + 0.3, 0.17, 0.18, concrete)
      } else band(s + 3.07, a + 0.3, t + 3.07, b + 0.3, 0.176, 0.18, slab)
      const far = u < 69.5 ? 0.1 : u < 76.7 || u >= 127.98 ? -8.16 : -6.46
      if (u >= 0) {
        const seams = Math.ceil((far - a) / 2.6)
        for (let k = 0; k < seams; k++) {
          const v0 = a + 0.3 + ((far - a - 0.3) * k) / seams,
            v1 = a + 0.3 + ((far - a - 0.3) * (k + 1)) / seams
          const t0 = b + 0.3 + ((far - b - 0.3) * k) / seams,
            t1 = b + 0.3 + ((far - b - 0.3) * (k + 1)) / seams
          const tone = k === seams - 1 ? '#8c796d' : (i + j + k) % 4 ? '#b7a699' : '#aa9789'
          band(v0, v1, t0, t1, 0.18, 0.18, tone, k === seams - 1 ? 1.43 : 0.985)
        }
      }
      for (const [a0, b0, height] of [
        [s + 0.58, s + 3, 0.191],
        [m - 0.5, m - 0.25, 0.193],
        [s + 0.255, s + 0.505, 0.192],
      ]) {
        shell.quad(
          ground(u, a0, height * fade(u)),
          ground(u, b0, height * fade(u)),
          ground(u + 0.048, b0, height * fade(u)),
          ground(u + 0.048, a0, height * fade(u)),
          color(joint),
        )
      }
    }
  }

  // Small broadleaf crowns. The two western plums and east-side myrtles
  // follow the city inventory, offset into the reduced median. Forecourt
  // crown positions and sizes are rounded 2020 3DEP clusters.
  const trees = [
    [3.77, -44.75, 3.8, 1],
    [16.81, -44.3, 4.15, 1],
    [73.14, -44.79, 3.6, 0],
    [105.68, -43.57, 3.45, 0],
    [111.24, -43.44, 3.82, 0],
    [117.68, -43.18, 3.5, 0],
    [123.22, -42.87, 3.9, 0],
    [50.4, -6.56, 5.45, 2],
    [63.6, -5.75, 4.94, 2],
    [68.9, -13.6, 4.75, 2],
    [78.4, -13.2, 7.55, 2],
    [95.6, -12.5, 7.8, 2],
    [107.4, -14.8, 5.35, 2],
    [117.7, -18.1, 5.63, 2],
    [129.6, -14.4, 5.1, 2],
  ]
  for (const [i, [u, v, h, type]] of trees.entries()) {
    const [x, y, z] = ground(u, v, 0.12)
    if (type === 2) {
      batch.shape('box', x, y + 0.09, z, 1.7, 0.08, 1.73, soil, -0.51252)
      batch.shape('box', x, y + 0.14, z, 1.56, 0.035, 1.6, '#41473f', -0.51252)
    }
    batch.shape(
      'oak' + (i % 2),
      x,
      y - 0.06,
      z,
      h * 0.74,
      h,
      h * 0.74,
      type === 1 ? '#e082ae' : type === 0 ? '#f3d798' : '#d1e1a0',
    )
  }
  // Low planting masses leave views through to the opposite
  // carriageway. Distribution and species within the beds are illustrative.
  for (let u = -5; u < 131; u += 1.8) {
    const i = line.findIndex((p) => p[0] > u),
      a = line[i - 1],
      b = line[i]
    const v = (a[2] + a[3] + ((b[2] + b[3] - a[2] - a[3]) * (u - a[0])) / (b[0] - a[0])) / 2
    if (Math.sin(0.35 * u) < -0.52) continue
    const h = 0.48 + 0.16 * Math.cos(u * 0.83)
    const side = color('#395544'),
      leaf = color(h > 0.48 ? '#969d48' : '#598766')
    // Five tapered faces per clump in the existing opaque mesh.
    const ring = (size: number, y: number) =>
      [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ].map(([x, t]) => ground(u + x * size, v + t * size * 0.5, 0.115 + y))
    const foot = ring(0.93, 0),
      crown = ring(0.48, h)
    for (let j = 0; j < 4; j++) {
      const k = (j + 1) % 4
      shell.quad(foot[j], foot[k], crown[k], crown[j], side, leaf)
    }
    shell.quad(crown[0], crown[3], crown[2], crown[1], leaf, color('#8e9e54'))
  }
}
