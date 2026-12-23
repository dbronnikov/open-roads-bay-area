import type { Batches } from './batch'
import { model, type Model, type Front } from './campusGeometry'
import type { Flat } from './ground'
import type { Terrain, Lot } from './map'
import { bhawanRoof } from './bhawanRoof'
import { bhawanGarden } from './bhawanGarden'

// 722 S Main, Milpitas. Origin is the midpoint of the entrance porch
// on OSM 743777611. Local +u heads south, +v points out toward Main.
// Heights follow the 2020 USGS class 6 medians above the v17 base.
// Architectural trim is an interpretation of the city's 2022 study
// session (slide 16) and the center's 2025 program (page 22).
const cream = '#f9ffff',
  ash = '#ac9d92',
  granite = '#8c8587',
  sand = '#dac6a7'
const brown = '#756457',
  shadow = '#4f4144'
const base = 8.03,
  yaw = -1.37332

function mass(m: Model, f: Front, left: number, right: number, back: number, front: number, h: number) {
  // One unbroken plane per elevation, with a little reflected ground tint.
  const face = (u: number, v: number, a: number, b: number) => {
    const p = m.edge(f.at(u, v), f.at(a, b), base)
    p.pane(0, -0.75, h, 0, p.w, '#deded6', cream)
    p.box(0, h - 0.047, 0, p.w + 0.2, 0.16, 0.27, granite)
    p.box(0, h + 0.053, 0, p.w + 0.27, 0.065, 0.336, '#e7dfca')
    return p
  }
  const west = face(left, front, right, front)
  const south = face(right, front, right, back)
  const east = face(right, back, left, back)
  const north = face(left, back, left, front)
  m.shell.quad(f.pt(left, h, front), f.pt(right, h, front), f.pt(right, h, back), f.pt(left, h, back), '#c2bec2')
  return { west, north, south, east }
}

function course(f: Front, w: number, h: number) {
  f.box(0, h - 0.077, 0.05, w + 0.16, 0.069, 0.125, brown)
  f.box(0, h + 0.021, 0.076, w + 0.25, 0.148, 0.186, sand)
}

function windowBay(f: Front, u: number, y: number, evening: boolean, high = false) {
  // Two lights on either side of a thin astragal. A rising lintel,
  // projecting sill and paired returns stand proud of the continuous belt.
  const w = high ? 1.55 : 1.27
  const h = y + 1.39
  f.pane(u, y - 0.1, h + 0.08, 0.038, w + 0.22, shadow)
  const lo = evening ? '#965e45' : '#173f53',
    hi = evening ? '#ffd596' : '#6ab3c3'
  f.pane(u, y, h, 0.053, w, lo, hi, true)
  f.pane(u, y + 0.68, y + 0.718, 0.082, w, '#b1a898')
  f.pane(u, y, h, 0.087, 0.031, '#c6b8a3')
  for (const side of [-1, 1]) {
    const x = u + side * (w / 2 + 0.062)
    f.box(x, y + 0.66, 0.084, 0.133, 1.59, 0.176, sand)
    f.box(x, y + 0.665, 0.091, 0.161, 0.074, 0.214, ash)
  }
  f.box(u, y - 0.093, 0.097, w + 0.49, 0.113, 0.35, sand)
  f.box(u, y - 0.177, 0.061, w + 0.23, 0.064, 0.167, ash)
  f.box(u, h + 0.04, 0.125, w + 0.45, 0.092, 0.354, '#af9371')
  for (let j = 0; j < 3; j++)
    f.box(u, h + 0.148 + j * 0.086, 0.143, w + 0.33 - j * 0.441, 0.099, 0.239, j ? '#d0b998' : sand)
}

function wing(f: Front & { w: number }, evening: boolean, side = false) {
  const w = f.w
  f.pane(0, -0.44, 0.71, 0.016, w, '#746c70', '#b9b0a1')
  f.pane(0, 0.71, 1.93, 0.02, w, '#d4c2ad', '#ede0c9')
  for (const h of [0.71, 1.94, 3.83, 4.95, 6.57]) course(f, w, h)
  f.pane(0, 4.98, 6.58, 0.023, w, '#e2e6e1', cream)
  for (const i of [-1, 0, 1]) {
    const u = i * w * 0.309
    if (!side) windowBay(f, u, 2.36, evening && i === 0)
    windowBay(f, u, 5.12, evening && i === 1)
  }
  if (side) {
    f.box(0, 1.66, 0.114, 3.21, 3.61, 0.19, shadow)
    f.glass(0, 2.98, 0.09, 3.29, 4, sand, 0.225, 11)
    f.box(0, 3.51, 0.16, 3.54, 0.165, 0.44, sand)
  }
}

