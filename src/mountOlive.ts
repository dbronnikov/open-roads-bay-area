// 1989 E Calaveras at Evans. Local u runs along the front, v toward the
// boulevard. Heights relative to the v17 base, from the April 2020 3DEP
// returns. Keep the outline and wall collisions in the usual city pass.
import * as T from 'three'
import type { Batches } from './batch'
import type { Flat } from './ground'
import type { Terrain } from './map'
import type { Vertex } from './roof'

export const oliveId = 451432007
type Skin = {
  tri(a: Vertex, b: Vertex, c: Vertex, color: T.Color, last?: T.Color): void
  quad(a: Vertex, b: Vertex, c: Vertex, d: Vertex, color: T.Color, top?: T.Color): void
}
type Block = (x: number, z: number, w: number, d: number, yaw: number) => void
type UV = [number, number]
const yaw = 0.44
const plaster = '#ecd1a3',
  limestone = '#ffedc9',
  ochre = '#b9916d',
  shadow = '#76534a'
const tile = '#bd5f3e',
  ridge = '#dd8153',
  iron = '#533338'
const clay = ['#b55338', '#cf6744', '#ae5239', '#c45b40', '#d27249']

export function mountOlive(
  batch: Batches,
  map: Terrain,
  decor: Flat,
  shell: Skin,
  glass: Skin,
  base: number,
  block: Block,
) {
  function frame(x: number, z: number, angle: number) {
    const c = Math.cos(angle),
      s = Math.sin(angle)
    const at = (u: number, v: number): UV => [x + u * c + v * s, z - u * s + v * c]
    const pt = (u: number, h: number, v: number): Vertex => [x + u * c + v * s, base + h, z - u * s + v * c]
    const box = (u: number, h: number, v: number, w: number, t: number, d: number, col: string, lit = false) =>
      batch.shape('box', ...pt(u, h, v), w, t, d, col, angle, lit)
    const pane = (
      u: number,
      lo: number,
      hi: number,
      v: number,
      w: number,
      low: string,
      high = low,
      lit = false,
    ) => {
      const a = u - w / 2,
        b = u + w / 2
      ;(lit ? glass : shell).quad(
        pt(a, lo, v),
        pt(b, lo, v),
        pt(b, hi, v),
        pt(a, hi, v),
        new T.Color(low),
        new T.Color(high),
      )
    }
    const solid = (u: number, v: number, w: number, d: number) => block(...at(u, v), w, d, angle)
    return { at, pt, box, pane, solid }
  }
  const f = frame(985, -300, yaw)
  const face = (u: number, v: number, turn = 0) => frame(...f.at(u, v), yaw + turn)
  const { box, pt } = f
  const side = Math.PI / 2

  // Recessed round heads. Faceted inner returns shade the glass separately
  // from the raised surround. The tower has dark, louvered openings.
  function arch(g: typeof f, x: number, sill: number, spring: number, r: number, louver = false, warm = false) {
    const low = louver ? '#362b33' : warm ? '#88483a' : '#313647'
    const top = louver ? '#201e2a' : warm ? '#fbbd71' : '#708399'
    const trim = louver ? limestone : '#f6dbb2'
    g.pane(x, sill, spring, 0.045, 2 * r, low, top, true)
    for (let i = 0; i < 12; i++) {
      const p = (a: number, size: number, depth: number) =>
        g.pt(x + Math.cos((Math.PI * a) / 12) * size, spring + Math.sin((Math.PI * a) / 12) * size, depth)
      glass.tri(g.pt(x, spring, 0.045), p(i, r, 0.045), p(i + 1, r, 0.045), new T.Color(top))
      shell.quad(p(i, r, 0.045), p(i + 1, r, 0.045), p(i + 1, r, 0.19), p(i, r, 0.19), new T.Color(shadow))
      shell.quad(
        p(i, r, 0.19),
        p(i + 1, r, 0.19),
        p(i + 1, r + 0.17, 0.19),
        p(i, r + 0.17, 0.19),
        new T.Color(trim),
      )
      shell.quad(
        p(i, r + 0.17, 0.19),
        p(i + 1, r + 0.17, 0.19),
        p(i + 1, r + 0.17, 0),
        p(i, r + 0.17, 0),
        new T.Color(ochre),
      )
    }
    for (const k of [-1, 1]) {
      g.box(x + k * (r + 0.085), (spring + sill) / 2, 0.09, 0.17, spring - sill, 0.2, trim)
      g.box(x + k * (r + 0.085), spring, 0.1, 0.29, 0.13, 0.28, limestone)
    }
    g.box(x, sill - 0.07, 0.11, 2 * r + 0.53, 0.15, 0.32, limestone)
    if (louver) {
      for (let i = 0; i < 6; i++) g.box(x, sill + 0.17 + i * 0.225, 0.086, r * 1.97, 0.083, 0.097, shadow)
    } else {
      g.box(x, (spring + sill + r) / 2, 0.092, 0.071, spring - sill + r, 0.1, iron)
      for (const h of [spring, (spring + sill) / 2]) g.box(x, h, 0.092, 2 * r, 0.068, 0.1, iron)
    }
  }

  // Tapered ranks of fired tile. Each fall has its own eave, rounded
  // ridge caps and a darker lower edge, all in the streamed city batches.
  function fall(a: Vertex, b: Vertex, c: Vertex, d: Vertex, courses: number) {
    const mix = (p: Vertex, q: Vertex, t: number): Vertex => [
      p[0] + (q[0] - p[0]) * t,
      p[1] + (q[1] - p[1]) * t,
      p[2] + (q[2] - p[2]) * t,
    ]
    const n = Math.ceil(Math.hypot(a[0] - b[0], a[2] - b[2]) / 0.29)
    for (let i = 0; i < n; i++) {
      const l = i / n,
        r = (i + 1) / n
      const color = new T.Color(clay[(i * 13 + Math.floor(i / 3)) % 5])
      const p = mix(a, b, l),
        q = mix(a, b, r),
        h = mix(d, c, l),
        k = mix(d, c, r)
      if (c === d) shell.tri(p, q, h, color, color.clone().multiplyScalar(0.78))
      else shell.quad(p, q, k, h, color, color.clone().multiplyScalar(0.78))
      shell.quad([p[0], p[1] - 0.105, p[2]], [q[0], q[1] - 0.105, q[2]], q, p, new T.Color(shadow), color)
    }
    for (let i = 1; i < courses; i++) {
      const t = i / courses,
        l = mix(a, d, t),
        r = mix(b, c, t)
      l[1] += 0.018
      r[1] += 0.018
      const h = mix(a, d, t + 0.086 / courses),
        k = mix(b, c, t + 0.086 / courses)
      h[1] += 0.018
      k[1] += 0.018
      shell.quad(l, r, k, h, new T.Color('#91452e'))
    }
    batch.beam(a, b, 0.15, iron, 'box')
    batch.beam(a, d, 0.17, ridge)
  }
  function hip(u: number, v: number, w: number, d: number, eave: number, peak: number) {
    const corners = [
      pt(u - w / 2, eave, v + d / 2),
      pt(u + w / 2, eave, v + d / 2),
      pt(u + w / 2, eave, v - d / 2),
      pt(u - w / 2, eave, v - d / 2),
    ]
    const a = pt(u - Math.max(0, w - d) / 2, peak, v - Math.max(0, d - w) / 2)
    const b = pt(u + Math.max(0, w - d) / 2, peak, v + Math.max(0, d - w) / 2)
    const ends = w === d ? [a, a, a, a] : w > d ? [a, b, b, a] : [b, b, a, a]
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4
      fall(corners[i], corners[j], ends[j], ends[i], Math.ceil(Math.min(w, d) / 0.8))
    }
    if (w !== d) batch.beam(a, b, 0.19, ridge)
  }
  function wing(u: number, v: number, w: number, d: number, h: number) {
    box(u, h / 2 - 1, v, w, h + 2, d, plaster)
    box(u, 0.1, v, w + 0.095, 1.05, d + 0.095, ochre)
    box(u, h - 0.32, v, w + 0.08, 0.28, d + 0.08, shadow)
    box(u, h - 0.16, v, w + 0.33, 0.18, d + 0.33, limestone)
    box(u, h - 0.025, v, w + 0.45, 0.1, d + 0.45, iron)
  }

  // Low north L, inset court and the high middle hall with a lowered
  // centre behind the tile coping. A narrow wing faces the parking drive.
  wing(6.41, -92.55, 25.23, 11.65, 2.91)
  hip(6.41, -92.55, 25.82, 12.28, 2.94, 5.14)
  wing(13.44, -75.12, 11.48, 24.95, 3.08)
  hip(13.44, -76.33, 12.12, 34.9, 3.1, 5.92)
  wing(0.13, -53, 7.77, 34, 3.03)
  hip(0.13, -52.16, 8.1, 36.1, 3.07, 6.03)
  wing(11.17, -49.17, 16.09, 27.96, 8.76)
  for (const a of [-1, 1]) {
    box(11.17 + a * 7.08, 9.16, -49.17, 1.57, 0.84, 27.24, ochre)
    box(11.17, 9.15, -49.17 + a * 12.95, 13.02, 0.82, 1.44, ochre)
  }
  box(11.17, 8.79, -49.17, 12.86, 0.14, 24.76, '#928a85')
  for (let k = 0; k < 4; k++) {
    const d = k % 2 ? 28.57 : 16.75,
      distance = k % 2 ? 8.375 : 14.285
    const a = face(11.17, -49.17, k * side)
    fall(
      a.pt(-d / 2, 8.73, distance),
      a.pt(d / 2, 8.73, distance),
      a.pt(d / 2 - 2.05, 9.84, distance - 2.05),
      a.pt(-d / 2 + 2.05, 9.84, distance - 2.05),
      6,
    )
    a.box(0, 9.66, distance - 2.02, d - 4.02, 0.39, 0.18, tile)
  }
  const east = face(19.215, -49.17, side),
    west = face(-3.755, -53, -side)
  for (let i = -2; i <= 2; i++) {
    arch(east, i * 4.85, 2.35, 5.67, 0.77, false, i === 1)
    east.box(i * 4.85 + 2.42, 3.93, 0.11, 0.46, 8.5, 0.33, '#dbb889')
    west.pane(i * 5.7, 0.72, 2.45, 0.056, 3.56, '#433849', '#956d53', true)
    for (const t of [-1, 0, 1]) west.box(i * 5.7 + t * 1.17, 1.6, 0.1, 0.095, 1.89, 0.19, iron)
    west.box(i * 5.7, 0.64, 0.14, 3.82, 0.14, 0.28, limestone)
  }
  const rear = face(19.18, -75.12, side)
  for (let i = -2; i <= 2; i++) arch(rear, i * 4.3, 0.85, 1.96, 0.53)
  // The north court has no class 6 returns in the recess. Close the
  // parking-side boundary at the existing collision line, below the eaves.
  box(-4, 0.68, -78.25, 0.31, 2.38, 16.65, plaster)
  box(-4, 1.88, -78.25, 0.45, 0.11, 16.65, limestone)
  wing(7.74, -29.22, 22.86, 12.75, 3.62)
  const link = face(19.17, -29.22, side)
  for (let i = -1; i <= 1; i++) {
    link.pane(i * 3.15, 0.96, 2.64, 0.073, 2.18, shadow, ochre)
    link.pane(i * 3.15, 1.12, 2.53, 0.086, 1.99, '#45435a', '#96a0ab', true)
    link.box(i * 3.15, 1.8, 0.106, 0.067, 1.64, 0.061, iron)
    link.box(i * 3.15, 0.97, 0.132, 2.45, 0.13, 0.31, limestone)
  }
  wing(-8.43, -15.79, 15.73, 15.14, 3.52)
  // Deep tiled skirt wraps the low entrance on the drive side.
  for (const [g, reach] of [
    [face(-10.96, -8.22), 5.5],
    [face(-16.295, -15.79, -side), 7.73],
    [face(-10.96, -23.36, Math.PI), 5.5],
  ] as const) {
    fall(
      g.pt(-reach, 3.56, 0.16),
      g.pt(reach, 3.56, 0.16),
      g.pt(reach - 2.83, 4.65, -2.67),
      g.pt(-reach + 2.09, 4.65, -2.67),
      7,
    )
    g.box(0, 4.04, -2.66, 2 * reach - 5.6, 1.15, 0.15, ochre)
    g.box(0, 2.98, 0.13, reach * 2, 0.12, 0.33, ochre)
  }
  const entry = face(-16.295, -15.79, -side)
  entry.pane(0, -0.6, 2.79, 0.015, 7.15, iron)
  for (const x of [-2.72, -1.12, 1.12, 2.72]) {
    entry.box(x, 1.17, 0.057, 1.47, 3.07, 0.09, '#714336')
    entry.pane(x, 0.57, 2.24, 0.12, 1.21, '#513d47', '#f6ba74', true)
    entry.box(x, 1.14, 0.164, 1.29, 0.065, 0.075, iron)
    entry.box(x, 0.13, 0.136, 1.36, 0.23, 0.057, '#b28660')
    entry.box(x + (Math.abs(x) > 2 ? -1 : 1) * Math.sign(x) * 0.62, 1.13, 0.16, 0.045, 0.44, 0.055, limestone)
  }
  for (const x of [-5.36, 0, 5.36]) {
    entry.box(x, 1.18, 0.16, 0.49, 3.87, 0.49, plaster)
    entry.box(x, 2.69, 0.21, 0.74, 0.27, 0.59, limestone)
    entry.box(x, 0.28, 0.2, 0.66, 1.18, 0.58, ochre)
  }
  for (const x of [-4.23, 4.23]) {
    entry.box(x, 1.95, 0.18, 0.26, 0.61, 0.22, iron)
    entry.box(x, 1.94, 0.26, 0.21, 0.43, 0.14, '#ffe1a1', true)
    decor.lights.push([...entry.at(x, 0.6), 2.4])
  }
  const lowFront = face(-11.6, -8.22)
  for (const x of [-3, 0, 3]) arch(lowFront, x, 0.76, 2.05, 0.68)

  // The front roof peaks off the tower axis, above a pair of clipped
  // corners. Seven planes converge at the high return near (9,-12).
  const outline: UV[] = [
    [4.88, -0.97],
    [13.71, -0.97],
    [19.27, -6.53],
    [19.27, -23.1],
    [0.18, -23.1],
    [-0.76, -18.63],
    [-0.76, -6.61],
  ]
  const peak = pt(9.29, 9.46, -12)
  for (let i = 0; i < outline.length; i++) {
    const [u, v] = outline[i],
      [a, b] = outline[(i + 1) % outline.length]
    const w = Math.hypot(a - u, b - v),
      g = face((u + a) / 2, (v + b) / 2, Math.atan2(v - b, a - u))
    g.pane(0, -1.15, 5.8, 0, w, '#b38a69', plaster)
    g.pane(0, 4.86, 5.64, 0.018, w, plaster, '#85634e')
    g.box(0, 0.15, 0.016, w + 0.08, 1.08, 0.15, ochre)
    g.box(0, 0.71, 0.06, w + 0.09, 0.11, 0.24, limestone)
    g.box(0, 5.28, 0.1, w + 0.15, 0.22, 0.33, limestone)
    g.box(0, 5.52, 0.12, w + 0.15, 0.18, 0.41, shadow)
    fall(pt(u, 5.79, v), pt(a, 5.79, b), peak, peak, 24)
    if (i === 0 || i === 1 || i === 2 || i === 6) {
      const count = i === 2 ? 5 : 3
      for (let j = 0; j < count; j++) {
        const x = ((j + 0.5) / count - 0.5) * w
        arch(g, x, 1.29, 3.68, 0.62, false, (j + i) % 4 === 1)
      }
      for (const k of [-1, 1]) g.box(k * (w / 2 - 0.25), 2.92, 0.07, 0.32, 4.46, 0.31, '#f0d4a6')
    }
  }
  // Low wall returns at the two corners keep the front edge of the
  // original footprint solid where the roof breaks back.
  for (const u of [2.52, 16.54]) {
    const w = u < 5 ? 5 : 5.38
    box(u, 0.73, -0.9, w, 2.93, 0.6, plaster)
    box(u, 2.2, -0.9, w + 0.16, 0.16, 0.74, limestone)
    box(u, 0.43, -0.88, w + 0.04, 0.94, 0.7, ochre)
    box(u, 0.91, -0.89, w + 0.07, 0.09, 0.74, limestone)
    for (const k of [-1, 1]) box(u + k * (w / 2 - 0.14), 0.79, -2.75, 0.35, 2.84, 3.79, plaster)
  }

  // The belfry is just under four metres across. Tile cap to 13.48 m.
  const u = -3.36,
    v = -6.56
  wing(u, v, 3.76, 3.77, 12.26)
  for (const [h, width, t, col] of [
    [1, 3.91, 0.28, limestone],
    [6.02, 3.95, 0.18, ochre],
    [6.25, 4.06, 0.29, limestone],
    [8.43, 4.01, 0.12, shadow],
    [8.56, 4.21, 0.2, limestone],
    [8.75, 4.08, 0.15, ochre],
    [11.67, 3.97, 0.17, ochre],
    [11.86, 4.12, 0.16, limestone],
    [12.04, 4.32, 0.17, shadow],
  ] as const)
    box(u, h, v, width, t, width, col)
  for (let i = 0; i < 4; i++) {
    const a = i * side,
      g = face(u + 1.89 * Math.sin(a), v + 1.89 * Math.cos(a), a)
    arch(g, 0, 9.03, 10.54, 0.88, true)
    g.pane(0, 6.85, 7.96, 0.036, 1.72, '#e5bd8a', '#c99d72')
    for (const k of [-1, 1]) {
      g.box(k * 0.9, 7.4, 0.064, 0.102, 1.26, 0.12, limestone)
      g.box(0, 7.4 + k * 0.605, 0.064, 1.98, 0.11, 0.13, limestone)
    }
    for (const k of [-1, 1]) g.box(k * 1.56, 5.04, 0.034, 0.28, 6.63, 0.15, '#ffdfb2')
    if (i !== 2) arch(g, 0, 2.23, 4.41, 0.46, false, i === 0)
  }
  hip(u, v, 4.42, 4.42, 12.23, 13.48)
  box(u, 14.58, v, 0.18, 2.45, 0.17, '#fff5df')
  box(u, 15.01, v, 1.35, 0.18, 0.18, '#fff5df')

  // Keep the existing parking access intact. Mark only the threshold and
  // the planting near Calaveras. Ground patches follow the game terrain.
  function paving(u: number, v: number, w: number, d: number, color: string, grass = false) {
    const [x, z] = f.at(u, v)
    decor.paving.push({ x, z, w, d, yaw: -yaw, color, grass })
  }
  paving(-16.51, -15.62, 1.08, 9.45, '#bcaa94')
  paving(9, 1.57, 23.15, 7.81, '#718058', true)
  paving(-9.3, -0.87, 15.65, 12.73, '#aa926f', true)
  paving(-6.25, 4.21, 10.84, 2.72, '#665043')
  paving(-7.5, -6.42, 15.5, 2.94, '#655142')
  for (const [x, z, r] of [
    [-4, -7, 5],
    [6, -2, 5],
    [-11, -9, 4],
    [18, -17, 4],
    [-5.7, 4, 3.35],
  ])
    decor.shadows.push([...f.at(x, z), r])
  const shrub = (a: number, b: number, h: number, d: number) => {
    const [x, z] = f.at(a, b)
    batch.shape('shrub0', x, map.height(x, z) - 0.08, z, d, h, d, '#e5d08f', a)
  }
  for (let i = 0; i < 10; i++) shrub(-15.2 + i * 1.36, -6.95, 1.04 + (i % 4) * 0.17, 1.64)
  for (let i = 0; i < 5; i++) shrub(1 + i * 0.75, 1.34, 0.72 + 0.2 * (i % 3), 1.16)
  for (let i = 0; i < 10; i++) {
    const a = -10.48 + i * 0.965,
      b = 4.18 + 0.102 * i
    shrub(a, b, 0.59 + (i % 4) * 0.068, 1.16)
    for (let j = 0; j < 3; j++) {
      const [x, z] = f.at(a + Math.sin(i * 11 + j) * 0.37, b + 0.35 + 0.08 * Math.cos(i * 5 + j))
      batch.shape(
        'box',
        x,
        map.height(x, z) + 0.42 + 0.095 * Math.sin(i * 4 + j),
        z,
        0.13,
        0.12,
        0.1,
        ['#d25e54', '#f0ac5c', '#eb856b'][(i + j) % 3],
        i * 3 + j,
      )
    }
  }

  const wall = face(-5.92, 3.99, -0.11)
  wall.box(0, 0.89, 0, 8.25, 2.52, 0.55, plaster)
  wall.box(0, 1.44, 0, 6.02, 2.26, 0.6, plaster)
  wall.box(0, 2.51, 0, 6.12, 0.09, 0.71, ochre)
  wall.box(0, 2.62, 0, 6.23, 0.14, 0.79, limestone)
  wall.box(0, 0.77, 0, 8.61, 0.12, 0.79, limestone)
  wall.box(0, 0.35, 0, 8.56, 0.73, 0.74, '#99715b')
  wall.solid(0, 0, 8.56, 0.74)
  for (const k of [-1, 1]) {
    wall.box(k * 3.02, 1.67, 0.31, 0.16, 1.73, 0.13, limestone)
    wall.box(k * 3.61, 2.17, 0, 1.32, 0.16, 0.72, limestone)
    wall.box(k * 4, 0.91, -0.82, 0.63, 2.4, 2.22, plaster)
    wall.box(k * 4, 2.15, -0.82, 0.73, 0.15, 2.35, limestone)
    wall.solid(k * 4, -0.82, 0.63, 2.22)
    decor.lights.push([...wall.at(k * 1.74, 0.77), 1.7])
  }
  // The low wall is documented. The location of the lettering remains unconfirmed.
}
