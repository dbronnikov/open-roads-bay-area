import { MathUtils } from 'three'

type Point = [number, number, number]
type Station = (t: number) => number
type Vertex = (p: Point, color: number, gain?: number) => void

// Approximate foliage envelope above the walk. Class 3–5 returns are
// strongest behind the path. The narrow gap at the service apron is real.
// This is a silhouette guide, not a count or identification of trees.
const heights = [
  [155, 1.45],
  [160, 2.28],
  [165, 2.15],
  [170, 2.68],
  [175, 2.45],
  [180, 2],
  [185, 2.45],
  [190, 2.2],
  [195, 2.54],
  [200, 2.15],
  [205, 2.43],
  [210, 2.65],
  [215, 1.87],
  [220, 2.56],
  [225, 2.34],
  [230, 2.1],
  [235, 2.44],
  [240, 2.34],
  [250, 1.2],
  [255, 1.35],
  [260, 0.35],
  [265, 0.79],
  [270, 1],
  [275, 1.2],
  [280, 0.7],
  [285, 1.2],
  [290, 1.22],
  [295, 1.3],
  [300, 2.07],
  [305, 2.42],
  [310, 2.65],
  [315, 2.1],
  [320, 1.54],
]

export function planting(
  vertex: Vertex,
  ground: (t: number, w: number) => number,
  shelf: Station,
  curb: Station,
  walk: Station,
  bank: Station,
) {
  let seed = 935
  const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const palette = [0x4e7655, 0x7e8246, 0x517753, 0x4d6c62, 0x637944]
  // Interleave scalloped leaf masses with shaded skirts. The two sides
  // have different outlines so the row reads in both directions.
  function tuft(t: number, w: number, y: number, h: number, r: number, d: number) {
    const col = palette[Math.floor(rnd() * palette.length)]
    const top: Point = [t + 0.36 * r * (rnd() - 0.5), w + 0.32 * d * (rnd() - 0.5), y + h]
    const base: Point[] = [],
      belly: Point[] = [],
      cap: Point[] = []
    const turn = rnd() * 6.28
    for (let i = 0; i < 6; i++) {
      const phi = turn + (i * Math.PI) / 3
      const u = Math.cos(phi) * r,
        v = Math.sin(phi) * d
      const reach = 0.83 + 0.28 * rnd()
      cap.push([
        t + 0.65 * Math.cos(phi + 0.31) * r,
        w + 0.63 * Math.sin(phi + 0.31) * d,
        y + h * (0.73 + 0.17 * rnd()),
      ])
      belly.push([t + u * reach, w + v * reach, y + h * (0.26 + 0.29 * rnd())])
      base.push([t + u * 0.68, w + v * 0.57, y - 0.18])
    }
    for (let i = 0; i < 6; i++) {
      const j = (i + 1) % 6,
        light = 0.84 + 0.38 * rnd(),
        mid = 0.39 + 0.21 * rnd()
      vertex(cap[i], col, light)
      vertex(cap[j], col, light)
      vertex(top, col, 1.41)
      vertex(belly[i], col, mid)
      vertex(belly[j], col, mid)
      vertex(cap[i], col, light)
      vertex(cap[i], col, light)
      vertex(belly[j], col, mid)
      vertex(cap[j], col, light)
      vertex(base[i], col, 0.16)
      vertex(base[j], col, 0.2)
      vertex(belly[j], col, mid)
      vertex(belly[j], col, mid)
      vertex(belly[i], col, mid)
      vertex(base[i], col, 0.16)
      if (i % 2) {
        const [u, v, k] = cap[i],
          dx = (u - t) * 0.36,
          dz = (v - w) * 0.38
        vertex([u - dz * 0.4, v + dx * 0.4, k - 0.21], col, 0.52)
        vertex([u + dz * 0.4, v - dx * 0.4, k - 0.22], col, 0.67)
        vertex([u + dx, v + dz, k + 0.17 * rnd()], 0xa0ab69, 1.17)
      }
    }
  }
  for (const [t, h] of heights) {
    for (let n = 0; n < 5; n++) {
      const u = t + (n - 2) * 0.93 + 0.23 * rnd()
      if (u > 239.35 && u < 249.65) continue
      const w = 14.11 + 0.65 * (rnd() - 0.5)
      const y = Math.max(ground(u, w), shelf(u))
      const radius = Math.min(1, h * 0.83)
      tuft(u, w, y, h * (0.76 + 0.28 * rnd()), radius * (1.03 + 0.6 * rnd()), radius * (1 + 0.27 * rnd()))
      if (h > 1.3)
        tuft(u + 0.4, w - 0.89, y, h * (0.29 + 0.36 * rnd()), 0.73 + 0.51 * rnd(), 0.51 + 0.24 * rnd())
    }
  }
  // Low, grass-covered mound before the widening. Keep the blades in
  // the bank and let the turf drop at the shallow cross-swale.
  for (let t = 155; t < 235; t += 0.29 + 0.61 * rnd()) {
    const start = curb(t) + 0.19,
      span = walk(t) - start
    const w = start + span * (0.28 + 0.36 * rnd())
    const y = ground(t, w) + MathUtils.lerp(0.083, bank(t), 1 - 2 * Math.abs((w - start) / span - 0.46))
    for (let i = 0; i < 13; i++) {
      const phi = rnd() * 6.283,
        u = Math.cos(phi),
        v = Math.sin(phi)
      const tint = i % 3 ? 0x8d9d58 : 0xc4a867
      const dx = 0.1 * u,
        dz = 0.1 * v
      vertex([t + dx - 0.044 * v, w + dz + 0.044 * u, y - 0.13], 0x504630)
      vertex([t + dx + 0.044 * v, w + dz - 0.044 * u, y - 0.13], 0x504630)
      vertex([t + dx * 2.7, w + dz * 2.7, y + 0.11 + 0.24 * rnd()], tint, 1.4)
    }
  }
}
