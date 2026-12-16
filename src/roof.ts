import type { Lot } from './map.ts'

export type Vertex = [number, number, number] // x, y, z
export function decodeRoof(b: Lot, data: Uint16Array) {
  let p = (b.roof ?? b.fallback)!
  const perimeter = data[p++],
    count = data[p++],
    triangles = data[p++]
  const [x, z] = b.ring[0],
    points: Vertex[] = []
  for (let i = 0; i < count; i++) {
    const dx = (data[p++] << 16) >> 16,
      dz = (data[p++] << 16) >> 16
    points.push([x + dx * 0.02, b.base! + data[p++] * 0.01, z + dz * 0.02])
  }
  return { perimeter, points, indices: data.subarray(p, p + triangles * 3) }
}
