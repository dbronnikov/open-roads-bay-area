import type { LibraryModel, Point, V } from './libraryModel'

const steel = '#6b727b',
  trim = '#c5c2b7',
  shadow = '#4b4e58'

// The high point of the fabric skin moves about 4.5 m across the old
// courtyard. Sample transverse sections along that diagonal. The west
// edge is behind the pediment and the east one faces the straight ridge.
function courtyard({ stone, glass, rod, box, day }: LibraryModel) {
  const lo = 5.34
  function section(t: number): V[] {
    const crown = 2.15 - 4.55 * t
    return [-8.43, -6.35, -4.3, crown - 0.79, crown, crown + 0.79, 4.1, 6.16, 8.2].map((x): V => {
      const d = Math.abs(x - crown)
      const y = 8.67 - 0.188 * (Math.hypot(d, 0.55) - 0.55) + 0.0019 * d * d - 0.01 * Math.abs(x)
      return [x, y, -25.45 + 15.32 * t]
    })
  }
  const curb = ([x, , z]: V): V => [x, lo, z]
  const support = ([x, y, z]: V) => box(x, (y + lo) / 2, z, 0.074, y - lo, 0.074, trim)
  function edge(a: V, b: V) {
    glass.quad(curb(a), curb(b), b, a, '#373d4a', day ? '#789095' : '#92887e')
    rod(a, b, 0.107, trim)
  }
  let last = section(0)
  for (let i = 0; i <= 8; i++) {
    const row = section(i / 8)
    for (let j = 1; j < row.length; j++) {
      if (i) stone.quad(last[j - 1], last[j], row[j], row[j - 1], i % 2 ? '#e0e0de' : '#dddedc')
      if (!i || i === 8) edge(row[j - 1], row[j])
    }
    // Keep mullions evenly spaced below the diagonal membrane crown.
    if (!i || i === 8)
      for (let j = 1; j < 10; j++) {
        const x = -8.43 + (16.63 * j) / 10
        const k = row.findIndex((p) => p[0] >= x)
        const [a, b] = [row[k - 1], row[k]]
        support([x, a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]), a[2]])
      }
    for (const j of [0, row.length - 1]) {
      if (i) edge(last[j], row[j])
      support(row[j])
    }
    last = row
  }
}

// The gable and rooftop plant sit east of the tensile roof. The smaller
// end screens follow the two interruptions in the Winsor parapet.
function ridge({ stone, glass, box, rod }: LibraryModel) {
  for (const s of [-1, 1]) {
    const x = s * 6.95
    const a: V = [x, 6.2, -47.55],
      b: V = [x, 6.2, -27.55]
    stone.quad(a, b, [0, 8.46, -27.55], [0, 8.46, -47.55], '#808c99')
    stone.panel([x, -47.55], [x, -27.55], 4.42, 6.2, '#756e6c', '#c9b99f')
    rod(a, b, 0.127, steel)
    for (let i = 1; i < 10; i++) {
      const z = -47.55 + i * 2
      rod([0, 8.46, z], [x, 6.2, z], 0.044, '#99a0a6')
    }
  }
  box(0, 8.46, -37.55, 0.15, 0.1, 20.03, steel)
  for (const z of [-47.55, -27.55]) {
    stone.panel([-6.95, z], [6.95, z], 4.42, 6.2, '#b4a590')
    glass.tri([-6.95, 6.2, z], [6.95, 6.2, z], [0, 8.46, z], '#65727c')
    box(0, 6.19, z, 13.94, 0.13, 0.14, trim)
    for (const s of [-1, 1]) rod([s * 6.95, 6.2, z], [0, 8.46, z], 0.14, trim)
    for (let j = -4; j <= 4; j++) {
      const h = 2.26 - Math.abs(j) * 0.422
      box(j * 1.3, 6.2 + h / 2, z, 0.073, h, 0.08, trim)
    }
  }
  // Only the largest runs that break the skyline are retained.
  for (const [x, z, w, d, h] of [
    [-10.27, -35.3, 2.36, 8.94, 6.71],
    [-11.55, -43.41, 6.85, 2.04, 6.23],
    [-11.1, -48.1, 2.88, 1.8, 6.19],
    [7.7, -48.14, 3.52, 3.34, 6.15],
    [12.96, -49, 5.56, 2.39, 6.75],
  ]) {
    box(x, (h + 4.42) / 2, z, w, h - 4.42, d, '#898d90')
    box(x, h, z, w + 0.11, 0.096, d + 0.11, '#bdc0bc')
    for (let i = 1; i <= 3; i++) box(x, h - i * 0.17, z + d / 2, w - 0.26, 0.082, 0.04, shadow)
  }
  for (const x of [-11.71, 10.52]) {
    box(x, 5.56, -51.47, 12.68, 2.34, 0.125, shadow)
    for (let i = 0; i < 8; i++) box(x, 4.96 + i * 0.247, -51.51, 12.69, 0.122, 0.23, steel)
    for (let i = -3; i <= 3; i++) box(x + i * 2.1, 5.72, -51.51, 0.08, 2.03, 0.24, trim)
    box(x, 6.76, -51.47, 12.81, 0.11, 0.31, trim)
  }
}

