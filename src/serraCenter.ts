import type { Batches } from './batch'
import type { Merchant } from './commerce'
import type { Flat } from './ground'
import type { Lots, Terrain } from './map'
import type { Block } from './storefronts'
import { finishes } from './serraArt'

// West Calaveras, south side. Building frames start at the NW footprint
// corner, with u along the street and v increasing toward the back aisle.
const sand = '#dfc9a5',
  milk = '#ede8db',
  bronze = '#483534',
  iron = '#302c32'
const grout = '#b57b64',
  brick = '#9c4b37',
  shadow = '#514347',
  cherry = '#90262a'
const pi = Math.PI
type Point = [number, number, number]
type Skin = ReturnType<typeof finishes>

function frame(
  batch: Batches,
  map: Terrain,
  decor: Flat,
  block: Block,
  skin: Skin,
  x: number,
  z: number,
  a: number,
  base: number,
) {
  const c = Math.cos(a),
    s = Math.sin(a)
  const at = (u: number, v: number): [number, number] => [x + c * u + s * v, z - s * u + c * v]
  const pt = (u: number, y: number, v: number): Point => [x + c * u + s * v, base + y, z - s * u + c * v]
  const level = (u: number, v: number) => map.height(...at(u, v)) - base
  const add = batch.frame(x, base, z, a)
  const box = (
    u: number,
    y: number,
    v: number,
    w: number,
    h: number,
    d: number,
    color: string,
    lit = false,
  ) => add('box', u, y, v, w, h, d, color, 0, lit)
  const solid = (u: number, v: number, w: number, d: number) => block(...at(u, v), w, d, a)
  const rod = (p: Point, q: Point, r: number, color: string) => batch.beam(pt(...p), pt(...q), r, color)
  function paving(u: number, v: number, w: number, d: number, color: string, turn = 0) {
    const [X, Z] = at(u, v)
    decor.paving.push({ x: X, z: Z, w, d, yaw: turn - a, color })
  }
  // All art faces the local -v direction. Left and right are as seen by the driver.
  function face(name: Parameters<Skin['face']>[0], u: number, y: number, v: number, w: number, h: number) {
    const r = w / 2,
      t = h / 2
    skin.face(name, [pt(u + r, y - t, v), pt(u - r, y - t, v), pt(u - r, y + t, v), pt(u + r, y + t, v)])
  }
  function glass(u: number, v: number, w: number, bottom: number, top: number, n: number, door = false) {
    const y = (bottom + top) / 2,
      h = top - bottom
    box(u, y, v, w + 0.11, h + 0.14, 0.115, iron)
    face('window', u, y, v - 0.063, w - 0.08, h - 0.09)
    for (let i = 1; i < n; i++) box(u + w * (i / n - 0.5), y, v - 0.081, 0.063, h, 0.063, iron)
    box(u, top - 0.62, v - 0.076, w, 0.068, 0.067, iron)
    if (door)
      for (const j of [-1, 1]) {
        box(u + j * 0.135, 1.17, v - 0.147, 0.043, 0.55, 0.068, '#d3b793')
        box(u + (j * w) / 4, 0.33, v - 0.079, w * 0.47, 0.23, 0.056, '#514e4b')
      }
  }
  function shrubs(u: number, v: number, count: number, step: number) {
    for (let i = 0; i < count; i++) {
      const k = u + step * (i - (count - 1) / 2)
      batch.shape(
        'shrub' + (i % 2),
        ...pt(k, level(k, v) + 0.055, v),
        1.19,
        0.68 + 0.17 * Math.sin(i * 7),
        1.09,
        i % 3 ? '#778041' : '#566532',
      )
    }
  }
  const pool = (u: number, v: number, r: number) => decor.lights.push([...at(u, v), r])
  return { pt, add, level, box, rod, skin, solid, face, glass, paving, shrubs, pool }
}
type Frame = ReturnType<typeof frame>

