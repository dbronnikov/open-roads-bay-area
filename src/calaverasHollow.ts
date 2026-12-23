// Calaveras Road between the lower rise and Downing Road. Stations follow
// the existing Sierra loop. April 2020 Santa Clara County lidar, tile
// 16509850, with 3DEP ground and May 2022 NAIP as a canopy cross-check.
import type { Batches } from './batch'
import { bucket, type Terrain } from './map'
import { mix, randomAt, type Section } from './sierraData'

// Median ground heights above the road 7, 9, 10 and 12 m to the left,
// every 8 m from 1072 to 1232. The high face splits around a recessed
// shelf at 1176–1184. Use the same 15 samples per row as the other cuts.
const relief = [
  [0.49, 1.26, 1.57, 2.38],
  [1.73, 3.27, 3.61, 4.75],
  [2.34, 5.35, 6.2, 7.56],
  [2.13, 4.9, 5.46, 6.49],
  [2.49, 5.68, 6.26, 7.43],
  [3.31, 6.97, 7.78, 8.86],
  [2.45, 7.65, 8.27, 9.51],
  [2.88, 7.52, 8.39, 9.54],
  [3.31, 7.04, 7.99, 9.43],
  [3.05, 6.06, 7.51, 9.23],
  [3.11, 5.98, 7.13, 8.9],
  [2.65, 6.0, 7.01, 8.76],
  [1.79, 6.57, 7.26, 9.01],
  [1.57, 3.64, 4.61, 9.61],
  [1.83, 3.78, 4.71, 10.29],
  [2.94, 5.35, 6.51, 10.17],
  [3.0, 6.16, 7.36, 9.09],
  [3.18, 4.51, 5.42, 8.03],
  [3.31, 4.28, 5.09, 6.94],
  [2.91, 4.35, 5.12, 7.04],
  [2.94, 4.41, 5.21, 6.74],
]
const offsets = [6.58, 6.8, 7, 7.23, 7.46, 7.64, 7.95, 8.33, 8.84, 9.22, 9.84, 10.48, 11.23, 12, 15.4]
const bands = [0.49, 0.61, 0.74, 0.94, 1.04, 0.71, 0.87, 1.08, 0.98, 0.87, 1.06, 0.94, 1.12, 1.05, 0.85]

export function hollowBank(map: Terrain, data: number[], a: Section, b: Section, t: number, taper: number) {
  const s = a.s + 4 * t
  const i = Math.floor((s - 1072) / 8)
  const f = (s - 1072) / 8 - i
  const [toe, middle, lip, crest] = relief[i].map((h, j) => mix(h, relief[i + 1][j], f))
  const x = mix(a.x, b.x, t), z = mix(a.z, b.z, t)
  const nx = mix(a.nx, b.nx, t), nz = mix(a.nz, b.nz, t)
  const road = map.height(x, z)
  const r = randomAt(817 * s)
  const end = Math.min(taper, (s - 1072) / 8, (1232 - s) / 10)
  const fold = Math.sin(0.37 * s) * 0.27 + Math.cos(0.12 * s) * 0.49
  let offset = 0
  for (let j = 0; j < offsets.length; j++) {
    const d = offsets[j]
    const profile =
      d < 7 ? mix(-0.6, toe, (d - 6.58) / 0.42)
      : d < 9 ? mix(toe, middle, (d - 7) / 2)
      : d < 10 ? mix(middle, lip, d - 9)
      : mix(lip, crest, (d - 10) / 2)
    const rough = Math.sin(0.67 * j + 0.19 * s) * 0.16 + (r() - 0.5) * 0.12
    const drift = j < 3 ? 0 : (0.38 + 0.2 * Math.sin(0.8 * j)) * fold + rough * 0.38
    // Keep neighbouring bands in order on the tightest part of the face.
    offset = Math.max(offset + 0.08, d + drift)
    const u = x - nx * offset, v = z - nz * offset
    const ground = map.height(u, v)
    // Bury both borders. Register the bottom against the padded race
    // shoulder and let the upper ledge disappear into the existing hill.
    const fade = end * Math.min(1, (15.4 - d) / 3.4)
    const y = mix(ground - 0.65, road + profile + (j < 3 ? 0 : rough), fade)
    const wash = 0.5 + 0.5 * Math.sin(s * 0.18 + j * 0.41 + fold)
    const seam = 0.5 + 0.5 * Math.sin(j * 1.81 + 0.45 * s + 1.8 * fold)
    const grass = Math.max(0, Math.min(1, (d - 9.7) * 0.61 + fold * 0.75))
    const tone = bands[j] * (0.76 + 0.36 * r()) * (0.78 + 0.31 * wash) * (0.87 + 0.24 * seam)
    data.push(
      u, y, v,
      tone * (0.35 - 0.16 * grass),
      tone * (0.213 - 0.04 * grass),
      tone * (0.126 - 0.066 * grass),
    )
  }
}

