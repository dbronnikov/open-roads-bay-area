// Calaveras Road, 428–712 m from Evans. Local station and right offset
// use the existing four-metre Sierra survey. Positive offset is downhill.
import type { Terrain } from './map'
import { habitat, mix, randomAt, type Section } from './sierraData'

export function riseFrame(s: number) {
  const i = Math.floor((s - habitat.sections[0].s) / 4)
  const a = habitat.sections[i],
    b = habitat.sections[i + 1]
  const t = (s - a.s) / 4
  const x = mix(a.x, b.x, t),
    z = mix(a.z, b.z, t)
  const nx = mix(a.nx, b.nx, t),
    nz = mix(a.nz, b.nz, t)
  return { x, z, nx, nz }
}

// Retain the gaps between the short linear returns in the Santa Clara
// April 2020 point cloud. Recess the beam from the wider game roadway
// and the 5.7 m race half-width. The last trace sweeps out onto the shelf.
export const guardRuns = [
  [428, 452, 7.06, 7.42],
  [514, 570, 7.06, 7.02],
  [586, 638, 7.02, 7.14],
] as const
export function railOffset(s: number, run: (typeof guardRuns)[number]) {
  const [start, end, a, b] = run
  const flare = Math.max(0, 1 - Math.min(end - s, s - start) / 3.3)
  const bend = start === 586 ? 1.49 * Math.max(0, (s - 622) / 16) ** 2 : 0
  return mix(a, b, (s - start) / (end - start)) + 0.37 * flare ** 2 + bend
}

// Ground returns at 7, 9 and 12 m left of the alignment, relative to
// the road, every 8 m from station 500. Keep both high lobes, the lower
// saddle between them and the flattened upper shelf past the second one.
const cuts = [
  [-0.1, 0.2, 1],
  [0.7, 2.4, 4],
  [0.7, 2.8, 4.7],
  [0.5, 2.7, 4.3],
  [0.7, 2.4, 4.3],
  [0.6, 2.3, 4.2],
  [0.5, 2.1, 4.1],
  [0.5, 2.2, 4.3],
  [0.3, 2.4, 4.2],
  [0.2, 1.9, 3.9],
  [0.3, 1.9, 3.8],
  [0.4, 2.3, 4.8],
  [0.9, 2.8, 5.5],
  [1.3, 3.3, 5.7],
  [2.5, 5.1, 7],
  [2.5, 4.2, 6.5],
  [1.9, 3.1, 5.1],
  [1.2, 2.2, 4.6],
  [1.2, 1.8, 3.2],
  [0.5, 1.9, 3.3],
  [0.7, 1.5, 2],
  [1.1, 2.4, 2.5],
  [1.3, 2.7, 3.8],
]
const distances = [6.58, 6.84, 7, 7.29, 7.68, 7.89, 8.01, 8.52, 9, 9.46, 10.42, 11.05, 12, 13.1, 15.3]
const band = [0.51, 0.64, 0.72, 0.9, 1, 0.58, 0.94, 1.08, 0.81, 0.96, 1.11, 0.75, 1, 0.91, 0.84]

// Write a replacement section into the existing streamed scarp buffer.
// Blend the toe and the trailing edge *under* the unmodified ground.
export function riseCut(map: Terrain, data: number[], s: number, taper: number) {
  const { x, z, nx, nz } = riseFrame(s)
  const road = map.height(x, z)
  const k = Math.min(cuts.length - 2, Math.floor((s - 500) / 8))
  const heights = cuts[k].map((v, j) => mix(v, cuts[k + 1][j], (s - 500) / 8 - k))
  const r = randomAt(s * 3137)
  const drift = 0.21 * Math.sin(s * 0.66) + 0.27 * Math.sin(s * 0.23)
  const vein = 0.45 + 0.36 * Math.sin(s * 0.115) + 0.19 * Math.cos(s * 0.64)
  const fade = Math.min(1, (s - 500) / 7, (676 - s) / 8, taper)
  for (let j = 0; j < distances.length; j++) {
    const d = distances[j]
    const off = d + (j < 3 ? 0 : drift * Math.sin(j * 0.43) + (r() - 0.5) * 0.14)
    const u = x - nx * off,
      v = z - nz * off
    const ground = map.height(u, v)
    const shape =
      d < 7
        ? mix(-0.48, heights[0], (d - 6.58) / 0.42)
        : d < 9
          ? mix(heights[0], heights[1], (d - 7) / 2)
          : mix(heights[1], heights[2], (d - 9) / 3)
    const f = fade * Math.min(1, Math.max(0, (15.3 - d) / 3.3))
    const relief = (0.34 + r() * 0.22) * Math.sin(j * 0.82 + s * 0.27) + 0.2 * drift
    const y = mix(ground - 0.35, road + shape + (j < 3 ? 0 : relief), f)
    const brush = Math.max(0, Math.min(1, (d - 10.7 + drift * 3) * 0.44))
    const seam = Math.sin(s * 0.17 + j * 0.73 + 0.5 * Math.cos(s * 0.5))
    const light = band[j] * (0.77 + 0.25 * r()) * (0.9 + 0.17 * seam + 0.13 * Math.sin(s * 1.23 + j * 0.14))
    data.push(
      u,
      y,
      v,
      light * (0.29 + 0.09 * vein - 0.13 * brush),
      light * (0.18 + 0.06 * vein - 0.025 * brush),
      light * (0.125 + 0.04 * vein - 0.066 * brush),
    )
  }
}

