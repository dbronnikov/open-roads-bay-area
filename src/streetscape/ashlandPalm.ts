import * as T from 'three'
import type { Batches } from '../batch'

// A fan palm has a radial, pleated blade. Each spear opens into a fan above
// the petiole, with the outer fingers sagging lower than the central one.
function fanPalm() {
  const points: number[] = [], colors: number[] = []
  const V = T.Vector3
  function tri(a: T.Vector3, b: T.Vector3, c: T.Vector3, col: number, gain: number, tip = gain) {
    points.push(...a, ...b, ...c)
    const color = new T.Color(col)
    for (const shade of [gain, gain, tip]) colors.push(color.r * shade, color.g * shade, color.b * shade)
  }
  const radial = (angle: number, radius: number, y: number) =>
    new V(Math.cos(angle) * radius, y, Math.sin(angle) * radius)
  const center = (t: number) => new V(0.094 * t * t, t * 0.917, -0.026 * Math.sin(t * 4))
  const ring = (t: number, r: number) =>
    Array.from({ length: 8 }, (_, j) => radial(j * Math.PI / 4, r, 0).add(center(t)))
  let last = ring(0, 0.106)
  for (let i = 1; i <= 28; i++) {
    const t = i / 28
    const next = ring(t, 0.039 + 0.025 * (1 - t) ** 16 + 0.037 * t ** 16)
    for (let j = 0; j < 8; j++) {
      const k = (j + 1) % 8, high = 0.81 + 0.16 * Math.sin(j * 13 + i ** 2)
      const tone = i < 3 || i > 24 ? 0x855941 : 0xb49073
      tri(last[j], last[k], next[k], tone, high * 0.63, high)
      tri(next[k], next[j], last[j], tone, high, high * 0.63)
    }
    last = next
  }
  const hub = center(1)
  for (let i = 0; i < 34; i++) {
    const a = 2.39996 * i, t = i / 33
    const spread = 0.095 + 0.165 * Math.sin(t * 3.45)
    const tip = radial(a, spread, (t - 0.48) * 0.091).add(hub)
    const side = radial(a + Math.PI / 2, 0.018, 0)
    const spent = i < 7
    tri(hub.clone().sub(side), hub.clone().add(side), tip, spent ? 0x936344 : 0x718344, 0.45, 1)
    const edge = (j: number) => {
      const u = (j - 5) / 5, sag = u * u * 0.017 + (j % 2) * 0.006
      return radial(a + 1.07 * u, (spread + 0.026) * (1 - 0.32 * u * u),
        (t - 0.64) * 0.105 - sag).add(tip)
    }
    for (let j = 0; j < 10; j++) {
      const b = edge(j), c = edge(j + 1)
      const split = b.clone().lerp(c, 0.5).lerp(tip, 0.31)
      const color = spent ? 0xb38955 : i < 17 ? 0x457054 : 0x859855
      tri(tip, b, split, color, 0.72, 0.96)
      tri(tip, split, c, color, 0.85, 1.35)
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  g.computeVertexNormals()
  g.computeBoundingBox()
  const size = g.boundingBox!.getSize(new V())
  const gain = 1 / Math.max(size.x, size.z)
  g.scale(gain, 1 / size.y, gain)
  return g
}

export function palmPart(batch: Batches) {
  const key = 'ashland-fan'
  if (!batch.parts.has(key)) batch.parts.set(key, { geo: fanPalm(), mat: batch.parts.get('oak0')!.mat })
  return key
}
