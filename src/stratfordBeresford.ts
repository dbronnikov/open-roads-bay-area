import type { Lot } from './map'
import type { Model, Front } from './campusGeometry'

// Former Orchard Supply shell. All frontage dimensions use the long southern
// outline as the datum. See data/stratford-beresford.json for observed vs inferred.
const chalk = '#f8f4e9',
  cream = '#f3e7d4',
  trim = '#a22537',
  roof = '#a8bfba'
const metal = '#5e6166',
  steel = '#30373b',
  stone = '#c98764'
type Space = ReturnType<Model['frame']>

// Glass in deep reveals. Keep the horizontal sill near pedestrian height.
function shopWindow(f: Space, u: number, w: number, n: number, doors = false) {
  const sill = doors ? 0.02 : 1.12
  f.box(u, (sill + 3.44) / 2, 0.035, w + 0.24, 3.58 - sill, 0.12, '#d9d5c7')
  f.pane(u, sill, 3.4, 0.11, w, '#2b383d')
  const span = w / n
  for (let i = 0; i < n; i++) {
    const x = u - w / 2 + (i + 0.5) * span
    f.pane(x, sill + 0.06, 2.78, 0.135, span - 0.1, '#205154', i % 3 === 0 ? '#749e91' : '#52817e', true)
    f.pane(x, 2.85, 3.34, 0.136, span - 0.1, '#7eaa9e', '#2d5756', true)
    if (doors) {
      f.box(x, 0.13, 0.2, span - 0.07, 0.23, 0.1, steel)
      f.box(x + (i % 2 ? -1 : 1) * (span * 0.5 - 0.15), 1.22, 0.25, 0.038, 0.72, 0.08, cream)
    }
  }
  f.box(u, 3.55, 0.26, w + 0.31, 0.14, 0.64, chalk)
  if (!doors) f.box(u, sill - 0.02, 0.2, w + 0.33, 0.1, 0.39, chalk)
}

