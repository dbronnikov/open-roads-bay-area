import type { Batches } from '../batch'
import type { Flat } from '../ground'
import type { Terrain } from '../map'
import { halo } from '../signs'
import { treePart, type Habit } from './crowns'

type Block = (x: number, z: number, w: number, d: number, yaw?: number) => void
export type Props = { batch: Batches; map: Terrain; decor: Flat; block: Block }
export type Tree = [number, number, number, number, Habit]
export type Lamp = [number, number, number, number, 'wood' | 'steel']
export type Support = [number, number, number]
export type Fence = [number, number, number, number, number]
const alloy = '#8c8c99',
  band = '#57586a',
  timber = '#8c634b'

export function plant({ batch, map, decor, block }: Props, [x, z, h, width, form]: Tree, compact = false) {
  const seed = Math.abs(Math.round(151 * x + 887 * z))
  const yaw = (seed % 719) * 0.00874
  const part = treePart(batch, form, seed % 2, compact)
  // The existing palm geometry has a crown diameter of 0.47 units.
  const w = form === 'queen' || form === 'date' ? width / 0.47 : width
  const tint = ['#fbf1e3', '#e2f4f6', '#ffdfa6', '#fcf6da', '#e3ecbd'][seed % 5]
  batch.shape(part, x, map.height(x, z) - 0.075, z, w, h + 0.075, w, tint, yaw)
  const trunk = Math.min(0.76, Math.max(0.19, width * (form === 'spire' ? 0.125 : 0.047)))
  block(x, z, trunk, trunk)
  decor.shadows.push([x, z, trunk * 1.22], [x - h * 0.115, z + 0.18, width * 0.41])
}

// Give each measured run a short post-and-panel rhythm. Step the frame with
// the terrain and bury individual boards slightly, even at a change of grade.
export function fence({ batch, map, decor, block }: Props, [x, z, u, v, h]: Fence) {
  const dx = u - x,
    dz = v - z,
    yaw = Math.atan2(-dz, dx)
  const length = Math.hypot(dx, dz),
    count = Math.ceil(length / 2.42)
  const pitch = length / count,
    n = Math.ceil(pitch / 0.176),
    plank = pitch / n
  const wood = ['#a27359', '#a97a61', '#b18266', '#996c55', '#a6755d', '#966950']
  const start = Math.round(x * 5 + z * 71)
  const at = (i: number) => [x + (dx * i) / count, z + (dz * i) / count] as const
  for (let i = 0; i <= count; i++) {
    const [a, b] = at(i),
      y = map.height(a, b)
    const post = batch.frame(a, y, b, yaw)
    post('box', 0, h * 0.5, 0, 0.155, h + 0.23, 0.163, '#785446')
    post('box', 0, h + 0.1, 0, 0.19, 0.055, 0.19, '#c18e6d')
    if (i === count) break
    const [cx, cz] = at(i + 0.5),
      base = map.height(cx, cz)
    const add = batch.frame(cx, base, cz, yaw)
    add('box', 0, h * 0.49, 0, pitch, h + 0.09, 0.046, '#563d3b')
    for (let j = 0; j < n; j++) {
      const d = plank * (j + 0.5) - pitch / 2
      const [px, pz] = at(i + (j + 0.5) / n)
      const ground = map.height(px, pz) - base - 0.11
      add(
        'box',
        d,
        (ground + h) / 2,
        0,
        plank - 0.01,
        h - ground,
        0.081,
        wood[(start + i * 7 + j * 13 + Math.floor(j * j * 0.43)) % wood.length],
      )
    }
    for (const height of [0.17, h - 0.19]) add('box', 0, height, 0, pitch, 0.083, 0.114, '#815844')
    add('box', 0, h - 0.005, 0, pitch, 0.066, 0.14, '#bf8e6e')
    block(cx, cz, pitch, 0.15, yaw)
    decor.shadows.push([cx, cz, pitch / 2 + 0.18, -yaw + Math.PI / 2, 0.16])
  }
}

