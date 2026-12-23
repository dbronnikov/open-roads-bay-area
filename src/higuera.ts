import { Color } from 'three'
import type { Batches } from './batch'
import type { Flat } from './ground'
import type { Lot, Terrain } from './map'
import type { Vertex } from './roof'

type Block = (x: number, z: number, w: number, d: number, yaw: number) => void

type Shell = {
  tri(a: Vertex, b: Vertex, c: Vertex, color: Color): void
  quad(a: Vertex, b: Vertex, c: Vertex, d: Vertex, color: Color, top?: Color): void
}
type Shrub = (x: number, z: number, h: number, kind: 'shrub') => void

// OSM 557157950, Wessex Place. Roof-local metres from the NW corner,
// u along the long ridge toward the parking loop, v toward the lawn.
// Keep everything in the existing streamed shell and instance batches.
export function higuera(
  batch: Batches,
  map: Terrain,
  lot: Lot,
  shell: Shell,
  decor: Flat,
  block: Block,
  plant: Shrub,
) {
  const yaw = -0.2995,
    c = Math.cos(yaw),
    s = Math.sin(yaw)
  const base = lot.base!
  const at = (u: number, v: number): [number, number] => [-1090.9 + c * u + s * v, -2620 - s * u + c * v]
  const point = (u: number, y: number, v: number): Vertex => {
    const [x, z] = at(u, v)
    return [x, base + y, z]
  }
  const ground = (u: number, v: number) => map.height(...at(u, v)) - base
  const add = batch.frame(-1090.9, base, -2620, yaw)
  const wood = '#643e2d',
    dark = '#3d2927',
    clay = '#b35234'
  const plaster = new Color('#ffedca'),
    shade = new Color('#aa8e73'),
    soffit = new Color(dark)
  const roof = [0xb35336, 0xcc7146, 0xb9643c, 0xd67d50, 0xa24c35].map((col) => new Color(col))

  // Two surveyed gables and the short recessed link. The outer roof
  // edges shelter open galleries. The stucco stops behind their posts.
  function wing(a: number, b: number, back: number, front: number, ridge: number, h: number, link = false) {
    const slope = link ? 0.308 : 0.321
    const level = (v: number) => h - slope * Math.abs(v - ridge)
    const end = link ? -0.56 : 0.54
    const l = a + end,
      r = b - end
    const north = link ? back : back + 1.9,
      south = link ? front : front - 1.92
    const vertex = (u: number, v: number, lift = 0) => point(u, level(v) + lift, v)
    for (const v of [back, front]) {
      const edge = v === back ? north : south
      const y = level(edge) - 0.11
      shell.quad(
        point(l, -0.45, edge),
        point(r, -0.45, edge),
        point(r, y, edge),
        point(l, y, edge),
        shade,
        plaster,
      )
      // Curved tile courses give the eave a scalloped edge in silhouette.
      shell.quad(
        vertex(a, v, -0.14),
        vertex(b, v, -0.14),
        vertex(b, ridge, -0.14),
        vertex(a, ridge, -0.14),
        soffit,
      )
      shell.quad(vertex(a, v, -0.14), vertex(b, v, -0.14), vertex(b, v), vertex(a, v), soffit)
      const count = Math.ceil((b - a) / 0.247),
        pitch = (b - a) / count
      for (let i = 0; i < count; i++) {
        const u = a + i * pitch,
          mid = u + pitch / 2
        const col = roof[(i * 17 + Math.floor(i / 4)) % roof.length]
        for (const x of [u, u + pitch])
          shell.quad(vertex(x, v), vertex(mid, v, 0.079), vertex(mid, ridge, 0.079), vertex(x, ridge), col)
        shell.tri(vertex(u, v), vertex(mid, v, 0.079), vertex(u + pitch, v), soffit)
      }
      for (const x of [a, b]) {
        shell.quad(vertex(x, v, -0.15), vertex(x, ridge, -0.15), vertex(x, ridge), vertex(x, v), soffit)
        if (link) continue
        // Individual overlapping verge caps read side-on on the final turn.
        const tiles = x > 36 ? Math.round(Math.abs(ridge - v) / 0.42) : 1
        for (let j = 0; j < tiles; j++) {
          const start = v + ((ridge - v) * j) / tiles,
            end = start + (ridge - v) / tiles
          batch.beam(vertex(x, start, 0.04), vertex(x, end, 0.074), 0.21, j % 3 ? clay : '#ce6b3e')
        }
      }
      if (link) continue
      const postV = v === back ? v + 0.49 : v - 0.49
      const rail = level(postV) - 0.216
      add('box', (a + b) / 2, rail, postV, b - a, 0.22, 0.22, wood)
      const spans = Math.round((r - l) / 3.25)
      for (let j = 0; j <= spans; j++) {
        const u = l + ((r - l) * j) / spans
        add('box', u, rail / 2 - 0.12, postV, 0.19, rail + 0.24, 0.2, wood)
        add('box', u, 0.17, postV, 0.27, 0.34, 0.27, '#a18b76')
        add('box', u, rail - 0.164, postV, 0.73, 0.14, 0.24, dark)
        for (const sign of [-1, 1])
          if (j + sign >= 0 && j + sign <= spans)
            batch.beam(
              point(u, rail - 0.57, postV),
              point(u + sign * 0.54, rail - 0.08, postV),
              0.114,
              wood,
              'box',
            )
      }
    }
    batch.beam(vertex(a - 0.08, ridge, 0.1), vertex(b + 0.08, ridge, 0.1), 0.26, '#cf7446')
    for (const x of [l, r]) {
      const low = Math.min(level(north), level(south)) - 0.14
      shell.quad(
        point(x, -0.42, north),
        point(x, -0.42, south),
        point(x, low, south),
        point(x, low, north),
        shade,
        plaster,
      )
      for (const v of [north, south])
        shell.quad(
          point(x, low, v),
          point(x, low, ridge),
          vertex(x, ridge, -0.13),
          vertex(x, v, -0.13),
          plaster,
          shade,
        )
      if (link) continue
      for (const v of [north + 0.25, ridge, south - 0.25]) {
        add('box', x, level(v) - 0.244, v, 1.45, 0.224, 0.215, wood)
        add('box', x, level(v) - 0.404, v, 0.82, 0.13, 0.25, dark)
      }
    }
    add('box', (l + r) / 2, -0.15, (back + front) / 2, b - a, link ? 0.465 : 0.48, front - back, '#b98c68')
    decor.shadows.push([
      ...at((a + b) / 2, (back + front) / 2),
      (front - back) / 2 + 0.63,
      -yaw,
      (b - a) / 2 + 0.46,
    ])
  }
  wing(0, 19.68, 0, 11.29, 6.62, 4.34)
  wing(19.68, 25.18, 2.12, 9.08, 5.73, 4.19, true)
  wing(25.18, 36.9, 0.49, 11.1, 5.73, 4.19)

  // Recessed plank doors face the lawn. Small, iron-barred openings
  // pick up a subdued reflection after dark, without lighting the wall.
  const dusk = !globalThis.location?.search.includes('daylight')
  function opening(u: number, v: number, side = false, door = false) {
    const put = batch.frame(...point(u, 0, v), yaw + (side ? Math.PI / 2 : 0))
    const y = door ? 1.17 : 1.61,
      h = door ? 2.18 : 1.03,
      w = door ? 1.34 : 0.88
    put('box', 0, y, 0.026, w + 0.35, h + 0.24, 0.13, '#96755c')
    put('box', 0, y, 0.084, w + 0.17, h + 0.13, 0.1, dark)
    put('box', 0, y + h / 2 + 0.104, 0.11, w + 0.51, 0.16, 0.23, wood)
    if (door) {
      for (let i = 0; i < 8; i++)
        put('box', ((i - 3.5) * w) / 8, y, 0.146, w / 8 - 0.012, h, 0.045, i % 3 ? '#885138' : '#79412c')
      for (const t of [0.43, 1.91]) put('box', 0, t, 0.18, w - 0.04, 0.085, 0.042, dark)
      put('box', 0.46, 1.12, 0.21, 0.09, 0.19, 0.04, '#cda060')
    } else {
      put('box', 0, y, 0.139, w, h, 0.035, dusk ? '#a97042' : '#34455a', 0, dusk)
      put('box', 0, y - h / 2 - 0.074, 0.15, w + 0.44, 0.115, 0.35, '#d59b68')
      for (let i = -2; i <= 2; i++) put('box', i * 0.158, y, 0.203, 0.031, h + 0.06, 0.04, '#292128')
      for (const i of [-1, 1]) put('box', 0, y + i * 0.28, 0.214, w + 0.08, 0.038, 0.04, dark)
    }
  }
  for (const u of [3, 7.5, 12.25, 16.7]) opening(u, 9.37, false, u === 7.5)
  opening(28, 9.18, false, true)
  opening(33.9, 9.18)
  for (const v of [4.03, 7.71]) opening(36.36, v, true)

  // Retain the original perimeter contacts, including the link setbacks.
  lot.ring.forEach(([x, z], i) => {
    const [a, b] = lot.ring[(i + 1) % lot.ring.length]
    block((x + a) / 2, (z + b) / 2, Math.hypot(a - x, b - z), 0.13, Math.atan2(z - b, a - x))
  })
  function strip(u: number, v: number, x: number, z: number, w: number, color: string) {
    const [a, b] = at((u + x) / 2, (v + z) / 2)
    decor.paving.push({
      x: a,
      z: b,
      w: Math.hypot(u - x, v - z) + 0.23,
      d: w,
      yaw: Math.atan2(z - v, x - u) - yaw,
      color,
    })
  }
  const sand = '#b29e80'
  strip(38.85, 0.36, 38.85, 13.35, 4.24, '#8d7557')
  strip(25.22, 12.64, 38.59, 12.64, 2.38, '#8d7557')
  // Wessex footways 557157565 and 1489525422. Stop short of the
  // parking surface. The shared painter lays asphalt over the joins.
  strip(-3.5, 25.4, 24, 23.75, 2.65, sand)
  strip(23.7, 23.7, 31.35, 28.1, 2.54, sand)
  strip(31.65, 27.85, 51.92, -2.55, 1.86, '#ac9e89')
  strip(7.3, 24, 7.5, 11, 2.1, sand)
  strip(-3.4, 25.43, -3.25, -3, 2.55, sand)
  strip(-3.65, -5.58, 23.6, -5.58, 11.98, sand)
  strip(23.55, -5.6, 41.74, -5.6, 2.4, sand)
  strip(41.3, -5.6, 51.65, -2.55, 2.4, sand)

  // Slatted picnic trellis behind the adobe, measured from the 2022
  // USDA NAIP tile. Table and post spacings are illustrative.
  for (const v of [-9.3, -5.45]) {
    add('box', 8, 2.86, v, 12.35, 0.25, 0.18, dark)
    for (const u of [2.6, 8, 13.4]) {
      add('box', u, 1.33, v, 0.19, 3.01, 0.19, wood)
      block(...at(u, v), 0.2, 0.2, yaw)
    }
  }
  for (let j = 0; j < 32; j++) add('box', 2 + j * 0.384, 3.05, -7.37, 0.14, 0.18, 5.36, '#715448')
  for (const u of [4, 8, 12]) {
    add('box', u, 0.78, -7.38, 2.6, 0.12, 0.9, '#c0aa89')
    for (const i of [-1, 1]) {
      add('box', u, 0.45, -7.38 + i * 0.91, 2.54, 0.12, 0.38, '#a3907d')
      add('box', u + i * 0.78, 0.31, -7.38, 0.27, 0.85, 1.86, '#978675')
    }
    block(...at(u, -7.38), 2.6, 2.1, yaw)
  }
  // Split rails on the lawn side, with an opening for the cross path.
  for (const [a, b, n] of [
    [-1.75, 5.7, 3],
    [9.01, 26.18, 7],
  ]) {
    for (let j = 0; j <= n; j++) {
      const u = a + ((b - a) * j) / n,
        v = 19.1,
        h = ground(u, v)
      add('box', u, h + 0.47, v, 0.185, 1.21, 0.185, '#83604a')
      if (j > 0)
        for (const k of [0.37, 0.83]) {
          const l = u - (b - a) / n
          batch.beam(point(u, h + k, v), point(l, ground(l, v) + k, v), 0.113, '#a9825d', 'box')
        }
    }
    block(...at((a + b) / 2, 19.1), b - a + 0.19, 0.19, yaw)
  }

  // Broad crown just north of the driver's view of the short gable.
  // A split bole keeps the ground-level opening between porch and path.
  const treeU = 41.34,
    treeV = 0.52,
    foot = ground(treeU, treeV)
  const fork = point(treeU - 0.2, foot + 1.12, treeV + 0.2)
  batch.beam(point(treeU, foot - 0.35, treeV), fork, 0.69, '#645040')
  for (let i = 0; i < 6; i++) {
    const a = 1.047 * i + 0.34,
      x = Math.cos(a),
      z = Math.sin(a)
    const elbow = point(treeU + x * 1.37, foot + 2.08 + 0.29 * Math.sin(2 * a), treeV + z * 1.24)
    const h = foot + 3.4 + 0.69 * Math.sin(2 * a)
    const top = point(treeU + x * 2.46, h + 0.57, treeV + z * 2.5)
    batch.beam(fork, elbow, 0.31, '#755342')
    batch.beam(elbow, top, 0.195, '#826450')
    batch.shape('shrub0', top[0], base + h - 0.29, top[2], 4.21, 3.03, 3.87, '#cbc898', a)
  }
  batch.shape('shrub1', fork[0], base + foot + 4.2, fork[2], 5.85, 3.96, 5.73, '#e7dc99', 0.4)
  block(...at(treeU, treeV), 0.72, 0.72, yaw)
  decor.shadows.push([...at(treeU, treeV), 4.45])

  // Prickly pear is a characteristic plant of this park. Individual
  // pads and positions in the planting bed are an interpretation.
  const sage = [0x58855b, 0x799454, 0x42705b, 0x93a358].map((col) => new Color(col))
  function pad(u: number, y: number, v: number, tilt: number, scale: number, i: number) {
    const a = Math.sin(tilt) * scale,
      b = Math.cos(tilt) * scale
    const center = v + 0.36 * a,
      height = y + 0.36 * b
    const tip = point(u + 0.088, height, center)
    const back = point(u - 0.063, height, center)
    const ring = Array.from({ length: 9 }, (_, j) => {
      const t = (j * Math.PI * 2) / 9
      const x = 0.241 * Math.sin(t),
        z = 0.417 * Math.cos(t)
      return point(u, height + z * b - x * a, center + z * a + x * b)
    })
    for (let j = 0; j < 9; j++) {
      const p = ring[j],
        q = ring[(j + 1) % 9]
      shell.tri(tip, p, q, sage[i % 4])
      shell.tri(back, q, p, sage[(i + 2) % 4])
    }
    if (i % 3 === 1) add('cylinder', u, y + 0.78 * b, v + 0.78 * a, 0.08, 0.118, 0.08, '#d15c39')
  }
  for (let j = 0; j < 9; j++) {
    const u = 39.64 + 0.44 * Math.sin(j * 2.5),
      v = 7.76 + j * 0.61
    const h = ground(u, v) - 0.055
    const scale = 0.85 + 0.25 * Math.sin(j * 1.68)
    decor.shadows.push([...at(u, v), 0.87])
    pad(u, h, v, 0.12, scale, j)
    for (const side of [-1, 1]) {
      const angle = side * (0.61 + 0.27 * Math.cos(j * 1.33 + side))
      const size = (0.8 + 0.19 * Math.sin(j * 2.36 + side)) * scale
      pad(u, h + 0.55 * scale, v + 0.07, angle, size, j + 1)
      if ((j + side) % 3)
        pad(
          u,
          h + 0.55 * scale + 0.58 * size * Math.cos(angle),
          v + 0.07 + 0.58 * size * Math.sin(angle),
          angle * 0.54,
          0.72 * size,
          j + 2,
        )
    }
  }

  // Keep the 18 shrub draws of the old residential frontage so other
  // seeded trees and street furniture in this cell keep their variants.
  for (let i = 0; i < 10; i++)
    plant(...at(38.53 + 0.33 * Math.cos(i * 1.3), 1.1 + i * 1.11), 0.62 + 0.18 * Math.sin(i * 2), 'shrub')
  for (let i = 0; i < 8; i++)
    plant(...at(25 + i * 1.24, 13.15 + 0.41 * Math.sin(i)), 0.78 + 0.26 * Math.cos(i * 2), 'shrub')
}