function entrance(m: Model, f: Front, y: number, yaw: number) {
  // Sloped standing-seam apron on either side of a projecting gable.
  const beam = (u: number, h: number, v: number, x: number, y: number, z: number, s: number, col = chalk) =>
    m.batch.beam(f.pt(u, h, v), f.pt(x, y, z), s, col, 'box')
  f.box(0, 2.18, 0.02, 36.2, 5.6, 0.38, cream)
  // Recess the shaded end wall so the truss stays distinct from the parapet.
  for (const p of [f.pt(-9.22, 4.9, 0.29), f.pt(9.22, 4.9, 0.29), f.pt(0, 9.2, 0.29)])
    m.shell.vertex(p, '#3f5958')
  for (let j = -8; j <= 8; j++)
    f.box(j, 6.88 - 0.225 * Math.abs(j), 0.34, 0.046, 4 - 0.45 * Math.abs(j), 0.085, metal)
  for (const side of [-1, 1]) {
    const l = side * 18.2,
      r = side * 7.95
    m.shell.quad(
      f.pt(l, 4.94, 1.53),
      f.pt(r, 4.94, 1.53),
      f.pt(r, 7.3, -4.4),
      f.pt(l, 7.3, -4.4),
      roof,
      '#f3f2e9',
    )
    f.box((l + r) / 2, 4.85, 1.5, 10.5, 0.23, 0.29, chalk)
    f.box((l + r) / 2, 4.98, 1.61, 10.5, 0.1, 0.12, trim)
    for (let j = 0; j <= 17; j++) {
      const u = l + ((r - l) * j) / 17
      beam(u, 4.95, 1.56, u, 7.33, -4.4, 0.045, '#7f9898')
    }
    for (const p of [f.pt(l, 4.91, 1.53), f.pt(l, 7.3, -4.4), f.pt(l, 4.91, -4.4)]) m.shell.vertex(p, chalk)
    beam(l, 4.94, 1.55, l, 7.31, -4.39, 0.11, trim)
    for (let j = 0; j < 13; j++) f.pane(side * 13, 1.01 + j * 0.18, 1.032 + j * 0.18, 0.224, 10.1, '#ae9f93')
    const win = m.frame(...f.at(13 * side, 0.205), yaw, y)
    shopWindow(win, 0, 7.1, 4)
    f.bed(side * 13.45, 2.06, 7.6, 1.35, 1.14)
    const post = side * 7.95
    f.box(post, 1.41, 4.74, 1.08, 4.24, 1.23, stone)
    f.box(post, 0.17, 4.74, 1.23, 0.51, 1.33, '#a26750')
    f.box(post, 3.56, 4.74, 1.2, 0.2, 1.3, '#edc5a5')
    for (const k of [-1, 1]) beam(post, 3.62, 4.74, post + k * 1.22, 4.9, 4.74, 0.27)
    f.solid(post, 4.74, 1.23, 1.34)
    const eave = 9.4 * side
    m.shell.quad(
      f.pt(eave, 4.93, 5.48),
      f.pt(eave, 4.93, -4.25),
      f.pt(0, 9.28, -4.25),
      f.pt(0, 9.28, 5.48),
      roof,
      '#f4f3ef',
    )
    for (let j = 0; j <= 15; j++)
      beam(eave, 4.98, 5.43 - 0.625 * j, 0, 9.33, 5.43 - 0.625 * j, 0.057, '#7c8b8e')
    beam(eave, 4.92, 5.45, 0, 9.25, 5.45, 0.4)
    beam(eave, 5.08, 5.69, 0, 9.42, 5.69, 0.13, trim)
    beam(eave, 4.82, 1.42, 0, 9.15, 1.42, 0.27)
    beam(0, 5.06, 5.14, side * 3.36, 7.52, 5.14, 0.25)
    beam(side * 3.76, 5.01, 5.13, side * 3.76, 7.46, 5.13, 0.23)
    beam(post, 4.82, 5.13, side * 5.74, 6.34, 5.13, 0.21)
    f.glow(side * 5.1, 4.02, 4.56, 2.48)
  }
  f.box(0, 7.05, 5.15, 0.27, 4.14, 0.28, chalk)
  for (const s of [-1, 1]) {
    beam(0, 5.18, 5.2, s * 1.52, 8.35, 5.2, 0.18)
    beam(s * 7.95, 4.06, 4.7, s * 7.95, 4.06, 0.4, 0.19)
    f.box(7.95 * s, 3.25, 5.38, 0.62, 0.067, 0.04, '#e9bf9e')
    for (let i = 0; i < 3; i++) f.box(7.95 * s, 0.68 + i * 0.81, 5.36, 1.07, 0.024, 0.035, '#ae6a51')
  }
  f.box(0, 4.44, 5.07, 16.2, 1.22, 0.38, chalk)
  f.box(0, 4.98, 5.3, 16.5, 0.14, 0.15, '#dfd9c8')
  f.box(0, 3.88, 5.29, 16.28, 0.088, 0.14, '#9c7968')
  // Keep the public name in the map and preview until the sign position is verified.
  const entry = m.frame(...f.at(0, 0.23), yaw, y)
  shopWindow(entry, 0, 4.9, 4, true)
  for (const s of [-1, 1]) {
    shopWindow(entry, s * 5.28, 5.26, 4)
    f.bed(s * 5.22, 3.9, 4.37, 1.6, 0.97)
  }
  f.paving(0, 4.96, 36.5, 10.15, '#c7bcae')
  f.paving(0, 5.17, 5.53, 9.9, '#dad2bd')
}

function arcade(m: Model, f: Front, side: number) {
  const mid = 31.7 * side,
    w = 26.8
  f.box(mid, 4.41, 2.68, w, 0.16, 5.5, '#bbb8aa')
  f.box(mid, 4.55, 5.43, w + 0.12, 0.28, 0.22, chalk)
  f.box(mid, 4.29, 5.29, w, 0.15, 0.31, metal)
  f.pane(mid, -0.33, 4.23, 0.057, w, '#988f87', '#666564')
  for (let j = 0; j < 5; j++) {
    const x = mid - w / 2 + 0.55 + (j * (w - 1.1)) / 4
    f.box(x, 1.83, 4.89, 0.24, 4.92, 0.24, metal)
    f.solid(x, 4.89, 0.28, 0.29)
    for (const s of [-1, 1])
      m.batch.beam(f.pt(x, 3.29, 4.89), f.pt(x + s * 1.02, 4.33, 4.89), 0.18, metal, 'box')
    if (j < 4) {
      shopWindow(f, x + 3.21, 4.45, 3)
      f.box(x + 3.2, 4.25, 3.7, 1.26, 0.09, 0.34, '#ffe0a4', true)
    }
  }
  for (let i = 0; i <= 36; i++) f.box(mid - w / 2 + (w * i) / 36, 4.42, 5.55, 0.09, 0.22, 0.38, chalk)
  f.paving(mid, 2.6, w, 6, '#aaa298')
  for (let j = -4; j <= 4; j++) f.paving(mid + j * 2.93, 8.73, 0.12, 4.71, '#c6b770')
}

