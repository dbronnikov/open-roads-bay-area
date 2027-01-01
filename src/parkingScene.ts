import { sierraAisle, sierraSurface } from './sierraParking'
import { autoApron, storagePaint, markStorage, apronFinish, inside } from './yardSurface'
import type { Batches } from './batch'
import type { Flat } from './ground'
import { segDist, type Road, type Terrain } from './map'
import type { Row } from './parking'
import { garageCenter, garageYaw, roofDistance } from './mallGarage'
import { foothillBank, paintFoothill, populateFoothill } from './foothillParking'
import { parkedCar, parkingLamp } from './parkingProps'
import {
  placeBollard,
  placeCartCorral,
  placeDumpsterEnclosure,
  registerMicroPropKit,
} from './arch/microProps'
import { placeParkingWheelStop } from './arch/streetClutter'

const asphalt = '#535365'
const paint = '#d3cfc3'
const CORRAL_COLORS = ['#b83c48', '#2f6593', '#367469', '#8a4a38', '#4f5d72'] as const
const DUMPSTER_MASONRY = ['#b5a896', '#a79c8e', '#c1b29d', '#9f9890'] as const
const PEDESTRIAN_CROSSINGS: readonly [number, number, number][] = [
  [74, 28, 0.27],
  [-1177, 75, -0.54],
  [-1482, 264, 0.42],
  [-1052, 2105, 0.416],
  [-1353, 2101, 0.416],
  [-927, 2347, 0.416],
  [-124, -40, -1.84],
]

function nearEntranceCrossing(x: number, z: number, radius: number): boolean {
  const r2 = radius * radius
  for (let i = 0; i < PEDESTRIAN_CROSSINGS.length; i++) {
    const [cx, cz] = PEDESTRIAN_CROSSINGS[i]
    const dx = x - cx
    const dz = z - cz
    if (dx * dx + dz * dz < r2) return true
  }
  return false
}
function seed(row: Row, i: number) {
  const k = Math.imul(Math.round(row[0] * 100), 73856093) ^ Math.imul(Math.round(row[1] * 100), 19349663)
  const n = Math.imul(k ^ Math.imul(i + 91, 83492791), 0x45d9f3b)
  return Math.imul(n ^ (n >>> 16), 0x45d9f3b) >>> 0
}
function accessible(row: Row) {
  return row[3] >= 8 && seed(row, -1) % 4 === 0
}