// Bent davit, access plate and a shielded LED lens. The timber option
// attaches to an existing support and never creates a second column.
export function streetLight({ batch, map, decor, block }: Props, [x, z, h, yaw, type]: Lamp) {
  const y = map.height(x, z),
    add = batch.frame(x, y, z, yaw)
  const dirX = Math.sin(yaw),
    dirZ = Math.cos(yaw)
  const at = (d: number, k: number) => [x + d * dirX, y + k, z + d * dirZ]
  if (type === 'steel') {
    add('cylinder', 0, 0.04, 0, 0.47, 0.25, 0.47, '#a89b92')
    add('cylinder', 0, 0.19, 0, 0.31, 0.1, 0.31, band)
    add('cylinder', 0, 0.45, 0, 0.245, 0.59, 0.245, alloy)
    add('box', 0, 0.55, 0.119, 0.092, 0.204, 0.016, band)
    add('cylinder', 0, (h - 0.72) / 2 + 0.26, 0, 0.165, h - 0.61, 0.165, alloy)
    add('cylinder', 0, 0.78, 0, 0.212, 0.1, 0.212, band)
    add('cylinder', 0, h - 0.49, 0, 0.18, 0.24, 0.18, band)
    block(x, z, 0.28, 0.28)
    decor.shadows.push([x - 0.16, z, 0.63])
  } else {
    for (const k of [h - 0.92, h - 0.42]) add('cylinder', 0, k, 0, 0.32, 0.084, 0.32, band)
    batch.beam(at(0, h - 0.95), at(1.13, h - 0.05), 0.056, alloy)
  }
  let last = at(0, h - 0.55)
  for (const [d, dy] of [
    [0.4, -0.28],
    [0.82, -0.11],
    [1.37, -0.015],
    [2.48, 0.018],
  ]) {
    const next = at(d, h + dy)
    batch.beam(last, next, 0.11, alloy)
    last = next
  }
  add('box', 0, h + 0.022, 2.57, 0.398, 0.127, 0.94, band)
  add('box', 0, h + 0.105, 2.49, 0.32, 0.07, 0.62, alloy)
  add('cylinder', 0, h + 0.185, 2.35, 0.1, 0.105, 0.1, '#49556a')
  add('box', 0, h - 0.061, 2.69, 0.354, 0.06, 0.633, '#fff7d8', 0, true)
  const [lx, ly, lz] = at(2.69, h - 0.12)
  halo(batch, lx, ly, lz, 3.15, '#ffe3ab', 0.79)
  decor.lights.push([lx, lz, 9.35])
}

function crossarm(run: Support[], i: number) {
  const [x, z] = run[Math.max(0, i - 1)],
    [u, v] = run[Math.min(run.length - 1, i + 1)]
  return Math.atan2(u - x, v - z)
}
export function support({ map, batch, block, decor }: Props, run: Support[], i: number) {
  const [x, z, h] = run[i],
    y = map.height(x, z),
    yaw = crossarm(run, i)
  const add = batch.frame(x, y, z, yaw)
  add('cylinder', 0, h * 0.25, 0, 0.326, h * 0.5 + 0.32, 0.326, timber)
  add('cylinder', 0, h * 0.75 + 0.18, 0, 0.27, h * 0.5 + 0.43, 0.27, '#9a7356')
  add('cylinder', 0, 0.25, 0, 0.347, 0.86, 0.347, '#6b4e47')
  add('box', 0, h, 0, 2.32, 0.154, 0.151, '#805945')
  for (const sign of [-1, 1]) {
    batch.beam(
      [x, y + h - 0.73, z],
      [x + Math.cos(yaw) * sign * 0.8, y + h, z - Math.sin(yaw) * sign * 0.8],
      0.049,
      band,
    )
    add('cylinder', sign * 0.96, h + 0.174, 0, 0.105, 0.218, 0.105, band)
    add('cylinder', sign * 0.96, h + 0.217, 0, 0.15, 0.071, 0.15, '#a3a7a9')
  }
  add('cylinder', 0, h + 0.46, 0, 0.126, 0.17, 0.126, band)
  add('cylinder', 0, h - 1.71, 0, 0.324, 0.098, 0.324, band)
  block(x, z, 0.33, 0.33)
  decor.shadows.push([x - 0.19, z, 0.61])
}

// Only join supports in a reviewed run. Wire count and sag are artistic
// estimates. Both ends use the post's own terrain height and crossarm yaw.
export function span({ batch, map }: Props, run: Support[], i: number) {
  function end(j: number, side: number) {
    const [x, z, h] = run[j],
      yaw = crossarm(run, j)
    return [x + Math.cos(yaw) * side, map.height(x, z) + h + (side ? 0.28 : 0.54), z - Math.sin(yaw) * side]
  }
  for (const side of [-0.96, 0, 0.96]) {
    const a = end(i, side),
      b = end(i + 1, side)
    const sag = Math.hypot(b[0] - a[0], b[2] - a[2]) * 0.019
    let last = a
    for (let n = 1; n <= 10; n++) {
      const t = n / 10
      const next = a.map((v, j) => v + (b[j] - v) * t)
      next[1] -= 4 * sag * t * (1 - t)
      batch.beam(last, next, 0.034, '#312d3c')
      last = next
    }
  }
}