function post(f: Front, u: number, v: number, h: number) {
  f.box(u, 0.29, v, 0.68, 1.02, 0.7, granite)
  f.box(u, 0.82, v, 0.71, 0.09, 0.72, ash)
  f.box(u, h / 2, v, 0.54, h, 0.56, cream)
  for (const side of [-1, 1]) f.box(u + side * 0.23, h / 2 + 0.17, v + 0.283, 0.064, h - 1.29, 0.066, sand)
  f.box(u, h - 1.27, v + 0.289, 0.103, 0.68, 0.039, granite)
  for (const [down, w, height, tone] of [
    [0.85, 0.63, 0.12, ash],
    [0.51, 0.6, 0.62, '#cebdac'],
    [0.32, 0.67, 0.11, granite],
    [0.19, 0.77, 0.15, ash],
    [0.06, 0.91, 0.11, '#e1d4c3'],
  ] as const)
    f.box(u, h - down, v, w, height, w, tone)
}

function frieze(f: Front, u: number, v: number, span: number, height: number, depth: number) {
  f.box(u, height - 0.42, v, span, 0.41, depth, '#c7b6a5')
  f.box(u, height - 0.244, v, span + 0.11, 0.09, depth + 0.105, brown)
  f.box(u, height - 0.11, v, span + 0.13, 0.19, depth + 0.15, granite)
  f.box(u, height, v, span + 0.22, 0.078, depth + 0.23, '#eee5d5')
  // Alternating shallow recesses break up the limestone fascia.
  const count = Math.floor(span / 0.3)
  for (let i = 0; i < count; i++)
    f.pane(
      u + span * ((i + 0.5) / count - 0.5),
      height - 0.19,
      height - 0.05,
      v + depth / 2 + 0.082,
      0.153,
      '#8a7867',
      '#b0a091',
    )
}

function porch(f: Front, evening: boolean) {
  const { box, pane } = f
  pane(0, 0.11, 4.35, -3.12, 7.06, '#372b36', '#87766b')
  // Four bronze stiles, two pull bars and a matching overlight sit
  // inside the dark reveal. Keep the day glass blue below the transom.
  box(0, 1.64, -3.016, 2.81, 3.021, 0.17, shadow)
  for (const side of [-1, 1]) {
    const u = side * 0.665
    pane(u, 0.34, 2.51, -2.911, 1.216, evening ? '#734e3f' : '#1d2a35', evening ? '#ffeac0' : '#52828a', true)
    pane(u, 2.59, 3.06, -2.911, 1.216, '#866858', evening ? '#fee7b4' : '#597c86', true)
    box(u, 0.263, -2.896, 1.26, 0.146, 0.044, '#a69886')
    box(0.155 * side, 1.36, -2.844, 0.043, 0.708, 0.075, sand)
    box(1.39 * side, 1.66, -2.944, 0.13, 3.04, 0.24, ash)
    box(side * 2.97, 2.04, -3.066, 0.238, 0.56, 0.097, '#ffe3b9', evening)
  }
  box(0, 3.23, -2.97, 3.18, 0.163, 0.455, granite)
  for (const sign of [-1, 1]) {
    const center = sign * 5.26
    box(center, 1.52, -3.06, 4.89, 3.33, 0.19, '#958476')
    for (let j = -1; j <= 1; j++) {
      const u = center + j * 1.39
      box(u, 1.62, -2.918, 1.18, 1.94, 0.16, '#d6cbb6')
      pane(u, 0.77, 2.47, -2.827, 0.963, '#192637', evening ? '#efbb7c' : '#437c83', true)
    }
    for (const u of [1.77, 2.64]) post(f, u * sign, -0.26, 4.24)
    for (const u of [6.59, 7.39]) post(f, u * sign, -0.47, 3.02)
    frieze(f, center, -1.61, 5.08, 3.62, 3.43)
    if (evening) {
      box(center, 2.972, -1.36, 0.84, 0.052, 0.3, '#fff2cc', true)
      box(sign * 1.31, 4.18, -1.28, 0.225, 0.064, 0.225, '#ffdb96', true)
    }
  }
  frieze(f, 0, -1.46, 5.99, 4.83, 3.92)
  for (let i = 0; i < 9; i++) {
    const w = 5.63 - i * 0.572
    box(0, 4.978 + i * 0.216, -1.59, w, 0.24, w * 0.636, '#efe0c7')
    box(0, 4.9 + i * 0.216, -1.59, w + 0.08, 0.061, w * 0.636 + 0.069, '#ccbba6')
  }
  box(0, 6.99, -1.59, 0.22, 0.43, 0.22, ash)
  for (let i = 0; i < 3; i++)
    box(
      0,
      -0.048 + i * 0.075,
      -1.11 - i * 0.151,
      15.56 - i * 0.22,
      0.19,
      4.2 - i * 0.302,
      i === 2 ? '#ccaf95' : '#ae8979',
    )
  box(0, 0.203, -1.06, 2.45, 0.027, 3.17, '#9c4e41')
}

