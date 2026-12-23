import type { Lot } from './map'
import type { Front, Model, Point } from './campusGeometry'
import { high, office, south } from './campusSites'

const navy = '#153971',
  blue = '#24639a',
  gold = '#ffca4e',
  stone = '#e1d3b7'
const pearl = '#eee8d9',
  charcoal = '#353548'

// Continuous horizontal sun shades and paired lites at the one-storey wings.
function ribbon(f: Front, w: number, h: number, color: string) {
  const n = Math.max(1, Math.floor(w / 5.3)),
    pitch = w / n
  f.pane(0, -2, 1, 0.029, w, '#695f6d', '#a7a09b')
  f.box(0, h - 0.55, 0.18, w, 0.17, 0.41, color)
  for (let i = 0; i < n; i++) {
    const a = pitch * (i + 0.5) - w / 2
    f.glass(a, pitch * 0.72, 1.13, 2.85, 3, color, 0.08, i % 3 ? 6 : 3)
    f.box(a, 2.97, 0.41, pitch * 0.84, 0.12, 0.87, pearl)
    f.box(a, 2.91, 0.82, pitch * 0.84, 0.19, 0.13, color)
  }
}

function marquee(m: Model, x: number, z: number, yaw: number, mhs: boolean) {
  const f = m.frame(x, z, yaw),
    w = mhs ? 5.9 : 4.9,
    y = mhs ? 3.35 : 2.81
  const color = mhs ? navy : blue
  f.box(0, 0.06, 0, w + 0.58, 0.51, 1.22, '#af9f92')
  if (mhs) f.box(0, 1, 0, 1.02, 2.24, 0.52, navy)
  else for (const a of [-1.85, 1.85]) f.box(a, 1, 0, 0.27, 2.34, 0.29, blue)
  f.solid(0, 0, w + 0.58, 1.22)
  f.box(0, y, 0, w + 0.22, 2.49, 0.61, color)
  f.box(0, y + 1.25, 0, w + 0.41, 0.13, 0.78, pearl)
  f.box(0, y + 0.39, 0, w + 0.12, 0.08, 0.71, mhs ? gold : pearl, true)
  for (const turn of [0, Math.PI]) {
    const side = m.frame(x, z, yaw + turn)
    side.lettering(
      0,
      y + 0.81,
      0.32,
      w,
      0.72,
      mhs ? 'MILPITAS HIGH SCHOOL' : 'WELLER ELEMENTARY',
      color,
      mhs ? gold : pearl,
    )
    side.lettering(
      0,
      y - 0.39,
      0.32,
      w - 0.18,
      1.35,
      mhs ? 'T R O J A N S' : 'M U S T A N G S',
      mhs ? '#191e39' : '#efe3c8',
      mhs ? gold : navy,
    )
  }
  f.bed(0, 0.98, w + 0.32, 1.02)
  m.shade(x, z, w * 0.56)
}

