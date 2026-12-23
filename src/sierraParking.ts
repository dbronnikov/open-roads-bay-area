// Sierra Vista Open Space Preserve, 4200 Sierra Road.
// © OpenStreetMap contributors, ODbL 1.0. Way 309845049 v4 in its
// original direction. Coordinates are metres in the existing game frame.
import type { Surface } from './parking.ts'
import type { Point, Road } from './map.ts'

export type Pair = [number, number]
export const sierraAisle = 309845049
export const angle = Math.atan2(17.62, 70.84)
const c = Math.cos(angle), s = Math.sin(angle)
export const lot = (u: number, v: number): Pair => [7324.09 + c * u - s * v, 2947.42 + s * u + c * v]
// 37 spaces per the Open Space Authority. Row split, stripe spacing and
// occupied spaces are illustrative, based on aerial and survey views.
export const rows = [
  { first: 1.1, edge: -0.16, count: 19, pitch: 3.62, side: 1 },
  { first: -3.1, edge: -18.75, count: 18, pitch: 3.62, side: -1 },
]
export const occupied = [[0, 4, 337], [0, 13, 128], [1, 14, 289]] as const
const aisleNodes = [
  [3151837509, 7316.49, 2916.98],
  [3151837510, 7315.28, 2925.03],
  [13031258915, 7316.61, 2928.46],
  [3151837511, 7320.07, 2937.32],
  [3151837515, 7393.28, 2956.09],
  [3151837517, 7402.81, 2942.32],
] as const

// OSM lot 309845050 and the two asphalt flares visible in May 2022 NAIP.
// Clip the tops inside the south edge of Sierra Rd to leave the through
// lanes and the unpaved median intact. The gravel walk is beyond v=0.
// Polygonize once for identical physics, terrain canvas, map and radar.
function outline(): Pair[] {
  const p: Pair[] = [[-20.6, -25.4]]
  function curve(cx: number, cz: number, x: number, z: number) {
    const [a, b] = p[p.length - 1]
    for (let j = 1; j <= 10; j++) {
      const t = j / 10, k = 1 - t
      p.push([a * k * k + 2 * cx * t * k + x * t * t, b * k * k + 2 * cz * t * k + z * t * t])
    }
  }
  curve(-19.15, -22.7, -18, -19)
  curve(-16, -12, -3, -1)
  curve(-2, 0, 0, 0)
  p.push([73, 0])
  curve(77, -1, 76, -7)
  curve(75.2, -14.3, 78.6, -19.4)
  p.push([70, -22.85])
  curve(69.4, -19, 65, -19.25)
  p.push([-9, -19.2])
  curve(-9.7, -22, -8.45, -25.4)
  return p
}
export const pavement = outline()
export const sierraSurface: Surface = [pavement.map(([u, v]) => lot(u, v))]

export function connectSierraParking(
  points: Point[], ids: Map<number, number>, roads: Road[], height: (x: number, z: number) => number,
) {
  const chain = aisleNodes.map(([id, x, z], i) => {
    if (i === 0 || i === aisleNodes.length - 1) {
      const n = ids.get(id)
      if (n === undefined || points[n][0] !== x || points[n][1] !== z)
        throw Error('Changed Sierra Vista parking junction ' + id)
      return n
    }
    if (ids.has(id)) throw Error('Duplicate Sierra Vista node ' + id)
    return points.push([x, z, height(x, z), id]) - 1
  })
  for (let i = 1; i < chain.length; ++i) {
    const aisle = i === 4
    roads.push({
      way: sierraAisle, name: 'Sierra Vista parking', unnamed: true,
      parking: aisle ? 'aisle' : 'access', mouth: i === 1 ? 1 : i === chain.length - 1 ? 2 : 0,
      chain: [chain[i - 1], chain[i]], rank: 0, dir: true, lanes: 1, width: aisle ? 6.4 : 6,
    })
  }
}

// The wheels must fit between the painted diagonals, including when backed in.
// A stopped car waiting in the aisle or straddling two bays is not parked.
export function inSierraBay(car: { x: number; z: number; yaw: number; spec: { width: number; wheelbase: number } }) {
  const u = (car.x - 7324.09) * c + (car.z - 2947.42) * s
  const v = -(car.x - 7324.09) * s + (car.z - 2947.42) * c
  const du = Math.sin(car.yaw - angle), dv = -Math.cos(car.yaw - angle)
  for (const [row, {first, edge, pitch, side, count}] of rows.entries()) {
    const depth = (edge - v) * side
    if (depth < 1.5 || depth > 3.7 || Math.abs(dv) < 0.65) continue
    const along = u + depth * 3 / 5.2 - first
    const index = Math.floor(along / pitch)
    if (index < 0 || index >= count || occupied.some(([r, i]) => r === row && i === index)) continue
    const half = car.spec.width / 2, axle = car.spec.wheelbase / 2
    const reach = Math.abs(dv) * axle + Math.abs(du) * half
    const skew = side * 3 / 5.2
    const span = Math.abs(du - dv * skew) * axle + Math.abs(dv + du * skew) * half
    return reach <= Math.min(depth, 5.2 - depth) && Math.abs(along - (index + 0.5) * pitch) + span <= pitch / 2
  }
  return false
}
