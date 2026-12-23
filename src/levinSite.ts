import type { Terrain } from './map'
import type { Section } from './sierraData'

// Calaveras Road through Downing and the Oak Knoll frontage only.
// Santa Clara 2020 3DEP upper returns over the 1 m DEM, checked against
// May 2022 NAIP. x,z are approximate stem positions in game metres.
// A maximum is part of a crown, often *over* a road. Pull the inferred
// stem back onto its bank. Width and branching are reconstructions.
export const grove = [
  // Riparian belt and the isolated clumps on the outside of the climb.
  [2180.2, -1015.2, 27, 14],
  [2187.5, -1054.3, 18, 16],
  [2206.1, -1017.8, 22, 16],
  [2213.4, -1049.8, 17, 11],
  [2226.1, -1018.8, 27, 15],
  [2240.6, -1021.9, 29, 17],
  [2242, -1052.2, 17, 12],
  [2256.7, -1020.9, 21, 14],
  [2266.6, -1028.9, 25, 16],
  [2271, -1059, 20, 13],
  [2285.8, -1031.6, 25, 17],
  [2290.2, -1043.9, 27, 17],
  [2280, -1068, 18, 13],
  [2290, -1084.9, 14, 11],
  [2311, -1055.6, 25, 17],
  [2318.5, -1078.6, 18, 16],
  [2302, -1109, 18, 12],
  [2326.4, -1094.6, 16, 14],
  [2330.2, -1109.5, 20, 14],
  [2336.6, -1118.1, 19, 12],
  [2322, -1161.1, 29, 14],
  // Two lines flanking Downing and the taller group on the inside bend.
  [2343.5, -1196.6, 30.5, 15],
  [2335.8, -1208.5, 25, 16],
  [2321.6, -1177, 26, 13],
  [2346.1, -1173.2, 17, 10],
  [2348.3, -1128.6, 31, 15],
  [2361.9, -1124.1, 17, 14],
  [2366.6, -1132.4, 16, 14],
  [2367.9, -1191.8, 35, 14],
  [2368.3, -1177.4, 29, 12],
  [2384, -1177.6, 15.5, 16],
  [2388.7, -1165.2, 16, 12],
  [2396, -1163.1, 24.5, 14],
  [2396.9, -1138.5, 37.4, 19],
  [2401.4, -1121.8, 31.6, 17],
  [2408.7, -1134.1, 31, 15],
  [2411.6, -1164.1, 22.5, 14],
  [2418, -1154.6, 16, 12],
  [2420.4, -1130.4, 21, 13],
  [2430.5, -1120.3, 19, 15],
  [2457, -1108.9, 18, 12],
  [2503.2, -1139.5, 16.5, 11],
  [2553.8, -1133.8, 30.5, 16],
]

export const monument = [2367.97, -1170.78, -0.84] as const

// Traces of low linear returns. Don't interpolate across gaps at the
// head of the field, at either driveway or into the camping area.
export const enclosures = [
  [
    [2374.5, -1171.7],
    [2377.3, -1169.2],
    [2383.1, -1167.5],
    [2385.2, -1171.7],
  ],
  [
    [2449.9, -1149.1],
    [2463.2, -1150.8],
  ],
  [
    [2469.8, -1152.1],
    [2484, -1153.8],
    [2499, -1155.8],
    [2515.5, -1158.9],
  ],
  [
    [2517.6, -1164.1],
    [2524, -1165.7],
    [2531.6, -1162.1],
    [2534, -1162.5],
  ],
  [
    [2538.5, -1164.1],
    [2552.5, -1167.5],
    [2569.8, -1171.6],
    [2589, -1176.1],
  ],
]

// Trim *only* secondary procedural instances after the seeded generation
// has finished. The surveyed city trees and every collider stay intact.
export function levinClearing(kind: string, x: number, z: number) {
  if (x < 2170 || x > 2592 || z < -1222 || z > -998) return false
  if (x > 2359 && x < 2388 && z < -1161 && z > -1175) return true
  if (x > 2448 && x < 2550 && z > -1152 && z < -1108) {
    // Both paved entrances and the existing 56-space parking surface.
    const band = z + 1140 + 0.18 * (x - 2454)
    if (band > 3 && band < 35 && (x < 2467 || x > 2527 || band > 11)) return true
  }
  if (kind === 'sage' && x > 2446 && z < -1142 && z > -1182) return true
  if (kind !== 'oak0' && kind !== 'oak1') return false
  for (const [a, b, , w] of grove) if ((x - a) ** 2 + (z - b) ** 2 < (w * 0.52) ** 2) return true
  return false
}

