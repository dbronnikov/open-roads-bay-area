import { serraCenter } from './serraCenter'
import { parkVictoria } from './parkVictoria'
import * as T from 'three'
import type { Batches } from './batch'
import type { Lots, Terrain } from './map'
import type { Flat } from './ground'
import type { Merchant } from './commerce'
import type { Block } from './storefronts'
import { places } from './places'
import { stations } from './stations'
import { ledger, resolveSite } from './businessEvidence'
import { install } from './installationArt'

// Core models are registered before district shells and storefronts stream.
export const modeledSuites = new WeakSet<Merchant>()
const cream = '#e5dbca',
  metal = '#403e44',
  sill = '#908a80',
  white = '#f1e9dc',
  glass = '#333a47',
  pi = Math.PI

type Pt = [number, number, number]
function frame(batch: Batches, block: Block, x: number, z: number, a: number, y: number) {
  const s = Math.sin(a),
    c = Math.cos(a)
  const at = (u: number, v: number): [number, number] => [x + c * u + s * v, z - s * u + c * v]
  const pos = ([u, h, v]: Pt) => {
    const [X, Z] = at(u, v)
    return [X, y + h, Z]
  }
  const add = batch.frame(x, y, z, a)
  const box = (
    u: number,
    h: number,
    v: number,
    w: number,
    rise: number,
    d: number,
    color: string,
    lit = false,
  ) => add('box', u, h, v, w, rise, d, color, 0, lit)
  const beam = (p: Pt, q: Pt, w: number, color: string) => batch.beam(pos(p), pos(q), w, color)
  const solid = (u: number, v: number, w: number, d: number) => block(...at(u, v), w, d, a)
  const turn = (u: number, v: number, da: number) => frame(batch, block, ...at(u, v), a + da, y)
  function bay(u: number, w: number, bottom: number, top: number, door = false, v = 0.12) {
    const [X, Z] = at(u, v)
    const h = (top + bottom) / 2,
      r = top - bottom
    box(u, h, v - 0.06, w + 0.09, r + 0.12, 0.101, metal)
    batch.shape(door ? 'display3' : 'display8', X, y + h, Z, w, r, 1, door ? '#e2dcd4' : '#8b9bb1', a)
    for (const k of [-1, 1]) {
      box(u + w * 0.5 * k, h, v + 0.02, 0.076, r + 0.09, 0.094, sill)
      box(u, h + r * 0.5 * k, v + 0.014, w, 0.074, 0.09, sill)
      if (door) box(u + 0.108 * k, 1.16, v + 0.077, 0.045, 0.58, 0.095, cream)
    }
    box(u, h, v + 0.02, 0.046, r, 0.071, metal)
    box(u, top - 0.39, v + 0.02, w, 0.04, 0.08, metal)
  }
  return { x, z, a, y, at, pos, add, box, solid, turn, bay, beam, batch }
}
type Frame = ReturnType<typeof frame>

