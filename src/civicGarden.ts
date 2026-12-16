import type { Flat } from './ground'
import { civicXZ } from './civicSite'
import { arc, at, landing, mix, type CivicModel, type Plan } from './civicGeometry'

// The campus pond wraps around the circular overlook. Its waterline stays
// level even where the survey surface drops away from the lobby terrace.
export function civicGarden(m: CivicModel, decor: Flat) {
  const { batch, solid, light, prism, height, bay, barrier, add, beam } = m
  const stone = '#efdbc4',
    edge = '#af9490',
    walk = '#d8c1aa'
  const pi = Math.PI
  const pool = -0.49,
    deck = -0.145
  const center: Plan = [17.95, -30.62]
  const circle = (r: number) => arc(...center, r, r, 0, 2 * pi, 40).slice(0, -1)
  // Shoreline traced in the same metre grid as the two rear wings. Let
  // the circular paving project into the basin to form the curved inlet.
  const shore: Plan[] = [
    [-30.3, -35.4],
    [-30.3, -38.1],
    [-29.75, -40],
    [-28.6, -41.5],
    [-25.95, -43.65],
    [-24, -44.48],
    [-20.6, -44.84],
    [-19.34, -45.63],
    [-17.5, -48.64],
    [-15.79, -50.5],
    [-13.87, -51.75],
    [-12.01, -52.41],
    [-9.91, -52.66],
    [-7.5, -52.47],
    [-5.14, -51.78],
    [-3.34, -50.82],
    [-1.22, -49.13],
    [0.07, -47.22],
    [2.6, -43.8],
    [4.2, -42.37],
    [6.69, -41.15],
    [9.21, -40.77],
    [13.37, -40.35],
    [15.8, -39.5],
    [18.75, -37.35],
    [19.43, -28.55],
    [15.1, -23.22],
    [10.27, -24.51],
    [5.1, -25.91],
    [1.1, -26.64],
    [-2.8, -26.77],
    [-6.63, -26.14],
    [-14.9, -26.34],
    [-17.03, -26.43],
    [-15.1, -27.84],
    [-14.45, -28.89],
    [-14.67, -30.05],
    [-15.49, -30.75],
    [-16.75, -30.93],
    [-18.07, -30.2],
    [-20.3, -28.34],
    [-22.75, -27.17],
    [-25.13, -27.07],
    [-27.32, -27.65],
    [-29, -29.66],
    [-29.99, -32.31],
  ]
  m.water.floor(shore, pool, '#315568')
  // Low coping and a planted bank on the far side, with a narrower walk
  // set back from the water along the north bank.
  const bank = (i: number, d: number): Plan => {
    const n = shore.length
    const a = shore[(i + n - 1) % n],
      b = shore[(i + 1) % n]
    const angle = Math.atan2(b[1] - a[1], b[0] - a[0])
    return [shore[i][0] + d * Math.sin(angle), shore[i][1] - d * Math.cos(angle)]
  }
  for (let i = 0; i < shore.length; i++) {
    const j = (i + 1) % shore.length
    const a = shore[i],
      b = shore[j],
      c = bank(i, 0.37),
      d = bank(j, 0.37)
    solid.wall(a, b, -1.97, deck, '#665969', edge)
    solid.quad(at(a, deck), at(b, deck), at(d, deck), at(c, deck), stone)
    solid.wall(d, c, -1.94, deck, edge)
    const { point, w, angle } = bay(a, b)
    barrier(...point(0.5), w, 0.45, angle)
    if (i <= 23 || i >= 42) {
      const p = bank(i, 5.4),
        q = bank(j, 5.4)
      const g = bank(i, 1.28),
        h = bank(j, 1.28)
      const k = bank(i, 2.95),
        l = bank(j, 2.95)
      const y = deck - 0.09
      solid.quad(at(c, y), at(d, y), at(h, y), at(g, y), '#598465', '#455f51')
      solid.quad(at(g, y), at(h, y), at(l, y), at(k, y), walk)
      solid.quad(
        at(k, y),
        at(l, y),
        at(q, height(...q) - 0.03),
        at(p, height(...p) - 0.03),
        '#598465',
        '#455f51',
      )
    }
  }
  // A wide landing at the lobby, a walk along the chamber and the
  // link out to the east drives are at three slightly different grades.
  const apron: Plan[] = [
    [-6.52, -7.65],
    [5.93, -7.65],
    [5.93, -13.96],
    [3.85, -14.15],
    [3.85, -20.53],
    [1.07, -20.56],
    [1.07, -26.66],
    [-2.8, -26.77],
    [-6.52, -26.14],
  ]
  prism(apron, -1.43, 0, edge, walk)
  const pass: Plan[] = [
    [0.71, -13.79],
    [10.14, -14.56],
    [15.73, -16.45],
    [22.22, -20.06],
    [28.78, -20.8],
    [34.32, -26.4],
    [31.7, -36.14],
    [26.39, -36.41],
    [23.8, -28.76],
    [18.21, -24.75],
    [11.64, -22.37],
    [3.16, -20.48],
    [0.71, -20.48],
  ]
  prism(pass, -1.55, -0.075, edge, '#decbba')
  // The strip of planting widens where the walk curves away from the wing.
  const border: Plan[] = [
    [5.85, -12.27],
    [15.73, -13.35],
    [24.45, -15.79],
    [25.8, -20.45],
    ...pass.slice(1, 4).reverse(),
    [5.85, -14.24],
  ]
  prism(border, -1.25, -0.14, edge, '#547558')
  for (let i = 0; i < 26; i++) {
    const u = 6.54 + i * 0.69
    const v = -13.26 - 0.0106 * (u - 5.8) ** 2 + 0.115 * Math.sin(i * 1.1)
    const [x, z] = civicXZ(u, v)
    batch.shape(
      'shrub' + (i % 2),
      x,
      landing - 0.24,
      z,
      0.71,
      0.78 + 0.11 * Math.cos(i * 1.75),
      0.64,
      '#a5c390',
      i,
    )
  }
  prism(
    [
      [-31.3, -20.08],
      [-28.3, -23.56],
      [-19.67, -26.56],
      [-15.95, -29.63],
      [-16.96, -30.14],
      [-24.5, -26.31],
      [-30.68, -24.91],
      [-34.3, -22],
    ],
    -1.21,
    -0.115,
    edge,
    walk,
  )
  for (let j = 0; j < 10; j++) {
    const u = -5.74 + j * 1.05
    add('box', u, 0.002, -14.12, 0.023, 0.014, 12.19, '#a49594')
  }
  for (let j = 0; j < 10; j++) {
    const v = -8.14 - j * 1.86
    add('box', v < -20.5 ? -2.73 : -1.36, 0.004, v, v < -20.5 ? 7.44 : 9.98, 0.014, 0.029, '#a49594')
  }
  for (let i = 0; i < 11; i++) {
    const u = 5.3 + i * 1.47
    const a: Plan = [u, -14.96 - 0.14 * i - 0.064 * i * i]
    const b: Plan = [u - 1.15, -20.46 - 0.17 * i - 0.029 * i * i]
    beam(at(a, -0.072), at(b, -0.072), 0.026, '#af9d97')
  }
  // Paved crescent around the round lawn, with radial cut joints and
  // a segmented seat wall at its inner edge.
  prism(circle(6.86), -1.9, -0.089, '#b09890', stone)
  prism(circle(6.52), -0.115, -0.067, edge, walk)
  prism(circle(4.56), -0.097, 0.023, edge, '#557c5e')
  const inner = circle(4.64),
    outer = circle(6.51)
  for (let i = 0; i < inner.length; i += 2) beam(at(inner[i], -0.061), at(outer[i], -0.061), 0.026, '#9a847c')
  for (let i = 0; i < inner.length; i++) {
    if (i % 10 > 7) continue
    const { bar, w } = bay(inner[i], inner[(i + 1) % inner.length])
    bar(0.5, 0.105, 0, w + 0.012, 0.36, 0.32, '#b59b86')
    bar(0.5, 0.315, 0, w + 0.024, 0.084, 0.49, stone)
  }
  barrier(...center, 7.13, 7.13)
  const link: Plan[] = [
    [-1.15, -26.73],
    [1.1, -26.61],
    [5.27, -25.87],
    [10.34, -24.46],
    [14.85, -23.12],
    [20.37, -24.59],
  ]
  for (let i = 1; i < link.length; i++) {
    const { point, w, bar } = bay(link[i - 1], link[i])
    bar(0.5, -0.48, 0.89, w + 0.35, 0.77, 1.86, walk)
    bar(0.5, -0.08, 0.02, w + 0.14, 0.13, 0.32, stone)
    for (const t of [0, 0.5]) beam(at(point(t), -0.09), at(point(t), 0.87), 0.052, '#7a737c')
    for (const y of [0.25, 0.52, 0.88])
      beam(at(point(0), y), at(point(1), y), y === 0.88 ? 0.075 : 0.035, '#b1acb2')
  }
  const bed: Plan[] = [
    [0.97, -20.29],
    [4.27, -20.28],
    [11.64, -22.14],
    [14.37, -23.39],
    [10.21, -23.66],
    [5.13, -25.07],
    [0.97, -25.48],
  ]
  prism(bed, -1.48, -0.132, '#9a8673', '#637b5f')
  for (let i = 0; i < 23; i++) {
    const u = 1.54 + 0.46 * i
    const v = -23.98 + 0.047 * i + 0.095 * Math.cos(2.53 * i)
    const [x, z] = civicXZ(u, v)
    batch.shape(
      'shrub' + (i % 2),
      x,
      landing - 0.21,
      z,
      0.43,
      0.54 + 0.21 * Math.cos(2.8 * i),
      0.49,
      '#c7ddad',
      i,
    )
  }
  // Water glints beneath both aerators and the warm, vertical window
  // reflections break up into short streaks near the terrace.
  for (const [u, v] of [
    [-23.8, -32.15],
    [-2.17, -36.83],
  ]) {
    for (let i = 0; i < 4; i++) {
      const r = 0.37 + i * 0.47
      const ring = arc(u, v, r, r, -0.45 + i * 0.57, 4.79 + i * 0.57, 27)
      for (let k = 1; k < ring.length; k++) {
        const a = ring[k - 1],
          b = ring[k]
        light.quad(
          at(a, pool + 0.018),
          at(b, pool + 0.018),
          at(mix(b, [u, v], 0.047), pool + 0.018),
          at(mix(a, [u, v], 0.047), pool + 0.018),
          i < 2 ? '#9bcdd1' : '#51828b',
        )
      }
    }
    for (let i = 0; i < 13; i++) {
      const t = (i * 2 * pi) / 13,
        h = 0.59 + 0.2 * Math.cos(i * 3.7)
      const jet = (r: number, y: number): Plan => [u + r * Math.cos(t) + y * 0.03, v + r * Math.sin(t)]
      for (let j = 0; j < 5; j++) {
        const p = (f: number) => at(jet(0.64 * f, f), pool + 4 * f * (1 - f) * h)
        beam(p(j / 5), p((j + 1) / 5), 0.043, '#a0d6de')
      }
    }
  }
  for (let i = 0; i < 47; i++) {
    const z = -27.5 - 5.91 * Math.pow(((i * 13) % 47) / 47, 2),
      x = -0.9 + ((i * 17) % 19) * 0.29
    const len = 0.19 + 0.54 * Math.sin(i * 13.2) ** 2,
      y = pool + 0.012
    light.quad(
      [x, y, z],
      [x + len, y, z],
      [x + len * 0.9, y, z + 0.064],
      [x - 0.15, y, z + 0.064],
      i % 4 ? '#798087' : '#bb9682',
    )
  }
  for (const [u, v] of [
    [-5.76, -26.97],
    [-7.5, -29.22],
    [-10.69, -31.56],
    [-14.68, -33.44],
    [-18.8, -34.37],
    [-22.74, -34.32],
  ]) {
    add('cylinder', u, pool + 0.105, v, 0.12, 0.21, 0.12, '#8da5b9')
    add('cylinder', u, pool + 0.223, v, 0.19, 0.073, 0.19, '#ffdc9a', 0, true)
  }
  const lamps: Plan[] = [
    [-33, -24],
    ...[4, 9, 14, 20, 23].map((i) => bank(i, 1.03)),
    [26.83, -30.17],
    [22.13, -22.46],
    [11.24, -21.88],
  ]
  for (const [u, v] of lamps) {
    const [x, z] = civicXZ(u, v)
    decor.lights.push([x, z, 3.35])
    const base = height(u, v) - 0.15
    const y = Math.max(-0.24, base),
      top = y + 1.93
    add('cylinder', u, (top + base) * 0.5, v, 0.084, top - base, 0.084, '#6c6a79')
    add('cylinder', u, y + 2.04, v, 0.23, 0.28, 0.23, '#ffe1a2', 0, true)
    add('cylinder', u, y + 2.22, v, 0.55, 0.075, 0.55, '#b6adad')
  }
}
