import type * as T from 'three'
import type { RoadLights } from './roadLighting.ts'
import type { Terrain } from './map.ts'
import type { Batches } from './batch.ts'
import type { Block } from './storefronts.ts'
import { bankCrowns, crowns, towers } from './milmontBanks.ts'
import { milmont, point, ramp, rim } from './milmontPlan.ts'
import { finish, Surface, type Vertex } from './milmontSurface.ts'

const { x, z, angle, edge, span } = milmont
const stone = 0xc4baaa,
  shadow = 0x6b6464,
  lip = 0xd9cebc
const steel = '#8b8d91',
  pipe = '#47464d'

// The point cloud resolves a low wall with taller end blocks. The single
// round top rail and the sloping wing profile are visible in photo 2-10.
// Cross sections follow the game's road crown, including the narrower walks.
export function crossing(map: Terrain, grit: T.Texture, lights: RoadLights) {
  const cast = new Surface()
  const grade = (u: number, v: number) => map.height(...point(u, v))
  for (const side of [-1, 1]) {
    let wall: number | undefined, walk: number | undefined
    for (let i = -22; i <= 22; i++) {
      const u = i,
        y = grade(u, side * 5.93)
      const lift = 0.16 * (1 - ramp(Math.abs(i), 18, 22))
      const line: Vertex[] = [
        [u, y - 0.74, side * 6.41, shadow],
        [u, y + lift - 0.034, side * 6.41, stone],
        [u, y + lift, side * 6.45, lip],
        [u, y + lift, side * 6.65, lip],
        [u, y + lift - 0.012, side * 6.67, 0x8d8177],
        [u, y + lift, side * 6.69, stone],
        [u, y + lift + 0.016, side * 7.87, 0xbeb2a7],
        [u, y + lift + 0.014, side * 8.24, 0x8f8582],
        [u, y + lift, side * 8.46, 0xa29789],
        [u, y - 1.04, side * 8.46, shadow],
      ]
      walk = cast.row(line, walk)
    }
    for (const u of [-18.9, -16.4, -14.76, -14.69, -12, -9, -6, -3, 0, 3, 6, 9, 12, 14.69, 14.76, 16.4, 18.9]) {
      const y = grade(u, side * 5.93)
      const terminal = Math.abs(u) > span / 2
      const top = y + (terminal ? (Math.abs(u) > 18 ? 0.26 : 1.29) : 0.846)
      const inner = edge - (terminal ? 0.56 : 0.39)
      const row: Vertex[] = [
        [u, y + 0.08, side * (inner - 0.124), 0x776e6a],
        [u, y + 0.24, side * (inner - 0.124), 0xad9e8f],
        [u, Math.min(top - 0.045, y + 0.38), side * inner, stone],
        [u, top - 0.045, side * inner, 0xccc1ae],
        [u, top, side * (inner + 0.045), lip],
        [u, top, side * (edge - 0.032), 0xefe2ce],
        [u, top - 0.035, side * edge, stone],
        [u, y - 0.18, side * edge, 0xa59787],
        [u, y - 0.23, side * (edge - 0.058), shadow],
        [u, y - 0.34, side * (edge - 0.058), 0x968779],
        [u, y - 0.38, side * (edge - 0.2), shadow],
      ]
      wall = cast.row(row, wall)
    }
  }

  // Warm strip visible in NAIP between the two carriageways. Keep it
  // completely inside the existing 1.9 m gap. No new road or physics data.
  let median: number | undefined
  for (let u = -21; u <= 16; u++) {
    const h = grade(u, 0),
      k = u === -21 || u === 16 ? 0.73 : 1
    const top = h + 0.142
    median = cast.row(
      [
        [u, h - 0.1, -0.87 * k, shadow],
        [u, top - 0.05, -0.87 * k, 0xb5a79b],
        [u, top, -0.82 * k, lip],
        [u, top, -0.67 * k, lip],
        [u, top - 0.012, -0.66 * k, 0xa68065],
        [u, top + 0.012, 0, 0xc69b74],
        [u, top - 0.012, 0.66 * k, 0xbb9578],
        [u, top, 0.67 * k, stone],
        [u, top, 0.82 * k, lip],
        [u, top - 0.05, 0.87 * k, stone],
        [u, h - 0.1, 0.87 * k, shadow],
      ],
      median,
    )
    if (k < 1) {
      const a = cast.row([
        [u, h - 0.1, -0.87 * k, shadow],
        [u, top, -0.82 * k, stone],
      ])
      cast.row(
        [
          [u, h - 0.1, 0.87 * k, shadow],
          [u, top, 0.82 * k, stone],
        ],
        a,
      )
    }
  }
  return cast.mesh('Parapets, walks and median', finish('bridge', grit, lights))
}

