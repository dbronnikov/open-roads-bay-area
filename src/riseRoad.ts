// South edge of the lower Calaveras climb. The low retaining faces turn
// away from the road. The driver sees the caps and folded steel above
// them. No colliders, new ground samples or changes to the race gates.
import * as T from 'three'
import type { Batches } from './batch'
import { bucket, type Terrain } from './map'
import { guardRuns, railOffset, riseFrame } from './riseSite'

// The ground steps are shorter than the strips of rail. Their lengths
// describe the visible drops in 2020, not the full buried structures.
const exposed = [
  [428, 452],
  [521, 551],
  [596, 630],
]
const west = bucket(1500, -476),
  east = bucket(1560, -538)

// Lateral offset, elevation, and tint of the strip to the next crease.
// Keep the top and bottom folds visible in silhouette on the descent.
const steel = [
  [0.06, 0.354, 0x655955],
  [-0.024, 0.383, 0x797a7b],
  [-0.061, 0.439, 0xbdc1c2],
  [-0.051, 0.495, 0xeff1ee],
  [0.019, 0.539, 0x626369],
  [0.021, 0.567, 0x787779],
  [-0.05, 0.603, 0xb0b4b8],
  [-0.06, 0.667, 0xd9dad8],
  [-0.022, 0.713, 0xf4eee2],
  [0.048, 0.734, 0x95969b],
  [0.061, 0.705, 0x737477],
]
const concrete = [
  [0.04, -0.51, 0x67574f],
  [0.04, 0.098, 0xada18b],
  [0.088, 0.158, 0xe0d5bb],
  [0.64, 0.158, 0xc1b49b],
  [0.69, 0.102, 0x928473],
  [0.69, -0.27, 0x675d56],
  [0.63, -0.32, 0x9e927d],
  [0.63, -2.41, 0x665d58],
]
type Vec = [number, number, number]

export function riseRoad(batch: Batches, map: Terrain, key: number) {
  if (key !== west && key !== east) return
  const ox = key === west ? 1496 : 1572,
    oz = key === west ? -464 : -540
  const positions: number[] = [],
    colors: number[] = []
  const color = new T.Color()
  function face(a: Vec, b: Vec, c: Vec, d: Vec, tint: number, k: number) {
    positions.push(...a, ...b, ...c, ...a, ...c, ...d)
    color.setHex(tint).multiplyScalar(k)
    for (let j = 0; j < 6; j++) colors.push(color.r, color.g, color.b)
  }

  for (const [i, run] of guardRuns.entries()) {
    if (key !== (i === 2 ? east : west)) continue
    const [start, end] = run,
      [low, high] = exposed[i]
    function frame(s: number) {
      const f = riseFrame(s),
        d = railOffset(s, run)
      const x = f.x + d * f.nx,
        z = f.z + d * f.nz
      // Use the centre grade as the datum. A beam following the
      // smoothed terrain at the lip would kink at every grid cell.
      const y = map.height(f.x, f.z)
      const point = (off: number, h: number): Vec => [x + off * f.nx - ox, y + h, z + off * f.nz - oz]
      return { x, y, z, point, nx: f.nx, nz: f.nz }
    }
    function strip(profile: number[][], from: number, to: number) {
      let prev = frame(from)
      for (let s = from + 1; s <= to; s++) {
        const curr = frame(s)
        const k = 0.93 + 0.07 * Math.cos(0.22 * s) + 0.032 * Math.sin(s * 1.9)
        for (let j = 0; j < profile.length - 1; j++) {
          const [a, b, tint] = profile[j],
            [c, d] = profile[j + 1]
          face(prev.point(a, b), curr.point(a, b), curr.point(c, d), prev.point(c, d), tint, k)
        }
        prev = curr
      }
    }
    strip(steel, start, end)
    strip(concrete, low, high)
    for (const s of [low, high]) {
      const { point } = frame(s)
      face(point(0.04, -0.56), point(0.04, 0.105), point(0.69, 0.105), point(0.69, -0.56), 0x9d907e, 1)
    }

    // All repeated pieces join the existing instanced box batch.
    const panels = Math.round((end - start) / 1.91)
    for (let j = 0; j <= panels; j++) {
      const s = start + (j * (end - start)) / panels
      const { x, y, z, nx, nz } = frame(s)
      const add = batch.frame(x, y, z, Math.atan2(nx, nz))
      const terminal = j === 0 || j === panels
      const burial = Math.max(0.54, y - map.height(x + 0.263 * nx, z + 0.263 * nz) + 0.31)
      add('box', 0, (0.7 - burial) * 0.5, 0.263, 0.165, 0.7 + burial, 0.194, j % 3 ? '#786354' : '#9a7e62')
      add('box', 0, 0.54, 0.112, 0.153, 0.29, 0.15, '#605957')
      add('box', 0, 0.707, 0.262, 0.166, 0.019, 0.196, '#b29876')
      if (terminal) {
        add('box', 0, 0.549, 0.047, 0.26, 0.392, 0.22, '#a7a9aa')
        add('box', 0, 0.57, -0.07, 0.31, 0.214, 0.035, '#c7c5bb')
      } else {
        add('box', 0, 0.55, -0.005, 0.052, 0.052, 0.061, '#635f5e')
        if (j % 2 === 0) {
          add('box', -0.085, 0.55, -0.018, 0.019, 0.341, 0.094, '#969593')
          add('box', 0.068, 0.647, -0.064, 0.039, 0.039, 0.027, '#545461')
          add('box', 0.068, 0.451, -0.064, 0.039, 0.039, 0.027, '#545461')
        }
      }
      if (s > low + 0.3 && s < high - 0.3 && j % 2 === 1)
        add('box', 0, 0.161, 0.373, 0.031, 0.008, 0.56, '#726458')
    }
  }

  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geo.computeVertexNormals()
  // Shared double-sided Lambert material supports both directions.
  const wall = new T.Mesh(geo, batch.parts.get('oak0')!.mat)
  wall.name = 'Calaveras Road retaining edge'
  wall.position.set(ox, 0, oz)
  batch.attach(wall)
}