export function libraryRoof(m: LibraryModel) {
  const { slab, box, glass, day, stop } = m
  courtyard(m)
  // Recess the two small service bays. The 7.1 m one-way drop-off lane
  // runs at z=-56.6. Keep even the low garden edges outside its width.
  const z = -51.81
  const plan: Point[] = [
    [-18.1, -27.5],
    [-18.1, z],
    [-8.76, z],
    [-8.76, -51.4],
    [-6.22, -51.4],
    [-6.22, z],
    [3.81, z],
    [3.81, -51.4],
    [5.82, -51.4],
    [5.82, z],
    [17, z],
    [17, -46.8],
    [17.9, -46.8],
    [17.9, -31.72],
    [21.62, -31.72],
    [21.62, -27.5],
  ]
  slab(plan, -0.85, 4.43, '#c3b49c', '#abaeb3', true)
  for (let i = 0; i < plan.length - 1; i++) {
    const { length, bar } = m.edge(plan[i], plan[i + 1])
    bar(0.5, 4.63, 0, length + 0.05, 0.53, 0.24, '#ac9d8c')
    bar(0.5, 4.93, 0, length + 0.09, 0.084, 0.32, trim)
  }
  ridge(m)
  for (const [x, w] of [
    [-7.49, 2.54],
    [4.815, 2.01],
  ]) {
    const sill = m.height(x, -51.81) + 0.039
    box(x, sill - 0.146, -51.7, w, 0.294, 0.69, '#aba296')
    box(x, sill + 1.43, -51.45, w - 0.05, 2.88, 0.16, shadow)
    for (const s of [-1, 1]) {
      const u = x + s * w * 0.23
      box(u, sill + 1.29, -51.54, w * 0.44, 2.57, 0.065, steel)
      glass.panel(
        [u - 0.16 * w, -51.591],
        [u + 0.16 * w, -51.591],
        sill + 0.55,
        sill + 2.38,
        '#233441',
        '#a49170',
      )
      box(x + s * 0.11, sill + 1.14, -51.63, 0.046, 0.38, 0.092, trim)
    }
    box(x, 2.98, -51.73, w + 0.12, 0.105, 0.74, steel)
    box(x, 2.915, -51.78, w * 0.55, 0.036, 0.15, day ? trim : '#ffe9c4', 0, !day)
  }
  for (const [a, b] of [
    [-18.1, -8.76],
    [-6.22, 3.81],
    [5.82, 17],
  ]) {
    const w = b - a,
      x = (a + b) / 2
    box(x, 2.82, z - 0.04, w - 0.05, 0.071, 0.094, '#a18e79')
    box(x, 3.93, z - 0.04, w - 0.05, 0.084, 0.094, trim)
    for (let i = 0; i < 6; i++) {
      const left = a + 0.28 + (i * (w - 0.56)) / 6,
        right = left + (w - 0.56) / 6
      glass.panel([left + 0.04, z - 0.052], [right - 0.04, z - 0.052], 2.89, 3.82, '#394451', '#838c89')
      box(left, 3.36, z - 0.067, 0.087, 1.05, 0.12, steel)
    }
    box(b - 0.28, 3.36, z - 0.067, 0.087, 1.05, 0.12, steel)
    box(x, 0.14, z - 0.59, w - 0.12, 1.04, 1.18, '#908677')
    stop(x, z - 0.59, w - 0.12, 1.18)
    const n = Math.ceil(w / 1.4)
    for (let i = 0; i < n; i++) {
      const u = a + ((i + 0.5) * w) / n
      m.add(
        'cylinder',
        u,
        0.91,
        z - 0.61,
        (w / n) * 1.2,
        i % 3 === 1 ? 0.65 : 0.55,
        1.08,
        i % 2 ? '#486145' : '#526849',
        0.2 * i,
      )
    }
  }
}