function theatre(m: Model, lot: Lot) {
  // The OSM north tip intersects a parking aisle. Inset just this corner.
  // The 2022 image predates construction. Retain the mapped envelope
  // and fit the proposed parapet heights and two masses inside that outline.
  const p: Point[] = lot.ring.slice(),
    y = lot.base!
  p[0] = [-1561.6, -1900.74]
  p[5] = [-1542.48, -1911.75]
  p[6] = [-1560.25, -1903.1]
  const first = m.flat([p[0], p[1], p[4], p[5], p[6]], y, 8.2, '#dbc8b0', '#bec1c6', charcoal)
  const wing = m.flat([p[1], p[2], p[3], p[4]], y, 4.93, stone, '#b9bcc1', navy)
  const stage: Point[] = [
    [-1558.3, -1899.6],
    [-1546.6, -1864.2],
    [-1525.2, -1877.9],
    [-1543.6, -1907.6],
  ]
  const fly = m.flat(stage, y, 16.45, '#94868c', '#cecbd0', '#514d5b', 8.17)
  for (const f of fly) {
    const n = Math.ceil(f.w / 1.12)
    for (let i = 0; i < n; i++) {
      const u = ((i + 0.5) / n - 0.5) * f.w
      f.pane(
        u,
        8.22,
        16.21,
        0.083,
        f.w / n - 0.036,
        i % 4 ? '#625665' : '#695966',
        i % 4 ? '#b8adab' : '#ab9690',
      )
      f.box(u, 12.25, 0.14, 0.045, 7.94, 0.24, '#aca1a2')
    }
  }
  // A folded glass lobby wraps the bend in Escuela Parkway.
  const front = first[2],
    width = front.w
  front.glass(0, width - 0.42, 0.19, 7.58, Math.round(width / 1.56), charcoal, 0.14, 7)
  front.box(0, 3.58, 0.23, width, 0.21, 0.32, navy)
  front.box(0, 7.76, 0.39, width + 0.25, 0.48, 0.95, '#d7d1c8')
  for (let i = -4; i <= 4; i++) front.box(i * 4.28, 4.01, 0.49, 0.13, 7.56, 0.71, '#d9dee3')
  for (let i = -1; i <= 1; i++) front.doors(-5 + i * 2.93, 0.39, navy)
  front.canopy(-5, 0.36, 14.62, 3.88, 3.45, navy, pearl)
  front.box(-5, 3.92, 4.15, 14.6, 0.94, 0.29, navy)
  front.lettering(-5, 3.95, 4.31, 14.45, 0.91, 'P E R F O R M I N G   A R T S   C E N T E R', navy)
  front.box(-5, 3.42, 4.32, 14.6, 0.069, 0.088, gold, true)
  front.paving(-5, 5.5, 18, 11.65)
  front.paving(-5, 10, 5.3, 11)
  for (const k of [-1, 1]) {
    front.bed(-5 + k * 9, 4.6, 3)
    front.glow(-5 + k * 4.35, 3.09, 3.74)
  }
  for (const f of [first[3], first[0]]) {
    f.glass(0, f.w - 0.8, 1, 4.56, Math.ceil(f.w / 2.4), charcoal)
    f.box(0, 5, 0.36, f.w, 0.46, 0.86, stone)
  }
  const band = wing[2]
  band.glass(0, band.w - 0.35, 0.94, 4.47, Math.floor(band.w / 1.55), charcoal)
  const top = m.flat(
    [
      [-1546.52, -1855.6],
      [-1537, -1820],
      [-1507.15, -1827.9],
      [-1520.43, -1869.3],
    ],
    y,
    8.68,
    pearl,
    '#c8c7ca',
    '#776e75',
    4.87,
  )
  for (const f of [band, top[2]]) {
    const w = f.w,
      upper = f === top[2],
      n = Math.round(w / (upper ? 1.32 : 3.1))
    for (let i = 0; i < n; i++) {
      const u = w * ((i + 0.5) / n - 0.5)
      if (upper) f.pane(u, 4.96, 8.54, 0.09, w / n - 0.047, '#a29287', i % 3 ? '#eee8e3' : '#e2d9d5')
      else f.box(u, 2.53, 0.45, 0.22, 4.6, 0.92, i % 4 ? '#e5d7bd' : navy)
    }
  }
  band.box(0, 4.62, 0.66, band.w + 0.23, 0.28, 1.49, pearl)
  band.box(0, 4.42, 1.37, band.w, 0.1, 0.12, navy)
  for (const u of [-19, 1, 21]) band.bed(u, 3, 14.5, 2.2)
  band.paving(0, 1.06, band.w, 2.13)
  band.rail(-3, 6.5, 48, navy, 1.08)
  ribbon(wing[1], wing[1].w - 0.3, 4.93, navy)
  for (const [x, z] of [
    [-1543, -1886],
    [-1530, -1849],
    [-1518, -1849],
  ])
    m.shade(x, z, 16)
}