// Open center wells leave room for the roof equipment. The sloped planes
// start at the drip edge and run only to the measured inner parapet.
function rim(f: Frame, u: number, v: number, w: number, d: number, y: number, run: number, rise: number) {
  const { pt, skin, box, rod } = f
  box(u, y - 0.13, v, w, 0.22, d, bronze)
  box(u, y - 0.028, v, w - 0.045, 0.056, d - 0.045, '#9d9181')
  for (const k of [-1, 1]) {
    const x = u + (k * w) / 2,
      z = v + (k * d) / 2,
      a = x - k * run,
      b = z - k * run
    const length = Math.hypot(run, rise)
    skin.pitched(
      [
        pt(u - w / 2, y, z),
        pt(u + w / 2, y, z),
        pt(u + w / 2 - run, y + rise, b),
        pt(u - w / 2 + run, y + rise, b),
      ],
      w,
      length,
      run,
    )
    skin.pitched(
      [
        pt(x, y, v - d / 2),
        pt(x, y, v + d / 2),
        pt(a, y + rise, v + d / 2 - run),
        pt(a, y + rise, v - d / 2 + run),
      ],
      d,
      length,
      run,
    )
    rod([x, y, z], [a, y + rise, b], 0.19, brick)
    rod([x, y, 2 * v - z], [a, y + rise, 2 * v - b], 0.19, brick)
    box(u, y + rise / 2, b, w - 2 * run + 0.08, rise, 0.14, shadow)
    box(a, y + rise / 2, v, 0.14, rise, d - 2 * run + 0.08, shadow)
  }
}
function plant(f: Frame, u: number, v: number, y: number) {
  f.box(u, y + 0.58, v, 2.38, 1.22, 2.9, '#a19b8f')
  f.box(u, y + 1.2, v, 2.46, 0.12, 3.04, '#cbc5b5')
  f.add('cylinder', u, y + 1.28, v, 1.46, 0.08, 1.46, iron)
  for (let i = 0; i < 5; i++) f.box(u, y + 0.25 + 0.15 * i, v - 1.47, 1.91, 0.068, 0.06, shadow)
}