// Fit all solid obstacles to visible rails or fences outside the travel
// surface. The service strips have no road, parking or routing links.
export function milmontBlocks(block: Block) {
  for (const [u, v] of crowns) block(...point(u, v), 0.36, 0.36)
  for (const [u, v] of towers)
    for (const a of [-2.68, 2.68]) for (const b of [-2.68, 2.68]) block(...point(u + a, v + b), 0.32, 0.32, angle)
  for (const dir of [-1, 1]) {
    block(...point(0, dir * (edge - 0.23)), 37.8, 0.47, angle)
    for (const side of [-1, 1]) {
      const v = gateV(side, dir)
      block(...point(side * 18.92, (v + dir * edge) / 2), 0.11, Math.abs(v) - edge, angle)
      block(...point(side * 21.56, v), 5.42, 0.145, angle)
      if (dir > 0 && side > 0) continue
      for (let d = Math.abs(v); d < 128; d += 4) {
        const a = rim(side, d * dir),
          b = rim(side, (d + 4) * dir)
        block(
          ...point((a + b) / 2, (d + 2) * dir),
          0.45,
          Math.hypot(b - a, 4),
          angle + Math.atan(((b - a) * dir) / 4),
        )
      }
    }
  }
}
const gateV = (side: number, dir: number) => (dir > 0 ? 13.3 : side > 0 ? -13.6 : -16.5)

export function milmontDetails(batch: Batches, map: Terrain, block: Block) {
  bankCrowns(batch, map)
  const add = batch.frame(x, 0, z, angle),
    gate = new Surface()
  const xyz = (u: number, y: number, v: number) => {
    const [a, b] = point(u, v)
    return [a, y, b]
  }
  // A clear span, with recessed longitudinal members under the slab.
  const datum = map.height(x, z)
  add('box', 0, datum - 0.61, 0, span, 0.55, 2 * edge - 0.42, '#746d70')
  for (let i = -4; i <= 4; i++)
    add('box', 0, datum - 1.055, 1.96 * i, span, 0.76, 0.81, i === 4 || i === -4 ? '#938879' : '#554f58')
  for (const dir of [-1, 1]) {
    add('box', dir * 14.52, datum - 1.73, 0, 0.64, 3.1, 2 * edge - 0.4, '#766e68')
    const rail = (edge - 0.21) * dir
    let previous: number[] | undefined
    for (let i = -5; i <= 5; i++) {
      const u = (i * span) / 10,
        h = map.height(...point(u, dir * 5.93))
      const top = xyz(u, h + 1.063, rail)
      if (previous) batch.beam(previous, top, 0.102, '#bebdb4')
      previous = top
      add('box', u, h + 0.859, rail, 0.22, 0.046, 0.184, '#615f65')
      add('cylinder', u, h + 0.97, rail, 0.082, 0.2, 0.082, steel)
    }
    for (const side of [-1, 1]) {
      const v = gateV(side, dir),
        y = map.height(...point(side * 21, v)) + 0.08
      const frame = (u: number, a: number, w: number, b: number) => {
        const p = gate.row([
          [u, y + 0.1, a, 0x272c33],
          [u, y + 1.76, a, 0x48464c],
        ])
        gate.row(
          [
            [w, y + 0.1, b, 0x272c33],
            [w, y + 1.76, b, 0x48464c],
          ],
          p,
        )
        for (const h of [0.1, 1.76]) batch.beam(xyz(u, y + h, a), xyz(w, y + h, b), 0.058, pipe)
      }
      const inner = side * 18.92,
        outer = side * 24.2,
        mid = side * 21.56
      frame(inner, dir * edge, inner, v)
      frame(inner, v, outer, v)
      for (const u of [inner, outer]) {
        add('cylinder', u, y + 0.73, v, 0.126, 2.35, 0.126, pipe)
        add('cylinder', u, y + 1.92, v, 0.151, 0.06, 0.151, steel)
        batch.beam(xyz(u, y + 0.14, v), xyz(mid, y + 1.74, v), 0.047, pipe)
      }
      for (const q of [0, 0.5])
        add('cylinder', inner, y + 0.68, dir * edge * (1 - q) + q * v, 0.078, 2.23, 0.078, pipe)
      for (const k of [-0.044, 0.044]) add('cylinder', mid + k, y + 0.94, v, 0.058, 1.71, 0.058, pipe)
      add('box', mid, y + 1, v, 0.24, 0.1, 0.095, steel)
    }
  }
  batch.attach(gate.mesh('Service gates', finish('gate')))
  milmontBlocks(block)
}