export function milpitas(m: Model, buildings: Map<number, Lot>) {
  theatre(m, buildings.get(high)!)
  for (const id of [office, south]) {
    const b = buildings.get(id)!,
      y = b.base!
    const faces = m.flat(b.ring, y, 4.87, '#f6f1de', '#ced0d5', navy)
    for (const [i, f] of faces.entries()) {
      if (f.w < 5.75 || (id === office && i >= 14 && i <= 24)) continue
      ribbon(f, f.w - 0.22, 4.87, navy)
    }
    if (id === office)
      for (const [i, j] of [
        [14, 18],
        [20, 25],
      ]) {
        const f = m.edge(b.ring[j], b.ring[i], y)
        if (i === 14) {
          f.glass(0, 15.8, 0.44, 3.38, 10, navy)
          f.doors(0, 0.2, navy)
          f.canopy(0, 0.12, 16.4, 3.4, 3.41, navy, navy, 4)
          f.box(0, 3.95, 3.37, 16.34, 1.05, 0.32, navy)
          f.lettering(0, 3.96, 3.55, 15.96, 1.02, 'M I L P I T A S   H I G H   S C H O O L', navy, gold)
          f.box(0, 3.43, 3.57, 16.38, 0.1, 0.09, gold, true)
          f.paving(0, 4.82, 19.4, 10.6)
          f.paving(0, 9, 5.2, 8)
          for (const a of [-6.72, 6.72]) f.bed(a, 5, 7.45)
          f.glow(0, 3.07, 2.81)
        } else ribbon(f, f.w - 0.18, 4.87, navy)
      }
    const roof = m.frame(id === office ? -1480 : -1437, id === office ? -1751 : -1685, 0.28, y)
    for (const u of [-5, 0, 5]) {
      roof.box(u, 5.33, 0, 2.8, 0.9, 2.1, '#9a9598')
      roof.box(u, 5.82, 0, 2.96, 0.1, 2.3, '#e3ddd6')
    }
  }
  const line = m.frame(-1464, -1752, 1.846)
  line.rail(1, 8, 18, navy, 1.61)
  line.paving(0, 3, 21, 2.9)
  marquee(m, -1426, -1754, 2.65, true)
  for (const [x, z, h] of [
    [-1527, -1901, 10],
    [-1504, -1841, 9],
    [-1491, -1828, 11],
    [-1471, -1803, 8],
    [-1453, -1750, 9],
  ])
    m.tree(x, z, h, 'cypress', h * 0.83)
}