function restaurant(f: Frame) {
  const { box, add, level, rod, glass, face, paving, solid, shrubs } = f
  const u = 10.47
  box(10.13, 1.58, 14.15, 20.22, 4.78, 28.26, sand)
  box(5.51, 1.37, 30.19, 10.98, 4.19, 4.26, sand)
  box(7.7, 1.27, 34.36, 6.52, 4.18, 4.24, sand)
  box(21.8, 1.12, 10.74, 3.18, 3.93, 14.87, '#bda589')
  rim(f, 10.13, 14.14, 21.55, 29.6, 4.13, 5.2, 1.76)
  add('hip', 7.7, 3.28, 34.29, 7.44, 1.44, 5.32, brick)
  add('hip', 21.69, 3, 10.74, 16.19, 1.33, 5.1, brick, pi / 2)
  box(21.69, 2.96, 10.74, 5.12, 0.2, 16.19, bronze)
  for (const [x, z] of [
    [9.8, 9.5],
    [9.8, 13.6],
    [11.4, 20.4],
  ])
    plant(f, x, z, 4.19)
  // Four pairs of dark frames, red boarding under the long tile eave.
  box(10.1, 3.44, -0.047, 20.19, 1.08, 0.16, cherry)
  box(10.1, 0.36, -0.04, 20.21, 1.02, 0.16, '#62514b')
  box(10.1, 0.89, -0.11, 20.3, 0.109, 0.24, bronze)
  for (let i = 0; i < 55; i++) box(0.2 + 0.367 * i, 3.45, -0.14, 0.042, 1.04, 0.044, '#682832')
  for (let i = 0; i < 19; i++) box(0.1 + 1.11 * i, 3.82, -0.37, 0.148, 0.225, 0.94, bronze)
  for (const x of [2.25, 6.35, 14.65, 18.47]) {
    const w = x > 18 ? 3.35 : 3.77
    glass(x, -0.14, w, 1, 2.99, 3)
    box(x, 2.31, -0.22, w, 0.18, 0.1, '#aa8e72')
    box(x, 3.35, -0.23, 0.33, 0.19, 0.23, iron)
  }
  // The black sign recess and shallow cantilever belong on the short end.
  box(u, 3.22, -0.39, 4.31, 5.96, 0.83, bronze)
  box(u, 6.23, -0.39, 4.48, 0.15, 1.02, iron)
  box(u, 4.47, -0.82, 3.68, 2.87, 0.075, '#18131c')
  face('restaurant', u, 4.47, -0.868, 3.53, 2.68)
  glass(u, -0.84, 3, 0.25, 2.86, 4, true)
  box(u, 2.97, -1.29, 4.38, 0.22, 1.4, iron)
  box(u, 2.97, -2, 4.45, 0.31, 0.11, bronze)
  for (let i = -3; i <= 3; i++)
    add('cylinder', u + i * 0.59, 2.81, -1.9, 0.105, 0.11, 0.105, '#ffc877', 0, true)
  solid(u, -0.43, 4.34, 1.05)
  f.pool(u, -2.57, 4.37)
  for (const k of [-1, 1]) {
    const x = k < 0 ? 0 : 20.27
    box(x, 3.45, 14.13, 0.14, 1.01, 28.25, cherry)
    box(x, 0.24, 14.13, 0.16, 1.24, 28.28, '#756057')
    for (let j = 0; j < 7; j++) {
      const z = 2.12 + j * 3.98
      box(x, 1.93, z, 0.18, 1.99, 3.32, iron)
      box(x + 0.1 * k, 1.93, z, 0.052, 1.8, 3.14, '#3d4450')
      box(x + 0.14 * k, 2.47, z, 0.056, 0.1, 3.24, bronze)
      box(x + 0.14 * k, 1.89, z, 0.057, 1.91, 0.085, bronze)
    }
  }
  // Raised terrace, black handrails, flowering bed and paired blue bays.
  box(u, 0.014, -1.18, 20.94, 0.53, 2.38, '#b5a491')
  solid(u, -1.25, 20.9, 2.58)
  for (let i = -5; i <= 5; i++) box(u + i * 1.85, 0.79, -2.32, 0.047, 1.08, 0.049, iron)
  for (const y of [0.52, 1.28]) rod([u - 9.3, y, -2.32], [u + 9.3, y, -2.32], 0.058, iron)
  box(u, -0.026, -2.95, 14.68, 0.53, 1.16, '#c2b19b')
  box(u, 0.24, -2.95, 14.34, 0.053, 0.91, '#594137')
  solid(u, -2.95, 14.68, 1.16)
  for (let i = -6; i <= 6; i++) {
    const x = u + 1.08 * i
    shrubs(x, -2.92, 1, 0)
    for (const k of [-1, 1])
      add(
        'cylinder',
        x + k * 0.19,
        0.79 + 0.09 * Math.sin(i * 37 + k),
        -2.95 + 0.08 * k,
        0.19,
        0.15,
        0.2,
        i % 3 ? '#bd434b' : '#eda791',
      )
  }
  paving(10.3, 14.7, 34.6, 36.45, '#615e60')
  for (const x of [-4.07, 26.37]) {
    paving(x, 13.1, 8.2, 29.8, '#625f65')
    paving(x < 0 ? -0.86 : 24.09, 13.3, 1.58, 30.6, '#b9aa96')
    for (let i = 0; i <= 9; i++) paving(x < 0 ? -4.44 : 27.44, 1.24 + i * 2.85, 5.01, 0.126, '#d2cbb7')
  }
  paving(10.2, -6.22, 21.6, 11.68, '#625f65')
  paving(10.2, -2.56, 22.2, 4.99, '#b9aa96')
  paving(10.2, -4.64, 21.39, 0.58, '#d6aa48')
  for (const k of [-1, 1]) {
    const x = u + k * 3.05
    for (const offset of [1.28, 4.82]) paving(u + k * offset, -7.65, 0.148, 5.2, '#387eb0')
    box(x, level(x, -5.26) + 0.04, -5.26, 1.72, 0.147, 0.19, '#407999')
    add('cylinder', x, 0.98, -3.96, 0.054, 2.63, 0.054, '#958d7a')
    box(x, 2.03, -3.96, 0.39, 0.59, 0.063, '#32528a')
    face('access', x, 2.03, -4, 0.38, 0.57)
    solid(x, -3.96, 0.14, 0.14)
  }
  for (let i = 0; i < 5; i++) paving(u, -5.91 - i * 0.93, 2.69, 0.132, '#387eb0', -0.37)
}

