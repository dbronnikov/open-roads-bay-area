import type { Batches } from './batch'
import type { Flat } from './ground'
import type { Terrain } from './map'
import type { sign } from './signs'

// OSM way 117914878. The five mapped ground-level aisles run along local X.
// Their centerlines are 19 m apart, so posts sit between pairs of rows.
export const garageCenter = [-1028.09, 2021.89] as const
const [x, z] = garageCenter
export const garageYaw = 0.416
const c = Math.cos(garageYaw),
  s = Math.sin(garageYaw)
const world = (u: number, v: number): [number, number] => [x + u * c + v * s, z - u * s + v * c]
const bays = [-49, -30, -10, 10, 30, 49]
const rows = [-46, -28.5, -9.5, 9.5, 28.5, 46]
export const garageColumns = rows.flatMap((v) => bays.map((u) => world(u, v)))

// The chase camera, decorations and roof use the same rotated footprint.
export function roofDistance(u: number, v: number) {
  const dx = u - x,
    dz = v - z
  return Math.max(Math.abs(dx * c - dz * s) - 50.5, Math.abs(dx * s + dz * c) - 47.5)
}

export function mallGarage(batch: Batches, map: Terrain, decor: Flat, label: typeof sign) {
  // A little extra headroom on the open first level keeps the chase camera clear.
  const y = Math.max(...garageColumns.map(([a, b]) => map.height(a, b)))
  const add = batch.frame(x, y, z, garageYaw)
  const concrete = '#b4a7a2',
    ledge = '#e6cfb4',
    steel = '#545166'
  for (const h of [6.25, 9.63]) {
    add('box', 0, h, 0, 101, 0.48, 95, concrete)
    for (const side of [-1, 1]) {
      add('box', 50.4 * side, h + 0.35, 0, 0.56, 1.51, 95, ledge)
      add('box', 0, h + 0.35, 47.4 * side, 101, 1.51, 0.56, ledge)
      add('box', 50.5 * side, h - 0.24, 0, 0.58, 0.16, 95, steel)
      add('box', 0, h - 0.24, 47.5 * side, 101, 0.16, 0.58, steel)
    }
  }
  for (const v of rows) {
    add('box', 0, 5.86, v, 100, 0.51, 0.68, concrete)
    for (const u of bays) {
      add('box', u, 4.2, v, 0.8, 10.9, 0.8, concrete)
      add('box', u, 0.03, v, 0.82, 2.64, 0.82, '#e8ad40')
      add('box', u, 1.15, v, 0.84, 0.14, 0.84, steel)
      add('box', u, 3.33, v, 0.83, 1.44, 0.83, '#276b83')
      decor.shadows.push([...world(u, v), 1.35])
    }
  }
  for (const u of bays) add('box', u, 5.86, 0, 0.66, 0.51, 94, concrete)
  for (const v of [-38, -19, 0, 19, 38]) {
    for (const u of [-39, -20, 0, 20, 39]) {
      for (const h of [5.83, 9.2]) {
        add('box', u, h, v, 3.74, 0.22, 0.41, steel)
        add('box', u, h - 0.13, v, 3.56, 0.09, 0.33, '#fff0c2', 0, true)
      }
      decor.lights.push([...world(u, v), 8])
    }
  }
  for (const side of [-1, 1]) {
    const yaw = garageYaw + (side * Math.PI) / 2
    for (const v of [-38, 0, 38]) {
      const [a, b] = world(side * 50.87, v)
      add('box', side * 50.7, 6.72, v, 0.29, 2.3, 11.5, steel)
      label(batch, a, y + 6.72, b, yaw, 11.35, 2.14, 'P   GREAT MALL', '#19516e', '#fff4ce')
    }
  }
}
