import type { Batches } from './batch'
import type { Flat } from './ground'
import type { Terrain } from './map'
import type { Row } from './parking'
import { parkedCar, parkingLamp } from './parkingProps'

// Foothill Square, 401 Jacklin Rd. Origin at the store end of OSM way
// 174700673. Local +v runs back down that aisle toward Jacklin, +u east.
// Shapell/Econic 2026 plan p3, USDA NAIP 2022 via CDFW and the existing
// canopy survey. The 63° stripe fit is approximate. No routing edits.
const turn = 0.073354,
  c = Math.cos(turn),
  s = Math.sin(turn)
const originX = -1607.8,
  originZ = -1325.17
const point = (u: number, v: number): [number, number] => [originX + c * u + s * v, originZ - s * u + c * v]
const pitch = 3.12,
  angle = (63 * Math.PI) / 180
const along = (i: number) => 10.52 + pitch * i

// Match only these four source rows. Keep the original vehicle seeds, with
// each car assigned a distinct angled bay (new slot, original slot).
type Bank = {
  x: number
  z: number
  u: number
  yaw: number
  first: number
  last: number
  cars: [number, number][]
}
const banks: Bank[] = [
  {
    x: -1626.65,
    z: -1241.03,
    u: -25.24,
    yaw: Math.PI + angle,
    first: 2,
    last: 22,
    cars: [
      [22, 0],
      [21, 1],
      [20, 2],
      [19, 5],
      [18, 6],
      [17, 7],
      [13, 12],
      [10, 15],
      [9, 16],
      [8, 17],
      [7, 18],
      [6, 20],
      [5, 21],
    ],
  },
  {
    x: -1620.36,
    z: -1317.87,
    u: -12.84,
    yaw: Math.PI - angle,
    first: 0,
    last: 21,
    cars: [
      [1, 3],
      [4, 6],
      [8, 11],
      [9, 12],
      [15, 19],
      [20, 24],
    ],
  },
  {
    x: -1607.9,
    z: -1244.43,
    u: -6.2,
    yaw: -angle,
    first: 0,
    last: 21,
    cars: [
      [21, 2],
      [20, 3],
      [15, 9],
      [8, 17],
      [7, 18],
      [4, 21],
      [2, 23],
      [1, 24],
    ],
  },
  {
    x: -1601.28,
    z: -1318.55,
    u: 6.2,
    yaw: angle,
    first: 1,
    last: 21,
    cars: [
      [1, 2],
      [10, 13],
      [19, 23],
    ],
  },
]
export function foothillBank([x, z]: Row) {
  if (x >= -1627 && x <= -1601) return banks.find((b) => b.x === x && b.z === z)
}

// Rounded beds, including the continuous strip along the curving main
// entrance and the wide return beside the southeast drive. Low curbs are
// visual. Only the trunks, existing lamps and parked cars use prop boxes.
const beds = [
  [-30.6, 13, -28.28, 81.8, 1.1],
  [-14.7, 5.15, -4.37, 7.53, 1.12],
  [-10.06, 7.38, -8.98, 79.25, 0.45],
  [-14.7, 79.1, -4.37, 82.78, 1.4],
  [9.24, 6.5, 12.55, 11.5, 1.18],
  [9.28, 40, 12.38, 47.2, 1.12],
  [9.28, 54.6, 14.35, 78.96, 1.65],
  [4.28, 79.1, 20.3, 82.78, 1.56],
]
const trees = [
  [-29.46, 20.6, 9.7],
  [-29.46, 53.7, 9.3],
  [-29.46, 66.7, 11.5],
  [-11.9, 6.38, 5.6],
  [-9.52, 28, 7.6],
  [-9.52, 60.8, 7.85],
  [-7.16, 81, 8],
  [10.82, 8.7, 6.1],
  [11.9, 57.2, 9.4],
  [12.86, 67.8, 11.6],
  [11.85, 74.15, 9.7],
  [18.62, 80.77, 7.1],
]
// Short returns are set back from the flares of ways 174700668 and
// 174700677. Draw both the paving and the raised edge from the same line.
const returns = [
  [
    [-27.8, -4.45],
    [-2, -4.45],
  ],
  [
    [2, -4.45],
    [20.8, -4.45],
  ],
  [
    [-32.7, 95.56],
    [15.7, 95.56],
  ],
]
for (const sign of [-1, 1]) {
  returns.push(
    [
      [-43.9 + sign * 4.1, 93.1],
      [-44.65 + sign * 4.1, 101],
      [-44.72 + sign * 4.35, 103],
      [-44.8 + sign * 5, 104.3],
      [-44.8 + sign * 6.05, 104.9],
    ],
    [
      [26.65 + sign * 4.1, 92.7],
      [26.5 + sign * 4.1, 101],
      [26.45 + sign * 4.41, 103.7],
      [26.4 + sign * 5.12, 105.6],
      [26.4 + sign * 6.42, 106.2],
    ],
  )
}