// Keep the sloping roof separate from the triangular plaster face, with a
// little space for the rake molding and curved clay ridge above it.
function gable(f: Frame, u: number, v: number, w: number, d: number, y: number, rise: number) {
  const { pt, rod, box, add, skin } = f
  add('gable', u, y, v, d, rise, w, milk, pi / 2)
  const r = w / 2 + 0.18,
    t = v - d / 2 - 0.24,
    b = v + d / 2 + 0.18
  for (const k of [-1, 1]) {
    const x = u + r * k
    skin.pitched(
      [pt(x, y, t), pt(x, y, b), pt(u, y + rise + 0.18, b), pt(u, y + rise + 0.18, t)],
      b - t,
      Math.hypot(r, rise),
    )
    rod([x, y - 0.08, t + 0.055], [u, y + rise + 0.094, t + 0.055], 0.18, milk)
    box(x, y - 0.09, v, 0.15, 0.2, d + 0.36, '#dcd1bf')
  }
  rod([u, y + rise + 0.18, t], [u, y + rise + 0.18, b], 0.195, brick)
}

function pharmacy(f: Frame) {
  const { box, pt, rod, add, skin, face, glass, paving } = f
  // Flat roof between the front cross-gable, short north slope and rear U.
  box(20.94, 2.36, 22.17, 25.88, 6.84, 41.37, milk)
  box(4.96, 2.36, 24.12, 6.11, 6.84, 37.47, milk)
  box(17.96, 5.8, 22.11, 31.72, 0.13, 40.81, '#b4a999')
  for (const x of [2.03, 33.78]) box(x, 6, 22.14, 0.22, 0.78, 41.41, '#c1b5a6')
  for (const z of [1.56, 42.78]) box(17.86, 5.93, z, 31.96, 0.34, 0.2, '#dbd1c0')
  for (const [x, z] of [
    [14.7, 18.9],
    [14.7, 23.1],
    [12.6, 34.1],
    [24.4, 32.2],
  ])
    plant(f, x, z, 5.91)
  for (const x of [3.9, 31.8]) {
    const a = x < 10 ? 1.63 : 34.19
    skin.pitched([pt(a, 5.92, 29), pt(a, 5.92, 44.04), pt(x, 7.27, 41.65), pt(x, 7.27, 29)], 15.04, 2.75)
    box(x, 6.5, 35.35, 0.12, 1.48, 12.7, shadow)
    box(a, 5.81, 36.51, 0.19, 0.24, 15.13, milk)
    rod([a, 5.94, 44.04], [x, 7.3, 41.65], 0.19, brick)
  }
  box(17.9, 2.35, 43.27, 31.9, 6.92, 1.1, '#e3d8c9')
  skin.pitched(
    [pt(1.63, 5.92, 44.04), pt(34.19, 5.92, 44.04), pt(31.8, 7.27, 41.65), pt(3.9, 7.27, 41.65)],
    32.56,
    2.75,
    2.35,
  )
  box(17.89, 6.54, 41.65, 27.96, 1.39, 0.12, shadow)
  // Low rear pharmacy return above the existing drive-through route.
  box(24.27, 5.06, 45.75, 8.14, 1.05, 4.3, milk)
  box(24.27, 4.49, 45.75, 8.1, 0.14, 4.25, shadow)
  gable(f, 24.27, 45.76, 8.14, 4.3, 5.57, 1.17)
  for (const x of [20.61, 28]) box(x, 1.85, 47.5, 0.67, 5.48, 0.7, milk)
  for (const k of [-1, 1]) {
    const x = k > 0 ? 33.89 : 1.89
    box(x, 0.17, 27.58, 0.105, 1.69, 30.37, brick)
    for (let i = 0; i < 6; i++) box(x, 3, 14.23 + 5.57 * i, 0.28, 6.27, 0.39, '#ded3c3')
  }
  // Replace the inferred back-facing storefront with the Calaveras entry.
  box(7.04, 4.9, 6.77, 14.09, 2.35, 13.54, milk)
  box(7.04, 3.78, 6.77, 14.04, 0.13, 13.52, '#a39b91')
  gable(f, 7.04, 7.22, 14.09, 14.44, 6.055, 2.94)
  box(11.06, 1.65, 6.82, 6.08, 5.05, 12.26, '#d7cfc3')
  box(11.02, 0.28, 0.69, 6.14, 1.99, 0.17, brick)
  glass(10.88, 0.61, 3.69, 2.26, 3.28, 3)
  // Chamfered entry behind the two open bays. The local window normal is NW.
  const x = 4.78,
    z = 2.87,
    r = Math.SQRT1_2
  const door = (u: number, y: number, t: number, w: number, h: number, d: number, color: string) =>
    add('box', x + r * (u - t), y, z - r * (u + t), w, h, d, color, pi / 4)
  door(0, 1.62, 0, 6.69, 4.26, 0.21, iron)
  const corner = (u: number, h: number) => pt(x + r * (u - 0.112), h, z - r * (u + 0.112))
  skin.face('window', [corner(3.23, 0.61), corner(-3.23, 0.61), corner(-3.23, 3.69), corner(3.23, 3.69)])
  for (let i = -2; i <= 2; i++) door(1.29 * i, 2.16, 0.139, 0.08, 3.15, 0.08, iron)
  for (const y of [0.72, 2.84]) door(0, y, 0.14, 6.62, 0.12, 0.09, iron)
  box(1.22, 1.62, 9.37, 2.44, 4.38, 8.35, '#d9d2c5')
  box(0, 0.24, 9.37, 0.12, 2, 8.35, brick)
  for (const [u, v] of [
    [0.62, 0.59],
    [7.12, 0.59],
    [13.61, 0.59],
    [0.62, 7.03],
    [0.62, 13.01],
  ]) {
    box(u, 1.62, v, 1.19, 4.65, 1.16, milk)
    box(u, 0.27, v, 1.23, 2.03, 1.2, brick)
    for (let i = 0; i < 4; i++) box(u, 0.49 + i * 0.265, v, 1.25, 0.015, 1.222, grout)
    for (const i of [-1, 0, 1]) box(u + i * 0.31, 0.7, v - 0.605, 0.016, 1.2, 0.013, grout)
    box(u, 2.36, v, 1.33, 0.18, 1.32, '#beaf9c')
    box(u, 2.48, v, 1.45, 0.11, 1.4, milk)
  }
  for (const u of [2.2, 5, 9, 12]) {
    add('cylinder', u, 3.68, 0.73, 0.29, 0.06, 0.29, iron)
    add('cylinder', u, 3.64, 0.73, 0.17, 0.04, 0.17, '#ffdfa6', 0, true)
  }
  box(7.04, 7.46, -0.03, 0.41, 0.81, 0.085, '#a39a8e')
  for (const y of [7.3, 7.61]) box(7.04, y, -0.109, 0.6, 0.047, 0.088, iron)
  box(7.04, 7.46, -0.12, 0.043, 0.94, 0.077, iron)
  face('pharmacy', 7.04, 6.2, -0.112, 9.8, 1.45)
  skin.pitched(
    [pt(11.9, 5.87, 1.24), pt(26.33, 5.87, 1.24), pt(26.33, 7.22, 6.65), pt(11.9, 7.22, 6.65)],
    14.43,
    5.58,
  )
  box(20.23, 5.75, 1.32, 12.35, 0.21, 0.35, milk)
  box(20.11, 6.54, 6.66, 12.48, 1.36, 0.15, shadow)
  box(30, 6.75, 2.04, 7.91, 2.23, 1.19, '#e3dbca')
  box(30, 7.94, 2.04, 8.22, 0.26, 1.41, milk)
  box(20.19, 5.95, 1.78, 11.99, 0.92, 0.53, milk)
  box(20.22, 4.25, 1.37, 12.23, 2.86, 0.38, '#e7decb')
  box(24, 0.28, 1.48, 19.82, 1.82, 0.19, brick)
  for (const u of [16.19, 20.08, 23.97, 28.01, 31.79]) glass(u, 1.33, 3.5, 1.26, 3.28, 2)
  box(24, 3.38, 1.25, 19.88, 0.18, 0.45, '#bba992')
  for (const x of [3.3, 10.3]) f.pool(x, -0.34, 4.45)
  paving(16.96, -4.4, 34, 11, '#585761')
  paving(7.14, -1, 15.9, 2.76, '#b6ab9e')
  paving(7.14, -2.21, 15.8, 0.24, cherry)
  paving(24.06, -0.25, 20.1, 3.8, '#ada79e')
  paving(-0.94, 7, 2.64, 15.76, '#b1a89c')
  for (let i = 0; i < 8; i++) paving(i * 2, -1.02, 0.065, 2.24, '#807773')
  paving(21, -12.88, 24, 7.1, '#5e5d61')
  for (let i = 0; i < 8; i++) paving(10.74 + i * 2.92, -12.98, 0.14, 5.45, '#d5d1bc')
}