function southArcade(m: Model, f: Front, evening: boolean) {
  const { west, south } = mass(m, f, 7.22, 33.57, -30.37, -12.07, 6.05)
  course(west, west.w, 5.54)
  course(south, south.w, 5.54)
  const gallery = m.frame(...f.at(24.47, -12.07), yaw, base)
  gallery.glass(0, 17.2, 0.32, 3.03, 14, '#ada08f', 0.08, evening ? 4 : 99)
  for (const sign of [-1, 1]) {
    const u = 24.85 + sign * 5.54
    for (let k = 0; k < 8; k++)
      f.box(u, 3.58 + k * 0.171, -10.94 - k * 0.168, 7.22, 0.212, 2.95 - k * 0.336, k % 2 ? '#a4684e' : '#b87956')
    for (const x of [2.43, 3.09]) post(f, 24.85 + sign * x, -7.93, 3.14)
    for (const x of [4.41, 7.97]) post(f, 24.85 + sign * x, -9.91, 2.98)
    f.box(u, 3.34, -10.99, 7.32, 0.39, 3.19, cream)
  }
  frieze(f, 24.85, -9.92, 7.29, 3.76, 5.13)
  f.solid(24.85, -7.92, 6.87, 0.73)
}

export function jainBhawan(
  batch: Batches,
  map: Terrain,
  b: Lot,
  decor: Flat,
  contact: (x: number, z: number, w: number, d: number, yaw: number) => void,
) {
  // Decline a different survey or a reassigned building on a future bake.
  const r = b.plan ?? b.ring
  if (
    b.suites?.length ||
    b.base !== base ||
    b.roof != null ||
    b.fallback == null ||
    r.length !== 12 ||
    Math.hypot(r[7][0] + 1740.55, r[7][1] - 1663.39) > 0.1 ||
    Math.hypot(r[8][0] + 1743.57, r[8][1] - 1648.26) > 0.1
  )
    return false
  const m = model(batch, map, decor, (x, z, w, d, a = 0) => contact(x, z, w, d, a))
  const f = m.frame(-1742.06, 1655.825, yaw, base)
  const evening = typeof location !== 'undefined' && !location.search.includes('daylight')
  const rear = mass(m, f, -18.51, 33.69, -38.3, -12.25, 4.58)
  const main = mass(m, f, -7.33, 7.78, -35.67, -3.17, 9.24)
  for (const [l, r, back, front] of [
    [-15.66, -7.26, -15.94, -2.48],
    [7.73, 15.25, -12.73, -2.75],
  ]) {
    const b = mass(m, f, l, r, back, front, 8.04)
    wing(b.west, evening)
    const flank = l < 0 ? m.edge(f.at(l, -10.26), f.at(l, front), base) : b.south
    wing(flank, evening, true)
  }
  // Low glazed end of the north aisle and the service elevations.
  const end = mass(m, f, -18.52, -15.41, -12.42, -10.26, 4.31)
  end.west.glass(0, 2.67, 0.19, 3.11, 3, sand, 0.08, 99)
  for (const side of [rear.north, rear.east, rear.south]) {
    course(side, side.w, 3.54)
    course(side, side.w, 0.65)
    const n = Math.floor(side.w / 4.65)
    for (let i = 0; i < n; i++) {
      const u = ((i + 0.5 - n / 2) * side.w) / n
      side.pane(u, 1.17, 3.12, 0.037, 2.46, brown)
      side.box(u, 1.15, 0.075, 2.73, 0.123, 0.249, sand)
      side.box(u, 3.19, 0.097, 2.69, 0.151, 0.305, sand)
      side.pane(u, 2.46, 2.53, 0.078, 2.44, ash)
      for (const sign of [-1, 1])
        side.pane(
          u + sign * 0.59,
          1.26,
          3.01,
          0.054,
          1.13,
          '#263847',
          evening && i % 4 === 0 ? '#e9bf8a' : '#5c868d',
          true,
        )
    }
  }
  for (const h of [4.97, 6.57]) course(main.west, main.west.w, h)
  for (const u of [-4.46, 4.46]) windowBay(main.west, u, 5.12, evening, true)
  porch(f, evening)
  southArcade(m, f, evening)
  bhawanRoof(m, f, evening)
  bhawanGarden(m, f, decor, evening)
  m.finish()
  return true
}