type Block = (x: number, z: number, w: number, d: number, yaw?: number) => void

function planting(map: Terrain, batch: Batches, decor: Flat, block: Block) {
  // Follow the grade even on the long borders, sinking the skirt below it.
  function curb(u: number, v: number) {
    const [x, z] = point(u, v)
    return [x, map.height(x, z) + 0.042, z]
  }
  function border(rim: number[][]) {
    for (let i = 1; i < rim.length; i++) {
      const [u, v] = rim[i - 1]
      const [a, b] = rim[i]
      const n = Math.ceil(Math.hypot(a - u, b - v) / 2.2)
      let from = curb(u, v)
      for (let j = 1; j <= n; j++) {
        const to = curb(u + ((a - u) * j) / n, v + ((b - v) * j) / n)
        batch.beam(from, to, 0.19, '#c2b6a3', 'box')
        from = to
      }
    }
  }
  for (const line of returns) border(line)
  for (const [l, t, r, b, radius] of beds) {
    const rim = []
    for (const [i, [x, z]] of [
      [r - radius, b - radius],
      [l + radius, b - radius],
      [l + radius, t + radius],
      [r - radius, t + radius],
    ].entries()) {
      for (let j = 0; j <= 4; j++) {
        const a = ((4 * i + j) * Math.PI) / 8
        rim.push([x + radius * Math.cos(a), z + radius * Math.sin(a)])
      }
    }
    rim.push(rim[0])
    border(rim)
    if (r - l < 1.5) continue
    // Uneven groups leave gaps in the mulch and keep both noses visible.
    const horizontal = r - l > b - t
    for (let i = 0; i < Math.floor(Math.max(r - l, b - t) / 1.35); i++) {
      if (i % 7 === 3 || i % 7 === 4) continue
      const delta = 0.22 * Math.sin(i * 13.7)
      const [x, z] = point(
        horizontal ? l + 1 + i * 1.35 : (l + r) / 2 + delta,
        horizontal ? (b + t) / 2 + delta : t + 1 + i * 1.35,
      )
      batch.shape(
        i % 3 ? 'shrub0' : 'shrub1',
        x,
        map.height(x, z),
        z,
        1.4,
        0.54 + (i % 3) * 0.13,
        1.42,
        i % 4 ? '#d3c890' : '#b8cbb4',
        i,
      )
    }
  }
  for (const [i, [u, v, h]] of trees.entries()) {
    const [x, z] = point(u, v)
    const w = h * 0.86
    batch.shape(
      i % 2 ? 'oak0' : 'oak1',
      x,
      map.height(x, z),
      z,
      w,
      h,
      w,
      i % 3 ? '#dfd5ae' : '#e8bb85',
      i * 1.88,
    )
    decor.shadows.push([x - 0.72, z + 0.28, w * 0.51])
    block(x, z, w * 0.092, w * 0.092)
  }
  for (const u of [-9.52, 10.77]) {
    const [x, z] = point(u, 44.3)
    parkingLamp(batch, map, decor, x, z, Math.PI / 2 - turn)
    block(x, z, 0.78, 0.78)
  }
}

export function populateFoothill(
  bank: Bank,
  map: Terrain,
  batch: Batches,
  decor: Flat,
  block: Block,
  blocked: (x: number, z: number, r: number) => boolean,
  seed: (i: number) => number,
) {
  if (bank === banks[0]) planting(map, batch, decor, block)
  for (const [i, old] of bank.cars) {
    const [x, z] = point(bank.u, along(i))
    if (blocked(x, z, 2.65)) continue
    const yaw = bank.yaw - turn
    const model = parkedCar(batch, map, decor, x, z, yaw, seed(old))
    block(x, z, 2 * model.halfWidth, 2 * model.end, -yaw)
  }
}