// The long axis of the island crosses the street direction. Its -v face
// looks WSW toward approaching eastbound drivers. No inferred reverse copy.
function monument(f: Frame) {
  const { add, box, solid, face, shrubs, rod, paving, level } = f
  const ivory = '#f1dbaf',
    gold = '#d39d47'
  // Sloped walk and planting bed. Leave both halves of the aisle open.
  paving(0, 0, 6.51, 30.9, '#615f63')
  for (const k of [-1, 1]) {
    for (let i = 0; i < 6; i++) paving(0.31, k * (1.24 + i * 2.69), 5.4, 0.14, '#e6dbc8')
    box(k * 1.86, 5.44, 0, 0.28, 11.4, 0.43, ivory)
    box(k * 1.86, 0.71, 0, 0.42, 1.65, 0.56, '#a89479')
    solid(k * 1.86, 0, 0.45, 0.59)
    rod([1.86 * k, 8.79, 0], [1.16 * k, 8.33, 0], 0.06, bronze)
    rod([1.86 * k, 8.79, 0], [1.86 * k, 7.87, 0], 0.06, bronze)
    rod([1.86 * k, 10.96, 0], [0.82 * k, 11.98, 0], 0.285, ivory)
  }
  box(0, 0.01, 0, 7.11, 0.58, 1.69, '#ad9e88')
  box(0, 0.32, 0, 6.91, 0.09, 1.51, '#544536')
  solid(0, 0, 7.11, 1.69)
  shrubs(0.1, 0, 8, 0.829)
  // The two low cabinets project beyond the posts. Their small, changing
  // tenant panels are unlettered, including the former pizza name.
  box(0.13, 6.15, 0, 7.77, 1.63, 0.58, ivory)
  box(0.13, 6.15, -0.297, 7.51, 1.43, 0.045, '#c5bca2')
  box(0.13, 6.15, -0.34, 0.072, 1.49, 0.08, bronze)
  box(0, 4.25, 0, 4.84, 2.09, 0.44, bronze)
  box(0, 4.25, -0.218, 4.65, 1.91, 0.065, '#d8d2bc')
  for (let i = 0; i < 5; i++) box(0, 3.62 + 0.32 * i, -0.258, 4.66, 0.024, 0.026, '#948978')
  box(0, 9.94, 0, 3.65, 2.38, 0.46, '#77202e')
  add('gable', 0, 11.08, 0, 0.46, 1.67, 3.65, '#77202e', pi / 2)
  for (let i = 0; i < 11; i++) {
    const a = (i * pi) / 11,
      b = ((i + 1) * pi) / 11
    rod(
      [0.95 * Math.cos(a), 11.87 + 0.95 * Math.sin(a), 0],
      [0.95 * Math.cos(b), 11.87 + 0.95 * Math.sin(b), 0],
      0.23,
      ivory,
    )
  }
  face('serra', 0, 10.76, -0.245, 3.92, 4.12)
  box(0, 8.71, 0, 3.94, 0.15, 0.51, ivory)
  add('cylinder', 0, 8.49, 0, 0.072, 0.52, 0.072, bronze)
  for (let i = 0; i < 7; i++) {
    const w = 0.51 + 0.22 * (i / 6) ** 3
    add('cylinder', 0, 8.27 - i * 0.078, 0, w, 0.086, w, gold)
  }
  add('cylinder', 0, 7.74, 0, 0.83, 0.097, 0.83, '#f2c470')
  add('cylinder', 0, 7.64, 0, 0.14, 0.19, 0.14, bronze)
  for (const k of [-1, 1]) {
    const z = k * 15.42,
      y = level(0, z)
    box(0.4, y, 0.02 + z, 5.17, 0.36, 1.55, '#a99883')
    solid(0.4, z, 5.17, 1.58)
    shrubs(0.4, z, 6, 0.78)
  }
}

