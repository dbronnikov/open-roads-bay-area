import type { Add, Batches } from './batch'
import type { Flat } from './ground'
import type { Lot, Lots, Terrain } from './map'
import type { Vertex } from './roof'

// Explicit way IDs only. See data/multifamily.manifest.json for parcel matches.
// Widths are relative parcel spans from west to east. Keep the one-storey ends
// even when a ridge crosses the wall well above a second window's head.
type Row = { kind: 'townhouses'; widths: number[] }
type Apartments = { kind: 'fourplex' | 'court' | 'selwyn'; entry: 'south' | 'east' | 'west' }
type Residence = Row | Apartments
const four = (entry: Apartments['entry']): Apartments => ({ kind: 'fourplex', entry })
const sites = new Map<number, Residence>([
  [1206321633, { kind: 'townhouses', widths: [28, 18, 18, 18, 18, 28] }],
  [1206321634, { kind: 'townhouses', widths: [28, 18, 22, 20, 28] }],
  [1206321629, { kind: 'townhouses', widths: [28, 20, 20, 20] }],
  [1206321628, { kind: 'townhouses', widths: [28, 20, 20, 20, 20, 28] }],
  [1137103997, four('south')],
  [1137103998, four('east')],
  [1137103999, four('south')],
  [1137104000, four('south')],
  [1137104001, four('west')],
  [1137104008, four('south')],
  [1137104005, { kind: 'court', entry: 'west' }],
  [1137104007, { kind: 'court', entry: 'east' }],
  [1137104009, four('south')],
  [1137104010, four('east')],
  [1137104011, four('south')],
  [1201070254, { kind: 'selwyn', entry: 'west' }],
  [1201070255, { kind: 'selwyn', entry: 'west' }],
])

// Resolve against the current directory at load time. A future merchant,
// custom landmark or changed source tag takes priority over this overlay.
export function classifyHousing(lots: Lots) {
  const shops = new Set(lots.directory?.businesses.map((m) => m.building))
  for (const lot of lots.buildings) {
    const site = sites.get(lot.osmId)
    if (
      !site ||
      lot.custom ||
      lot.omitted ||
      lot.suites ||
      shops.has(lot.osmId) ||
      lot.roof == null ||
      lot.plan ||
      lot.name ||
      !['yes', 'apartments'].includes(lot.type)
    )
      continue
    lot.home = false
    lot.type = site.kind === 'townhouses' ? 'terrace' : 'apartments'
    lot.name =
      site.kind === 'townhouses'
        ? 'Hemlock Lane townhouses'
        : site.kind === 'selwyn'
          ? 'Selwyn Drive apartments'
          : 'East Calaveras apartments'
    classified.set(lot, site)
  }
}
const classified = new WeakMap<Lot, Residence>()
export const residence = (b: Lot) => (b.suites ? undefined : classified.get(b))

const cream = '#f7dec1',
  graphite = '#383045',
  iron = '#44394b',
  cedar = '#a95e48'
const palette = {
  townhouses: { wall: '#e0c6a9', trim: '#f9e3bf', accent: '#6a8279', door: '#264955' },
  fourplex: { wall: '#e6cfb6', trim: '#f8e7ce', accent: '#617a7a', door: '#954635' },
  court: { wall: '#debba4', trim: '#ffe8c5', accent: '#956050', door: '#27505a' },
  selwyn: { wall: '#ebd1b1', trim: '#fbe0bc', accent: '#557584', door: '#753c42' },
}
export const paint = (site: Residence) => palette[site.kind]

type Wall = {
  w: number
  c: number
  s: number
  y: number
  yaw: number
  yard: number
  map: Terrain
  batch: Batches
  decor: Flat
  add: Add
  pos: (u: number, h: number, t: number) => Vertex
  loc: (u: number, t: number) => [number, number]
  panel: (
    u: number,
    h: number,
    t: number,
    w: number,
    height: number,
    color: string,
    light?: boolean,
    shade?: number,
  ) => void
  runs: number[][]
  headroom: (u: number, w: number) => number
  rnd: () => number
  plant: (x: number, z: number, h: number, kind: 'shrub') => void
  block: (x: number, z: number, w: number, d: number, yaw: number) => void
}

