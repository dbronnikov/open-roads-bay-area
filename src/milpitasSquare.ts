import type { Batches } from './batch'
import type { Flat } from './ground'
import type { Lot, Terrain } from './map'
import type { Block } from './storefronts'
import {
  koiBasin,
  base,
  cap,
  clay,
  coping,
  iron,
  plaster,
  site,
  squareModel,
  trim,
  west,
  yaw,
  type Face,
} from './squareModel'

// OSM w26448796. Existing perimeter and gallery blockers are retained at their
// v15 positions. The two planted beds sit off the Barber/Bellew drive lanes.
const ids = new Set([129081203, 129081204, 129081223, 129081224, 129081225])
const stone = '#e4d4be',
  shadow = '#6d5652',
  roof = '#845c56',
  amber = '#ffe4b3'

// Bay boundaries follow the measured tower centers rather than the directory's
// equal spacing. A single sign serves 218's paired openings and 232/236.
function court(f: Face) {
  const { box, panel } = f
  const ends = [0, 9.2, 15.55, 21.9, 30.5, 36.05, 41.6, 53, 59.6, 67.9, 77.5, 83.55, 89.18]
  arcade(f, ends, 5.34, new Set([4, 5, 6, 9]))
  const bay = (i: number) => (ends[i] + ends[i + 1]) / 2
  f.gable(bay(0), 9.3, 7.19, 9.46, 8.9, 1.68, '#e9d9c6')
  f.gable(bay(3), 8.8, 6.18, 8.02, 7, 1.67, '#bbc4b1')
  f.gable(bay(6), 11.55, 6.22, 8.06, 7.2, 1.72, '#ddcbb8')
  f.gable(bay(9), 9.74, 7.27, 9.42, 8.1, 1.72, '#cebda8')
  for (const i of [4, 5]) {
    const u = bay(i)
    f.add('hip', u, 3.26, 1.4, 5.04, 0.72, 1.98, iron)
    box(u, 3.24, 2.35, 5.05, 0.14, 0.12, '#4e4849')
  }
  for (const u of [bay(6) - 2.7, bay(6) + 2.7]) f.pier(u)
  for (const u of [41.6, bay(6) - 2.7, bay(6) + 2.7, 53]) {
    for (const k of [-1, 1])
      for (const j of [0, 1]) box(u + k * 0.077, 3.61 + j * 0.159, 1.612, 0.135, 0.13, 0.039, '#247473')
  }
  // Slate trim, circular recess on the tea bay and slit on the high center.
  for (const [u, h, r] of [
    [bay(3), 6.94, 0.32],
    [bay(6), 6.95, 0.18],
    [bay(0), 8, 0.42],
  ]) {
    const disk = (depth: number, radius: number, col: string) => {
      f.box(u, h, depth, radius * 1.46, radius * 1.46, 0.06, col)
      f.box(u, h, depth, radius * 1.8, radius * 0.91, 0.058, col)
      f.box(u, h, depth, radius * 0.91, radius * 1.8, 0.058, col)
    }
    disk(2.055, r + 0.12, cap)
    disk(2.092, r, shadow)
  }
  box(bay(6), 6.68, 2.095, 0.31, 0.58, 0.06, shadow)
  // A high, recessed red mullion grid on the 232 gable.
  const u = bay(9)
  box(u, 6.68, 1.99, 6.75, 1.47, 0.16, '#67494c')
  for (let i = -6; i <= 6; i++) {
    const extra = (6 - Math.abs(i)) * 0.19
    box(u + i * 0.525, 6.65 + extra * 0.5, 2.14, 0.095, 1.54 + extra, 0.11, '#ba5549')
  }
  for (const h of [6, 6.69, 7.38]) box(u, h, 2.14, 6.56, 0.11, 0.12, '#bd584c')
  f.rake(u, 7.36, 2.15, 6.45, 1.12, 0.14, clay)
  // Only these installations have both a suite record and face evidence.
  // 232 is omitted from the directory but the two City sign permits cover it.
  // Keep these explicit, like the roof survey. lot.suites is only populated
  // later, when the district streaming pass starts.
  panel('shanghai', bay(4), 4.52, 1.691, 4.88, 1.26)
  panel('pot', bay(6), 5.06, 1.79, 7.93, 1.62)
  panel('bento', bay(8), 4.51, 1.68, 5.15, 1.36)
  panel('bedding', u, 4.98, 1.8, 5.8, 1.38)
  for (const d of [-1, 1]) {
    const p = u + d * 2.64
    box(p, 2.91, 0.96, 0.035, 0.65, 0.04, iron)
    f.add('cylinder', p, 2.55, 0.96, 0.46, 0.25, 0.46, clay)
    f.shape('shrub0', p, 2.58, 0.96, 0.75, 0.41, 0.8, '#ffe8bc')
    for (let i = -1; i <= 1; i++)
      box(p + 0.17 * i, 2.68 + 0.052 * i, 1.25, 0.13, 0.14, 0.13, i ? '#da4b73' : cap)
  }
}