// Reuse the loop's resident 320 m shadow map. Branches, staggered crown
// lobes and a soft contact patch follow the direction of the existing sun.
export function shadeLevin(g: CanvasRenderingContext2D, x: number, z: number) {
  if (x < 1960 || x > 2760 || z < -1410 || z > -800) return
  g.save()
  g.lineCap = 'round'
  for (const [u, v, h, w] of grove) {
    if ((x - u) ** 2 + (z - v) ** 2 > 207 ** 2) continue
    g.strokeStyle = 'rgba(255,255,255,.38)'
    g.lineWidth = w * 0.065
    g.beginPath()
    g.moveTo(u, v)
    g.lineTo(u - h * 0.82, v + h * 0.23)
    g.stroke()
    for (let j = 0; j < 13; j++) {
      const a = j * 2.4 + h
      const r = j === 0 ? 0.16 : j % 2 === 0 ? 0.24 : 0.32
      const dx = j === 0 ? 0 : w * 0.32 * Math.cos(a) - h * (0.58 + 0.26 * Math.sin(1.8 * a))
      const dz = j === 0 ? 0 : w * 0.27 * Math.sin(a) + h * 0.19
      g.fillStyle = j === 0 ? 'rgba(255,255,255,.56)' : 'rgba(255,255,255,.23)'
      g.beginPath()
      g.ellipse(u + dx, v + dz, w * r * 1.46, w * r * 0.71, -0.3, 0, Math.PI * 2)
      g.fill()
    }
  }
  g.restore()
}

type Place = (
  type: string,
  x: number,
  z: number,
  w: number,
  h: number,
  d: number,
  yaw: number,
  t: number,
) => void

// The 3DEP transects show a deep wooded swale on the south, a 20 m
// upslope on the left and then a broad, almost level shelf at the lot.
// Seed clusters in the sunny breaks. Use the existing distance-culling
// grass batch and a separate stream so other terrain keeps its seed.
export function levinDrifts(map: Terrain, q: Section, add: Place, mobile: boolean) {
  if (q.s < 1456 || q.s > 1920 || q.z > -1000 || q.z < -1190) return
  let seed = q.s * 1741
  const r = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const field = q.s >= 1760
  for (const side of [-1, 1]) {
    if (side < 0 && q.s > 1664 && q.s < 1728) continue
    if (side > 0 && q.s > 1776) continue
    const lip = side < 0 && q.s < 1668
    const broad = field || (side > 0 && q.s > 1580 && q.s < 1728)
    const fill = (mobile ? 0.54 : 1) * (0.82 + 0.22 * Math.cos(0.173 * q.s + side))
    const count = Math.round(fill * (broad ? 20 : lip ? 10 : 6))
    for (let i = 0; i < count; i++) {
      const along = 4 * r() - 2,
        off = 1.56 + (broad ? 8.2 : lip ? 3.3 : 3.8) * r() ** 1.65
      const a = q.x + q.nz * along + q.nx * (q.half + off) * side
      const b = q.z - q.nx * along + q.nz * (q.half + off) * side
      if (map.closest(a, b).margin < 1.54 || map.parking?.contains(a, b)) continue
      const vigor = (broad ? 0.57 : lip ? 0.27 : 0.36) * (0.68 + 0.53 * r()) * Math.min(1, off * 0.61)
      const bright = field ? 0.71 + r() * 0.28 : 0.36 + r() * 0.39
      const w = 0.46 + 0.54 * r()
      for (let k = 0; k < 3; k++) {
        const dx = (r() - 0.5) * 0.71,
          dz = (r() - 0.5) * 0.71
        add('grass', a + dx, b + dz, w, vigor * (0.73 + 0.57 * r()), w * 0.83, r() * Math.PI * 2, bright)
      }
      if (broad && r() < 0.27) add('heads', a, b, w, vigor * 1.24, w * 0.75, r() * Math.PI * 2, bright)
    }
  }
}
