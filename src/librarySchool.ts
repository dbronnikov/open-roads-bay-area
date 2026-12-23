import { halo } from './signs'
import { libraryBase, libraryXZ } from './librarySite'
import type { LibraryModel, Point, V } from './libraryModel'

const ivory = '#fff1d5',
  relief = '#e6d8be',
  shade = '#908077',
  bronze = '#524454',
  facade = '#ccb99f'
const axis = -0.11
const pi = Math.PI

export function librarySchool(m: LibraryModel) {
  const { add, box, slab, stone, glass, day, rod, stop, text } = m
  const plan: Point[] = [
    [-18.1, -27.5],
    [-18.1, -1.26],
    [-10.6, -1.26],
    [-10.6, -3.31],
    [10.38, -3.31],
    [10.38, -1.26],
    [17.9, -1.26],
    [17.9, -27.5],
  ]
  slab(plan, -0.98, 4.88, facade, '#ad9f93', true)
  // Low parapets, caps, hipped returns and a set-back flat centre roof.
  slab(
    [
      [-18.1, -27.5],
      [-18.1, -7.4],
      [17.9, -7.4],
      [17.9, -27.5],
    ],
    4.87,
    5.34,
    '#b5a38f',
    '#a39894',
  )
  for (let i = 0; i < plan.length - 1; i++) {
    const { bar, length } = m.edge(plan[i], plan[i + 1])
    bar(0.5, 0.005, 0.042, length, 0.16, 0.105, '#b3a291')
    bar(0.5, 3.76, 0.039, length, 0.1, 0.066, ivory)
    bar(0.5, 4.38, 0.083, length, 0.14, 0.19, shade)
    bar(0.5, 4.48, 0.12, length + 0.13, 0.098, 0.29, relief)
    bar(0.5, 4.585, 0.18, length + 0.35, 0.13, 0.45, ivory)
    bar(0.5, 4.68, 0.23, length + 0.45, 0.068, 0.49, relief)
    bar(0.5, 4.78, 0.29, length + 0.56, 0.14, 0.66, ivory)
    bar(0.5, 4.88, 0.31, length + 0.71, 0.067, 0.74, relief)
  }
  function disc(x: number, y: number, z: number, r: number, c: string, n = 20) {
    const at = (i: number): V => [x + Math.cos((i * 2 * pi) / n) * r, y + Math.sin((i * 2 * pi) / n) * r, z]
    for (let i = 0; i < n; i++) stone.tri([x, y, z], at(i), at(i + 1), c)
  }
  function globe(x: number, y: number, z: number, drop: number) {
    add('cylinder', x, y + drop / 2, z, 0.042, drop, 0.042, bronze)
    add('cylinder', x, y + 0.117, z, 0.18, 0.07, 0.18, bronze)
    for (const [r, h] of [
      [0.34, 0.17],
      [0.27, 0.27],
      [0.17, 0.32],
    ])
      add('cylinder', x, y, z, r, h, r, day ? '#fff6dc' : '#fff1bd', 0, true)
    if (!day) {
      const [a, b] = libraryXZ(x, z)
      halo(m.batch, a, y + libraryBase, b, 1.65, '#ffcb80', 0.66)
    }
  }
  function frame(x: number, z: number, y: number, w: number, h: number, glow = false) {
    box(x, y, z + 0.025, w + 0.17, h + 0.16, 0.09, shade)
    glass.panel(
      [x - w / 2, z + 0.078],
      [x + w / 2, z + 0.078],
      y - h / 2,
      y + h / 2,
      glow ? '#705453' : '#23283c',
      glow ? '#ffdb9a' : '#586375',
    )
    for (const s of [-1, 1]) {
      box(x + (s * (w + 0.067)) / 2, y, z + 0.097, 0.078, h + 0.14, 0.126, ivory)
      box(x, y + (s * (h + 0.066)) / 2, z + 0.11, w + 0.18, 0.078, 0.136, ivory)
    }
    box(x, y - h / 2 - 0.059, z + 0.131, w + 0.23, 0.079, 0.18, relief)
  }
  function grille(x: number, y: number, z: number, w: number) {
    for (const s of [-1, 1])
      rod([x - w / 2, y + (s * w) / 2, z], [x + w / 2, y - (s * w) / 2, z], 0.031, ivory)
    box(x, y, z, w, 0.038, 0.04, ivory)
    box(x, y, z, 0.039, w, 0.04, ivory)
  }
  // Each end pavilion has a four-light group with a single projecting
  // supported sill and five pilasters. The two-bay links sit 2 m back.
  for (const s of [-1, 1]) {
    const x = axis + s * 14.22
    stone.tri([x - 3.67, 4.885, -1.25], [x + 3.67, 4.885, -1.25], [x, 5.43, -1.25], facade)
    for (const side of [-1, 1]) {
      const a: V = [x + side * 3.67, 4.89, -1.25],
        b: V = [x, 5.43, -1.25]
      stone.quad(a, b, [x, 5.43, -7.5], [a[0], 4.89, -7.5], '#ad9b8a')
      rod(a, b, 0.055, relief)
    }
    for (const offset of [6.21, 8.86]) {
      const u = axis + s * offset
      frame(u, -3.31, 1.98, 0.885, 2.14)
      box(u, 2.19, -3.185, 0.92, 0.054, 0.068, ivory)
    }
    for (let j = 0; j < 4; j++) box(axis + 6.18 * s, 3.37 + 0.055 * j, -3.264, 0.32, 0.027, 0.024, shade)
    box(axis + 7.5 * s, 2.685, -3.154, 0.094, 0.075, 0.3, bronze)
    globe(axis + 7.5 * s, 2.82, -3.01, 0.08)
    for (let i = -2; i <= 2; i++) {
      const u = x + i * 1.24
      box(u, 2.645, -1.135, 0.235, 2.057, 0.25, ivory)
      box(u - 0.063, 2.65, -1.003, 0.032, 1.78, 0.027, relief)
      box(u + 0.063, 2.65, -1.003, 0.032, 1.78, 0.027, relief)
      for (const h of [1.66, 1.75, 3.55, 3.645]) box(u, h, -1.114, 0.345, 0.077, 0.36, relief)
      box(u, 1.1, -1.087, 0.31, 0.26, 0.32, relief)
      box(u, 1.225, -1.047, 0.42, 0.105, 0.416, ivory)
      if (i === 2) continue
      const f = u + 0.62
      frame(f, -1.26, 2.627, 0.818, 1.81, true)
      grille(f, 3.171, -1.133, 0.604)
      for (const y of [2.165, 2.811]) box(f, y, -1.12, 0.851, 0.044, 0.048, ivory)
      box(f, 2.275, -1.124, 0.036, 1.11, 0.055, ivory)
    }
    box(x, 1.418, -1.063, 5.61, 0.274, 0.424, relief)
    box(x, 1.579, -1.022, 5.78, 0.087, 0.52, ivory)
    box(x, 3.689, -1.122, 5.38, 0.11, 0.29, ivory)
    // Glazed end facing the entrance plaza and north link.
    const side = axis + s * 18.04
    for (let j = 0; j < 5; j++) {
      const z = -2.68 - j * 1.37
      glass.panel([side, z - 0.634], [side, z + 0.634], 0.49, 3.65, '#806049', '#ffe3a3')
      box(side, 2.07, z + 0.66, 0.115, 3.36, 0.108, ivory)
      for (const y of [0.54, 1.31, 2.63, 3.68]) box(side, y, z, 0.146, 0.077, 1.37, relief)
    }
    frame(axis + 2.82 * s, -3.31, 2.165, 0.739, 1.982)
    for (let k = 0; k < 3; k++) grille(axis + 2.82 * s, 1.53 + k * 0.644, -3.162, 0.625)
    box(axis + 2.82 * s, 3.245, -3.13, 1.198, 0.117, 0.377, ivory)
    for (const off of [-0.49, 0.49]) box(axis + 2.82 * s + off, 3.06, -3.16, 0.12, 0.315, 0.22, relief)
  }
  // Four tapered shafts on stepped plinths. Draw concentric volutes on
  // each scroll, leaving the actual openings below the entablature clear.
  for (const dx of [-4.11, -1.37, 1.37, 4.11]) {
    const x = axis + dx,
      z = -0.858
    const profile = [
      [0.19, 0.338],
      [0.239, 0.338],
      [0.25, 0.294],
      [0.294, 0.319],
      [0.347, 0.29],
      [0.367, 0.244],
      [0.426, 0.254],
      [0.448, 0.227],
      [1.71, 0.224],
      [3.733, 0.199],
      [3.762, 0.223],
      [3.807, 0.229],
      [3.83, 0.209],
      [3.889, 0.286],
      [3.961, 0.316],
    ]
    for (let i = 1; i < profile.length; i++) {
      const ring = (j: number, k: number): V => [
        x + profile[j][1] * Math.cos((k * pi) / 9),
        profile[j][0],
        z + profile[j][1] * Math.sin((k * pi) / 9),
      ]
      for (let k = 0; k < 18; k++)
        stone.quad(
          ring(i - 1, k),
          ring(i - 1, k + 1),
          ring(i, k + 1),
          ring(i, k),
          i === 2 || i === 10 ? relief : ivory,
        )
    }
    box(x, 0.145, z, 0.72, 0.11, 0.73, relief)
    box(x, 3.98, z, 0.678, 0.123, 0.533, ivory)
    box(x, 4.062, z, 0.771, 0.067, 0.664, ivory)
    for (const dir of [-1, 1]) {
      const u = x + dir * 0.246
      box(u, 3.938, z, 0.171, 0.151, 0.54, relief)
      disc(u, 3.922, z + 0.275, 0.129, ivory, 14)
      disc(u, 3.922, z + 0.281, 0.092, shade, 14)
      disc(u, 3.922, z + 0.286, 0.058, relief, 12)
      disc(u, 3.922, z + 0.294, 0.027, shade, 10)
    }
  }
  slab(
    [
      [axis - 4.43, -3.38],
      [axis - 4.43, -0.41],
      [axis + 4.43, -0.41],
      [axis + 4.43, -3.38],
    ],
    4.08,
    4.846,
    '#b29d88',
  )
  for (const [y, w, d, h, col] of [
    [4.12, 8.99, 3.16, 0.084, ivory],
    [4.187, 9.03, 3.24, 0.048, relief],
    [4.592, 9.09, 3.34, 0.071, ivory],
    [4.715, 9.21, 3.4, 0.166, shade],
    [4.834, 9.47, 3.59, 0.113, ivory],
    [4.925, 9.68, 3.75, 0.079, relief],
  ] as const)
    box(axis, y, -1.933, w, h, d, col)
  text(axis, 4.387, -0.385, 7.55, 0.424, ['MILPITAS GRAMMAR SCHOOL'], 0, true, true)
  for (let i = -15; i <= 15; i++) box(axis + 0.293 * i, 4.711, -0.184, 0.173, 0.19, 0.237, ivory)
  stone.tri([axis - 4.81, 4.957, -0.26], [axis + 4.81, 4.957, -0.26], [axis, 6.49, -0.26], '#e3ceb0')
  for (const s of [-1, 1]) {
    const peak: V = [axis, 6.49, -0.26],
      end: V = [axis + s * 4.81, 4.957, -0.26]
    stone.quad(end, peak, [axis, 6.49, -5.86], [end[0], 4.957, -5.86], '#71636a')
    stone.tri([axis, 6.49, -5.86], [end[0], 4.957, -5.86], [axis, 4.957, -5.86], shade)
    for (const [dy, dz, r, c] of [
      [-0.293, -0.177, 0.139, shade],
      [-0.167, -0.083, 0.096, relief],
      [-0.086, -0.043, 0.142, ivory],
      [0.006, -0.052, 0.064, relief],
    ] as const)
      rod([axis, 6.49 + dy, dz], [end[0], 4.957 + dy, dz], r, c)
    for (let i = 1; i < 14; i++) {
      const x = 0.301 * i
      box(axis + s * x, 6.124 - 0.318 * x, -0.141, 0.16, 0.203, 0.212, ivory)
    }
  }
  for (const [z, r, c] of [
    [-0.191, 0.399, ivory],
    [-0.181, 0.331, shade],
    [-0.17, 0.307, relief],
    [-0.157, 0.214, '#705f56'],
  ] as const)
    disc(axis, 5.515, z, r, c, 32)
  for (let i = -2; i < 3; i++)
    box(axis, 5.515 + 0.069 * i, -0.149, 0.398 - 0.042 * Math.abs(i), 0.027, 0.033, relief)
  // Recessed double doors, small pediment and three hanging globes.
  box(axis, 1.61, -3.248, 2.29, 3.053, 0.16, '#493131')
  for (const s of [-1, 1]) {
    const x = axis + 0.502 * s
    box(x, 1.52, -3.144, 0.984, 2.825, 0.085, '#874328')
    for (let j = 0; j < 4; j++) {
      const y = 0.563 + j * 0.607
      box(x, y, -3.09, 0.723, 0.53, 0.049, j ? '#402f36' : '#67352a')
      if (j)
        for (const k of [-1, 1])
          rod([x - 0.34, y + k * 0.25, -3.041], [x + 0.34, y - k * 0.25, -3.041], 0.036, '#ae6840')
    }
    box(axis + 0.118 * s, 1.281, -3.006, 0.058, 0.415, 0.134, '#e3b473')
    box(axis + 1.314 * s, 1.565, -3.1, 0.425, 2.92, 0.37, ivory)
    for (const y of [0.187, 0.291, 2.999, 3.109]) box(axis + 1.314 * s, y, -3.091, 0.58, 0.087, 0.44, relief)
    rod([axis, 3.767, -2.953], [axis + s * 1.688, 3.225, -2.953], 0.118, ivory)
  }
  box(axis, 3.18, -3.082, 3.34, 0.178, 0.431, ivory)
  stone.tri([axis - 1.61, 3.23, -3.02], [axis + 1.61, 3.23, -3.02], [axis, 3.75, -3.02], relief)
  for (let i = -7; i <= 7; i++) box(axis + 0.192 * i, 3.057, -2.889, 0.103, 0.109, 0.158, ivory)
  for (const x of [axis - 2.74, axis, axis + 2.74]) globe(x, 3.45, -1.824, 0.67)
  // Landing, front steps and the shallow accessible ramp along the south wall.
  box(axis, -0.28, -1.906, 9.31, 0.76, 3.092, '#b5a998')
  for (let i = 0; i < 4; i++) {
    const y = 0.089 - i * 0.096
    box(axis, y - 0.216, -0.197 + i * 0.374, 9.46, 0.432, 0.401, '#b8afa3')
    box(axis, y, 0.003 + i * 0.374, 9.497, 0.035, 0.054, '#decfbc')
  }
  stop(axis, -1.068, 9.38, 4.436)
  for (const u of [-4.46, 3.715]) {
    for (const [z, y] of [
      [-1.11, 1.039],
      [-0.337, 1.039],
      [1.28, 0.629],
    ])
      add('cylinder', u, y - 0.485, z, 0.054, 0.984, 0.054, bronze)
    rod([u, 1.04, -1.11], [u, 1.04, -0.337], 0.057, bronze)
    rod([u, 1.04, -0.337], [u, 0.63, 1.28], 0.057, bronze)
  }
  const start = axis + 4.62,
    end = 10.35
  stone.quad(
    [start, 0.101, -2.306],
    [end, -0.143, -2.306],
    [end, -0.143, 0.262],
    [start, 0.101, 0.262],
    '#c2b39f',
  )
  for (const z of [-2.31, 0.26]) {
    stone.quad([start, -0.73, z], [end, -0.73, z], [end, -0.143, z], [start, 0.101, z], shade)
    for (let i = 0; i <= 4; i++)
      add('cylinder', start + ((end - start) * i) / 4, 0.56 - 0.061 * i, z, 0.048, 0.95, 0.048, bronze)
    for (const y of [0.76, 1.032]) rod([start, y, z], [end, y - 0.244, z], 0.052, bronze)
    stop((start + end) / 2, z, end - start, 0.067)
  }
}