// Move the mullions, piers and arches out of a single flat plane. Arcade
// posts fit within the original walk, including the short pavilion returns.
function arcade(f: Face, ends: number[], height: number, square?: Set<number>, inset = false) {
  const { box, arch, panel } = f
  const width = ends.at(-1)! - ends[0],
    u = ends[0] + width / 2
  const front = inset ? 0.64 : 1.58
  const cornice = height - 0.07
  box(u, 1.49, 0.036, width, 3.84, 0.167, iron)
  box(u, 3.79, front * 0.24, width, 1.06, front * 0.52, shadow)
  box(u, (4 + height) / 2, front - 0.336, width, height - 4, 0.64, plaster)
  function corniceRun(center: number, w: number) {
    box(center, cornice, front - 0.23, w, 0.18, 0.91, trim)
    box(center, height + 0.05, front - 0.18, w, 0.12, 1.02, coping)
  }
  if (square) {
    for (const [lo, hi] of [
      [9.2, 21.9],
      [30.5, 41.6],
      [53, 67.9],
      [77.5, width],
    ])
      corniceRun((lo + hi) / 2, hi - lo)
  } else corniceRun(u, width + 0.06)
  box(u, 4.76, front - 1.88, width, Math.max(0.32, (height - 4.54) * 1.5), 2.57, stone)
  if (!inset) f.walk(ends[0], ends.at(-1)!)
  for (let i = 0; i < ends.length - 1; i++) {
    const x = ends[i],
      w = ends[i + 1] - x,
      t = x + w / 2
    const court = !!square
    const style = court
      ? (
          [
            'dining',
            'cafe',
            'bamboo',
            'blinds',
            'dining',
            'specials',
            'dining',
            'blinds',
            'dining',
            'drapes',
            'drapes',
            'cafe',
          ] as const
        )[i]
      : (['cafe', 'shop', 'blinds', 'bamboo', 'dining', 'blinds'] as const)[i % 6]
    if (w > 7.6 || (i % 3 === 0 && w >= 5.6)) {
      const flank = (w - 2.56) / 2
      panel('door', t, 1.63, 0.18, 2.56, 3.08)
      for (const k of [-1, 1]) panel(style, t + (k * (flank + 2.56)) / 2, 1.63, 0.18, flank - 0.04, 3.08)
    } else panel(style, t, 1.63, 0.18, w - 0.04, 3.08)
    box(t, 3.11, 0.36, Math.min(w - 1, 2.18), 0.05, 0.24, amber, true)
    box(x, 1.52, 0.17, 0.098, 3.28, 0.18, trim)
    if (square?.has(i)) box(t, 3.59, front - 0.225, w, 0.845, 0.45, plaster)
    else arch(t, w, 3.18, 0.785, front)
    if (inset) {
      box(x + 0.12, 1.51, 0.4, 0.42, 3.76, 0.48, stone)
      box(x + 0.12, 0.42, 0.4, 0.45, 1.03, 0.51, clay)
    } else if (i > 0) f.pier(x, 1.18)
  }
  // Guard the corner glazing at the ends of the canopy.
  for (const x of [ends[0] + 0.23, ends.at(-1)! - 0.23]) box(x, 1.48, 0.18, 0.46, 3.9, 0.52, plaster)
}

