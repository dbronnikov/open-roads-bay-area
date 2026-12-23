import { vertex, type LibraryModel, type Point, type V } from './libraryModel'

const metal = '#898896',
  seam = '#54556a',
  frame = '#363d49',
  stone = '#e5cdb0',
  cap = '#c4bcb8'
export function libraryWings(m: LibraryModel) {
  const { box, rod, slab, edge, glass, text, day, stop } = m
  // Projected standing-seam fascia, folded in plan. The caps, soffit
  // and the pitched roof behind each segment share the same edge.
  function fold(a: Point, b: Point, h: number, k: number, back: number, depth = 0.9) {
    const e = edge(a, b),
      n = Math.ceil(e.length / 0.475)
    const height = (t: number) => h + (k - h) * t
    const at = (t: number, d: number, off = 0) => vertex(e.p(t, d), height(t) + off)
    const far = (t: number, off = 0): V => [e.p(t)[0], height(t) + off, back]
    m.stone.quad(at(0, 0, -depth), at(1, 0, -depth), at(1, 0), at(0, 0), seam, metal)
    m.stone.quad(at(0, 0), at(1, 0), far(1), far(0), '#797989')
    m.stone.quad(at(0, 0, -depth), at(1, 0, -depth), far(1, -depth), far(0, -depth), '#b3a090')
    for (const t of [0, 1]) m.stone.quad(at(t, 0, -depth), at(t, 0), far(t), far(t, -depth), metal)
    rod(at(0, 0.035), at(1, 0.035), 0.091, cap)
    rod(at(0, 0.012, -depth), at(1, 0.012, -depth), 0.048, seam)
    for (let i = 0; i <= n; i++) {
      const t = i / n
      e.bar(t, height(t) - depth * 0.5, 0.012, 0.021, depth, 0.028, seam)
      if (i % 2 === 0) rod(at(t, 0, 0.012), far(t, 0.012), 0.021, metal)
      if (i % 5 === 2)
        e.bar(t, height(t) - depth - 0.016, -0.93, 0.153, 0.027, 0.133, day ? '#ddd4c0' : '#fff7ce', true)
    }
  }
  // Curtain wall, including clerestories beneath the asymmetric ridges.
  function windows(
    a: Point,
    b: Point,
    lo: number,
    h: number,
    k: number,
    n: number,
    levels: number[],
    tower = false,
  ) {
    const { p, bar, length } = edge(a, b)
    const rise = (t: number) => h + (k - h) * t
    for (let i = 0; i < n; i++) {
      const t = i / n,
        v = (i + 1) / n
      const warm = i % 5 !== 1
      const rows = [lo, ...levels]
      for (let j = 0; j < rows.length; j++) {
        const y = rows[j]
        const y1 = rows[j + 1] ?? rise(t),
          y2 = rows[j + 1] ?? rise(v)
        const high = tower && y > 3.4
        const tint = day
          ? '#365265'
          : high
            ? ['#4d414e', '#8b6767', '#716279', '#675874'][i % 4]
            : warm
              ? '#84624e'
              : '#55576b'
        const top = day
          ? '#6995a9'
          : high
            ? ['#956358', '#d19668', '#c296b0', '#727ba1'][i % 4]
            : warm
              ? '#ffda97'
              : '#bdac90'
        glass.quad(
          vertex(p(t, 0.043), y),
          vertex(p(v, 0.043), y),
          vertex(p(v, 0.043), y2),
          vertex(p(t, 0.043), y1),
          tint,
          top,
        )
      }
    }
    for (let i = 0; i <= n; i++) {
      const t = i / n,
        y = rise(t)
      bar(t, (lo + y) / 2, 0.076, tower ? 0.061 : 0.098, y - lo, 0.132, frame)
      if (tower && i % 2 === 0) bar(t, (lo + y) / 2, 0.176, 0.038, y - lo, 0.072, metal)
    }
    for (const y of [lo, ...levels])
      bar(0.5, y, 0.098, length, tower && y > 3.5 ? 0.117 : 0.074, 0.117, frame)
    rod(vertex(p(0, 0.09), h), vertex(p(1, 0.09), k), 0.099, frame)
  }
  // North reading wing and its upper ribbon of glass. The ground wall is
  // almost two metres behind the roof edge on the oblique Main frontage.
  const na: Point = [-50.38, -4.69],
    nb: Point = [-24.44, -6.93]
  const north: Point[] = [
    na,
    nb,
    [-24.44, -10],
    [-18.1, -10],
    [-18.1, -46.02],
    [-31, -46.02],
    [-31, -48.74],
    [-35, -48.74],
    [-35, -50.6],
    [-43, -51.72],
    [-47.6, -50.43],
    [-47.6, -48.7],
    [-50.38, -48.7],
    [-50.38, -22.5],
    [-52.15, -22.5],
    [-53.3, -16.1],
    [-52.1, -14.7],
    [-50.38, -14.7],
  ]
  slab(north, -0.85, 6.73, '#d4c3b0', seam, true)
  slab(north, 6.72, 8.052, frame, metal)
  slab(
    north.slice(4, 13).concat([
      [-50.38, -23.5],
      [-18.1, -23.5],
    ]),
    8.05,
    9.28,
    metal,
    '#988f8d',
  )
  const face = edge(na, nb)
  windows(na, nb, 5.365, 8.72, 7.992, 16, [6.07, 7.55])
  face.bar(0.5, 5.235, 0.19, face.length, 0.235, 0.498, cap)
  for (const t of [0.214, 0.677]) {
    const w = 4.9 / face.length
    windows(face.p(t - w / 2, 0.147), face.p(t + w / 2, 0.147), 0.44, 4.017, 4.017, 4, [1.03, 3.236])
    for (const side of [-1, 1]) {
      face.bar(t + (side * w) / 2, 2.208, 0.266, 0.177, 3.739, 0.62, '#744634')
      face.bar(t + (side * w) / 2, 2.208, 0.581, 0.08, 3.739, 0.084, '#b05a41')
    }
    face.bar(t, 4.099, 0.284, 5.12, 0.158, 0.982, cap)
    face.bar(t, 0.385, 0.206, 5.1, 0.152, 0.66, '#a5998c')
  }
  for (const [a, b] of [
    [[-50.38, -14.7], na],
    [
      [-50.38, -45],
      [-50.38, -22.5],
    ],
    [nb, [-24.44, -10]],
    [
      [-24.44, -10],
      [-18.1, -10],
    ],
  ] as [Point, Point][])
    windows(a, b, 5.35, 8.1, 8.1, Math.ceil(edge(a, b).length / 1.92), [6.22, 7.56])
  fold([-52.06, -2.82], [-34.4, -4.32], 9.55, 9.27, -24.6)
  fold([-34.4, -4.32], [-22.32, -5.35], 9.27, 8.84, -24.6)
  fold([-22.32, -8.43], [-16.06, -8.54], 8.84, 7.57, -25.3)
  for (const [x, z, w, d, h] of [
    [-40, -38.4, 6.7, 13.72, 2.73],
    [-22.6, -43.21, 9.01, 5.6, 3.02],
    [-24.8, -34, 5.92, 7.26, 3.27],
    [-31.3, -35.8, 3.34, 14.78, 2.21],
    [-30, -26.6, 11.32, 2.41, 2.92],
  ]) {
    box(x, 9.24 + h / 2, z, w, h, d, '#a9a2a0')
    box(x, 9.24 + h, z, w + 0.14, 0.122, d + 0.14, cap)
    for (let i = 0; i < 9; i++) box(x, 9.59 + 0.19 * i, z + d / 2 + 0.03, w - 0.24, 0.071, 0.071, metal)
  }
  // South wing. The bronze entry doors sit left of the inscribed wall.
  const a: Point = [17.9, -10.38],
    b: Point = [21.17, -10.62],
    c: Point = [32.23, -11.98]
  const d: Point = [48.97, -4.84],
    e: Point = [54.1, -5.94]
  const south: Point[] = [
    a,
    b,
    c,
    d,
    e,
    [54.1, -11.94],
    [69.47, -10.83],
    [69.47, -24.9],
    [67.82, -24.9],
    [67.82, -27.45],
    [17.9, -27.5],
  ]
  slab(south, -0.91, 5.69, stone, '#8f8892', true)
  slab([[17.9, -24.7], [31.5, -24.7], [31.5, -11.95], b, a], 5.685, 6.78, frame)
  windows(a, b, 0.16, 7.17, 7.95, 2, [1.08, 3.11, 3.53, 5.48])
  windows(b, c, 0.16, 7.95, 5.79, 7, [1.08, 3.11, 3.53, 5.48])
  const entry = edge(b, c)
  entry.bar(0.5, 3.289, 0.139, entry.length, 0.321, 0.211, frame)
  const center = 4.11 / 7
  for (const off of [-1, 0, 1])
    entry.bar(center + (off * 1.045) / entry.length, 1.65, 0.203, 0.096, 3.007, 0.237, '#62626b')
  for (const y of [0.3, 1.02, 2.913])
    entry.bar(center, y, 0.218, 2.117, y === 1.02 ? 0.062 : 0.181, 0.184, '#838289')
  for (const off of [-1, 1]) {
    entry.bar(center + (off * 0.125) / entry.length, 1.38, 0.365, 0.045, 0.45, 0.078, cap)
    entry.bar(center + (off * 0.525) / entry.length, 1.242, 0.271, 0.133, 0.128, 0.02, '#aa5d3f')
  }
  entry.bar(center, 0.152, 0.314, 2.336, 0.058, 0.591, cap)
  const front = edge(c, d)
  windows(c, d, 3.25, 5.69, 5.69, 11, [4.61])
  front.bar(0.5, 3.241, 0.064, front.length, 0.12, 0.12, frame)
  const signWidth = 7.24
  front.bar(signWidth / 2 / front.length, 2.576, 0.082, signWidth, 0.47, 0.101, '#c9b192')
  const [sx, sz] = front.p(3.295 / front.length, 0.152)
  text(sx, 2.568, sz, 5.998, 0.433, ['MILPITAS PUBLIC LIBRARY'], front.yaw)
  const [tx, tz] = front.p(1.863 / front.length, 0.096)
  text(tx, 2.085, tz, 3.034, 0.305, ['160 North Main Street'], front.yaw, false, true)
  for (const t of [0.052, 0.079]) {
    front.bar(t, 1.084, 0.053, 0.346, 0.193, 0.111, cap)
    front.bar(t, 1.085, 0.121, 0.262, 0.053, 0.025, frame)
  }
  for (let i = 0; i < 3; i++) {
    const t = (signWidth + 1.68 + i * 3.56) / front.length,
      w = 2.22 / front.length
    windows(front.p(t - w * 0.5, 0.315), front.p(t + w * 0.5, 0.315), 0.261, 2.9, 2.9, 2, [0.98, 2.381])
    for (const s of [-1, 1]) front.bar(t + s * w * 0.54, 1.49, 0.197, 0.142, 2.842, 0.561, '#847571')
    front.bar(t, 2.982, 0.278, 2.594, 0.159, 0.762, cap)
  }
  windows(d, e, 0.64, 5.77, 5.77, 3, [1.47, 3.29, 4.62])
  fold([16.33, -8.6], [21.1, -8.85], 8.02, 8.77, -25)
  fold([21.1, -8.85], [32.25, -9.9], 8.77, 6.62, -25)
  fold([32.25, -9.9], [49.3, -2.75], 6.62, 6.62, -26.9)
  fold([49.3, -2.75], [54.1, -4.0], 6.62, 6.62, -26.9)
  slab(
    [
      [54.1, -10.94],
      [70.54, -10.53],
      [70.54, -25.29],
      [67.82, -25.29],
      [67.82, -27.45],
      [54.1, -27.45],
    ],
    5.52,
    6.36,
    metal,
    '#948c91',
  )
  windows([69.47, -10.84], [69.47, -24.9], 3.758, 5.53, 5.53, 8, [4.08])
  for (let i = 0; i < 2; i++) {
    const x = 42.46 + i * 5.09,
      z = -18.83 - i * 0.6
    box(x, 7.261, z, 4.773, 1.504, 2.124, metal, -0.14)
    box(x, 8.057, z, 5.025, 0.148, 2.435, cap, -0.14)
    box(x + 0.162, 7.351, z + 1.077, 4.469, 1.197, 0.057, '#516277', -0.14, true)
  }
  // Five-sided lantern. The high front parapet returns to a lower roof
  // behind it. This crest is above the baked whole-building percentile.
  const left: Point = [54.1, -3.92],
    tip: Point = [62.98, -0.72],
    right: Point = [69.47, -4.25]
  const back: Point = [69.47, -10.83],
    corner: Point = [54.1, -12.129]
  slab([left, tip, right, back, corner], -0.83, 12.87, stone, '#b6aca6', true)
  for (const [a, b] of [
    [left, tip],
    [tip, right],
    [corner, left],
  ]) {
    const side = edge(a, b)
    const count = Math.round(side.length / 1.2)
    windows(
      a,
      b,
      0.449,
      14.613,
      14.613,
      count,
      [1.16, 2.65, 3.589, 5.57, 6.97, 8.34, 9.63, 10.92, 12.29, 13.63],
      true,
    )
    for (const h of [3.47, 6.986, 10.912]) {
      side.bar(0.5, h, 0.18, side.length + 0.165, 0.212, 0.307, frame)
      side.bar(0.5, h + 0.116, 0.229, side.length, 0.032, 0.29, metal)
    }
    side.bar(0.5, 14.672, -0.242, side.length + 0.31, 0.166, 0.858, cap)
    side.bar(0.5, 13.742, -0.42, side.length, 1.81, 0.195, seam)
    for (let i = 0; i <= count; i++) side.bar(i / count, 8.984, 0.176, 0.052, 11.135, 0.091, metal)
  }
  m.stone.quad(vertex(right, 12.85), vertex(back, 12.85), vertex(back, 13.77), vertex(right, 14.704), stone)
  m.stone.quad(vertex(back, 12.85), vertex(corner, 12.85), vertex(corner, 14.67), vertex(back, 13.77), stone)
  text(69.502, 12.44, -6.035, 2.708, 2.06, ['MILPITAS', 'PUBLIC', 'LIBRARY'], Math.PI * 0.5)
  for (const x of [59.45, 63.95]) box(x, 13.394, -7.12, 2.32, 1.048, 2.29, cap)
  for (const z of [-6.93, -15.15, -23.25]) {
    box(69.621, 3.201, z, 0.36, 0.207, 0.305, frame)
    box(69.612, 3.081, z, 0.34, 0.083, 0.287, '#ffe9ac', 0, true)
  }
  // The projecting lower window bays carry their own low collision.
  for (let i = 0; i < 3; i++)
    stop(...front.p((signWidth + 1.68 + i * 3.56) / front.length, 0.218), 2.57, 0.43, front.yaw)
}