export function serraCenter(
  batch: Batches,
  map: Terrain,
  lots: Lots,
  decor: Flat,
  block: Block,
  modeled: WeakSet<Merchant>,
) {
  const stores = lots.directory?.businesses
  if (!stores) return
  const match = (id: string, building: number, address: string, x: number, z: number) => {
    const tenant = stores.find(
      (m) => m.id === id && m.building === building && m.center === 'w345175244' && m.address === address,
    )
    const lot = lots.buildings.find((b) => b.osmId === building)
    if (
      !tenant ||
      !lot ||
      lot.omitted ||
      lot.custom ||
      Math.hypot(lot.ring[0][0] - x, lot.ring[0][1] - z) > 0.2
    )
      return
    return { tenant, lot }
  }
  const rx = match('n8189510562', 39041874, '342 West Calaveras Boulevard', -2436.62, 994.53)
  const bar = match('w39041875', 39041875, '300 West Calaveras Boulevard', -2359.55, 977.87)
  if (!rx || !bar || rx.tenant.name !== 'Walgreens' || bar.tenant.name !== 'Barcelona') return
  const skin = finishes(batch)
  const place = (x: number, z: number, a: number, y = map.height(x, z)) =>
    frame(batch, map, decor, block, skin, x, z, a, y)
  // scenery registers the original ring of each custom building.
  for (const { tenant, lot } of [rx, bar]) {
    lot.custom = true
    modeled.add(tenant)
  }
  pharmacy(place(...rx.lot.ring[0], 0.35358, rx.lot.base))
  restaurant(place(...bar.lot.ring[0], 0.35076, bar.lot.base))
  monument(place(-2356.8, 951, pi - 1.169))
  // Five small crowns along the county ortho's south verge. The street
  // and the two mapped drive mouths remain clear beneath the canopy.
  for (const [x, z, h] of [
    [-2421, 969.7, 5.6],
    [-2404, 964, 4.9],
    [-2392, 960, 4.8],
    [-2366.7, 948.8, 4.3],
    [-2353.7, 942, 4.7],
  ]) {
    batch.shape('oak1', x, map.height(x, z), z, h * 0.86, h, h * 0.88, '#e6e9b7', x * 0.6)
    block(x, z, 0.28, 0.28)
    decor.shadows.push([x - 0.4, z, 2.42])
  }
  skin.finish()
}