// No global RNG. Streaming order cannot change which stalls are occupied.
export function populate(
  row: Row,
  map: Terrain,
  batch: Batches,
  decor: Flat,
  block: (x: number, z: number, w: number, d: number, yaw?: number) => void,
  blocked: (x: number, z: number, r: number) => boolean,
) {
  const bank = foothillBank(row)
  if (bank) return populateFoothill(bank, map, batch, decor, block, blocked, (i) => seed(row, i))
  registerMicroPropKit(batch)
  const [u, v, yaw, n] = row,
    c = Math.cos(yaw),
    s = Math.sin(yaw)
  const pitch = map.parking!.pitch
  const storage = autoApron(map).rows.has(row)
  const density = 0.18 + (seed(row, -2) % 27) / 100
  const isAccessibleRow = !storage && accessible(row)
  const placeCorralInSlot = (x: number, z: number, key: number) => {
    // Shift slightly back from driving aisle (+Z) toward head-in bumper (-Z); open mouth faces +Z aisle
    const cx = x + s * 0.22
    const cz = z - c * 0.22
    const col = CORRAL_COLORS[key % CORRAL_COLORS.length]
    placeCartCorral(batch, cx, map.height(cx, cz), cz, -yaw, col)
    decor.shadows.push([cx - 0.18, cz + 0.08, 2.05, yaw, 0.96])
    block(cx, cz, 1.92, 3.92, -yaw)
  }
  for (let i = 0; i < n; i++) {
    if (isAccessibleRow && i < 2) continue
    // Keep the inside stall clear through the turn from the Morrill
    // driveway (500262061) into the Target front aisle (500262054).
    if (u === 700.42 && v === 2377.56 && i === 17) continue
    const key = seed(row, i)
    const x = u + i * pitch * c,
      z = v + i * pitch * s
    if (map.parking!.stationAt(x, z) || blocked(x, z, 2.65)) continue
    if (storage) {
      const batchKey = seed(row, Math.floor(i / 6) + 407)
      const paint = storagePaint(x, z, batchKey, key)
      if (!paint || map.rail?.occupied(x, z, 3) || map.closest(x, z).margin < 2.63) continue
      const angle = yaw + (batchKey % 2 ? Math.PI : 0)
      const model = parkedCar(batch, map, decor, x, z, angle, batchKey, paint)
      block(x, z, 2 * model.halfWidth, 2 * model.end, -angle)
      continue
    }
    const indoor = roofDistance(x, z) < 3
    if (!indoor && i === Math.floor(n / 2) && n > 7 && key % 3 === 0) {
      parkingLamp(batch, map, decor, x, z, yaw)
      block(x, z, 0.78, 0.78, -yaw)
    } else if (
      !indoor &&
      n > 9 &&
      i === 3 &&
      key % 8 === 0 &&
      !map.rail?.occupied(x, z, 2.6) &&
      !nearEntranceCrossing(x, z, 11)
    ) {
      placeCorralInSlot(x, z, key)
    } else if (key / 4294967296 < density) {
      const angle = yaw + (key % 5 === 0 ? Math.PI : 0) + ((key % 31) - 15) * 0.0018
      parkedCar(batch, map, decor, x, z, angle, key)
      block(x, z, 1.88, 4.6, -angle)
      if (!indoor) placeParkingWheelStop(batch, map, x, z, yaw)
    } else if (!indoor && n >= 8 && i === n - 1 && key % 4 === 0) {
      // A low curb and planting bed terminate occasional rows.
      const add = batch.frame(x, map.height(x, z), z, -yaw)
      add('box', 0, -0.1, 0, 2.36, 0.48, 4.76, '#aca095')
      add('box', 0, 0.105, 0, 2.01, 0.15, 4.4, '#595449')
      for (const d of [-1.34, 1.34])
        batch.shape('shrub0', x + s * d, map.height(x, z) + 0.1, z - c * d, 1.3, 0.63, 1.5, '#d2c9b3')
      const palm = key % 12 === 0
      const h = Math.hypot(x + 1480, z - 264) < 17 ? 3.4 : palm ? 13 : 6
      batch.shape(palm ? 'palm1' : 'oak1', x, map.height(x, z), z, h, h, h, '#e5dbce', key % 6)
      decor.shadows.push([x - 0.65, z, 2.65])
      block(x, z, 2.22, 4.53, -yaw)
    } else if (
      !indoor &&
      n >= 12 &&
      i === n - 3 &&
      i !== 3 &&
      i !== Math.floor(n / 2) &&
      key % 9 === 0 &&
      !map.rail?.occupied(x, z, 2.8) &&
      !nearEntranceCrossing(x, z, 14)
    ) {
      // Dedicated secondary shopping-cart corral in an unused stall on long commercial rows
      placeCorralInSlot(x, z, key)
    } else if (
      !indoor &&
      n >= 6 &&
      (i === n - 1 || (i === 0 && !isAccessibleRow)) &&
      key % 4 === 1 &&
      !map.rail?.occupied(x, z, 3.5) &&
      !nearEntranceCrossing(x, z, 18) &&
      !map.parking!.contains(x + s * 3.9, z - c * 3.9) &&
      !map.parking!.contains(x + (i === n - 1 ? 1 : -1) * c * 3.2, z + (i === n - 1 ? 1 : -1) * s * 3.2)
    ) {
      // Screened CMU masonry & wood-gate dumpster enclosure tucked at quiet rear/perimeter lot corners
      const dx = x + s * 0.45
      const dz = z - c * 0.45
      const backHit = map.closest(x + s * 3.9, z - c * 3.9, 0)
      const stallHit = map.closest(x, z, 0)
      const gradeDelta = Math.abs(
        map.height(x + s * 1.6, z - c * 1.6) - map.height(x - s * 1.6, z + c * 1.6),
      )
      const aisleClear = map
        .near(dx, dz)
        .every((seg) => seg.road.deck || !seg.road.parking || segDist(seg, dx, dz) - seg.road.width * 0.5 >= 2.25)
      if (
        aisleClear &&
        (backHit.seg.road.parking || backHit.margin > 7.5) &&
        (stallHit.seg.road.parking || stallHit.margin > 5.5) &&
        gradeDelta < 0.28
      ) {
        const dy = map.height(dx, dz)
        const masonry = DUMPSTER_MASONRY[(key >>> 4) % DUMPSTER_MASONRY.length]
        placeDumpsterEnclosure(batch, dx, dy, dz, -yaw, masonry)
        // Twin protective yellow safety bollards flanking the recessed front gate posts (well clear of aisle)
        for (const side of [-1, 1] as const) {
          const bx = dx + c * (side * 1.06) - s * 1.88
          const bz = dz + s * (side * 1.06) + c * 1.88
          placeBollard(batch, bx, map.height(bx, bz), bz, '#d2a235', 0.92, 0.18)
        }
        decor.shadows.push([dx - 0.22, dz + 0.1, 2.15, yaw, 1.24])
        block(dx, dz, 2.36, 3.68, -yaw)
      } else {
        placeParkingWheelStop(batch, map, x, z, yaw)
      }
    } else if (!indoor) {
      placeParkingWheelStop(batch, map, x, z, yaw)
    }
  }
}

