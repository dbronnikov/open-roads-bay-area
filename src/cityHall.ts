import type { Batches } from './batch'
import type { Terrain } from './map'
import type { Flat } from './ground'
import type { Block } from './storefronts'
import { civicGarden } from './civicGarden'
import { civicPlaza } from './civicPlaza'
import { arc, at, civicModel, type Plan, type CivicModel } from './civicGeometry'

const stone = '#fff1d5',
  reveal = '#a48d82',
  rim = '#e4e0d8',
  bronze = '#aa8875'
const silver = '#e2e4ed',
  roof = '#979298',
  charcoal = '#454055'
const pi = Math.PI

// Profile measurements from the 2020 Santa Clara County point cloud.
// The two projecting wings have different curves. The tall crescent wraps
// the west half of the skylight and rises toward the glass lobby.
export function cityHall(batch: Batches, map: Terrain, decor: Flat, block: Block) {
  const m = civicModel(batch, map, block)
  const { add, solid, light, prism, bay, beam, label } = m

  // Project the cladding a little beyond its bed, leaving narrow recessed
  // joints. The lower courses pick up the cooler light beneath the bridge.
  function clad(
    a: Plan,
    b: Plan,
    lo: number,
    hi: number,
    nx: number,
    ny: number,
    color = stone,
    shade = '#e5d2bc',
  ) {
    const { point, w } = bay(a, b)
    solid.wall(a, b, lo, hi, reveal)
    for (let i = 0; i < nx; ++i) {
      const p = point(i / nx + 0.009 / w, 0.026),
        q = point((i + 1) / nx - 0.009 / w, 0.026)
      for (let j = 0; j < ny; ++j) {
        const h = (hi - lo) / ny
        solid.wall(p, q, lo + j * h + 0.01, lo + (j + 1) * h - 0.01, j ? color : shade, color)
      }
    }
  }

  // Mullions, deeper transoms, spandrels and graded reflections. All the
  // panes along an arc turn with their own bay, including the end returns.
  function curtain(
    a: Plan,
    b: Plan,
    rows: number[],
    n: number,
    kind: 'office' | 'ribbon' | 'lobby' | 'drum' = 'office',
  ) {
    const { point, bar, w } = bay(a, b)
    const lo = rows[0],
      hi = rows[rows.length - 1]
    const ribbon = kind === 'ribbon',
      lobby = kind === 'lobby'
    for (let i = 0; i < n; i++) {
      const p = point(i / n, 0.037),
        q = point((i + 1) / n, 0.037)
      for (let j = 1; j < rows.length; j++) {
        const bot = rows[j - 1],
          top = rows[j]
        const key = Math.floor(Math.abs(2.3 * p[0] + 0.7 * p[1])) + j * 5
        if (lobby && (a[1] > 0 || (i > 0 && i < 5))) {
          m.clear.wall(p, q, bot, top, '#647891', '#bbc6dc')
          continue
        }
        const warm = kind === 'drum' || (lobby ? key % 7 !== 2 : !ribbon && key % 9 < 2)
        const low = warm ? '#835a49' : ribbon ? '#182e43' : '#223146'
        const high = warm
          ? '#ffe6ae'
          : ribbon
            ? j === 1
              ? '#567077'
              : '#314863'
            : key % 4
              ? '#505f75'
              : '#67597a'
        const horizon = top - (top - bot) * (warm ? 0.19 : 0.32)
        m.glass.wall(p, q, bot, horizon, low, high)
        m.glass.wall(p, q, horizon, top, high, warm ? '#cb9260' : '#193149')
        if (warm && kind !== 'drum')
          bar((i + 0.5) / n, horizon + 0.04, 0.041, (w / n) * 0.74, 0.045, 0.025, '#fff6c5', true)
      }
      bar(i / n, (hi + lo) / 2, 0.058, lobby ? 0.047 : 0.065, hi - lo, 0.1, rim)
    }
    bar(1, (hi + lo) / 2, 0.058, 0.065, hi - lo, 0.1, rim)
    for (const y of rows) bar(0.5, y, 0.065, w + 0.03, lobby ? 0.042 : 0.065, 0.11, silver)
  }

  // Three-storey office slab, including open air below the cantilever.
  const front = (u: number) => 17.04 + 0.005 * u - 0.0105 * Math.max(0, -17 - u) ** 2
  const ribbon = Array.from({ length: 49 }, (_, i): Plan => {
    const u = -37.2 + (72.6 * i) / 48
    return [u, front(u)]
  })
  const band: Plan[] = [...ribbon, [35.4, -6.72], [-37.2, -6.72]]
  prism(band, 7.44, 13.47, '#897267', roof, '#ffe1b8')
  // Behind the continuous dark glass parapet is a lower flat roof.
  prism(band, 13.47, 14.46, '#394656', roof)
  for (let i = 1; i < ribbon.length; i++) {
    const a = ribbon[i - 1],
      b = ribbon[i]
    clad(a, b, 7.44, 9.99, 1, 2)
    curtain(a, b, [9.99, 12.13, 13.33, 14.47], 1, 'ribbon')
    if (b[0] > 14) continue
    const { bar, w, point } = bay(a, b)
    // Two banks of transverse blades between slim continuous rails.
    // Each diagonal stay returns to a mullion on the curved facade.
    for (const d of [0.23, 0.88, 0.99, 1.65]) bar(0.5, 11.84, d, w + 0.035, 0.089, 0.067, rim)
    for (let j = 0; j < 15; j++) {
      const t = (j + 0.5) / 15
      for (const d of [0.23, 0.99]) {
        const p = point(t - 0.022, d),
          q = point(t + 0.022, d)
        solid.quad(
          at(p, 11.817),
          at(q, 11.84),
          at(point(t + 0.022, d + 0.66), 11.84),
          at(point(t - 0.022, d + 0.66), 11.817),
          '#d2ddd8',
        )
      }
    }
    bar(0, 11.79, 0.84, 0.069, 0.105, 1.72, silver)
    beam(at(point(0, 0.08), 13.35), at(point(0, 1.62), 11.87), 0.042, silver)
  }

  // Clerestory and overhanging silver cornice.
  add('box', -1.1, 15.58, 4.66, 49.6, 3.13, 16.04, stone)
  add('box', -1.1, 17.19, 4.66, 50.7, 0.33, 16.94, rim)
  add('box', -1.1, 17.38, 4.66, 50.32, 0.06, 16.66, roof)
  curtain([-8.65, 12.73], [23.65, 12.73], [15.28, 16.47], 21, 'ribbon')
  curtain([23.6, -3.38], [-25.82, -3.38], [14.86, 15.96], 32, 'ribbon')
  for (const side of [-1, 1]) {
    const x = side < 0 ? -29.6 : 28.3
    const top = side < 0 ? 16.05 : 16.85
    // Roof equipment is mostly hidden by the louvred end screens.
    add('box', x, 15.03, 4.8, 4.1, 1.33, 10.1, '#807a83')
    for (let k = -1; k <= 1; k++) add('cylinder', x, 15.84, 4.8 + 3.25 * k, 2.04, 0.32, 2.04, '#545162')
    for (const end of [-1, 1]) {
      const u = x + end * 3.2
      add('box', u, (14.44 + top) / 2, 4.6, 0.12, top - 14.44, 14.3, charcoal)
      add('box', x, (14.44 + top) / 2, 4.6 + end * 7.1, 6.45, top - 14.44, 0.12, charcoal)
      for (let y = 14.5; y < top; y += 0.16) {
        add('box', u, y, 4.6, 0.24, 0.1, 14.37, '#afb2bc')
        add('box', x, y, 4.6 + end * 7.1, 6.62, 0.1, 0.24, '#afb2bc')
      }
    }
  }

  // West wing, punched openings and vertical slot beside the round pier.
  add('box', -26.4, 3.21, 2.64, 21.6, 8.45, 18.64, stone)
  add('box', -22.6, 2.29, 15.18, 14.1, 6.09, 8.42, stone)
  const left = -29.65,
    right = -15.55
  clad([left, 19.41], [right, 19.41], -0.24, 5.54, 13, 6)
  clad([right, 19.41], [right, 11.88], -0.24, 5.54, 7, 6)
  clad([left, 11.9], [left, 19.41], -0.24, 5.54, 7, 6)
  add('box', -22.6, 5.42, 15.2, 14.18, 0.23, 8.44, rim)
  add('box', -22.6, 5.56, 15.2, 13.94, 0.06, 8.22, roof)
  curtain([-26.15, 19.44], [-22.75, 19.44], [0.83, 2.54], 2)
  curtain([-20.01, 19.44], [-17.9, 19.44], [0.83, 2.54, 3.46, 4.36, 5.28], 1, 'ribbon')
  curtain([right + 0.03, 17.87], [right + 0.03, 15.02], [0.83, 2.54], 2)
  curtain([-36.75, 12.01], [-30, 12.01], [0.86, 2.46, 4.2, 5.85, 7.43], 4)
  curtain([-28.7, 12], [-19, 12], [5.5, 7.44], 5)
  add('cylinder', -18.94, 6.48, 15.42, 1.22, 2.05, 1.22, '#c7bdbe')
  // The middle of the entrance is set well back from the fascia.
  add('box', -11.33, 3.3, -0.6, 8.54, 8.23, 14.5, '#453c4b')
  // The entrance is transparent right through to the doors on the pond
  // side. Recess the mezzanine, desk, interior columns and inner vestibule.
  solid.floor(
    [
      [-10, -8],
      [7, -8],
      [7, 8],
      [-10, 8],
    ],
    0.017,
    '#c1a88f',
  )
  for (const x of [-2.45, 5.53]) {
    add('cylinder', x, 3.74, 1.7, 0.52, 7.6, 0.52, '#f7e2c5')
    add('box', x, 3.76, -0.41, 2.23, 0.33, 10.52, stone)
    add('box', x, 3.96, 4.92, 2.23, 0.09, 0.15, '#ffce7c', 0, true)
    add('box', x, 4.61, 4.83, 2.23, 0.081, 0.09, rim)
    for (let i = -1; i <= 1; i++) add('box', x + i, 4.19, 4.83, 0.051, 0.86, 0.051, rim)
  }
  add('box', 1.5, 3.72, -3.89, 11.92, 0.36, 2.91, stone)
  add('box', 1.5, 3.47, -2.48, 11.85, 0.08, 0.09, '#ffd891', 0, true)
  add('box', 1.5, 4.59, -2.53, 11.85, 0.07, 0.09, bronze)
  for (let k = -4; k <= 4; k++) add('box', 1.5 + k * 1.26, 4.22, -2.53, 0.036, 0.81, 0.036, rim)
  add('box', -1.78, 0.53, 2.85, 3.7, 1.08, 1.3, bronze)
  add('box', -1.78, 1.12, 2.85, 3.92, 0.12, 1.46, rim)
  for (const v of [2.33, 4.28]) {
    add('box', 1.88, 2.62, v, 5.34, 0.18, 0.47, bronze)
    for (let i = -2; i <= 2; i++) add('box', 1.88 + 1.29 * i, 1.32, v, 0.062, 2.6, 0.082, rim)
  }
  for (const x of [-1.22, 1.83, 4.88]) add('box', x, 6.68, 3, 0.081, 0.89, 0.081, bronze)
  for (const x of [-1.22, 1.83, 4.88]) add('cylinder', x, 6.19, 3, 0.62, 0.1, 0.62, '#fff6c6', 0, true)
  curtain([-5.8, 6.69], [6.57, 6.69], [0, 2.6, 3.82, 5.66, 7.45], 8, 'lobby')
  for (let i = -2; i <= 2; i++) {
    const u = 1.88 + i * 1.19
    add('box', u, 1.28, 6.93, 0.067, 2.56, 0.14, silver)
    if (i !== 2) add('box', u + 0.58, 1.09, 6.98, 1.14, 0.058, 0.11, bronze)
  }
  add('box', 1.88, 2.64, 6.87, 5.9, 0.22, 0.77, '#fff5cf', 0, true)
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 10; j++)
      add('cylinder', -14 + j * 2.14, 7.418, 10.4 + i * 2.67, 0.16, 0.055, 0.16, '#fff8cd', 0, true)

  // Cylindrical lobby, timber screen behind the curved glazing, and a
  // separate cantilevered half-ellipse of satin metal above it.
  const cx = -9.14,
    cz = 4.83
  const drum = arc(cx, cz, 6.45, 6.45, -pi, pi, 40)
  drum.pop()
  prism(drum, -0.36, 19.5, '#b59d88', roof)
  for (let i = 0; i < drum.length; i++) {
    const p = drum[i],
      q = drum[(i + 1) % drum.length]
    if (p[1] > 5.7) {
      curtain(p, q, [0, 1.45, 2.9, 4.35, 5.8, 7.45], 1, 'drum')
      if (p[0] < -5 && p[0] > -11.9) {
        const { bar, w } = bay(p, q)
        for (let j = 0; j < 42; j++) bar(0.5, 0.14 + j * 0.17, 0.054, w + 0.015, 0.038, 0.024, '#946543')
        bar(0, 3.69, 0.07, 0.085, 7.37, 0.14, '#d6b585')
      }
    }
    curtain(p, q, [17.35, 18.28, 19.38], 1, 'ribbon')
  }
  const disc = (r: number, lo: number, hi: number, col: string) => {
    const ring = arc(cx, cz, r, r, 0, 2 * pi, 48)
    ring.pop()
    prism(ring, lo, hi, col)
  }
  disc(6.6, 19.38, 19.82, rim)
  disc(6.46, 19.82, 19.9, roof)
  disc(4.1, 19.9, 21.32, '#6a879c')
  disc(4.22, 21.24, 21.49, rim)
  const lens = arc(cx, cz, 4.12, 4.12, 0, 2 * pi, 32)
  for (let i = 1; i < lens.length; i++) {
    const p = lens[i - 1],
      q = lens[i],
      tip: [number, number, number] = [cx, 21.85, cz]
    light.quad(at(p, 21.5), at(q, 21.5), tip, tip, '#8da5b9', '#f4dcb6')
    if (i % 2) beam(at(p, 21.54), tip, 0.065, silver)
  }
  const sail = arc(cx, cz, 12.48, 8.9, -pi, 0, 32)
  const back = arc(cx, cz, 12.12, 8.52, -pi, 0, 32)
  const cap = (u: number) => 22.72 + (u - cx) * 0.083
  for (let i = 1; i < sail.length; i++) {
    const a = sail[i - 1],
      b = sail[i],
      p = back[i - 1],
      q = back[i]
    const high = cap(a[0]),
      end = cap(b[0])
    solid.quad(at(a, 2.13), at(b, 2.13), at(b, end), at(a, high), '#977a72', '#cfae98')
    solid.quad(at(q, 2.12), at(p, 2.12), at(p, high), at(q, end), '#a28579')
    solid.quad(at(a, high), at(b, end), at(q, end), at(p, high), rim)
    solid.quad(at(p, 2.13), at(q, 2.13), at(b, 2.13), at(a, 2.13), bronze)
    const { bar, w } = bay(a, b)
    for (let y = 2.17; y < Math.min(high, end); y += 1.34)
      if (y < 7.44 || y > 16.9) bar(0.5, y, 0.02, w + 0.015, 0.022, 0.034, '#957569')
    if (i % 3 === 2) bar(0, (high + 2.14) / 2, 0.01, 0.024, high - 2.14, 0.04, '#997b71')
  }
  for (const i of [0, 32]) solid.wall(sail[i], back[i], 2.13, 22.72, '#d5bfad')
  // The deep top of the crescent wraps around, just clear of the skylight.
  const inner = arc(cx, cz, 6.65, 6.65, -pi, 0, 32)
  prism([...back, ...inner.reverse()], 17.22, 20.55, '#b69c91', '#b9a9a1')

  // Soft uplights at the edges of the entrance and beneath the canopy.
  for (const [x, z] of [
    [-15.22, 18.39],
    [6.32, 23.55],
    [6.39, 15.67],
    [-9.45, 11.63],
    [-3.9, 9.98],
  ]) {
    add('cylinder', x, 0.024, z, 0.31, 0.048, 0.31, '#e3cb9a')
    add('cylinder', x, 0.052, z, 0.19, 0.02, 0.19, '#fffbd1', 0, true)
  }
  // The right-hand wall follows a much larger radius than the rotunda.
  const edge = (u: number) => 27.56 - 0.0078 * u * u
  const curve = Array.from({ length: 21 }, (_, i): Plan => {
    const u = 6.92 + ((39.65 - 6.92) * i) / 20
    return [u, edge(u)]
  })
  prism([...curve, [35.4, -9.33], [6.35, -9.33]], -1.8, 9.72, '#b49e88', roof)
  for (let i = 1; i < curve.length; i++) {
    const a = curve[i - 1],
      b = curve[i]
    if (i <= 5) clad(a, b, -0.47, 9.98, 1, 9)
    else {
      curtain(a, b, [0.1, 1.1, 2.25, 3.85, 4.84, 5.82, 7.38, 8.36, 9.3], 1)
      const { bar, w } = bay(a, b)
      for (const h of [3.82, 7.35]) bar(0.5, h, 0.21, w + 0.02, 0.14, 0.5, rim)
    }
    const { bar, w } = bay(a, b)
    bar(0.5, 9.73, 0, w + 0.03, 0.49, 0.19, rim)
  }
  const corner = curve[0]
  clad([6.35, -9.33], corner, -0.47, 9.98, 24, 9)
  curtain([6.56, 16.3], [6.66, 21], [0.1, 2.54, 4.16, 5.94, 7.43], 3)
  curtain([8.64, edge(8.64) + 0.05], [9.24, edge(9.24) + 0.05], [0.98, 2.12, 3.28, 4.44, 5.6, 6.85], 1)
  label(11.78, 5.67, edge(11.78) + 0.12, 0.182, 4.61, 2.53, ['M I L P I T A S', 'C I T Y', 'H A L L'])
  curtain(curve[20], [35.4, -9.33], [0.2, 1.15, 3.86, 4.88, 7.44, 9.28], 14)
  for (const [a, b] of [
    [ribbon[48], [35.4, -6.72]],
    [[-37.2, -6.72], ribbon[0]],
  ] as [Plan, Plan][]) {
    clad(a, b, 7.44, 9.99, 13, 2)
    curtain(a, b, [9.99, 12.13, 13.33, 14.47], 12, 'ribbon')
  }
  curtain([-37.22, -6.72], [-37.22, 11.98], [0.3, 1.14, 3.76, 4.9, 6.95, 7.45], 11)
  rear(m, curtain, clad)
  civicPlaza(m, decor)
  civicGarden(m, decor)
  m.finish()
}

