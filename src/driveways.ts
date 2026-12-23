import { corridor } from './berryessaPlan.ts'
import type { Plot } from './ground'
import { STRIDE, type Terrain } from './map.ts'
import type { Car } from './drive'
import type { DrivewayExclusions } from './drivewayExclusions.ts'

// Follow the door normal, not the distance to the nearest centreline. A house
// on a bend may face a different section of curb than its nearest point.
export function apronDepth(
  map: Terrain,
  x: number,
  z: number,
  s: number,
  c: number,
  width: number,
  gap: number,
) {
  const limit = Math.min(26.5, gap + 5)
  let t = gap
  for (let i = 0; i < 8 && t <= limit; i++) {
    const hit = map.closest(x + s * t, z + c * t, 0)
    if (hit.margin > 0.02) {
      t += hit.margin
      continue
    }
    const road = hit.seg.road
    if (road.freeway || road.deck || road.bridge || road.tunnel || road.parking || road.rural) break
    // Overlap the asphalt just enough to meet the skewed edge. Asphalt
    // is painted last so this never covers a stripe or a travel lane.
    const depth = t + 0.45
    for (let d = 0; d <= depth + 1; d++) {
      const a = x + s * Math.min(d, depth),
        b = z + c * Math.min(d, depth)
      if (
        map.rail?.occupied(a, b, width / 2 + 0.1) ||
        corridor(a + (c * width) / 2, b - (s * width) / 2) ||
        corridor(a - (c * width) / 2, b + (s * width) / 2)
      )
        return
    }
    if (map.driveways.exclusions?.blocked(x, z, s, c, width, depth)) return
    return depth
  }
}

// Stream the very same rectangles painted on the ground. Keep this separate
// from public lots, GPS, lamp placement and the street graph.
type Pad = { p: Plot; c: number; s: number }
const cell = (x: number) => Math.floor(x / 16)
export class Driveways {
  private cells = new Map<number, Set<Pad>>()

  exclusions?: DrivewayExclusions

  attach(paving: Plot[]) {
    const entries: [number, Pad][] = []
    for (const p of paving) {
      if (!p.driveway) continue
      const pad = { p, c: Math.cos(p.yaw), s: Math.sin(p.yaw) }
      const r = Math.hypot(p.w, p.d) / 2 + 3
      for (let i = cell(p.x - r); i <= cell(p.x + r); i++)
        for (let j = cell(p.z - r); j <= cell(p.z + r); j++) {
          const key = i + j * STRIDE
          let bin = this.cells.get(key)
          if (!bin) this.cells.set(key, (bin = new Set()))
          bin.add(pad)
          entries.push([key, pad])
        }
    }
    return () => {
      for (const [key, pad] of entries) {
        const bin = this.cells.get(key)
        if (bin?.delete(pad) && !bin.size) this.cells.delete(key)
      }
    }
  }

  private at(x: number, z: number, extra = 0) {
    const bin = this.cells.get(cell(x) + cell(z) * STRIDE)
    if (bin)
      for (const pad of bin) {
        const { p, c, s } = pad
        const dx = x - p.x,
          dz = z - p.z
        if (Math.abs(dx * c + dz * s) <= p.w / 2 + extra && Math.abs(dz * c - dx * s) <= p.d / 2 + extra)
          return pad
      }
  }

  contains(x: number, z: number, extra = 0) {
    return !!this.at(x, z, extra)
  }

  // Only confirm parking once all four corners are on the concrete.
  parked(car: Car) {
    if (Math.abs(car.speed) >= 0.03) return false
    const pad = this.at(car.x, car.z)
    if (!pad) return false
    const { p, c, s } = pad
    const a = Math.abs(Math.cos(car.yaw - p.yaw)),
      b = Math.abs(Math.sin(car.yaw - p.yaw))
    const dx = car.x - p.x,
      dz = car.z - p.z
    const { width, length } = car.spec
    return (
      2 * Math.abs(dx * c + dz * s) + a * width + b * length <= p.w &&
      2 * Math.abs(dz * c - dx * s) + a * length + b * width <= p.d - 0.3
    )
  }

  // When backing in, bring the chase camera up to the outside of the
  // closed door. The boom points along (-sin(yaw), cos(yaw)).
  chase(x: number, z: number, yaw: number, back: number) {
    const pad = this.at(x, z, 3)
    if (!pad) return back
    const { p, c, s } = pad
    const rate = -Math.cos(yaw - p.yaw)
    if (rate <= 0) return back
    const depth = (z - p.z) * c - (x - p.x) * s + p.d / 2 - 0.15
    return Math.min(back, Math.max(1.2, (depth - 0.42) / rate))
  }
}