function bays(f: Face, w: number, count: number, height = 5.45, inset = false) {
  arcade(
    f,
    Array.from({ length: count + 1 }, (_, i) => (w * i) / count),
    height,
    undefined,
    inset,
  )
}

export function milpitasSquare(batch: Batches, map: Terrain, decor: Flat, block: Block) {
  const { frame, finish, shell } = squareModel(batch, map)
  const reserve = (x: number, z: number, a: number, w: number) =>
    block(x + Math.sin(a) * 0.84, z + Math.cos(a) * 0.84, w, 1.68, a)
  function build(lot: Lot) {
    shell(lot)
    const id = lot.osmId
    const edge = (i: number, j = i + 1) => {
      const [x, z] = lot.ring[i],
        [u, v] = lot.ring[j % lot.ring.length]
      return frame(x, z, Math.atan2(z - v, u - x))
    }
    if (id === 129081204) {
      reserve(-2918.52, 1358.88, -1.1432, 62)
      reserve(-2995.5, 1333.8, 0.42, 82)
      reserve(-3000.2, 1308, -2.703, 86)
      const row = edge(1)
      court(row)
      for (let i = 0; i < 8; i++) decor.shadows.push([...row.pos(5.58 + i * 11.12, 1.3), 1.55, -row.a, 5.45])
      const [x, z] = row.pos(44.5, 3.3)
      decor.paving.push({ x, z, w: 89.1, d: 5.88, yaw: -row.a, color: '#91857f' })
      for (const u of [6, 18.3, 33.1, 47.3, 64, 72.7]) decor.lights.push([...row.pos(u, 1.5), 4.25])
      bays(edge(2), 24.29, 3, 6.45, true)
      const shops = edge(3)
      arcade(shops, [0, 10.75, 17.13, 23.8, 29.87, 35.65, 43.29, 50.18, 56.83, 64.12, 73.42], 5.55)
      // Two raised bays on the long return have no verified facade lettering.
      for (const [u, w] of [
        [5.51, 11.1],
        [42.7, 10.82],
      ])
        shops.gable(u, w, 5.57, 7.21, 7.4, 1.73, stone)
      pavilion(14.96, 4.33, 16.17, 7.5, 11.55)
      // Low service walk along the rear. No speculative reverse signage.
      const rear = frame(-3000.2, 1308, -2.703)
      rear.box(0, 3.34, 0.68, 86, 0.26, 1.94, coping)
      rear.box(0, 4.69, -0.45, 86, 0.48, 1.12, stone)
      for (let i = -4; i <= 4; i++) {
        rear.box(i * 9.25, 1.49, 0.08, 2.43, 3.2, 0.33, base)
        rear.box(i * 9.25, 1.47, 0.27, 2.14, 3.05, 0.06, shadow)
        rear.box(i * 9.25, 3.17, 0.69, 1.58, 0.047, 0.16, amber, true)
        rear.box(i * 9.25 - 4, 1.51, 1.34, 0.36, 3.57, 0.46, plaster)
      }
      market()
      entrance()
      const wing = edge(5)
      bays(wing, 87.51, 12, 5.32, true)
      wing.gable(58.35, 8.75, 7.15, 9, 7.17, 0.8, stone)
      const restaurant = edge(7)
      bays(restaurant, 35.52, 5, 6.26, true)
      restaurant.gable(4.32, 8.62, 7.32, 9.65, 9.63, 0.78, plaster)
    } else if (id === 129081203) {
      reserve(-2853.1, 1636.6, -2.712, 80)
      reserve(-2887.4, 1664.6, -1.11, 19)
      const south = edge(5, 4)
      bays(south, 86.4, 12)
      south.gable(26.95, 8.32, 7.1, 9.46, 8.2, 1.65)
      south.gable(81.89, 8.34, 7.03, 9.4, 8.1, 1.65, stone)
      bays(edge(8, 7), 37.78, 5, 5.26, true)
      bays(edge(4, 3), 22.23, 3, 5.48)
      pavilion(13.87, 335.09, 12.65, 7.35, 10.67)
    } else {
      const [x, z] = id === 129081223 ? [-2993.3, 1403.7] : id === 129081224 ? [-2945.5, 1505.9] : [-2911, 1587]
      reserve(x, z, -1.14, 16.4)
      const front = frame(x, z, -1.14)
      bays(front.turn(-8.2, 0), 16.4, 3, 5.21)
      if (id === 129081223) {
        const south = edge(2, 1)
        bays(south, 28.6, 4, 5.4, true)
        bays(edge(0, 3), 28.6, 4, 5.18, true)
        bays(edge(1, 0), 19, 3, 4.9, true)
        front.box(-4.8, 3.56, 1.14, 5.65, 0.43, 1.74, iron)
        south.gable(4.6, 9.07, 6.5, 8.46, 7.6, 0.92, '#a38a77')
        front.box(5.28, 5.32, -2.87, 8.46, 2.41, 7.2, '#a38a77')
      } else if (id === 129081224) {
        bays(edge(0, 3), 28.22, 4, 5.15, true)
        bays(edge(2, 1), 28.22, 4, 5.22, true)
        pavilion(-66.53, 170.49, 8.4, 6.42, 8.46)
      } else {
        const north = edge(1, 0)
        bays(north, 27.39, 4, 5.3, true)
        north.gable(10.12, 9.3, 6.28, 8.62, 5.48, 0.78)
        bays(edge(3, 2), 27.38, 4, 5.38, true)
        pavilion(-69.34, 270.4, 8, 6.48, 8.52)
      }
    }
  }
  function pavilion(u: number, v: number, diameter: number, eave: number, peak: number) {
    const f = frame(...site(u, v), yaw + Math.PI / 8)
    f.add('cylinder', 0, (4.46 + eave) / 2, 0, diameter - 0.5, eave - 4.46, diameter - 0.5, stone)
    f.add('cylinder', 0, eave - 0.07, 0, diameter, 0.32, diameter, coping)
    f.shape('squareCone', 0, (peak + eave) / 2, 0, diameter + 0.65, peak - eave, diameter + 0.65, roof)
  }
  function market() {
    const f = frame(-2890.25, 1420.88, -1.1432)
    const { box } = f
    // Anchor deck from 13,153 returns. Its front gable ridge runs *into*
    // the building. Separate the two flanking peaks from the lower wing.
    f.box(0, 5.92, -24.2, 72, 2.99, 46.74, stone)
    f.box(0, 7.431, -24.2, 72.1, 0.12, 46.84, '#babdc2')
    f.box(0, 5.58, 0.11, 61.18, 3.38, 2.04, plaster)
    for (const k of [-1, 1]) {
      const end = k * 34.7
      box(end, 5.73, -1.19, 8.25, 3.04, 5.8, stone)
      f.gable(end, 8.42, 8.68, k < 0 ? 10.75 : 10.99, 6.85, 1.72, plaster)
      for (const h of [6.98, 7.19]) {
        box(k * 19.52, h, 1.27, 22.65, 0.14, 0.49, h < 7 ? trim : coping)
      }
      for (let i = 0; i < 3; i++) {
        const u = k * (11.25 + 7.43 * i)
        f.arch(u, 7.39, 3.64, 1.1, 1.71)
        box(u, 3.54, 1.42, 2.83, 0.049, 0.09, amber, true)
        box(u, 4.02, 1.22, 7.42, 1.61, 0.12, shadow)
        box(u, 5.89, 1.31, 7.42, 2.16, 0.77, stone)
        box(u, 4.79, 1.56, 7.45, 0.127, 0.49, cap)
      }
      for (const u of [8, 14.5, 22.34, 29.64]) f.pier(u * k, 1.33, true)
      const [x, z] = f.pos(6.67 * k, 1.45)
      box(k * 6.67, map.height(x, z) - f.y + 0.114, 1.45, 3.48, 0.028, 0.62, '#e4ae46')
      // Bronze rail ends and a belt of ceramic squares under the plaster.
      for (const u of [9.2, 12.15, 23, 26.5]) {
        f.add('cylinder', u * k, 0.57, 1.58, 0.154, 0.94, 0.154, iron)
        f.add('cylinder', u * k, 0.94, 1.58, 0.158, 0.08, 0.158, cap)
      }
    }
    // Respect the existing doors, carts, columns, thresholds and their
    // footprints. The tall center arch stands out from the rear canopy.
    box(0, 5.16, 1.26, 16.52, 2.36, 0.46, shadow)
    f.gable(0, 16.54, 7.56, 11.33, 9.31, 2.25, plaster, 5.61)
    f.arch(0, 9.26, 3.98, 1.63, 2.28)
    box(0, 6.39, 1.89, 16.54, 1.57, 0.79, plaster)
    box(0, 4.72, 1.54, 9.53, 1.96, 0.1, iron)
    box(0, 4.19, 1.63, 8.9, 0.057, 0.05, amber, true)
    for (const k of [-1, 1]) {
      const u = k * 6.45
      box(u, 4.71, 1.91, 3.64, 2.12, 0.74, plaster)
      f.pier(4.58 * k, 1.43, true)
      box(4.58 * k, 4.29, 1.92, 1.04, 0.7, 0.74, plaster)
      box(8.02 * k, 4.01, 1.91, 0.48, 0.34, 0.74, cap)
    }
    f.panel('ranch', 0, 7.27, 2.66, 14.48, 2.82)
    for (let i = -3; i <= 3; i++) {
      const offset = i * 7.45
      decor.shadows.push([...f.pos(offset, 1.2), 1.6, -f.a, 3.58])
    }
    koiBasin(batch, f)
  }

  function entrance() {
    // 2020 USGS 3DEP tile 14759775. This is a small, freestanding
    // monument between cypresses, south of the inbound carriageway.
    const g = frame(-2980.6, 1469, west)
    const m = frame(...site(-87.1, 116.8), yaw)
    const gold = '#f4b84f'
    for (const [f, w, d] of [
      [g, 6.25, 1.45],
      [m, 9.3, 1.2],
    ] as const) {
      block(f.x, f.z, w, d, f.a)
      f.box(0, -0.06, 0, w, 0.46, d, '#b3ab9f')
      f.box(0, 0.16, 0, w - 0.2, 0.12, d - 0.17, '#58473c')
      const n = Math.round(w / 0.74)
      for (let j = 0; j < n; j++) {
        const u = w * ((j + 0.5) / n - 0.5)
        f.shape(
          'shrub0',
          u,
          0.15,
          0.02,
          0.99,
          (f === g ? 1.11 : 0.72) + 0.09 * Math.sin(j * 1.6),
          d * 0.86,
          '#e4e198',
        )
      }
      decor.shadows.push([f.x, f.z, 2.2])
    }
    for (const [u, height] of [
      [-2.19, 9.53],
      [2.54, 10.59],
    ]) {
      g.shape('cypress1', u, 0.12, -0.24, 6.27, height, 6.1, '#b0c282')
      decor.shadows.push([...g.pos(u, 0), 1.28])
    }
    for (const [u, h] of [
      [-2.1, 6.37],
      [3.76, 6.01],
    ]) {
      m.shape('oak0', u, 0.15, 0, 5.05, h, 5.14, '#e2d994')
      decor.shadows.push([...m.pos(u, 0), 2.19])
    }
    for (const k of [-1, 1]) {
      g.box(1.45 * k, 1.9, 0, 0.62, 3.72, 0.78, gold)
      g.box(1.45 * k, 2.33, 0, 0.7, 0.13, 0.86, cap)
      g.box(1.45 * k, 1.21, 0, 0.78, 1.44, 0.91, '#d59843')
    }
    g.arch(0, 2.41, 2.84, 0.64, 0.39, gold)
    g.box(0, 4.08, 0, 3.52, 1.23, 0.78, gold)
    g.add('gable', 0, 4.68, 0, 0.78, 0.47, 3.52, gold, Math.PI / 2)
    g.add('gable', 0, 4.67, 0, 0.76, 0.59, 3.89, '#90372d', Math.PI / 2)
    g.rake(0, 4.67, 0.4, 3.89, 0.56, 0.14, '#8f372e')
    decor.lights.push([...g.pos(0, 0.9), 3.1])
    g.panel('monument', 0, 4.12, 0.431, 3.21, 1.15)
  }
  return { owns: (id: number) => ids.has(id), build, finish }
}
