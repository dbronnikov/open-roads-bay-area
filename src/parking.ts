import { connectSierraParking, sierraSurface } from './sierraParking.ts'
import { STRIDE, type Lot, type Point, type Road, type Streets } from './map.ts'
import { places } from './places.ts'
import { roofDistance } from './mallGarage.ts'
import { stations, fleetStations } from './stations.ts'

export type Surface = Lot['ring'][]
// Each apron tapers from a broad turning approach to the access lane.
export const drivewayFlare = (along: number) => 2 * Math.max(0, 1 - along / 11)
export type Row = [x: number, z: number, yaw: number, count: number]
export type ParkingPlan = {
  nodes: Record<number, [number, number]>
  // Bit 0 marks a parking aisle, bit 1 indicates one-way travel.
  edges: [from: number, to: number, way: number, flags: number][]
  surfaces: Surface[]
  pitch: number
  rows: Row[]
}

function inside(ring: Lot['ring'], x: number, z: number) {
  let odd = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = ring[i],
      [u, v] = ring[j]
    if (b > z !== v > z && x < a + ((u - a) * (z - b)) / (v - b)) odd = !odd
  }
  return odd
}

const retailLots = places.filter((p) => p.yaw != null && !p.name.startsWith('Great Mall'))
function label(x: number, z: number) {
  if (roofDistance(x, z) <= 0) return 'Great Mall Garage'
  let nearest = 85 ** 2,
    name = ''
  for (const p of retailLots) {
    const d = (x - p.x) ** 2 + (z - p.z) ** 2
    if (d < nearest) {
      nearest = d
      name = p.name
    }
  }
  if (name) return name
  if (x > -1530 && x < -780 && z > 1765 && z < 2600) return 'Great Mall parking'
  if (x > 18 && x < 164 && z > -22 && z < 127) return 'Ocean Supermarket'
  if (x > -1560 && x < -1380 && z > 102 && z < 349) return 'Marina Grocery'
  if (x > -1226 && x < -1090 && z > -15 && z < 170) return 'Safeway'
  if (x > -1240 && x < -795 && z > -15 && z < 275) return 'Milpitas Town Center'
  if (x > -218 && x < -20 && z > -102 && z < 8) return 'Victorian Square'
  if (x > -3100 && x < -2740 && z > 1270 && z < 1685) return 'Milpitas Square'
  return 'Parking lot'
}

// Index geometry by its full extent. A single surface can span several
// terrain chunks, even where none of its vertices are in the visible tile.
class AreaIndex<T> {
  bins = new Map<number, T[]>()
  add(item: T, left: number, top: number, right: number, bottom: number) {
    for (let j = Math.floor(top / 64); j <= Math.floor(bottom / 64); j++)
      for (let i = Math.floor(left / 64); i <= Math.floor(right / 64); i++) {
        const key = i + j * STRIDE
        if (!this.bins.has(key)) this.bins.set(key, [])
        this.bins.get(key)!.push(item)
      }
  }
  at(x: number, z: number) {
    return this.bins.get(Math.floor(x / 64) + STRIDE * Math.floor(z / 64))
  }
  near(x: number, z: number, r: number) {
    const result = new Set<T>()
    for (let j = Math.floor((z - r) / 64); j <= Math.floor((z + r) / 64); j++)
      for (let i = Math.floor((x - r) / 64); i <= Math.floor((x + r) / 64); i++)
        for (const v of this.bins.get(i + j * STRIDE) ?? []) result.add(v)
    return result
  }
}

export class Parking {
  private fuel = new AreaIndex<(typeof stations)[number]>()
  surfaces = new AreaIndex<Surface>()
  rows = new AreaIndex<Row>()
  roads: Road[] = []
  pitch: number
  allRows: Row[]
  constructor(plan: ParkingPlan) {
    this.pitch = plan.pitch
    this.allRows = plan.rows
    const extra: Surface[] = [
      // Open lumber pickup portico on the east side of Home Depot.
      [
        [
          [-1465.4, 2151],
          [-1446, 2147],
          [-1440, 2189],
          [-1457, 2193],
        ],
      ],
      // Curb cuts at N Park Victoria / Calaveras have no mapped service ways.
      [
        [
          [-3, -64],
          [10, -67],
          [12, -59],
          [-1, -56],
        ],
      ],
      [
        [
          [2, -44],
          [15, -48],
          [17, -40],
          [4, -36],
        ],
      ],
      [
        [
          [39, -23],
          [35, -39],
          [43, -41],
          [47, -25],
        ],
      ],
    ]
    for (const station of [...stations, ...fleetStations]) {
      const ring = station.forecourt
      const xs = ring.map((p) => p[0]),
        zs = ring.map((p) => p[1])
      this.fuel.add(station, Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs))
      extra.push([ring])
    }
    for (const poly of [...plan.surfaces, ...extra]) {
      const xs = poly[0].map((p) => p[0]),
        zs = poly[0].map((p) => p[1])
      this.surfaces.add(poly, Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs))
    }
    for (const row of plan.rows) {
      const [x, z, yaw, n] = row
      const u = x + (n - 1) * this.pitch * Math.cos(yaw),
        v = z + (n - 1) * this.pitch * Math.sin(yaw)
      this.rows.add(row, Math.min(x, u) - 3, Math.min(z, v) - 3, Math.max(x, u) + 3, Math.max(z, v) + 3)
    }
  }
  stationAt(x: number, z: number) {
    return this.fuel.at(x, z)?.find((s) => inside(s.forecourt, x, z))
  }
  contains(x: number, z: number) {
    return (
      this.surfaces
        .at(x, z)
        ?.some((poly) => inside(poly[0], x, z) && !poly.some((hole, i) => i > 0 && inside(hole, x, z))) ??
      false
    )
  }

  // Share only OSM IDs with streets. Never connect by proximity across a
  // median, building or overpass. Keep the base street audit independent.
  connect(base: Streets, plan: ParkingPlan, height: (x: number, z: number) => number) {
    const points = base.points.slice()
    const ids = new Map<number, number>()
    base.points.forEach((p, i) => {
      if (p[3]) ids.set(p[3], i)
    })
    function node(id: number) {
      if (!ids.has(id)) {
        const [x, z] = plan.nodes[id]
        ids.set(id, points.length)
        points.push([x, z, height(x, z), id])
      }
      return ids.get(id)!
    }
    for (const [a, b, way, flags] of plan.edges) {
      const i = node(a),
        j = node(b),
        p: Point = points[i],
        q: Point = points[j]
      const dir = !!(flags & 2)
      this.roads.push({
        mouth: (i < base.points.length ? 1 : 0) + (j < base.points.length ? 2 : 0),
        way,
        name: label((p[0] + q[0]) / 2, (p[1] + q[1]) / 2),
        chain: [i, j],
        parking: flags & 1 ? 'aisle' : 'access',
        rank: 0,
        unnamed: true,
        dir,
        lanes: dir ? 1 : 2,
        width: flags & 1 ? 6.4 : 7.1,
      })
    }
    if (base.corridor?.id === 'sierra-loop') {
      connectSierraParking(points, ids, this.roads, height)
      const xs = sierraSurface[0].map(p => p[0]), zs = sierraSurface[0].map(p => p[1])
      this.surfaces.add(sierraSurface, Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs))
    }
    return { ...base, points, profiles: [...base.profiles, ...this.roads] }
  }
}
