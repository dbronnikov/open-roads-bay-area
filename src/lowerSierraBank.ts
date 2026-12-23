import * as T from 'three'
import type { Batches } from './batch'
import type { Terrain } from './map'
import { point } from './lowerSierraPlan'

// USGS 3DEP heights in cm, at 1.9, 3.3, 5 and 7.5 m beyond the road.
// Each row is 8 m down Sierra. Shorter banks on the right stop on
// either side of the farmhouse, including the existing entry.
const profiles = [
  {
    first: -197,
    side: 1,
    rows: [
      [5, 23, 16, 14],
      [31, 60, 63, 51],
      [42, 86, 100, 99],
      [45, 86, 122, 129],
    ],
  },
  {
    first: -149,
    side: 1,
    rows: [
      [43, 109, 148, 170],
      [20, 37, 55, 78],
      [60, 74, 73, 72],
      [36, 47, 53, 51],
      [25, 29, 31, 35],
      [5, 14, 23, 29],
      [1, 5, 6, 7],
    ],
  },
  {
    first: -181,
    side: -1,
    rows: [
      [-6, 0, 5, 19],
      [-5, 3, 11, 36],
      [-6, 1, 19, 64],
      [-10, 2, 33, 90],
      [-7, -10, 32, 114],
      [2, -8, 36, 91],
      [0, -2, 40, 109],
      [0, -4, 3, 71],
      [-10, 1, 45, 110],
      [24, 34, 37, 44],
      [14, 30, 32, 40],
      [-1, 10, 25, 46],
      [7, 27, 39, 57],
      [8, 30, 47, 67],
      [14, 34, 54, 74],
      [-1, 11, 27, 45],
      [-3, 2, 8, 17],
    ],
  },
]

// A single terrain-following mesh with broken ledges at the toe and
// small bunches of straw. Sink the perimeter below the graded skin.
export function lowerBank(batch: Batches, map: Terrain, mobile: boolean) {
  const pos: number[] = [],
    rgb: number[] = []
  let seed = 17009700
  const rnd = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
  const V = T.Vector3
  const vertex = (p: T.Vector3, col: T.Color, f: number) => {
    pos.push(p.x, p.y, p.z)
    rgb.push(col.r * f, col.g * f, col.b * f)
  }
  const earth = new T.Color('#af8762'),
    stubble = new T.Color('#b69a55')
  const straw = new T.Color('#e2c575'),
    shade = new T.Color('#8e8c47')
  const cols = [0.66, 1.9, 3.3, 5, 7.5, 10.6]
  for (const { first, side, rows } of profiles) {
    let prev: T.Vector3[] = []
    const length = 8 * (rows.length - 1)
    for (let j = 0; j <= length; j++) {
      const s = first + j,
        i = Math.min(rows.length - 2, j >> 3),
        t = j / 8 - i
      const center = map.closest(...point(s, 0))
      const u0 = -(center.x - 3522.05) * 0.5 - (center.z - 3846.03) * Math.sqrt(0.75)
      const y0 = map.height(...point(s, u0 + side * 2.755))
      const next = cols.map((w, k) => {
        const [x, z] = point(s, u0 + side * (3.355 + w))
        const ground = map.height(x, z)
        if (!k || k === cols.length - 1 || !j || j === length) return new V(x, ground - 0.19, z)
        const y = y0 + 0.01 * (rows[i][k - 1] * (1 - t) + rows[i + 1][k - 1] * t)
        return new V(x, y + (j % 8 ? 0.045 * (rnd() - 0.5) : 0), z)
      })
      if (j > 0)
        for (let k = 1; k < cols.length; k++) {
          const a = prev[k - 1],
            b = prev[k],
            d = next[k - 1],
            e = next[k]
          const shadow = side < 0 && s > -120 && s < -53 ? 0.58 : 1
          const tint = earth.clone().lerp(stubble, k * 0.16)
          const f = (0.83 + 0.2 * rnd()) * shadow
          for (const p of [a, b, d, d, b, e]) vertex(p, tint, f * (p === a || p === d ? 0.83 : 1))
          const count = mobile ? 2 : 4
          for (let n = 0; n < count; n++) {
            const u = rnd(),
              q = rnd()
            const base = a.clone().lerp(d, u).lerp(b.clone().lerp(e, u), q)
            base.y = Math.max(base.y, map.height(base.x, base.z))
            const h = 0.12 + 0.28 * rnd(),
              w = 0.11 + 0.08 * rnd()
            const color = straw.clone().lerp(shade, rnd() * 0.8)
            for (let m = 0; m < 4; m++) {
              const angle = m * 2.4 + rnd(),
                dx = Math.cos(angle) * w,
                dz = Math.sin(angle) * w
              vertex(new V(base.x + dx * 0.55, base.y - 0.09, base.z + dz * 0.55), color, f * 0.29)
              vertex(new V(base.x + dx, base.y - 0.09, base.z + dz), color, f * 0.48)
              vertex(
                new V(base.x + dx * 1.36 - 0.09, base.y + h * (0.55 + 0.61 * rnd()), base.z + dz * 1.36),
                color,
                f * 1.26,
              )
            }
          }
        }
      prev = next
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(rgb, 3))
  geo.computeVertexNormals()
  geo.computeBoundingBox()
  const center = geo.boundingBox!.getCenter(new V())
  geo.translate(-center.x, -center.y, -center.z)
  const mesh = new T.Mesh(geo, batch.parts.get('oak0')!.mat)
  mesh.position.copy(center)
  batch.attach(mesh)
}