// An open silhouette of the former garden department. The outline and colours
// read from the boulevard. None of the yard is a travel or camera destination.
function garden(m: Model, f: Front, y: number, yaw: number) {
  const canopy = (u: number, v: number, w: number, d: number) => {
    f.box(u, 5.66, v, w, 0.34, d, '#d0cec4')
    f.box(u, 5.81, v, w + 0.29, 0.21, d + 0.29, chalk)
    for (let j = 0; j <= Math.round(w / 1.2); j++)
      f.box(u - w / 2 + j * 1.2, 5.95, v, 0.037, 0.08, d, '#a1a7a6')
    for (let side of [-1, 1]) f.box(u, 5.41, v + side * (d / 2 - 0.17), w, 0.2, 0.29, '#777873')
  }
  // The L shape is visible on the 2022 NAIP image.
  canopy(49.73, -16.36, 8.53, 32.81)
  canopy(63.86, -27.31, 19.81, 10.89)
  for (const [u, v] of [
    [53.63, -0.41],
    [53.63, -10.54],
    [53.63, -22.1],
    [64, -22.1],
    [73.17, -22.1],
    [73.17, -31.96],
  ])
    f.box(u, 2.56, v, 0.23, 5.96, 0.23, '#f5f2e4')
  f.paving(57, -16, 25, 33.5, '#dfcfb1')
  f.paving(61, -8, 13.9, 14, '#658948')
  f.paving(60, -13, 12.2, 4, '#405451')
  // Fill the play area. The angled outline below closes the remaining edge.
  f.solid(56.97, -16.42, 23.55, 32.98)
  f.solid(70.65, -23.3, 5, 17.5)
  function fence(a: number, b: number, c: number, d: number) {
    const w = Math.hypot(c - a, d - b),
      angle = yaw + Math.atan2(b - d, c - a)
    const q = m.frame(...f.at((a + c) / 2, (b + d) / 2), angle, y)
    q.solid(0, 0, w + 0.12, 0.14)
    const count = Math.round(w / 2.9)
    for (let j = 0; j <= count; j++) {
      const x = w * (j / count - 0.5)
      q.box(x, 1.93, 0, 0.11, 4.92, 0.12, steel)
      if (j === count) break
      for (let k = 1; k < 13; k++) {
        const u = x + (k * w) / count / 13
        q.pane(u, -0.47, 4.28, 0.01, 0.044, steel)
      }
      if (j % 2 === 0) {
        const u = x + (0.52 * w) / count,
          h = 1.52 + ((7 * j + 2) % 5) * 0.54
        const color = [trim, '#ea9f41', '#d3e3db', '#829e4c', '#e3e0c2'][j % 5]
        for (let i = 0; i < 16; i++) {
          const outer = 0.45 + (j % 3) * 0.126,
            inner = j % 4 === 0 ? outer - 0.102 : 0.01
          const dot = (r: number, k: number) =>
            q.pt(u + r * Math.cos((k * Math.PI) / 8), h + r * Math.sin((k * Math.PI) / 8), 0.094)
          m.shell.quad(dot(inner, i), dot(outer, i), dot(outer, i + 1), dot(inner, i + 1), color)
        }
      }
    }
    for (const h of [0.02, 2.24, 4.23]) q.box(0, h, 0, w, 0.083, 0.08, steel)
  }
  fence(45.55, 0.15, 68, 0.15)
  fence(68, 0.15, 73.75, -21.86)
  fence(73.75, -21.86, 73.75, -32.75)
  fence(73.75, -32.75, 45.55, -32.75)
  const shade = (u: number, v: number, w: number, d: number, h: number, color: string) => {
    const top = f.pt(u, h, v)
    for (let s of [-1, 1]) {
      for (let r of [-1, 1]) f.box(u + s * w, 1.74, v + r * d, 0.117, 4.49, 0.117, '#eee8da')
      for (const point of [f.pt(u + s * w, h - 1.39, v - d), f.pt(u + s * w, h - 1.39, v + d), top])
        m.shell.vertex(point, color)
      for (const point of [f.pt(u - w, h - 1.39, v + s * d), f.pt(u + w, h - 1.39, v + s * d), top])
        m.shell.vertex(point, color)
    }
  }
  shade(61.72, -6.74, 5.56, 4.2, 5.35, '#4477b1')
  for (const [u, v, h, color] of [
    [63, -12, 2.07, '#c3372c'],
    [61, -7.4, 1.51, '#549477'],
  ] as const) {
    f.box(u, h / 2, v, 1.7, h, 1.92, '#459777')
    f.box(u, h, v, 2.4, 0.34, 2.52, '#e5a53c')
    for (const s of [-1, 1]) f.box(u + 1.04 * s, h * 0.65, v, 0.13, 2.86, 0.14, '#f0aa35')
    m.batch.shape('hip', ...f.pt(u, h + 1.03, v), 2.6, 0.78, 2.7, color, yaw)
    for (const s of [-0.41, 0, 0.41])
      for (let j = 0; j < 12; j++) {
        const at = (k: number) =>
          f.pt(u + 0.81 + k * 0.27, (h + 0.29) * (1 - Math.sin((k * Math.PI) / 24)), v + s)
        m.batch.beam(at(j), at(j + 1), 0.47, '#df6745', 'box')
      }
  }
  // Broad blue shade and turf silhouettes at the opposite end, following
  // the 2025 county image. No route links or modeled access points.
  f.solid(-59, -15, 27, 33.78)
  f.paving(-60, -15, 25, 33.8, '#a7957d')
  for (const v of [-6, -23]) f.paving(-65, v, 12.2, 14.2, '#789447')
  shade(-65, -3.64, 4.91, 3.72, 5.2, '#466c9a')
  shade(-66, -24, 4.46, 5.1, 5.1, '#5582af')
  shade(-54.45, -28, 4.33, 3.44, 5.17, '#4d77a0')
  fence(-72.33, -32, -72.33, 1.8)
  fence(-72.33, 1.8, -46, 1.8)
  fence(-47, -32, -72.33, -32)
  // Planted island and setback. Keep a clear view of the side canopy.
  const planting = m.frame(...f.at(72.09, -11), yaw + Math.PI / 2 - 0.256)
  planting.bed(0, 0, 20.3, 2.35, 1.02)
  for (const [u, v, h] of [
    [70.5, -3, 4.55],
    [73.5, -14, 4.13],
    [76, -25, 5.63],
    [62, 3, 4.03],
    [52, 3.43, 3.61],
    [75, -30, 4.21],
  ])
    m.tree(...f.at(u, v), h)
  f.bed(57, 1.26, 20, 1.56, 0.91)
  // Narrow planted verge and sidewalk between the existing retail parking
  // lane and North Milpitas Boulevard. Keep all painted asphalt driveable.
  const edge = m.frame(-1481.8, -17, -0.12)
  edge.paving(0, 0, 4.7, 53, '#768259', true)
  edge.paving(2.36, 0, 1.79, 53, '#c7b9a8')
  edge.paving(3.29, 0, 0.1, 53, '#e2d6cb')
}

