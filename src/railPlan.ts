import { STRIDE, type Terrain } from './map.ts'
import type { RailData, RailLine, RailPoint } from './railTypes.ts'

export type Row = {
  x: number
  y: number
  z: number
  nx: number
  nz: number
  at: number
  width: number
  bridge: boolean
  cover: boolean
  level: boolean
}
type Band = { a: Row; b: Row; line: RailLine; len2: number; dx: number; dz: number }
const cell = (x: number, z: number) => Math.floor(x / 24) + STRIDE * Math.floor(z / 24)
export const platformAt = (x: number, z: number) => (x + 575.05) * 0.40546 + (z - 2853.54) * 0.91411
export const stationPoint = (u: number, t: number, y: number): RailPoint => [
  -575.05 + 0.91411 * u + 0.40546 * t,
  y,
  2853.54 - 0.40546 * u + 0.91411 * t,
]
export const offset = (r: Row, d: number, h = 0): RailPoint => [r.x + d * r.nx, r.y + h, r.z + d * r.nz]

export function section(a: Row, b: Row, t: number): Row {
  const f = (A: number, B: number) => A + (B - A) * t
  return {
    ...a,
    x: f(a.x, b.x),
    y: f(a.y, b.y),
    z: f(a.z, b.z),
    nx: f(a.nx, b.nx),
    nz: f(a.nz, b.nz),
    at: f(a.at, b.at),
    width: f(a.width, b.width),
  }
}