export function elementary(m: Model, lot: Lot) {
  // The mapped estimate is one 7.89 m extrusion. The publicly visible
  // wing is a single storey. Keep its deep notches and slightly step the roof.
  const y = 18.69,
    p = lot.ring
  const faces = m.flat(p, y, 4.78, '#f3dfb7', '#c5c4c2', blue)
  for (const [i, f] of faces.entries()) {
    if (f.w < 6.7 || i === 17) continue
    ribbon(f, f.w - 0.4, 4.78, blue)
  }
  const wing = m.frame(-1919, -2507, 0.206, y)
  wing.box(0, 5.12, 0, 45, 1.08, 15.4, '#e8d8b4')
  wing.box(0, 5.71, 0, 45.4, 0.18, 15.68, '#d1cfc6')
  for (const [i, j] of [
    [11, 9],
    [15, 21],
    [19, 13],
    [25, 26],
    [31, 43],
  ]) {
    const f = faces[i]
    for (let k = -1; k <= 1; k++) {
      f.box((k * j) / 3, 5.08, -6, 2.8, 0.64, 2.23, '#a9a2a3')
      f.box((k * j) / 3, 5.41, -6, 2.98, 0.11, 2.42, '#dad7d3')
    }
  }
  const f = faces[17]
  f.glass(0, 8.18, 0.65, 3.65, 6, blue)
  f.doors(0, 0.19, blue)
  f.paving(0, 7.5, 8.6, 15.2)
  f.canopy(0, 0, 8.4, 10.8, 3.28, blue, blue, 2)
  for (let i = 1; i < 4; i++)
    for (const a of [-3.74, 3.74]) {
      f.box(a, 1.33, 2.62 * i, 0.16, 3.86, 0.16, blue)
      f.solid(a, 2.62 * i, 0.16, 0.16)
    }
  f.box(0, 3.55, 10.78, 8.5, 0.65, 0.22, blue)
  f.lettering(0, 3.57, 10.91, 4.6, 0.63, 'O F F I C E', blue)
  f.glow(0, 2.92, 10)
  const gate = m.frame(-1910.48, -2444, 0.34)
  gate.paving(0, -1.24, 79, 3.2)
  for (const i of [-1, 1]) {
    gate.bed(i * 8, -3.34, 9)
    gate.rail(i * 22, -2.82, 15.5, blue, 1.17)
  }
  const marker = m.frame(-1904.5, -2449.25, 0.25)
  marker.box(0, 0.19, 0, 5.35, 0.8, 1.1, '#9f897c')
  marker.box(0, 1.13, 0, 4.88, 1.36, 0.77, '#c3b4a5')
  marker.box(0, 1.86, 0, 5.12, 0.15, 0.93, '#ddd2c3')
  marker.lettering(0, 1.15, 0.395, 4.65, 1.23, 'JOSEPH WELLER|ELEMENTARY SCHOOL', '#cfc0a6', '#242949')
  marker.solid(0, 0, 5.35, 1.1)
  marker.bed(0, 1.16, 5.43, 1.1, 0.5)
  marquee(m, -1923.5, -2419.8, -0.13, false)
  const pole = m.frame(-1918, -2446, 0.3)
  m.batch.shape('cylinder', ...pole.pt(0, 5.8, 0), 0.128, 12, 0.128, '#c5ccd1')
  pole.box(0, 0.2, 0, 0.63, 0.82, 0.63, '#938b85')
  pole.solid(0, 0, 0.64, 0.64)
  // Place the stars on the same folded planes as the striped cloth.
  const flag = (n: number, row: number, offset = 0) => {
    const k = Math.floor(n),
      t = n - k
    const depth = 0.24 * ((1 - t) * Math.sin(k * 1.49) + t * Math.sin((k + 1) * 1.49))
    return pole.pt(0.06 + 0.34 * n, 11.53 - 0.112 * row - 0.043 * n, depth + offset)
  }
  for (let j = 0; j < 13; j++)
    for (let k = 0; k < 8; k++)
      m.shell.quad(
        flag(k, j),
        flag(k + 1, j),
        flag(k + 1, j + 1),
        flag(k, j + 1),
        k < 3 && j < 7 ? navy : j % 2 ? pearl : '#af3c44',
      )
  for (let j = 0; j < 9; j++)
    for (let i = 0; i < 6 - (j % 2); i++) {
      const n = (i + 0.5 + 0.5 * (j % 2)) * 0.5,
        r = 0.62 + j * 0.72
      for (const d of [-0.006, 0.006])
        m.light.quad(
          flag(n - 0.084, r, d),
          flag(n, r - 0.226, d),
          flag(n + 0.084, r, d),
          flag(n, r + 0.226, d),
          pearl,
        )
    }
  // Narrow marked bays between the existing curved approach and the grass verge.
  const bays = m.frame(-1909, -2432.95, 0.329)
  bays.paving(0, 0, 34.3, 5.44, '#575668')
  bays.paving(0, 2.67, 34.4, 0.14, '#bcb5ac')
  for (let i = -6; i <= 6; i++) bays.paving(i * 2.8, 0, 0.14, 5.1, '#d2cac0')
  for (const [x, z, h] of [
    [-1943, -2441, 8],
    [-1924, -2444, 10],
    [-1895, -2452, 9],
    [-1888, -2453, 6],
  ])
    m.tree(x, z, h)
  m.frame(-1881, -2453, 0.18).paving(0, 0, 24, 26, '#595664')
}
