import { Vector3 } from 'three'
import type { RailLine } from './railTypes.ts'
import { yardCarLength, yardTruckSpacing, type YardCar } from './yardCars.ts'

// Milpitas only. Each string uses a surveyed OSM way, the distance from
// its northern end to the first coupler and the number of cars. The fuller
// county image informed the pattern. Keep the through paths, switches,
// bridge approaches and the five short tracks at the NW end free.
// See freight-yard/evidence/counts for the separate dated observations.
export const storage: readonly [way: number, start: number, count: number][] = [
  // Long east bank. The gaps at the ends are intentional.
  [792733570, 341, 34],
  [792733907, 245, 32],
  [792733908, 292, 26],
  [8936213, 373, 29],
  [792733909, 337, 25],
  [792733910, 334, 11],
  [792733568, 294, 26],
  // Two other occupied rows visible on 19 May 2022. The result is
  // an illustrative busy shift combining placements from two surveys.
  [792733917, 206, 18],
  [792733911, 475, 13],
  // Shorter strings in the center, with open tracks between them.
  [792733912, 117, 3],
  [792733914, 65, 16],
  [792733915, 94, 9],
  [402323331, 83, 5],
  [402323331, 279, 1],
  [402323325, 784, 3],
  // Six parallel dead-end tracks on the auto apron. Stagger the northern
  // ends but leave space beyond the last car of each cut at the south.
  [402323324, 250, 11],
  [402323323, 85, 11],
  [402323322, 94, 11],
  [402323321, 130, 11],
  [402323320, 164, 11],
  [402323319, 211, 11],
  [402323319, 83, 3],
]

type Path = { length: number; at: (s: number, out: Vector3) => Vector3 }
export type Rack = YardCar & { way: number; s: number }
export function milpitasYard<P extends Path>(lines: RailLine[], track: (line: RailLine) => P) {
  const paths = new Map<number, P>()
  const cars: Rack[] = []
  const engines: { way: number; path: P; s: number; reverse: boolean }[] = []
  const a = new Vector3(),
    b = new Vector3()
  for (const [way, start, count] of storage) {
    const line = lines.find((l) => l.kind === 'freight' && l.role !== 'main' && l.ways[0] === way)
    if (!line) continue
    const path = paths.get(way) ?? track(line)
    paths.set(way, path)
    if (start + count * yardCarLength > path.length - 8) continue
    if (way === 402323325) {
      for (const [i, s] of [start - 28.5, start - 9.5].entries())
        engines.push({ way, path, s, reverse: i === 0 })
    }
    for (let i = 0; i < count; i++) {
      const s = start + (i + 0.5) * yardCarLength
      // Use both truck pivots so the car follows the actual vertical
      // profile. The rail head is the Y origin of the wheel mesh.
      path.at(s - yardTruckSpacing * 0.5, a)
      path.at(s + yardTruckSpacing * 0.5, b)
      const dx = b.x - a.x,
        dz = b.z - a.z
      cars.push({
        way,
        s,
        x: (a.x + b.x) * 0.5,
        y: (a.y + b.y) * 0.5,
        z: (a.z + b.z) * 0.5,
        yaw: Math.atan2(dx, dz),
        pitch: Math.atan2(b.y - a.y, Math.hypot(dx, dz)),
        seed: Math.imul(way, 239) ^ Math.round(s * 10),
      })
    }
  }
  return { cars, engines }
}