type Context = CanvasRenderingContext2D
function walks(ctx: Context) {
  // Jointed storefront walk, with a break in the raised lip at the doors.
  ctx.fillStyle = '#b8ad9f'
  ctx.fillRect(-28.7, -9.1, 50, 4.8)
  ctx.fillStyle = '#8f817e'
  for (let i = -9; i <= 6; i++) ctx.fillRect(3 * i, -9.1, 0.069, 4.8)
  ctx.fillRect(-28.7, -6.8, 50, 0.067)
  ctx.fillStyle = '#d8cabb'
  ctx.fillRect(-28.7, -4.57, 26.7, 0.27)
  ctx.fillRect(2, -4.57, 19.3, 0.27)
  ctx.fillStyle = '#d1c3b0'
  ctx.fillRect(-2, -6.6, 4, 2.3)

  // The path bows away from Jacklin behind the short perpendicular row.
  // Return into the existing street sidewalk on either side, clear of both flares.
  ctx.beginPath()
  ctx.moveTo(-39, 104.8)
  ctx.bezierCurveTo(-32, 98, -20, 97.45, -9, 97.45)
  ctx.bezierCurveTo(8, 97.45, 10, 106.9, 20.6, 106.9)
  ctx.lineCap = 'round'
  ctx.lineWidth = 2.64
  ctx.strokeStyle = '#4b4c4c'
  ctx.stroke()
  ctx.lineWidth = 2.33
  ctx.strokeStyle = '#b6ada2'
  ctx.stroke()
  ctx.lineCap = 'butt'
  ctx.fillStyle = '#565564'
  ctx.fillRect(-32.8, 90.7, 48.6, 4.89)
  ctx.fillStyle = '#c0b4a2'
  ctx.fillRect(-32.8, 95.46, 48.6, 0.23)
  ctx.beginPath()
  for (const [first, ...line] of returns) {
    ctx.moveTo(first[0], first[1])
    for (const [u, v] of line) ctx.lineTo(u, v)
  }
  ctx.lineWidth = 0.24
  ctx.strokeStyle = '#bbb0a3'
  ctx.stroke()
}

export function paintFoothill(
  ctx: Context,
  x: number,
  z: number,
  size: number,
  res: number,
  accessBay: (ctx: Context, pitch: number) => void,
) {
  if (x > -1562 || x + size < -1653 || z > -1212 || z + size < -1336) return
  ctx.save()
  ctx.translate(originX, originZ)
  ctx.rotate(-turn)
  walks(ctx)
  for (const [l, t, r, b, radius] of beds) {
    ctx.beginPath()
    ctx.roundRect(l, t, r - l, b - t, radius)
    ctx.strokeStyle = 'rgba(25,20,34,.37)'
    ctx.lineWidth = 0.57
    ctx.stroke()
    ctx.fillStyle = '#655340'
    ctx.fill()
    ctx.strokeStyle = '#b7aa96'
    ctx.lineWidth = 0.19
    ctx.stroke()
  }
  if (res >= 384) {
    ctx.lineWidth = 0.138
    ctx.strokeStyle = '#e0dacb'
    ctx.beginPath()
    for (let i = 0; i <= 17; i++) {
      const u = -32.65 + i * 2.84
      ctx.moveTo(u, 91.25)
      ctx.lineTo(u, 95.4)
    }
    // Opposing short row on the far side of the east bank, between
    // the two planted ends. Leave it unoccupied beside way 1053208628.
    ctx.moveTo(8.95, 11.9)
    ctx.lineTo(8.95, 39.5)
    for (let i = 0; i <= 8; i++) {
      const v = 14.34 + pitch * i
      ctx.moveTo(9.04, v)
      ctx.lineTo(13.91, v - 2.48)
    }
    for (const bank of banks) {
      const du = 2.74 * Math.sin(bank.yaw),
        dv = -2.74 * Math.cos(bank.yaw)
      for (let i = bank.first; i <= bank.last + 1; i++) {
        const v = along(i) - pitch / 2
        ctx.moveTo(bank.u - du, v - dv)
        ctx.lineTo(bank.u + du, v + dv)
      }
    }
    ctx.stroke()
    ctx.translate(6.2, 6.3)
    ctx.rotate(Math.PI / 2)
    accessBay(ctx, 2.7)
  }
  ctx.restore()
}
