import * as T from 'three'
import type { Batches } from './batch'
import type { Terrain } from './map'

// Local metres east along Landess from the Highland / Ashwood junction,
// positive across towards San José. The centreline bends at both ends.
const x0 = 1260.76, z0 = 1939.42
export const yaw = Math.atan2(67.26, 120.22)
const c = Math.cos(yaw), s = Math.sin(yaw)
export const world = (u: number, v: number): [number, number] => [x0 + c * u + s * v, z0 - s * u + c * v]
export const local = (x: number, z: number) => [(x - x0) * c - (z - z0) * s, (x - x0) * s + (z - z0) * c]
const axis = (u: number) => u < -19.1 ? -0.1 + 0.01775 * (u + 19.1)
  : u < 0 ? 0.1 * u / 19.1 : Math.min(0.59, Math.max(0, u - 137.8) * 0.0194)

// One section per uninterrupted frontage. Clear the *game's* nine
// garage mouths and the flare at parking access 500261955. Negative v is the north walk.
const runs = [
  [-1, -82, -16.8], [-1, 15, 121.8], [-1, 155.9, 163.35], [-1, 172.55, 205.5],
  [1, -82, -15.8], [1, 13, 37.45], [1, 45.35, 60.05], [1, 68.3, 74.65],
  [1, 81.62, 96.35], [1, 103.62, 120.45], [1, 128.65, 143.85],
  [1, 150.95, 159.05], [1, 167.3, 186.1], [1, 193.22, 201.4],
]
// Fitted to the city's edge-of-pavement arcs. [side, tangent station,
// direction of turn, radius]. Lowland is a T with no opposite cut.
const turns = [
  [-1, -16.8, 1, 9.35], [-1, 15, -1, 9.32], [1, -15.8, 1, 9.68],
  [1, 13, -1, 7.1], [-1, 121.8, 1, 10.4], [-1, 155.9, -1, 10.7],
]
// Cover the old square walk tips underneath the six rounded returns.
// The ordinary road, control and parking passes still paint over this.
export function landessCorners(ctx: CanvasRenderingContext2D, asphalt: string) {
  ctx.save()
  ctx.transform(c, -s, s, c, x0, z0)
  ctx.fillStyle = asphalt
  for (const [side, u, direction, r] of turns) {
    const v = axis(u) + side * 8.31
    ctx.beginPath()
    ctx.moveTo(u, v - side)
    for (let i = 0; i <= 16; ++i) {
      const t = i * Math.PI / 32
      ctx.lineTo(u + direction * (r - 0.12) * Math.sin(t), v + side * (r - (r - 0.12) * Math.cos(t)))
    }
    ctx.lineTo(u + direction * (r + 1.7), v + side * r)
    ctx.lineTo(u + direction * (r + 1.7), v - side)
    ctx.fill()
  }
  ctx.restore()
}

type Section = (along: number, across: number) => [number, number]
type Point = [number, number, number, number]

// Shared vertex colours bake shade into the lip, expansion joints,
// dry strip and sidewalk. No texture pass or global terrain edit.
export function landessWalk(batch: Batches, map: Terrain, trees: [number, number, number, number, string?][]) {
  const positions: number[] = [], colors: number[] = [], indices: number[] = []
  const y0 = map.height(x0, z0)
  const color = new T.Color()
  function quad(a: Point, b: Point, d: Point, e: Point, tint: number, light = 1) {
    const i = positions.length / 3
    color.setHex(tint).multiplyScalar(light)
    for (const [x, y, z, value] of [a, b, d, e]) {
      positions.push(x - x0, y - y0, z - z0)
      colors.push(color.r * value, color.g * value, color.b * value)
    }
    if ((b[2] - a[2]) * (d[0] - a[0]) > (b[0] - a[0]) * (d[2] - a[2]))
      indices.push(i, i + 1, i + 2, i, i + 2, i + 3)
    else indices.push(i, i + 2, i + 1, i, i + 3, i + 2)
  }
  function strip(at: Section, length: number, width: number, lead: boolean, trail: boolean) {
    const n = Math.ceil(length / 1.53)
    function profile(t: number) {
      const ramp = Math.min(1, lead ? t * 0.65 : 1, trail ? (length - t) * 0.65 : 1)
      const [u, v] = at(t, 1.1)
      let shade = 1
      for (const [a, b, , w] of trees) {
        const f = ((u - a + 0.9) ** 2 + (v - b) ** 2) / (w * w * 0.29)
        shade = Math.min(shade, 0.64 + 0.36 * f)
      }
      function p(d: number, height: number, gain = 1): Point {
        const [x, z] = world(...at(t, d))
        const rise = height < 0 ? height : 0.033 + ramp * (height - 0.033)
        return [x, map.height(x, z) + rise, z, gain * shade]
      }
      return [
        p(0, -0.1, 0.43), p(0, 0.125), p(0.043, 0.151), p(0.29, 0.15),
        p(0.32, 0.117, 0.62), p(0.39, 0.123), p(0.39 + width, 0.143),
        p(0.42 + width, 0.084, 0.82), p(2.21, 0.054), p(2.29, -0.045, 0.52),
      ]
    }
    const tones = [0xb4a594, 0xe4d6ba, 0xc8baaa, 0x635956, 0x8d837d, 0xbcb1a7, 0x83766a, 0x888254, 0x676149]
    let left = profile(0)
    for (let i = 1; i <= n; ++i) {
      const end = i * length / n
      const right = profile(end), seam = profile(end - 0.023)
      const mottling = 0.98 + Math.sin(i * 7.81) * 0.046
      for (let j = 0; j < tones.length; ++j) {
        if (j === 5 || (j === 2 && i % 3 === 0)) {
          quad(left[j], seam[j], seam[j + 1], left[j + 1], tones[j], mottling)
          quad(seam[j], right[j], right[j + 1], seam[j + 1], 0x726862)
        } else quad(left[j], right[j], right[j + 1], left[j + 1], tones[j])
      }
      left = right
    }
  }
  for (const [side, start, end] of runs) {
    const connects = (u: number) => turns.some(([k, a]) => k === side && a === u)
    strip((t, d) => [start + t, axis(start + t) + side * (8.31 + d)],
      end - start, side < 0 ? 1.34 : start < 0 ? 1.44 : 1.27, !connects(start), !connects(end))
  }
  for (const [side, u, direction, r] of turns) {
    strip((t, d) => [
      u + direction * (r - d) * Math.sin(t / r),
      axis(u) + side * (8.31 + r - (r - d) * Math.cos(t / r)),
    ], r * Math.PI / 2, side < 0 ? 1.34 : u < 0 ? 1.44 : 1.27, false, true)
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  const mesh = new T.Mesh(geo, batch.parts.get('oak0')!.mat)
  mesh.name = 'Landess at Ashwood'
  mesh.position.set(x0, y0, z0)
  batch.attach(mesh)
}