// Use the cell's existing shell, glass and box batches. All detailing below
// is original interpretation, in metres in the local frame of a measured wall.
export function housingWall(site: Residence, wall: Wall) {
  const { w, c, s, y, yaw, yard, runs, map, batch, decor, add, pos, loc, panel, headroom, rnd, plant, block } =
    wall
  const { trim, accent, door } = paint(site)
  const box = (x: number, h: number, t: number, width: number, height: number, depth: number, color: string) =>
    add('box', x, h, t, width, height, depth, color)
  const grade = (x: number, t: number) => map.height(...loc(x, t)) - y
  const pave = (x: number, t: number, width: number, depth: number, grass = false) => {
    const [u, v] = loc(x, t)
    decor.paving.push({
      x: u,
      z: v,
      w: width,
      d: depth,
      yaw: -yaw,
      grass,
      color: grass ? '#506e58' : '#a39694',
    })
  }
  // Only continue a walk to a parallel public frontage. The nearest
  // centerline can also be a rear parking aisle or a perpendicular side street.
  const approach = (x: number, start: number) => {
    const [a, b] = loc(x, 0)
    const hit = map.closest(a, b, 0)
    if (
      hit.seg.road.parking ||
      hit.margin <= start ||
      hit.margin > 19 ||
      (hit.x - a) * s + (hit.z - b) * c < 0.95 * hit.d
    )
      return
    const end = hit.margin + 0.18
    pave(x, (start + end) / 2, 1.44, end - start + 0.28)
  }
  let previousWarm: boolean | undefined
  function windowAt(x: number, center: number, width: number, h = 1.26, sill = true) {
    if (width < 0.45) return
    const top = Math.min(center + h / 2, headroom(x, width + 0.24) - 0.26)
    const low = center - h / 2
    if (top - low < 0.66) return
    const m = (top + low) / 2,
      size = top - low
    const warm = rnd() < (previousWarm ? 0.26 : 0.54)
    previousWarm = warm
    const tint = warm ? (rnd() < 0.5 ? '#ffcd95' : '#ffb274') : rnd() < 0.5 ? '#4d6184' : '#566e88'
    panel(x, m - 0.04, 0.052, width + 0.25, size + 0.26, graphite, false, 0.56)
    panel(x, m, 0.074, width + 0.15, size + 0.15, trim)
    panel(x, m, 0.092, width + 0.045, size + 0.045, iron)
    panel(x, m, 0.11, width, size, tint, true, warm ? 0.46 : 0.65)
    // Sliding sash, partially lowered shades and a separate projecting sill.
    const blind = size * (0.08 + 0.31 * rnd())
    panel(x, top - blind / 2, 0.122, width, blind, warm ? '#daab7d' : '#595771', true, 0.82)
    panel(x, top - blind, 0.13, width, 0.03, graphite)
    const panes = width > 2.3 ? 3 : 2
    for (let i = 1; i < panes; i++) panel(x + width * (i / panes - 0.5), m, 0.14, 0.053, size + 0.04, iron)
    if (sill) box(x, low - 0.09, 0.12, width + 0.33, 0.095, 0.32, trim)
  }
  function entry(x: number, base: number, color: string, canopy: boolean) {
    const h = Math.min(2.12, headroom(x, 1.5) - base - 0.28)
    if (h < 1.7) return
    panel(x, base + h * 0.5, 0.064, 1.46, h + 0.23, graphite, false, 0.5)
    panel(x, base + h * 0.5, 0.078, 1.21, h + 0.1, trim)
    panel(x, base + h * 0.5, 0.095, 1.06, h, color, false, 0.68)
    panel(x, base + h - 0.4, 0.113, 0.7, 0.42, '#f7bc78', true, 0.58)
    panel(x, base + h - 0.4, 0.131, 0.04, 0.44, iron)
    box(x + 0.38, base + 0.96, 0.154, 0.055, 0.24, 0.08, '#ffc380')
    box(x - 0.79, base + 1.74, 0.14, 0.21, 0.37, 0.18, iron)
    add('box', x - 0.79, base + 1.74, 0.19, 0.17, 0.265, 0.16, '#ffdf95', 0, true)
    if (base < 1) {
      box(x, base - 0.34, 0.56, 1.78, 0.67, 1.28, '#a69996')
      if (canopy) {
        box(x, base + h + 0.13, 0.63, 1.99, 0.16, 1.38, trim)
        box(x, base + h + 0.225, 0.63, 2.05, 0.06, 1.43, iron)
        for (const i of [-1, 1]) box(x + i * 0.86, base + h / 2, 1.05, 0.113, h + 0.18, 0.113, trim)
      }
    }
  }
  const row = site.kind === 'townhouses'
  const long = row ? Math.abs(c) > 0.8 : w > 16
  const main = row ? c > 0.8 : site.entry === 'south' ? c > 0.8 : site.entry === 'east' ? s > 0.8 : s < -0.8
  if (!long) {
    if (w < 4) return
    const n = Math.max(1, Math.round(w / 6))
    for (let i = 0; i < n; i++) {
      const x = w * ((i + 0.5) / n - 0.5)
      if (site.kind === 'selwyn') {
        // Paired projecting bays on the ends seen from the shopping center.
        const height = Math.min(4.8, headroom(x, 3.76) - 0.27)
        panel(x, height * 0.5 - 0.15, 0.024, 3.63, height + 0.3, accent, false, 0.6)
        for (const k of [-1, 1]) box(x + k * 1.8, height * 0.5 - 0.13, 0.11, 0.145, height + 0.25, 0.29, trim)
        windowAt(x, 1.38, 2.67, 1.36)
        windowAt(x, 3.82, 2.67, 1.17)
        box(x, 2.36, 0.3, 3.76, 0.12, 0.74, trim)
        if (yard > 2.8) {
          for (const j of [-1, 0, 1]) plant(...loc(x + j, 1.48), 0.8 + rnd() * 0.3, 'shrub')
        }
      } else {
        windowAt(x, 1.44, 1.62)
        if (!row) windowAt(x, 3.92, 1.62, 1.06)
      }
    }
    if (!row && headroom(0, w - 0.4) > 3) box(0, 2.51, 0.085, w, 0.13, 0.21, trim)
    return
  }
  const half = w / 2
  if (row) {
    const weights = c > 0 ? site.widths : [...site.widths].reverse()
    // Snap the two height transitions to the fitted roof, then fit the
    // narrower interior bays proportionally within the tall part of the wall.
    const upper = runs.filter(([a, b, h, k]) => Math.min(h, k) > 4.2 && a < half && b > -half)
    if (!upper.length) return
    const lo = Math.max(-half, Math.min(...upper.map((r) => r[0])))
    const hi = Math.min(half, Math.max(...upper.map((r) => r[1])))
    const scale = (hi - lo) / weights.reduce((a, b) => (b === 28 ? a : a + b), 0)
    const garden = main && yard > 5
    if (garden) {
      pave(0, 2.24, w, 4.6, true)
      pave(0, 3.56, w, 1.05)
      // Keep the public approach clear of the mid-block tree.
      approach(3.15, 3.56)
    }
    let left = -half
    weights.forEach((weight, i) => {
      const width = weight === 28 ? (i === 0 ? lo + half : half - hi) : scale * weight
      const x = left + width / 2,
        side = i % 2 ? 1 : -1
      const dx = x + side * (width / 2 - 1.26),
        wx = x - side * 1.06
      const two = weight !== 28
      const tone = i % 2 ? accent : '#6c7182'
      const high = Math.min(two ? 5.36 : 2.7, headroom(x, 0.3) - 0.25)
      if (two) {
        const top = Math.min(5.32, headroom(x, width - 0.09) - 0.26)
        if (top > 3) {
          panel(x, (top + 2.52) / 2, 0.022, width - 0.09, top - 2.52, tone, false, 0.67)
          for (let h = 2.7; h < top; h += 0.215) panel(x, h, 0.031, width - 0.1, 0.021, graphite)
        }
        windowAt(x - 0.21 * width, 3.91, 1.42, 1.26)
        windowAt(x + 0.21 * width, 3.91, 1.42, 1.26)
      }
      if (headroom(x, width - 0.04) > 2.68) box(x, 2.52, 0.119, width - 0.02, 0.16, 0.31, trim)
      if (i) {
        const edge = Math.min(high, headroom(left, 0.24) - 0.26)
        box(left, edge / 2 - 0.22, 0.1, 0.21, edge + 0.44, 0.3, trim)
        box(left + 0.17, edge / 2 - 0.22, 0.11, 0.072, edge + 0.44, 0.14, iron)
      }
      if (main) {
        const bottom = Math.max(0.1, grade(dx, 0.9) + 0.08)
        entry(dx, bottom, i % 3 === 0 ? cedar : door, true)
        if (garden) {
          pave(dx, 2.05, 1.14, 2.87)
          for (const offset of [-0.86, 0, 0.86]) plant(...loc(wx + offset, 1.41), 0.64 + rnd() * 0.3, 'shrub')
        }
        if (two) {
          panel(dx, 1.25, 0.036, 2.12, 2.56, tone, false, 0.53)
          for (const k of [-1, 1]) box(dx + k * 1.01, 1.34, 0.125, 0.094, 2.58, 0.22, trim)
        }
      } else windowAt(dx, 1.42, 1.27, 1.03)
      windowAt(wx, 1.42, Math.min(width - 3.18, 3.35), 1.43)
      left += width
    })
    return
  }
  // The Ls split 4 + 11 between the short and long wings. The east
  // wing steps in by a metre mid-run, so its 11 split again into 5 + 6.
  const courtEnd = site.kind === 'court' && c > 0.8
  const wing = site.kind === 'court' && Math.abs(s) > 0.8
  const count = site.kind === 'selwyn' ? 4 : wing ? (w > 40 ? 6 : 3) : 2
  const upperCount = count - (site.kind === 'selwyn' || (wing && w > 28) ? 1 : 0)
  const gallery = main || courtEnd
  const pitch = site.kind === 'selwyn' ? 2.49 : 2.73
  const span = w / count
  box(0, pitch - 0.1, 0.084, w, 0.16, 0.23, trim)
  if (!gallery) {
    for (let i = 0; i < count; i++) {
      const x = (i + 0.5) * span - half
      for (const h of [1.39, pitch + 1.33]) {
        windowAt(x - span * 0.18, h, 1.92, 1.12, false)
        windowAt(x + span * 0.21, h, 1.12, 0.94, false)
      }
    }
    return
  }
  const deep = yard > 3.75
  const rail = (lo: number, hi: number, t: number) => {
    const width = hi - lo,
      mid = (lo + hi) / 2
    if (width < 0.2) return
    for (const h of [0.13, 1]) box(mid, pitch + h, t, width, 0.075, 0.092, iron)
    const n = Math.ceil(width / 0.27)
    for (let i = 0; i <= n; i++) box(lo + (i * width) / n, pitch + 0.5, t, 0.039, 1, 0.044, iron)
  }
  const depth = deep ? 1.43 : 0.75
  const landing = 1.36,
    run = 3.86,
    tread = run / 15,
    outside = depth + 1.08
  // Selwyn has a darker upper storey with horizontal siding.
  if (site.kind === 'selwyn') {
    panel(0, 3.59, 0.016, w - 0.24, 2.24, accent, false, 0.7)
    for (let j = 0; j < 12; j++) panel(0, 2.6 + 0.18 * j, 0.021, w - 0.24, 0.017, iron)
  }
  for (let level = 0; level < 2; level++) {
    const n = level ? upperCount : count,
      bay = w / n
    for (let i = 0; i < n; i++) {
      const x = (i + 0.5) * bay - half,
        side = i % 2 ? 1 : -1
      const h = level * pitch
      const reverse = courtEnd ? -1 : 1
      const dx = x - side * (bay * 0.5 - 1.43) * reverse
      const wx = x + side * 1.05 * reverse
      panel(dx, h + 1.17, 0.028, 2.26, 2.58, level && site.kind === 'selwyn' ? iron : accent, false, 0.58)
      if (courtEnd) {
        for (const k of [-1, 1]) box(dx + k * 1.12, h + 1.23, 0.115, 0.132, 2.57, 0.23, trim)
      }
      entry(dx, level ? h : Math.max(0.06, grade(dx, 0.8) + 0.06), door, false)
      windowAt(wx, h + 1.39, Math.min(bay - 3.48, 3.05), 1.32)
      if (i) box(x - bay / 2, h + 1.14, 0.089, 0.19, 2.58, 0.22, trim)
      if (!level && deep)
        for (const j of [-0.55, 0.55]) {
          if (wx + j < -run - 1.7 || wx + j > landing + 0.81)
            plant(...loc(wx + j, 1.74), 0.71 + rnd() * 0.31, 'shrub')
        }
    }
  }
  // An open gallery, with an external flight running parallel to the wall.
  box(0, pitch - 0.115, depth / 2, w - 0.18, 0.23, depth, cream)
  box(0, pitch - 0.16, depth, w - 0.14, 0.105, 0.07, accent)
  box(0, pitch * 2 - 0.42, depth / 2, w - 0.05, 0.15, depth + 0.26, trim)
  box(0, pitch * 2 - 0.31, depth / 2, w - 0.02, 0.075, depth + 0.29, accent)
  for (let i = 0; i <= count; i++) {
    const x = (i * (w - 0.74)) / count - half + 0.37
    box(x, pitch - 0.58, depth - 0.17, 0.145, 2 * pitch + 0.22, 0.145, trim)
    block(...loc(x, depth - 0.17), 0.15, 0.15, yaw)
  }
  for (const k of [-1, 1]) {
    const x = k * (half - 0.15)
    for (const h of [0.13, 1]) box(x, pitch + h, depth / 2, 0.092, 0.075, depth, iron)
    for (let t = 0.1; t < depth; t += 0.24) box(x, pitch + 0.5, t, 0.044, 1, 0.039, iron)
  }
  if (!deep) {
    rail(-half + 0.15, half - 0.15, depth)
    return
  }
  const foot = grade(-run, outside - 0.56)
  rail(-half + 0.15, 0, depth)
  rail(landing, half - 0.15, depth)
  rail(0, landing, outside)
  for (const k of [0.14, 0.99]) box(landing, pitch + k, depth + 0.54, 0.085, 0.08, 1.13, iron)
  box(landing / 2, pitch - 0.12, depth + 0.54, landing, 0.24, 1.11, cream)
  for (let t = 0.12; t <= 1.09; t += 0.24) box(landing, pitch + 0.5, depth + t, 0.044, 1, 0.039, iron)
  box(landing - 0.1, pitch / 2 - 0.39, outside - 0.115, 0.128, pitch + 0.64, 0.14, trim)
  for (let j = 0; j < 15; j++) {
    const h = foot + ((pitch - foot) * (j + 1)) / 15
    const x = -run + (j + 0.5) * tread
    box(x, h - 0.104, depth + 0.54, tread + 0.015, 0.2, 1.1, trim)
    if (j % 2 === 0) box(x, h + 0.48, outside, 0.055, 1, 0.056, iron)
  }
  for (const t of [depth + 0.035, outside]) {
    for (const h of [-0.17, 1.06])
      batch.beam(pos(-run, foot + h, t), pos(0, pitch + h, t), h > 0 ? 0.072 : 0.16, iron, 'box')
  }
  block(...loc((landing - run) / 2, depth + 0.54), run + landing, 1.1, yaw)
  pave(0, depth / 2, w, depth + 0.27)
  pave((landing - run) / 2, depth + 0.52, run + landing + 2, 1.27)
  approach(-run - 0.61, depth + 0.54)
  decor.shadows.push([...loc(0, depth * 0.5), depth * 0.5 + 0.32, -yaw, half - 0.09])
  decor.shadows.push([...loc((landing - run) / 2, depth + 0.48), 0.74, -yaw, (run + landing) / 2])
}