function rear(
  m: CivicModel,
  curtain: (a: Plan, b: Plan, rows: number[], n: number, kind?: 'office' | 'ribbon' | 'lobby') => void,
  clad: (a: Plan, b: Plan, lo: number, hi: number, nx: number, ny: number) => void,
) {
  const { add, prism, solid, bay } = m
  // The pond-side council chamber has a clipped corner and a shallow
  // sloping roof. The three roof lights are visible from the block view.
  const edge: Plan[] = [
    [-31, -6.65],
    [-31, -19.8],
    [-29, -22.7],
    [-26.2, -24.5],
    [-24, -24.9],
    [-9.9, -24.9],
    [-9.9, -6.65],
  ]
  const slope = (p: Plan) => 10.04 + (p[0] + 31) * 0.047
  prism(edge, -1.6, 9.9, stone)
  for (let i = 1; i < edge.length; i++) {
    const p = edge[i - 1],
      q = edge[i]
    const a = at(p, slope(p)),
      b = at(q, slope(q))
    const x = at([p[0], -6.57], slope(p)),
      z = at([q[0], -6.57], slope(q))
    solid.quad(a, b, z, x, '#b1acaa')
    solid.quad(at(p, 9.89), at(q, 9.89), b, a, rim)
    if (i < 6) {
      const { w } = bay(p, q)
      clad(q, p, -0.21, 9.91, Math.round(w / 1.47), 7)
      if (i < 5) curtain(q, p, [1.1, 3.11, 4.38, 7.91], Math.ceil(w / 1.77))
    }
  }
  for (let i = 0; i < 3; i++) {
    add('box', -15.5, 10.92, -20.68 + 4.16 * i, 1.84, 0.42, 1.28, rim)
    add('box', -15.5, 11.16, -20.68 + 4.16 * i, 1.6, 0.08, 1.09, '#69809b')
  }
  add('box', -8.23, 3.68, -15.83, 3.55, 10.18, 18.6, stone)
  add('box', -13.47, 3.67, -25.87, 14, 10.23, 1.61, stone)
  curtain([-6.48, -26.71], [-20.47, -26.71], [0.15, 2.2, 4.21, 6.54, 8.4], 9)
  curtain([-6.39, -7.61], [-6.39, -26.61], [0.1, 2.6, 4.38, 6.13, 8.4], 11)
  add('box', 14.8, 3.65, -8.03, 23, 11.25, 2.89, stone)
  curtain([35.17, -9.51], [3.34, -9.51], [0.73, 3.52, 4.88, 7.86, 9.11], 17)
  curtain([3.32, -7.91], [-6.39, -7.91], [0, 2.6, 4, 5.8, 7.41], 6, 'lobby')
  // Paired sliding doors on the terrace side, with a shallow metal hood.
  add('box', -0.81, 2.96, -8.74, 6.7, 0.16, 1.74, rim)
  add('box', -0.81, 2.85, -9.42, 6.32, 0.046, 0.21, '#ffdf97', 0, true)
  for (let k = -2; k <= 2; k++) add('box', -0.81 + k * 1.36, 1.42, -8.04, 0.08, 2.84, 0.13, rim)
  add('box', -0.81, 1.06, -8.07, 5.54, 0.081, 0.1, rim)
  const curved: Plan[] = Array.from({ length: 13 }, (_, i) => [5.8 + i * 1.55, -12.48 - 0.025 * i * i])
  prism([...curved, [25, -9.24], [5.8, -9.24]], -1.7, 4.85, stone, roof)
  for (let i = 1; i < curved.length; i++) {
    const a = curved[i],
      b = curved[i - 1]
    curtain(a, b, [0.68, 2.49, 4.46], 1)
    const { w, bar } = bay(a, b)
    bar(0.5, 4.89, 0, w + 0.08, 0.7, 0.29, stone)
  }
  add('box', -34.11, 3.21, -6.6, 6.2, 8.5, 0.32, stone)
  curtain([-31.05, -6.83], [-37.2, -6.83], [0.37, 2.78, 4, 6.66, 7.44], 4)
  clad([35.4, -6.72], [-37.2, -6.72], 7.46, 9.99, 47, 2)
  curtain([35.4, -6.72], [-37.2, -6.72], [9.99, 12.13, 13.33, 14.47], 48, 'ribbon')
}