// Crowns over the swale, plus isolated growth on the high side. Inferred
// stems, offset, rounded height and spread. Keep the gap at the access.
const crowns = [
  [960, 14, 13, 11], [968, 13, 15, 11], [981, 15, 19, 13],
  [987, 10, 16, 10], [1005, 16, 23, 14], [1013, 19, 28, 15],
  [1022, 11, 23, 14], [1030, 16, 21, 13], [1042, 12, 12, 11],
  [1050, 10, 9, 8], [1059, 13, 11, 9], [1069, 10, 13, 10],
  [1081, 12, 20, 15], [1092, 11, 26, 17], [1104, 10, 14, 9],
  [1116, 15, 10, 10], [1127, 12, 25, 16], [1138, 13, 33, 19],
  [1149, 16, 34, 20], [1159, 12, 25, 14], [1167, 16, 27, 15],
  [1178, 11, 21, 13], [1186, 15, 25, 16], [1199, 14, 24, 16],
  [1211, 13, 17, 13], [1223, 11, 11, 10], [1236, 13, 16, 12],
  [985, -9, 8, 8], [1023, -10, 10, 10], [1055, -10, 5, 7],
  [1114, -14, 16, 15], [1142, -14, 10, 9], [1229, -15, 19, 17],
]

// Mask only near-road procedural stems after their random draws. Use
// three short chords to follow the bend without querying the road index.
export function hollowClearing(kind: string, x: number, z: number) {
  if (x < 1728 || x > 1984 || z < -1015 || z > -804) return false
  if (kind !== 'oak0' && kind !== 'oak1' && kind !== 'sage' && kind !== 'rock') return false
  const d = x < 1799 ? (x - 1770) * 0.77 + (z + 854) * 0.64
    : x < 1899 ? (x - 1849) * 0.55 + (z + 923) * 0.835
    : (x - 1934) * 0.42 + (z + 974) * 0.91
  if (d < -21 || d > 22) return false
  if (0.69 * (x - 1748) - 0.72 * (z + 828) < 0 || 0.94 * (x - 1972) - 0.34 * (z + 988) > 0) return false
  if (kind === 'rock') return d < 0 && x > 1816 && d > -14
  if (kind === 'sage') return d < 0 ? d > -15 : d < 9.8
  return true
}

// Discontinuous band of low cover on the face, mostly at 8–11 m.
const pockets = new Map<number, number[]>([
  [1080, [8, 10]], [1084, [6, 8, 9]], [1088, [5, 8]], [1092, [6, 7, 10]],
  [1096, [9]], [1100, [5, 8]], [1108, [6]], [1116, [8, 9]],
  [1120, [6]], [1124, [5, 6, 9]], [1128, [7, 9]], [1132, [7]],
  [1140, [4]], [1148, [7, 8, 11]], [1152, [6]], [1164, [10]],
  [1168, [9, 10]], [1172, [11, 12]], [1176, [12, 13]], [1180, [12]],
  [1184, [9, 11, 12]], [1188, [7, 8, 9]], [1192, [5, 7, 11]],
  [1196, [4, 7, 8]], [1200, [6, 9]], [1204, [5, 7, 9]], [1212, [10]],
])

type Place = (
  kind: string, x: number, z: number, w: number, h: number, d: number,
  yaw: number, tint: number, base?: number,
) => void

export function hollowPlants(map: Terrain, q: Section, near: boolean, mobile: boolean, place: Place) {
  if (q.s < 960 || q.s > 1240) return
  const r = randomAt(q.s * 8531)
  const point = (along: number, off: number) => [
    q.x + q.nz * along + q.nx * off,
    q.z - q.nx * along + q.nz * off,
  ]
  if (!near) {
    for (const [s, off, h, w] of crowns) {
      if (s < q.s || s >= q.s + 4) continue
      const [x, z] = point(s - q.s, off)
      if (map.closest(x, z).margin < 2.4 || map.parking?.contains(x, z)) continue
      place(r() < 0.45 ? 'oak1' : 'oak0', x, z, w, h, w * 0.89, r() * 6.28, 0.26 + 0.52 * r())
    }
    const pocket = pockets.get(q.s)
    if (pocket) {
      // Plant on the exposed mesh at an exact cross-section vertex. The
      // drivable terrain underneath is several metres lower on this bend.
      const row: number[] = []
      hollowBank(map, row, q, q, 0, 1)
      for (const j of pocket) {
        const k = 6 * j
        const w = 1.1 + 1.6 * r()
        place('sage', row[k], row[k + 2], w, w * (0.51 + 0.31 * r()), w * 0.8,
          6.28 * r(), 0.23 + 0.53 * r(), row[k + 1] - 0.14)
      }
    }
    if (q.s === 992) {
      // Tangled lower growth on the shoulders of the access. The opening
      // stays clear even where the parking layer flares into Calaveras.
      for (const [x, z, w, h] of [
        [1764.94, -833.57, 2.5, 1.62], [1766.67, -835.51, 2.4, 1.48],
        [1768.26, -836.91, 1.38, 1.14], [1782.15, -854.38, 1.77, 1.84],
        [1783.04, -855.69, 1.64, 1.14], [1785.18, -858.44, 2.48, 1.66],
        [1786.44, -859.96, 1.58, 1.31],
      ]) {
        place('sage', x, z, w, h, w * 0.85, 6.28 * r(), 0.24 + 0.38 * r())
      }
    }
    // Dense shoulder scrub thins out suddenly at the steep cut.
    if (q.s <= 1068) {
      for (let j = 0; j < 7; j++) {
        const [x, z] = point(4 * r() - 2, -8.3 - 8 * r())
        const w = 1.3 + 1.6 * r()
        place('sage', x, z, w, w * (0.55 + 0.32 * r()), w * 0.91, 6.28 * r(), 0.26 + r() * 0.47)
      }
    }
    return
  }
  // Keep the apron open. Bunchgrass is tall in exposed pockets but
  // comes down under the tall canopy. Reuse the near-detail pool.
  for (const side of [-1, 1]) {
    if (side > 0 && Math.abs(q.s - 995) < 10) continue
    const dry = side < 0
    const n = (mobile ? 6 : 10) * (1 + 0.5 * Math.sin(q.s * 0.24))
    for (let j = 0; j < n; j++) {
      const [x, z] = point(4 * r() - 2, side * (6.28 + r() * (dry && q.s > 1072 ? 0.71 : 2.48)))
      if (map.closest(x, z).margin < 1.48 || map.parking?.contains(x, z)) continue
      const w = 0.47 + 0.45 * r(), h = (dry ? 0.56 : 0.38) * (0.54 + 0.65 * r())
      const tint = (dry ? 0.57 : 0.24) + 0.41 * r()
      place('grass', x, z, w, h, w, r() * 6.28, tint)
      if (dry && r() < 0.46) place('heads', x, z, w, 1.31 * h, w * 0.8, r() * 6.28, tint)
    }
  }
}