function accessBay(ctx: CanvasRenderingContext2D, pitch: number) {
  ctx.save()
  ctx.fillStyle = '#315a9e'
  ctx.fillRect(-pitch / 2, -2.6, pitch, 5.2)
  ctx.fillStyle = '#6790ce'
  for (let i = 0; i < 6; i++) {
    ctx.save()
    ctx.translate(pitch, -2.1 + i * 0.83)
    ctx.rotate(-0.34)
    ctx.fillRect(-1.32, -0.065, 2.64, 0.13)
    ctx.restore()
  }
  ctx.strokeStyle = ctx.fillStyle = '#e0e1d9'
  ctx.lineWidth = 0.15
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.arc(-0.15, 0.31, 0.57, -0.68, 4.21)
  ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(-0.27, -0.52)
  ctx.lineTo(-0.13, 0.12)
  ctx.lineTo(0.4, 0.12)
  ctx.lineTo(0.69, 0.62)
  ctx.lineTo(0.84, 0.54)
  ctx.moveTo(-0.18, -0.19)
  ctx.lineTo(0.36, -0.19)
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(-0.31, -0.79, 0.17, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

export function paintParking(
  ctx: CanvasRenderingContext2D,
  map: Terrain,
  profiles: Road[],
  x: number,
  z: number,
  size: number,
  res: number,
) {
  const parking = map.parking
  if (!parking) return
  const cx = x + size / 2,
    cz = z + size / 2
  const { points } = map.data
  ctx.save()
  ctx.lineJoin = ctx.lineCap = 'round'
  const aisles = new Path2D(),
    drives = new Path2D()
  const storage = autoApron(map)
  const local = profiles.filter((r) => {
    if (!r.parking || r.way === sierraAisle) return false
    const a = points[r.chain[0]],
      b = points[r.chain[1]]
    return !storage.area || !inside(storage.area, (a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5)
  })
  for (const road of local) {
    const a = points[road.chain[0]],
      b = points[road.chain[1]]
    const path = road.parking === 'aisle' ? aisles : drives
    path.moveTo(a[0], a[1])
    path.lineTo(b[0], b[1])
  }
  // Outline only the *outside* curb. Flood the lot over the inner edges.
  for (const [extra, color] of [
    [0.77, '#998c90'],
    [0, asphalt],
  ] as const) {
    ctx.lineWidth = 7.1 + extra
    ctx.strokeStyle = color
    ctx.stroke(drives)
    ctx.lineWidth = 6.4 + extra
    ctx.stroke(aisles)
  }
  for (const poly of parking.surfaces.near(cx, cz, size / 2 + 1)) {
    if (poly === sierraSurface) continue // Angled bays already painted by paintSierraLandmarks.
    ctx.beginPath()
    for (const ring of poly) {
      ctx.moveTo(...ring[0])
      for (let i = 1; i < ring.length; i++) ctx.lineTo(...ring[i])
      ctx.closePath()
    }
    if (poly === storage.area) apronFinish(ctx)
    else {
      ctx.fillStyle = asphalt
      ctx.fill('evenodd')
    }
  }
  ctx.strokeStyle = '#494a5d'
  ctx.lineWidth = 6.55
  ctx.stroke(drives)
  ctx.strokeStyle = '#4e4e60'
  ctx.lineWidth = 5.75
  ctx.stroke(aisles)
  if (res >= 384) {
    ctx.lineCap = 'butt'
    for (const row of parking.rows.near(cx, cz, size / 2 + 1)) {
      if (foothillBank(row)) continue
      const [u, v, yaw, n] = row,
        p = parking.pitch
      ctx.save()
      ctx.translate(u, v)
      ctx.rotate(yaw)
      if (storage.rows.has(row)) {
        markStorage(ctx, p, n)
        ctx.restore()
        continue
      }
      // Sealed repairs and faded oil marks in high-use stalls.
      for (let i = 0; i < n; i++) {
        const pattern = seed(row, i + 512)
        if (pattern % 5 !== 0) continue
        ctx.fillStyle = 'rgba(28,27,44,.106)'
        const center = i * p + ((pattern % 7) - 3) * 0.08,
          end = pattern % 2 ? 1.35 : -1.35
        ctx.beginPath()
        ctx.ellipse(center, end, 0.53, 0.17 + (pattern % 11) / 40, pattern % 7, 0, Math.PI * 2)
        ctx.ellipse(center - 0.17, end + 0.1, 0.21, 0.31, 0.23, 0, Math.PI * 2)
        ctx.fill()
      }
      if (accessible(row)) accessBay(ctx, p)
      ctx.beginPath()
      ctx.moveTo(-p / 2, -2.53)
      ctx.lineTo((n - 0.5) * p, -2.53)
      for (let i = 0; i <= n; i++) {
        ctx.moveTo((i - 0.5) * p, -2.53)
        ctx.lineTo((i - 0.5) * p, 2.57)
      }
      ctx.strokeStyle = seed(row, -3) % 5 === 0 ? '#b4b1ae' : '#ccc7bb'
      ctx.lineWidth = 0.117
      ctx.stroke()
      ctx.restore()
    }
    // Arrows on one-way runs and a stop bar at the exit of long rows.
    for (const road of local) {
      const a = points[road.chain[0]],
        b = points[road.chain[1]]
      const dx = b[0] - a[0],
        dz = b[1] - a[1],
        length = Math.hypot(dx, dz)
      if (length < 18) continue
      ctx.save()
      ctx.translate(a[0], a[1])
      ctx.rotate(Math.atan2(dx, -dz))
      ctx.fillStyle = paint
      if (road.dir) {
        for (let v = length > 40 ? 9 : length / 2; v < length - 5; v += 26) {
          ctx.fillRect(-0.16, -v, 0.32, 1.58)
          ctx.beginPath()
          ctx.moveTo(0, -v - 1.46)
          ctx.lineTo(0.86, -v + 0.14)
          ctx.lineTo(-0.86, -v + 0.14)
          ctx.closePath()
          ctx.fill()
        }
      }
      if (road.parking === 'aisle' && length > 25) {
        if (road.dir) ctx.fillRect(-2.3, 5.2 - length, 4.6, 0.3)
        else {
          ctx.fillRect(0.12, 5.45 - length, 2.56, 0.3)
          ctx.fillRect(-2.68, -5.75, 2.56, 0.3)
        }
      }
      ctx.restore()
    }
    // Pedestrian crossings on the circulation lane in front of the entries.
    for (const [u, v, yaw] of PEDESTRIAN_CROSSINGS) {
      if (Math.max(Math.abs(cx - u), Math.abs(cz - v)) > size / 2 + 8) continue
      ctx.save()
      ctx.translate(u, v)
      ctx.rotate(-yaw)
      ctx.fillStyle = '#e0c68b'
      for (let i = -5; i <= 5; i++) ctx.fillRect(i * 0.85 - 0.21, -1.85, 0.42, 3.7)
      ctx.fillRect(-4.9, -2.21, 9.8, 0.14)
      ctx.fillRect(-4.9, 2.07, 9.8, 0.14)
      ctx.restore()
    }
  }
  paintFoothill(ctx, x, z, size, res, accessBay)
  // Slightly cooler, indirect light across the covered bays. Fade to daylight
  // at the open edges, then add the pools of light from the overhead tubes.
  if (roofDistance(cx, cz) < size) {
    ctx.save()
    ctx.translate(...garageCenter)
    ctx.rotate(-garageYaw)
    ctx.fillStyle = 'rgba(12,14,42,.075)'
    for (let i = 0; i < 7; i++) ctx.fillRect(-50 + i, -47 + i, 100 - 2 * i, 94 - 2 * i)
    ctx.restore()
  }
  ctx.restore()
}
