// Two bends on Felter. Stations follow the existing four-metre loop survey.
import * as T from 'three'
import type { Terrain } from './map'
import { habitat, mix } from './sierraData'
import { offsets, relief } from './felterSurvey'

export const start = 5936,
  end = 6324
export function frame(s: number) {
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

// The first strip sits above the cut. The other offsets follow the gap
// between the linear returns and the reflective edge in the 2020 cloud.
// Do not carry the fence through the gaps or out to the earlier cross-fence.
const runs = [
  [
    [6036, 10.14],
    [6048, 10.68],
    [6056, 10.86],
    [6064, 9.92],
  ],
  [
    [6084, 6.42],
    [6104, 6.14],
    [6120, 5.85],
    [6132, 6.57],
  ],
  [
    [6216, 6.55],
    [6236, 6.3],
    [6244, 5.97],
    [6256, 5.55],
    [6284, 5.41],
    [6312, 5.66],
    [6320, 6.18],
  ],
]
const half = 3.66
function profile(s: number, d: number) {
  const u = (s - start) / 4,
    i = Math.min(relief.length - 2, Math.floor(u))
  let j = 0
  while (j < offsets.length - 2 && d > offsets[j + 1]) j++
  const t = T.MathUtils.clamp((d - offsets[j]) / (offsets[j + 1] - offsets[j]), 0, 1)
  const at = (k: number) => mix(relief[k][j], relief[k][j + 1], t)
  return mix(at(i), at(i + 1), u - i) * 0.01
}
const smooth = T.MathUtils.smoothstep
// v18 grades away the first few metres of relief. Restore the high side
// against that road datum and tuck the outer rim below the native terrain.
export function cross(map: Terrain, s: number, side: number) {
  const { x, z, nx, nz } = frame(s)
  const u = nx * side,
    v = nz * side
  const high = side > 0 ? s <= 6088 : s >= 6088
  const edge = map.height(x + u * (half - 0.6), z + v * (half - 0.6))
  const fade = smooth(Math.min(s - start, end - s), 0, 8)
  const bank = high ? fade * smooth(Math.abs(s - 6088), 0, 8) : 0
  // Center of the swale outside the pavement. Negative relief stays
  // below the intact road surface. Build the lips around the low point.
  let drain = 0,
    depth = 0
  if (side < 0 && s >= 6032 && s <= 6064) {
    drain = 3.3 - 2.55 * smooth(s, 6040, 6049)
    depth = smooth(Math.min(s - 6032, 6064 - s), 0, 10)
  } else if (side > 0 && s >= 6224) {
    drain = 5 - 1.7 * smooth(s, 6232, 6244) - 1.4 * smooth(s, 6304, 6316)
    depth = smooth(Math.min(s - 6224, 6316 - s), 0, 14)
  } else if (high && profile(s, 0.65) < 0) {
    drain = s > 6210 ? 1.9 : 0.72
    depth = smooth(-profile(s, 0.65), 0, 0.1)
  }
  const toe = high ? mix(0.58, 2.24, 1 - smooth(profile(s, 1.9), 0, 0.8)) : 1.16
  return (d: number) => {
    const px = x + u * (d + half),
      pz = z + v * (d + half)
    const base = map.height(px, pz)
    const bed = depth * (1 - smooth(Math.abs(d - drain), 0.07, 0.64))
    const shoulder = 1 - smooth(d, toe - 0.22, toe + 0.24)
    const lift = bank * smooth(d, 0.33, 0.65) * (1 - smooth(d, 7.5, 11))
    const cap = mix(base, edge + profile(s, d), lift)
    const width = high ? 11 : Math.max(2.45, (drain + 1.45) * depth)
    const mask = fade * smooth(d, 0.28, 0.56) * (1 - smooth(d, width - 1.15, width))
    const ridge = Math.max(cap, base + 0.04 + depth * 0.13 * (1 - bed) * smooth(d, 0.52, 1.86))
    const y = mix(base - 0.25, ridge, mask)
    return { x: px, z: pz, y, base, bed, shoulder, lift, width }
  }
}

// Remove only procedural secondary cover where measured crown lobes
// and the open paddock replace it. Leave the other side of the hills alone.
export function felterClearing(kind: string, x: number, z: number, map: Terrain) {
  if (x < 5675 || x > 5801 || z < -241 || z > 85) return false
  if (z > 49 && x > 5781) return false
  const radius = kind.startsWith('oak') ? 13 : kind === 'sage' ? 9 : kind === 'rock' ? 8 : 0
  return radius > 0 && map.closest(x, z).margin <= radius
}

// Station, estimated trunk offset, 95th percentile height above the DEM,
// and art-directed crown spread. Use the game's two forked oak specimens.
const crowns = [
  [5956, -6.7, 8.17, 7.3],
  [5968, -6.6, 8.19, 7.4],
  [5988, -6.5, 9.2, 8.8],
  [6012, -7.2, 11.09, 10],
  [6028, -7, 7.97, 7.6],
  [6043, -6.8, 13.14, 12.1],
  [6055, -6.7, 9.67, 9],
  [6066, -6.8, 10.74, 10.4],
  [6080, -7.5, 14.01, 13],
  [6096, -6.4, 6.17, 5.2],
  [5984, 8, 7.91, 7],
  [6022, 8, 4.82, 5.7],
  [6074, 7.8, 7.51, 6.2],
  [6137, 8.8, 7.49, 7.5],
  [6151, 9, 8.67, 8.8],
  [6170, 7.5, 11.52, 10.2],
  [6198, 12, 6.6, 8.3],
  [6265, 8.4, 7.78, 7.4],
  [6282, 8, 6.33, 6.4],
  [6300, 8.1, 6.97, 7.7],
]
type Place = (
  kind: string,
  x: number,
  z: number,
  w: number,
  h: number,
  d: number,
  yaw: number,
  t: number,
  lift: number,
) => void
export function felterTrees(map: Terrain, s: number, place: Place) {
  if (s < start || s > end) return
  for (const [q, d, h, w] of crowns) {
    if (q - (q % 4) !== s) continue
    const p = cross(map, q, Math.sign(d))(Math.abs(d) - half)
    const tree = q % 3 ? 'oak1' : 'oak0'
    const k = tree === 'oak1' ? 0.99161 : 1.00283
    place(
      tree,
      p.x,
      p.z,
      w,
      h / k,
      w * 0.89,
      q * 1.27,
      0.26 + 0.37 * Math.sin(q) ** 2,
      Math.max(0, p.y - p.base),
    )
  }
}

type Point = { x: number; y: number; z: number }
export function fenceLines(map: Terrain) {
  return runs.map((controls, k) => {
    const path: Point[] = []
    for (let i = 1; i < controls.length; i++) {
      const [a, left] = controls[i - 1],
        [b, right] = controls[i]
      const count = Math.ceil((b - a) / (k === 2 ? 2.74 : 3.15))
      for (let j = i === 1 ? 0 : 1; j <= count; j++) {
        const p = cross(map, mix(a, b, j / count), 1)(mix(left, right, j / count) - half)
        path.push({ x: p.x, z: p.z, y: Math.max(p.base, p.y) })
      }
    }
    // The upper line turns back into the field at both ends. Tie
    // the displaced roadside corners into the measured return lines.
    if (k === 2) {
      function turn(into: boolean, controls: number[][]) {
        for (const [x, z] of controls) {
          const a = into ? path[0] : path[path.length - 1]
          const n = Math.ceil(Math.hypot(a.x - x, a.z - z) / 2.87)
          for (let j = 1; j <= n; j++) {
            const u = mix(a.x, x, j / n),
              v = mix(a.z, z, j / n)
            const p = { x: u, z: v, y: map.height(u, v) }
            if (into) path.unshift(p)
            else path.push(p)
          }
        }
      }
      turn(true, [
        [5691.09, 15.59],
        [5683.24, 21.7],
        [5673, 26.2],
      ])
      turn(false, [
        [5776.76, 88.8],
        [5775.54, 95.03],
        [5774.49, 102.92],
      ])
    }
    return path
  })
}

export function shadeFelter(ctx: CanvasRenderingContext2D, x: number, z: number, map: Terrain) {
  if (x < 5490 || x > 5980 || z < -335 || z > 262) return
  ctx.save()
  ctx.strokeStyle = 'rgba(255,255,255,.53)'
  for (const path of fenceLines(map)) {
    ctx.beginPath()
    for (const p of path) ctx.lineTo(p.x - 0.79, p.z + 0.24)
    ctx.lineWidth = 0.29
    ctx.stroke()
    ctx.beginPath()
    for (const p of path) {
      ctx.moveTo(p.x, p.z)
      ctx.lineTo(p.x - 1.37, p.z + 0.4)
    }
    ctx.lineWidth = 0.19
    ctx.stroke()
  }
  ctx.restore()
}