// Short, narrow line of low returns on the uphill side of the mouth.
// The measured profile is mixed with brush. The post spacing and wires
// are interpretive. Stop at the last cluster and leave the drive open.
const edge = [
  [1781.25, -855.14, 1.18],
  [1783.37, -857.74, 1.09],
  [1784.05, -859.46, 1.37],
  [1786.02, -861.13, 1.32],
]

export function hollowEdge(batch: Batches, map: Terrain, key: number) {
  if (key !== bucket(edge[0][0], edge[0][1])) return
  let previous: number[] | undefined
  for (const [x, z, h] of edge) {
    const y = map.height(x, z)
    const w = previous ? 0.116 : 0.162
    batch.shape('box', x, y + (h - 0.28) / 2, z, w, h + 0.28, w, '#725947', 0.87)
    batch.shape('box', x, y + h, z, w, 0.022, w, '#b59775', 0.87)
    if (previous) {
      const [u, v, height] = previous
      for (const drop of [0.11, 0.44, 0.77]) {
        batch.beam([u, height - drop, v], [x, y + h - drop, z], 0.019, '#8b8172', 'box')
      }
    }
    previous = [x, z, y + h]
  }
}

// Only the outer, low-return fan at node 8334933621. The pale fringe
// washes farther west than east. Fade back into the existing access finish
// before its first bend. Main road edge and striping are drawn afterward.
export function paintHollow(g: CanvasRenderingContext2D, x: number, z: number, size: number) {
  if (x > 1790 || x + size < 1765 || z > -836 || z + size < -863) return
  g.save()
  g.strokeStyle = '#2018316e'
  g.lineWidth = 0.17
  for (const [u, v, h] of edge) {
    g.beginPath()
    g.moveTo(u, v)
    g.lineTo(u - 0.7 * h, v + 0.21 * h)
    g.stroke()
  }
  g.translate(1770.06, -854.32)
  g.rotate(Math.atan2(12.22, -8.75))
  g.beginPath()
  g.moveTo(-5.6, -4)
  g.lineTo(9.5, -4)
  g.quadraticCurveTo(6.2, -6.1, 4.4, -9.1)
  g.lineTo(3.67, -13.6)
  g.lineTo(-3.67, -13.6)
  g.quadraticCurveTo(-3.88, -7.5, -5.6, -4)
  g.closePath()
  const fade = g.createLinearGradient(0, -4, 0, -13.6)
  fade.addColorStop(0, '#847360')
  fade.addColorStop(0.41, '#a59176')
  fade.addColorStop(0.7, '#87796ade')
  fade.addColorStop(1, '#76685a00')
  g.fillStyle = fade
  g.fill()
  g.clip()
  g.lineCap = 'round'
  for (const side of [-1, 1]) {
    g.beginPath()
    g.moveTo(5.8 + side, -4.4)
    g.bezierCurveTo(2 + side, -5.6, side * 0.89, -7.51, side * 0.9, -11.4)
    g.lineWidth = 0.43
    g.strokeStyle = '#51463947'
    g.stroke()
  }
  const r = randomAt(833493)
  for (let j = 0; j < 216; j++) {
    g.fillStyle = r() < 0.5 ? '#604a3f80' : '#e9d9b363'
    g.fillRect(-5.6 + 15 * r(), -4 - r() * 6.6, 0.04 + r() * 0.15, 0.08)
  }
  g.restore()
}