// Build a spatial index once. Planting, the terrain cut and the visible
// retaining walls all read the same boundaries and use rail-head elevations.
export class RailPlan {
  rows: Row[][] = []
  bands = new Map<number, Band[]>()
  private vicinity = new Set<number>()
  private map: Terrain
  data: RailData
  constructor(data: RailData, map: Terrain) {
    this.data = data
    this.map = map
    for (const [i, line] of data.lines.entries()) {
      const { kind, points } = line
      const crossings = data.crossings.filter((v) => v.line === i && v.type === 'level')
      const spans = line.spans ?? []
      let length = 0
      const rows: Row[] = points.map(([x, y, z], j) => {
        const prev = points[Math.max(0, j - 1)],
          next = points[Math.min(points.length - 1, j + 1)]
        length += Math.hypot(x - prev[0], z - prev[2])
        const d = Math.hypot(next[0] - prev[0], next[2] - prev[2]) || 1
        const nx = (next[2] - prev[2]) / d,
          nz = (prev[0] - next[0]) / d
        const span = spans.find((s) => s.start <= j && j < s.end)
        const bridge = span?.type === 'bridge' || (kind === 'vta' && y - map.height(x, z) > 2.6)
        const level = crossings.some((v) => Math.hypot(x - v.x, z - v.z) < 10)
        const t = platformAt(x, z)
        // The western wall narrows to clear the neighboring lots between
        // the freight bridge and the north approach to Montague.
        const taper = i === 0 ? 0.64 * Math.max(0, Math.min(1, (t + 312) / 16, (-169 - t) / 16)) : 0
        const width =
          kind === 'bart'
            ? 3.04 - taper + 3.17 * Math.min(1, Math.max(0, (137 - Math.abs(t)) / 29))
            : kind === 'freight'
              ? 2.18
              : 2.02
        const streetBridge = (z > -817 && z < -770) || (z > 377 && z < 426)
        return {
          x,
          y,
          z,
          nx,
          nz,
          at: length,
          width,
          bridge,
          level,
          cover: span?.type === 'tunnel' || (kind === 'bart' && streetBridge),
        }
      })
      this.rows.push(rows)
      // Cut only the BART mainline envelope. A crossover in a trench
      // belongs between the retaining walls of its two parent tracks.
      if (kind === 'bart' && line.role === 'crossover') continue
      for (let j = 1; j < rows.length; j++) {
        const a = rows[j - 1],
          b = rows[j]
        const dx = b.x - a.x,
          dz = b.z - a.z,
          len2 = dx * dx + dz * dz
        if (!len2) continue
        const band = { a, b, dx, dz, len2, line }
        const tileX = Math.floor(a.x / 192),
          tileZ = Math.floor(a.z / 192)
        for (let u = tileX - 2; u <= tileX + 2; u++)
          for (let v = tileZ - 2; v <= tileZ + 2; v++) this.vicinity.add(u + v * STRIDE)
        for (
          let u = Math.floor((Math.min(a.x, b.x) - 13) / 24);
          u <= Math.floor((Math.max(a.x, b.x) + 13) / 24);
          u++
        )
          for (
            let v = Math.floor((Math.min(a.z, b.z) - 13) / 24);
            v <= Math.floor((Math.max(a.z, b.z) + 13) / 24);
            v++
          ) {
            const k = u + STRIDE * v
            if (!this.bands.has(k)) this.bands.set(k, [])
            this.bands.get(k)!.push(band)
          }
      }
    }
  }
  nearby(x: number, z: number) {
    return this.vicinity.has(Math.floor(x / 192) + STRIDE * Math.floor(z / 192))
  }
  // Horizontal distance to a segment, with a small safety strip beyond
  // each edge. Structures below a VTA viaduct may remain.
  occupied(x: number, z: number, r: number, ground?: number, ignore?: RailLine) {
    const bands = this.bands.get(cell(x, z))
    if (!bands) return false
    return bands.some(({ a, b, line, dx, dz, len2 }) => {
      if (line === ignore) return false
      const t = Math.min(1, Math.max(0, ((x - a.x) * dx + (z - a.z) * dz) / len2))
      const y = a.y + (b.y - a.y) * t
      if (ground != null && (y - ground > 6 || ground - y > 5.35 || a.level)) return false
      const w = a.width + r
      return (a.x + t * dx - x) ** 2 + (a.z + t * dz - z) ** 2 < w * w
    })
  }
  // Signed distance interpolated across the 2 m terrain triangles. Keep
  // road surfaces spanning the cut, including the roof over the station.
  terrain(x: number, z: number, y: number, field: Float32Array, i: number) {
    const bands = this.bands.get(cell(x, z))
    let edge = 12,
      ceiling = -99,
      shade = 1,
      surface = y
    if (bands)
      for (const { a, b, line, dx, dz, len2 } of bands) {
        const t = Math.min(1, Math.max(0, ((x - a.x) * dx + (z - a.z) * dz) / len2))
        const d = Math.hypot(a.x + t * dx - x, a.z + t * dz - z)
        const h = a.y + (b.y - a.y) * t
        if (h - y > 1.6) {
          shade = Math.min(shade, 0.69 + 0.31 * Math.min(1, Math.max(0, (d - 1.4) / 2.3)))
          continue
        }
        if (a.level || b.level || (a.bridge && h - y > 0.35)) continue
        const margin = d - (a.width + (b.width - a.width) * t)
        // Yard tracks have multiple overlapping ballast shoulders. Seat the
        // ground below those shoulders, preserving all raised road surfaces.
        if (line.kind !== 'bart' || line.role !== 'main') {
          if (margin < 1.55 && y < h + 3.5 && y > h - 0.21) {
            const q = Math.min(1, 1.55 - margin)
            surface = Math.min(surface, y + (h - 0.21 - y) * q)
          }
          continue
        }
        if (margin >= edge) continue
        const along = platformAt(x, z)
        const open = (along > -109 && along < 14) || (!a.cover && !b.cover)
        edge = margin
        ceiling = h + (open ? 14 : 4.96)
      }
    field[i] = edge
    field[i + 1] = ceiling
    field[i + 2] = shade
    if (surface < y && (this.map.closest(x, z, 0).margin < 2.83 || this.map.parking?.contains(x, z))) return y
    return surface
  }
}