export function beresford(m: Model, lot: Lot) {
  const y = lot.base!,
    p = lot.ring.slice()
  // Inset the long rear projection 0.85 m from the previously baked aisle.
  for (const index of [4, 5]) p[index] = [p[index][0] + 0.345, p[index][1] + 0.78]
  const yaw = Math.atan2(p[0][1] - p[1][1], p[1][0] - p[0][0])
  const f = m.flat(p, y, 5.98, '#faf4e7', '#f5f3ee', cream)[0]
  f.paving(3, 4.81, 132, 13.25, '#585866')
  f.paving(-58, -18, 25, 42, '#c4b9a7')
  f.box(0, 5.85, -0.15, 91.52, 0.78, 0.45, chalk)
  f.box(0, 6.26, -0.15, 91.6, 0.12, 0.52, '#c9bcb0')
  // Long rooftop curb and raised entrance parapet over the old retail bay.
  f.box(0, 6.71, -22, 77, 1.64, 11.1, '#c8bfb2')
  f.box(0, 7.59, -22, 77.2, 0.14, 11.28, '#e0ddd2')
  f.box(0, 7.18, -4.74, 23, 2.79, 7.12, chalk)
  f.box(0, 8.63, -4.74, 23.2, 0.14, 7.3, '#d2d0c7')
  for (let i = -2; i <= 2; i++) {
    f.box(i * 13, 7.91, -22, 2.14, 0.62, 2.87, '#968c87')
    f.box(i * 13, 8.25, -22, 2.28, 0.14, 2.98, '#c6c2be')
  }
  entrance(m, f, y, yaw)
  for (const s of [-1, 1]) arcade(m, f, s)
  garden(m, f, y, yaw)
  f.bed(-53, 2.9, 10.5, 2.3, 1.13)
  for (const u of [-42, -23, 0, 23, 42]) m.shade(...f.at(u, -2), 12)
}