// A sloping annulus leaves the flat equipment well exposed. Each course
// has a small shadow lip. The pitch is fitted to the surveyed roof heights.
function tiledRim(
  f: Frame,
  w: number,
  d: number,
  h: number,
  rise: number,
  run: number,
  palette: string[],
  n: number,
) {
  const verts: number[] = [],
    cols: number[] = []
  function corners(t: number, dy: number) {
    const u = w / 2 - run * t,
      v = d / 2 - run * t
    return [
      [-u, h + rise * t + dy, -v],
      [-u, h + rise * t + dy, v],
      [u, h + rise * t + dy, v],
      [u, h + rise * t + dy, -v],
    ]
  }
  for (let i = 0; i < n; i++) {
    const lo = corners(i / n, 0.035),
      hi = corners((i + 1) / n, 0),
      lip = corners(i / n, -0.026)
    for (let j = 0; j < 4; j++) {
      const k = (j + 1) % 4
      for (const [points, col] of [
        [[lo[j], lo[k], hi[k], lo[j], hi[k], hi[j]], palette[i % palette.length]],
        [[lip[j], lip[k], lo[k], lip[j], lo[k], lo[j]], palette[0]],
      ] as const) {
        const color = new T.Color(col)
        for (const p of points) {
          verts.push(...p)
          cols.push(color.r, color.g, color.b)
        }
      }
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(verts, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(cols, 3))
  geo.computeVertexNormals()
  const mesh = new T.Mesh(geo, new T.MeshLambertMaterial({ side: T.DoubleSide, vertexColors: true }))
  mesh.position.set(f.x, f.y, f.z)
  mesh.rotation.y = f.a
  f.batch.attach(mesh)
  f.box(0, h + 0.02, 0, w - 0.04, 0.15, d - 0.04, palette[0])
  for (const k of [-1, 1]) {
    f.box((w * 0.5 - run) * k, h + rise / 2, 0, 0.14, rise, d - 2 * run, metal)
    f.box(0, h + rise / 2, (d * 0.5 - run) * k, w - 2 * run, rise, 0.14, metal)
  }
}
function plant(f: Frame, u: number, v: number, h: number) {
  f.box(u, h + 0.39, v, 2.22, 0.78, 1.52, '#9d9b95')
  f.box(u, h + 0.81, v, 2.3, 0.096, 1.58, '#bfbcb4')
  for (const k of [-1, 1]) f.add('cylinder', u + k * 0.53, h + 0.88, v, 0.84, 0.09, 0.84, metal)
  for (let i = 0; i < 5; i++) f.box(u, h + 0.2 + i * 0.095, v + 0.778, 1.92, 0.04, 0.052, metal)
}
function ihop(f: Frame) {
  const { box, bay, turn } = f,
    tiles = ['#434c5a', '#637185', '#596a80', '#67758a']
  box(0, 1.42, -13.04, 15.87, 4.37, 26.08, '#b9aa94')
  box(9.62, 1.45, -21.38, 3.38, 4.4, 9.36, '#c3af96')
  box(9.62, 3.61, -21.38, 3.54, 0.2, 9.59, metal)
  tiledRim(turn(0, -13.04, 0), 17.6, 27.78, 3.59, 1.85, 3.02, tiles, 11)
  for (const v of [-8, -14.4, -18.2]) plant(f, 1.52, v, 3.79)
  for (const g of [f, turn(-7.945, -13.04, -pi / 2), turn(7.945, -8.22, pi / 2)]) {
    const west = g.a < 0,
      w = west ? 26.08 : 15.89
    g.box(0, 3.5, 0.39, w + 0.76, 0.29, 0.96, '#514e53')
    g.box(0, 3.63, 0.84, w + 0.74, 0.09, 0.15, '#a6a19a')
    g.box(0, 0.44, 0.015, w, 0.99, 0.21, '#997a67')
    g.box(0, 0.91, 0.074, w, 0.13, 0.28, cream)
    for (const k of [-1, 1]) g.box(k * (w / 2 - 0.23), 1.81, 0.06, 0.51, 3.54, 0.4, cream)
  }
  for (const u of [-6.12, -3.37, 4.16, 6.37]) bay(u, Math.abs(u) > 6 ? 1.97 : 2.34, 0.995, 3.3)
  box(0.6, 2.13, 0.069, 3.8, 2.36, 0.266, '#252f43')
  for (const k of [-1, 1]) box(0.6 + 1.9 * k, 2.13, 0.168, 0.075, 2.39, 0.15, sill)
  const west = turn(-7.945, -13.04, -pi / 2)
  for (const u of [-9.3, -6.5, -3.7, -0.9, 7.3, 10.1]) west.bay(u, 2.62, 0.99, 3.31)
  const door = west.turn(3.1, 0, 0)
  door.box(0, 1.57, 0.46, 4.64, 3.91, 1.06, '#a9927d')
  door.add('hip', 0, 3.48, 0.68, 5.58, 1.11, 3.65, tiles[1])
  door.box(0, 3.41, 0.73, 5.6, 0.18, 3.68, tiles[0])
  door.bay(0, 2.36, 0.03, 2.94, true, 1.06)
  for (const k of [-1, 1]) door.bay(1.68 * k, 0.75, 0.68, 2.96, false, 1.06)
  door.solid(0, 0.58, 4.67, 1.14)
  const east = turn(7.945, -8.22, pi / 2)
  for (let i = -2; i <= 2; i++) east.bay(i * 2.76, 2.55, 1, 3.27)
  for (const u of [-5.7, -1.88, 1.88, 5.7]) {
    box(u, 0.34, 1.19, 3.74, 0.66, 1.24, '#495434')
    for (let i = -2; i <= 2; i++)
      f.batch.shape('shrub0', ...(f.pos([u + i * 0.72, 0.14, 1.19]) as Pt), 1.29, 0.91, 1.2, '#68733d')
  }
  f.solid(0, 1.19, 15.1, 1.24)
}
function landess(f: Frame) {
  const { box, bay, beam, turn } = f,
    yellow = '#efbc32',
    rust = '#ad5634',
    stone = '#d9cbb6'
  box(0, 1.62, -13.32, 13.53, 4.95, 26.64, '#a97655')
  for (const k of [-1, 1]) {
    box(k * 6.66, 4.59, -13.32, 0.23, 1.42, 26.64, stone)
    box(k * 6.66, 5.3, -13.32, 0.3, 0.109, 26.75, metal)
    box(0, 4.59, -13.32 + k * 13.2, 13.5, 1.46, 0.24, stone)
  }
  plant(f, 2, -17.6, 4.11)
  plant(f, -1, -7.46, 4.11)
  box(0, 3.67, 0.012, 13.55, 1.55, 0.27, white)
  box(0, 5.11, -0.09, 13.59, 1.37, 0.62, '#635e57')
  box(0, 4.47, 0.204, 13.57, 0.106, 0.16, metal)
  for (let i = -3; i <= 3; i++) box(i * 2, 5.05, 0.235, 0.035, 1.14, 0.039, '#79746f')
  for (let i = -12; i <= 12; i++) {
    const u = i * 0.575,
      h = 6.09 - 0.0126 * u * u
    box(u, h - 0.21, 0.015, 0.592, 0.36, 0.54, '#625e54')
    box(u, h, 0.095, 0.604, 0.304, 0.86, yellow)
  }
  for (let i = -2; i <= 2; i++) bay(i * 2.06 - 0.36, 1.97, 0.35, 2.98, false, 0.17)
  for (const u of [-5.96, -2.45, 1.77, 5.89]) box(u, 1.42, 0.15, 0.55, 3.32, 0.55, rust)
  box(-0.36, 3.014, 0.68, 11.17, 0.16, 1.36, metal)
  box(-0.36, 3.12, 1.36, 11.28, 0.31, 0.21, yellow)
  for (let j = -2; j <= 2; j++) beam([j * 2.3, 4.15, 0.19], [j * 2.3 - 0.45, 3.2, 1.37], 0.045, sill)
  box(5.92, 3.71, 0.112, 1.64, 1.37, 0.39, white)
  const east = turn(6.765, -13.32, pi / 2)
  east.box(0, 2.82, 0.23, 4.83, 6.71, 0.72, stone)
  east.box(0, 6.16, 0.22, 5, 0.16, 0.83, metal)
  east.bay(0, 2.73, 0.065, 2.95, true, 0.66)
  east.box(0, 3.29, 1.21, 4.86, 0.28, 2.45, yellow)
  east.solid(0, 0.36, 4.8, 0.71)
  for (let i = 0; i < 4; i++) east.bay(-3.74 - 2.47 * i, 2.25, 0.37, 3.1)
  for (const u of [-11.8, -7.1, -2.57, 2.57, 8.68]) east.box(u, 1.48, 0.055, 0.47, 3.48, 0.46, rust)
  east.box(-7.73, 3.36, 0.45, 10.49, 0.22, 1.12, yellow)
  const west = turn(-6.765, -13.32, -pi / 2)
  west.box(8.7, 3.03, -0.29, 8.5, 7.04, 0.95, metal)
  west.box(8.71, 2.06, 0.16, 8.51, 4.18, 0.5, rust)
  for (const u of [-6.1, 6.8]) {
    west.bay(u, 1.8, 0.99, 2.47, false, 0.52)
    west.box(u, 0.96, 0.38, 2.17, 0.16, 0.81, sill)
    west.box(u, 2.78, 0.39, 2.42, 0.23, 1.2, yellow)
    west.solid(u, 0.29, 2.09, 0.58)
  }
}

// Keep this work on the single raised projection of APN 092-09-010.
// The NW part of the game's polygon is on a different parcel.
function morrill(f: Frame) {
  const { box, bay, solid } = f,
    red = '#ba2330',
    stone = '#cbbb9f'
  box(0, 6.14, 0.31, 19.85, 5.79, 3.18, cream)
  box(0, 9.07, 0.33, 20.03, 0.45, 3.33, '#e8d4b3')
  box(0, 9.34, 0.33, 20.17, 0.146, 3.48, white)
  // A final permit lists multiple bullseyes but does not identify which
  // one faces this crossing. Retain the earlier documented cream surround.
  box(0, 6.66, 1.934, 15.7, 4.84, 0.162, '#e0cfb4')
  for (const u of [-7.4, 7.4]) box(u, 6.58, 2.05, 0.23, 4.45, 0.2, stone)
  for (const h of [4.41, 8.91]) box(0, h, 2.05, 15, 0.19, 0.2, stone)
  for (const k of [-1, 1]) {
    const w = k === 1 ? 14.7 : 6.86,
      u = k * (9.9 + w * 0.5)
    box(u, 4, 0.38, w, 8.29, 1.53, cream)
    box(u, 8.16, 0.39, w + 0.13, 0.164, 1.68, stone)
    box(u, 0.66, 1.18, w, 1.84, 0.22, stone)
    solid(u, 0.54, w, 1.09)
    for (const j of [-1, 0, 1]) box(u + j * w * 0.311, 4.97, 1.157, 0.076, 5.98, 0.037, '#bcae96')
    const pier = 8.85 * k
    box(pier, 4.27, 1.02, 2.04, 9.03, 2.27, stone)
    for (let i = 0; i < 19; i++)
      box(pier, 0.19 + i * 0.455, 2.167, 2.06, 0.432, 0.065, i % 3 ? '#d4c2a6' : '#cdbc9f')
    box(pier, 8.82, 1.38, 2.27, 0.25, 1.81, cream)
    solid(pier, 1.09, 2.06, 2.16)
    bay(3.02 * k, 4.64, 0.06, 3.31, true, 1.14)
    bay(6.46 * k, 2.08, 0.2, 3.31, false, 1.14)
    for (const h of [1.01, 1.11]) box(4.09 * k, h, 1.243, 6.95, 0.052, 0.036, red)
    for (const j of [1.84, 4.22, 6.58]) box(j * k, 3.53, 2.26, 1.02, 0.041, 0.42, white, true)
  }
  box(0, 1.72, 0.47, 15.96, 4.07, 1.22, metal)
  solid(0, 0.55, 15.86, 1.1)
  box(0, 1.67, 1.19, 0.79, 3.52, 0.31, sill)
  box(0, 3.71, 1.35, 16.15, 0.29, 3.26, metal)
  box(0, 4.03, 2.86, 16.35, 0.49, 0.36, red)
  box(0, 3.85, 1.58, 16.24, 0.132, 2.81, red)
  box(16.48, 3.75, 1.41, 12.92, 0.38, 0.71, red)
  for (let i = -2; i <= 2; i++) box(16.48 + i * 2.42, 1.76, 1.24, 2.23, 3.23, 0.2, '#877464')
  const key = 'morrillSphere'
  f.batch.parts.set(key, { geo: new T.SphereGeometry(0.5, 18, 12), mat: new T.MeshLambertMaterial() })
  for (const u of [-5.91, 0, 5.91]) {
    // Keep clear of the existing traffic aisle, including its turning envelope.
    const v = 2.24
    f.batch.shape(key, ...(f.pos([u, 0.39, v]) as Pt), 0.89, 0.89, 0.89, red)
    solid(u, v, 0.76, 0.76)
  }
  box(0, 0.037, 2.76, 11.51, 0.043, 1.04, '#d3ad43')
}
function greatMall(f: Frame) {
  const { box, turn } = f
  // The short NW edge is shared with the fuel store.
  box(-9.14, 5.04, -6.9, 9.16, 1.35, 14.49, '#c9b592')
  box(3.24, 5.23, -7.3, 15.98, 1.86, 14.18, '#c9b592')
  box(12.73, 5.23, -8.42, 3.14, 1.98, 9.46, '#d7be99')
  box(0, 5.86, -0.19, 28.12, 0.58, 0.82, '#ab967b')
  box(0, 6.13, -0.18, 28.33, 0.11, 0.93, cream)
  const tower = turn(-4.62, -0.94, 0)
  tower.box(0, 6.47, -0.52, 4.26, 4.18, 4.26, '#d8ba92')
  tower.box(0, 8.44, -0.52, 4.66, 0.31, 4.69, metal)
  tower.add('hip', 0, 8.59, -0.52, 4.87, 1.4, 4.87, '#99372a')
  tower.box(0, 4.2, 0.41, 4.42, 1.25, 0.84, '#845546')
  tower.bay(0, 2.47, 0.08, 2.86, true, 1.15)
  for (const k of [-1, 1]) {
    tower.box(k * 1.81, 2.34, 1.06, 0.68, 5.32, 0.57, '#ba8b63')
    tower.box(k * 1.81, 4.89, 1.03, 0.86, 0.16, 0.73, cream)
  }
  plant(f, 5.19, -8.28, 5.74)
}
function westCalaveras(f: Frame) {
  const { box, turn } = f
  tiledRim(f, 35.01, 11.69, 6.197, 0.627, 1.49, ['#a97956', '#d4ae81', '#e2c498', '#c99872'], 5)
  for (const u of [-9, 0, 9]) box(u, 6.42, 0, 0.22, 0.31, 8.08, cream)
  // One white triangular return wraps this corner. No repeating badges.
  const end = turn(-17.25, -3.86, -pi / 2)
  end.box(0, 5.71, 0.128, 2.52, 1.31, 0.2, white)
  for (let i = 0; i < 9; i++) {
    const h = 1.3 - i * 0.128
    end.box(1.26 + 0.078 * i, 5.045 + h / 2, 0.121, 0.083, h, 0.16, white)
    box(-17.19 + i * 0.13, 5.045 + h / 2, -5.48, 0.144, h, 0.16, white)
  }
  box(-17.32, 5.67, -5.34, 0.25, 1.21, 0.37, white)
  for (const u of [-12, -4, 4, 12]) {
    box(u, 0.61, 0, 0.51, 1.3, 0.58, sill)
    box(u, 4.21, 0, 0.61, 1.84, 0.61, white)
  }
}
function vacuum(f: Frame) {
  const { box, beam, solid } = f,
    wood = '#dec89f'
  for (const v of [-5.44, 5.44]) {
    box(0, 4.76, v, 11.85, 0.38, 0.32, wood)
    for (const u of [-5.23, 0, 5.23]) {
      box(u, 2.32, v, 0.27, 4.87, 0.27, wood)
      for (let i = 0; i < 7; i++)
        box(u, i * 0.152 + 0.045, v, 0.81, 0.15, 0.81, i % 2 ? '#a77b58' : '#987253')
      box(u, 1.11, v, 0.89, 0.11, 0.89, '#d7b48a')
      solid(u, v, 0.84, 0.84)
      box(u, 3.41, v, 0.33, 0.14, 0.35, metal)
    }
  }
  for (let j = -14; j <= 14; j++) box(j * 0.408, 5.019, 0, 0.157, 0.243, 12.4, cream)
  for (const v of [-2.05, 1.94]) box(0, 4.75, v, 11.85, 0.22, 0.19, wood)
  for (const u of [-5.48, -2.74, 0, 2.74, 5.48]) {
    box(u, 4.58, 0.19, 0.62, 0.18, 0.33, metal)
    box(u, 4.47, 0.19, 0.53, 0.059, 0.24, white, true)
    const path: Pt[] = [
      [u, 4.67, 0.38],
      [u, 2.33, 0.38],
      [u + 0.18, 1.39, 0.36],
      [u + 0.41, 1.22, 0.34],
      [u + 0.63, 1.36, 0.34],
      [u + 0.67, 2.36, 0.39],
    ]
    for (let j = 1; j < path.length; j++) beam(path[j - 1], path[j], 0.069, '#ad3433')
    box(u + 0.67, 2.35, 0.39, 0.11, 0.53, 0.119, metal)
  }
}
function cabinet(f: Frame, w: number, d: number, top: number, face: string, foot: string) {
  const { box, solid } = f
  box(0, top * 0.5 - 0.15, 0, w, top + 0.29, d, foot)
  box(0, top * 0.55, d * 0.49, w - 0.127, top * 0.86, 0.073, face)
  box(0, 0.106, 0, w + 0.1, 0.26, d + 0.115, foot)
  solid(0, 0, w + 0.1, d + 0.115)
}
function paving(f: Frame, decor: Flat, u: number, v: number, w: number, d: number, color = '#968e83') {
  const [x, z] = f.at(u, v)
  decor.paving.push({ x, z, w, d, yaw: -f.a, color })
}
function garden(f: Frame, w: number) {
  f.box(0, 0.13, 0, w, 0.34, 0.95, '#554738')
  for (let j = 0; j < Math.ceil(w / 0.78); j++)
    f.batch.shape(
      'shrub' + (j % 2),
      ...(f.pos([j * 0.78 - w / 2 + 0.4, 0.13, 0]) as Pt),
      1.04,
      0.54 + (j % 3) * 0.092,
      1.07,
      '#697537',
    )
  f.solid(0, 0, w, 0.95)
}
function milmont(f: Frame) {
  // This roof belongs to the shared building, independent of suite order.
  tiledRim(f.turn(11, -8.85, 0), 33.29, 19.62, 5.39, 1.65, 3.58, ['#795142', '#ad7853', '#885943'], 10)
  const tower = f.turn(16.8, -2.98, 0)
  tower.box(0, 6.54, 0, 6.88, 3.23, 7.33, '#ceb38d')
  tower.box(0, 8.11, 0, 7.43, 0.23, 7.87, cream)
  tower.add('hip', 0, 8.21, 0, 7.68, 2.11, 8.06, '#956047')
  for (let k = -2; k <= 2; k++) tower.box(k * 0.92, 7.13, 3.694, 0.79, 1.42, 0.11, glass)
  f.box(10.93, 5.34, 1.02, 32.88, 0.22, 0.18, cream)
}
function market(f: Frame) {
  f.box(0, 5.29, -4.51, 24.02, 1.78, 9.14, '#ccb184')
  f.box(0, 6.29, -0.34, 24.15, 0.39, 1.24, '#938168')
  f.box(0, 6.57, -0.34, 24.39, 0.16, 1.41, white)
  for (const u of [-11.46, 0, 11.46]) f.box(u, 5.34, 0.14, 0.68, 1.69, 0.3, cream)
}
export function observedSites(batch: Batches, map: Terrain, lots: Lots, decor: Flat, block: Block) {
  parkVictoria(batch, map, lots, decor, block)
  serraCenter(batch, map, lots, decor, block, modeledSuites)
  const site = (x: number, z: number, a: number, grade = map.height(x, z)) =>
    frame(batch, block, x, z, a, grade)
  for (const r of ledger) {
    const hit = resolveSite(r, lots, stations, places)
    if (!hit) continue
    const { lot, merchant } = hit
    const grade = lot.base ?? map.height(...r.pin)
    switch (r.id) {
      case 'n1390348342':
        lot.custom = true
        modeledSuites.add(merchant!)
        const restaurant = site(-782.675, 182.53, 0.2754, grade)
        ihop(restaurant)
        paving(restaurant, decor, -9.36, -12.6, 3.25, 26.2)
        paving(restaurant, decor, -13.43, -10.02, 5.38, 2.12)
        paving(restaurant, decor, -2.92, -31.9, 25.58, 11.75, '#65636b')
        paving(restaurant, decor, -13.11, -35.7, 13.67, 6.77, '#65636b')
        paving(restaurant, decor, -1.54, -27.26, 20.2, 2.27)
        for (let j = -2; j <= 2; j++)
          paving(restaurant, decor, -1.52 + 2.85 * j, -30.94, 0.128, 4.71, '#e8dcbd')
        break
      case 'w39041317':
        lot.custom = true
        modeledSuites.add(merchant!)
        const burger = site(1132.145, 1980.21, 0.242, grade)
        landess(burger)
        paving(burger, decor, 14.56, -12.2, 15.8, 25.24, '#55545c')
        paving(burger, decor, 8.42, -12.45, 3.76, 26.09)
        paving(burger, decor, 0, 1.28, 19.21, 2.85)
        paving(burger, decor, -9.57, -12.62, 4.79, 27.79, '#56535b')
        for (const v of [-24.87, -22.13, -19.39, -16.65, -10.1, -7.36, -4.62, -1.88])
          paving(burger, decor, 12.86, v, 5.29, 0.145, '#e6e2cc')
        for (let i = 0; i < 6; i++) paving(burger, decor, 13.11 + i * 0.9, -13.41, 0.48, 2.72, '#e6e2cc')
        garden(burger.turn(0.35, 3.24, 0), 11.21)
        garden(site(1128.92, 1994.81, 0.242), 2.49)
        cabinet(site(1127.15, 1995.31, -1.17), 2, 0.95, 1.65, '#ae2421', '#973129')
        break
      case 'n8379762121':
        const shared = site(-1193.2, 2535.89, -0.522, grade)
        greatMall(shared)
        paving(shared, decor, 0, 5.38, 27.9, 10.83, '#726e70')
        paving(shared, decor, 0, 1.62, 27.99, 3.33)
        paving(shared, decor, 3.97, 2.92, 2.61, 0.76, '#d2af4c')
        break
      case 'special-39157812':
        morrill(site(705.29, 2397.69, 2.348, grade))
        break
      case 'n6681874515':
        market(site(-2238, 835.4, -0.864))
        break
      case 'gas-190': {
        westCalaveras(site(-2253.02, 855.31, -0.855))
        const pole = site(-2266.2, 839.15, 2.8484)
        cabinet(pole, 2.25, 0.88, 6.41, white, sill)
        garden(pole.turn(0, 0.92, 0), 3.73)
        garden(pole.turn(0, -0.94, 0), 3.73)
        cabinet(site(-2235.24, 869.39, 1.9081), 1.77, 0.79, 5.28, metal, sill)
        pole.box(0, 1.94, 0.49, 1.98, 2.67, 0.056, '#2e2b33')
        for (const h of [0.98, 1.66, 2.34, 3.02]) pole.box(0, h, 0.518, 1.91, 0.47, 0.045, '#1b1f28')
        vacuum(site(-2250.65, 820.1, -0.865))
        break
      }
      case 'n6221780068':
        const dixon = site(-2831.67, -2230.36, -1.188)
        cabinet(dixon, 1.49, 0.48, 1.8, white, '#204f47')
        for (const k of [-1, 1]) garden(dixon.turn(k * 2.49, 0, 0), 3.18)
        milmont(site(-2817.38, -2214.11, -1.186, grade))
        break
      default:
        continue
    }
    for (const s of r.signs) {
      const [x, z] = s.mount
      install(
        batch,
        s,
        s.grade === 'terrain' ? map.height(x, z) : s.grade === 'canopy' ? map.height(...r.pin) : grade,
      )
    }
  }
}