// Inferred crowns along the incised drainage. Stem offset, height and
// crown width in metres. Leave the break over the low wall and the shelf.
const trees = [
  [448, 19, 16, 13],
  [480, 12, 7, 8],
  [504, 19, 14, 12],
  [520, 11, 7, 7],
  [541, 20, 12, 10],
  [556, 22, 22, 16],
  [563, 16, 15, 13],
  [574, 21, 16, 12],
  [580, 23, 24, 17],
  [586, 16, 11, 10],
  [598, 22, 23, 16],
  [603, 16, 17, 14],
  [613, 20, 15, 12],
  [623, 17, 15, 12],
  [634, 22, 13, 12],
  [646, 20, 15, 13],
  [655, 23, 14, 13],
  [674, 22, 8, 8],
  [687, 23, 10, 10],
]

// Suppress only secondary generated cover inside the narrow valley strip.
// This runs after the generator has consumed its normal random sequence.
export function riseClearing(kind: string, x: number, z: number) {
  if (x < 1432 || x > 1658 || z < -610 || z > -390) return false
  const along = 0.72 * (x - 1532) - 0.694 * (z + 510)
  if (along < -119 || along > 132) return false
  const f = riseFrame(564 + along)
  const off = (x - f.x) * f.nx + (z - f.z) * f.nz
  if (kind === 'oak0' || kind === 'oak1') return off > -20 && off < 27
  if (kind === 'sage' || kind === 'rock') return off > 0 && off < 10.2
  return false
}

type Place = (
  name: string,
  x: number,
  z: number,
  w: number,
  h: number,
  d: number,
  yaw: number,
  tint: number,
) => void
export function risePlants(q: Section, near: boolean, mobile: boolean, place: Place) {
  if (q.s < 432 || q.s > 708) return
  const r = randomAt(7951 * q.s)
  if (!near) {
    for (const [s, off, h, w] of trees) {
      if (s < q.s || s >= q.s + 4) continue
      const { x, z, nx, nz } = riseFrame(s)
      place(
        r() > 0.5 ? 'oak0' : 'oak1',
        x + nx * off,
        z + nz * off,
        w,
        h,
        w * 0.89,
        r() * 6.28,
        0.34 + r() * 0.42,
      )
    }
    // The long shoulder is open at the western end. Low brush takes
    // over on the outside of the second rise, above the exposed face.
    if (q.s >= 588 && q.s <= 708) {
      const n = (q.s < 620 ? 2 : 6) * (0.6 + 0.4 * Math.sin(q.s * 0.32))
      for (let i = 0; i < n; i++) {
        const along = r() * 4 - 2,
          off = 15.6 + r() * 4.4
        const x = q.x + q.nz * along - q.nx * off,
          z = q.z - q.nx * along - q.nz * off
        const w = 1.1 + r() * 1.63
        place('sage', x, z, w, w * (0.4 + 0.31 * r()), w * 0.68, r() * 6.28, 0.31 + r() * 0.39)
      }
    }
    return
  }
  // Dry seed heads along the low lip. Shorter tufts under the steel,
  // with a wider amber drift where the embankment opens into the bend.
  const shelf = q.s >= 640 && q.s <= 700
  for (let i = 0; i < (mobile ? 8 : 15); i++) {
    const along = 4 * r() - 2
    const off = (Math.abs(q.s - 565) < 6 ? 7.22 : 6.54) + r() * (shelf ? 4.8 : 1.7)
    const x = q.x + q.nz * along + q.nx * off,
      z = q.z - q.nx * along + q.nz * off
    const w = 0.47 + 0.32 * r(),
      h = (shelf ? 0.52 : 0.3) * (0.48 + r())
    place('grass', x, z, w, h, w, r() * 6.28, 0.43 + r() * 0.56)
    if (r() < 0.26) place('heads', x, z, w, h * 1.21, w, r() * 6.28, 0.88)
  }
}

export function shadeRails(g: CanvasRenderingContext2D, x: number, z: number) {
  if (x < 1240 || x > 1800 || z < -756 || z > -210) return
  g.save()
  for (const run of guardRuns) {
    g.beginPath()
    for (let s = run[0]; s <= run[1]; s++) {
      const f = riseFrame(s),
        d = railOffset(s, run)
      g.lineTo(f.x + f.nx * d - 0.49, f.z + f.nz * d + 0.17)
    }
    g.lineWidth = 0.57
    g.strokeStyle = 'rgba(255,255,255,.61)'
    g.stroke()
  }
  g.restore()
}
