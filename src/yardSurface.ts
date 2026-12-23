import type { Terrain } from './map.ts'
import type { Row, Surface } from './parking.ts'

// Select only the mapped 20.6 ha vehicle apron west of the six unloading
// tracks. Using its actual boundary keeps the adjacent homes and the general
// industrial lots on their own parking routines. No graph changes.
const cache = new WeakMap<Terrain, { area?: Surface; rows: Set<Row> }>()
export function autoApron(map: Terrain) {
  const cached = cache.get(map)
  if (cached) return cached
  const rows = new Set<Row>()
  const lot = map.parking
  const area = lot?.surfaces
    .at(-1550, 1360)
    ?.find(([p]) => p.some(([x, z]) => Math.abs(x + 1627.98) < 0.25 && Math.abs(z - 1712) < 0.25))
  if (area && lot)
    for (const row of lot.allRows) {
      const [x, z, yaw, n] = row
      const d = ((n - 1) * lot.pitch) / 2
      if (inside(area, x + d * Math.cos(yaw), z + d * Math.sin(yaw))) rows.add(row)
    }
  const entry = { area, rows }
  cache.set(map, entry)
  return entry
}
export function inside(area: Surface, x: number, z: number) {
  if (x < -1795 || x > -1195 || z < 935 || z > 1720) return false
  const ring = area[0]
  let odd = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[j],
      b = ring[i]
    if (a[1] > z !== b[1] > z && x < a[0] + ((z - a[1]) * (b[0] - a[0])) / (b[1] - a[1])) odd = !odd
  }
  return odd
}

const deliveries = [
  '#ebeae4',
  '#e4e0d8',
  '#d3d7db',
  '#b9c1c5',
  '#525862',
  '#353945',
  '#272934',
  '#303740',
  '#203553',
  '#902f39',
]
// Keep grouped deliveries in the center and the mostly open south apron.
// The hashed runs are an interpretation of the ortho, not a vehicle census.
export function storagePaint(x: number, z: number, batch: number, key: number) {
  const v = z + 0.193 * (x + 1550)
  const active = v >= 1298 && v < 1426 && x > -1657
  const chance = active ? 0.84 : v >= 1065 && v < 1175 ? 0.28 : v > 1500 ? 0.08 : 0.06
  if (batch / 4294967296 >= chance || key % 11 === 0) return
  return deliveries[(((batch >> 9) & 255) + (key % 5 === 0 ? key >>> 8 : 0)) % deliveries.length]
}

// Shallow, repeated T marks and sealed strips in the storage fields.
// All transforms here run inside the parking texture's row coordinates.
export function markStorage(ctx: CanvasRenderingContext2D, pitch: number, n: number) {
  ctx.fillStyle = 'rgba(32,28,38,.13)'
  ctx.fillRect(-pitch * 0.5, -2.7, n * pitch, 5.4)
  ctx.fillStyle = '#bdb8a7'
  for (let i = 0; i <= n; i++) {
    const x = (i - 0.5) * pitch
    for (const d of [-1, 1]) {
      ctx.fillRect(x - 0.39, d * 2.45 - 0.076, 0.78, 0.152)
      ctx.fillRect(x - 0.076, d * 2.45, 0.152, -d * 0.58)
    }
  }
}
export function apronFinish(ctx: CanvasRenderingContext2D) {
  ctx.save()
  ctx.clip('evenodd')
  ctx.fillStyle = '#69666c'
  ctx.fillRect(-1800, 930, 620, 810)
  ctx.translate(-1540, 1320)
  ctx.rotate(-0.194)
  for (let i = -23; i < 23; i++) {
    ctx.fillStyle = i % 4 === 0 ? 'rgba(34,33,52,.08)' : 'rgba(235,206,154,.036)'
    ctx.fillRect(-360, i * 18, 750, 14)
    ctx.fillStyle = 'rgba(37,34,46,.19)'
    ctx.fillRect(-230 + ((i * 773) % 90), i * 18 + 0.2, 295 + ((i * 237) % 108), 0.23)
  }
  ctx.restore()
}

// A continuous gravel fan replaces strips of grass between tracks.
// The ballast shoulders and street surfaces are painted over it.
const fan = [
  [-1740, 434],
  [-1663, 431],
  [-1199, 1464],
  [-1202, 1532],
  [-1231, 1518],
  [-1388, 1258],
  [-1420, 1267],
  [-1339, 1432],
  [-1371, 1445],
  [-1585, 967],
  [-1621, 890],
  [-1705, 758],
  [-1789, 509],
  [-1732, 497],
]
const lightBallast = [
  [-1790, 509],
  [-1749, 497],
  [-1650, 819],
  [-1695, 747],
]
export function yardBed(ctx: CanvasRenderingContext2D, x: number, z: number, size: number) {
  if (x > -1180 || x + size < -1810 || z > 1560 || z + size < 415) return
  ctx.save()
  for (const poly of [fan, lightBallast]) {
    ctx.beginPath()
    for (const [px, pz] of poly) ctx.lineTo(px, pz)
    ctx.closePath()
    ctx.fillStyle = poly === fan ? '#736966' : '#82796e'
    ctx.fill()
    ctx.save()
    ctx.clip()
    ctx.translate(-1655, 595)
    ctx.rotate(poly === fan ? -0.416 : -0.303)
    for (let i = -35; i < 24; i++) {
      ctx.fillStyle = i % 2 ? 'rgba(44,39,42,.095)' : 'rgba(239,211,176,.083)'
      ctx.fillRect(i * 4.64, -360, 2 + ((i * i) % 4), 1600)
    }
    ctx.restore()
  }
  ctx.restore()
}

// Clusters visible in the western strip in the 2026 county survey.
// Positions represent small crowns, subject to rail, road and building tests.
export const yardPlanting: [number, number, number][] = [
  [-1796, 542, 5],
  [-1791, 560, 6],
  [-1785, 587, 7],
  [-1781, 596, 5],
  [-1776, 615, 6],
  [-1769, 641, 7],
  [-1764, 653, 5],
  [-1759, 673, 6],
  [-1751, 695, 8],
  [-1744, 719, 6],
  [-1774, 1024, 5],
  [-1768, 1051, 6],
  [-1762, 1083, 5],
  [-1754, 1115, 5],
  [-1744, 1170, 6],
  [-1736, 1206, 5],
  [-1726, 1256, 6],
  [-1716, 1301, 6],
  [-1709, 1337, 6],
  [-1701, 1377, 5],
  [-1669, 1538, 5],
  [-1664, 1568, 6],
  [-1655, 1618, 5],
  [-1648, 1652, 6],
  [-1640, 1689, 5],
]

const lighting = new WeakMap<Terrain, [number, number][]>()
// Reuse the existing nine yard light sites for both the geometry and ground wash.
export function yardMasts(map: Terrain) {
  const saved = lighting.get(map)
  if (saved) return saved
  const positions: [number, number][] = []
  if (!map.rail) return positions
  for (let i = 0; i < 9; i++) {
    const z = 536 + 76 * i,
      x = -1671 + (z - 560) * 0.448
    let u = x
    while (u > x - 40 && map.rail.occupied(u, z, 0.9)) u--
    if (u > x - 40 && map.closest(u, z, 0).margin >= 3) positions.push([u, z])
  }
  lighting.set(map, positions)
  return positions
}
