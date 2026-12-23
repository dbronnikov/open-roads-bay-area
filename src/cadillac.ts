import type { Add, Batches } from './batch'
import type { Flat } from './ground'
import type { Lot, Terrain } from './map'

type Wall = {
  w: number
  c: number
  s: number
  map: Terrain
  batch: Batches
  decor: Flat
  add: Add
  loc: (u: number, out: number) => [number, number]
  panel: (
    u: number, h: number, out: number, width: number, rise: number,
    color: string, lit?: boolean, shade?: number,
  ) => void
}

// Cadillac Court west of Fairview. Retain the v17 footprint, wall contacts,
// measured roof planes and all tree and stall placements. One storey under
// the high parapet. Panel joints, reveals and light levels are estimates.
export function cadillacWall(lot: Lot, wall: Wall) {
  const { c, s, add, loc, decor } = wall
  const north = lot.osmId === 297377648
  if (lot.suites?.length || lot.ring.length !== 4 || !lot.survey || wall.w < 30 || wall.w > 99) return false
  const front = s > 0.96
  const side = Math.abs(c) > 0.96
  if (!front && !side) return false
  // End the office facing one bay past the corner windows. The warehouse
  // returns keep the underlying solid walls and the rear face is untouched.
  const w = side ? (north ? 31.2 : 25.2) : wall.w
  const offset = Math.sign(c) * (wall.w - w) / 2
  const panel: Wall['panel'] = (u, ...args) => wall.panel(offset + u, ...args)
  const top = lot.survey
  const day = typeof location !== 'undefined' && location.search.includes('daylight')
  const half = w / 2
  const stone = north ? '#e1d6be' : '#d9d6cd'
  const edge = north ? '#b7ac99' : '#b6b5b0'
  const lintel = north ? '#aea18f' : '#aaa9a8'
  const ink = '#29303c'
  const box = (u: number, h: number, v: number, width: number, height: number, depth: number, color: string) =>
    add('box', offset + u, h, v, width, height, depth, color)

  // The north building's eave falls 67 cm. Enclose its lip behind the
  // parapet while leaving the fitted roof untouched.
  panel(0, 2.2, 0.025, w, 6.8, stone, false, 0.64)
  box(0, (top + 5.26) / 2, -0.019, w + 0.085, top - 5.26, 0.34, stone)
  box(0, top - 0.04, -0.014, w + 0.18, 0.094, 0.42, edge)
  for (const y of [top - 1.12, top - 2.37, 4.18])
    panel(0, y, 0.175, w, 0.053, lintel)
  panel(0, 0.19, 0.056, w, 0.51, edge, false, 0.49)
  const bays = (north ? 5 : 4) - (side ? 1 : 0)
  const stride = w / bays
  for (let i = 1; i < bays; i++) {
    const u = i * stride - half
    panel(u, top / 2, 0.169, 0.061, top - 0.28, '#868178')
    panel(u + 0.052, top / 2, 0.17, 0.041, top - 0.28, '#f8ecda')
  }

  // Dark, quartered square insets on the light panel bands at 1123.
  // The same detail turns the corner on the short returns.
  if (!north) {
    const tile = (u: number, h: number) => {
      panel(u, h, 0.189, 0.93, 0.91, '#605f5f')
      for (const a of [-0.21, 0.21])
        for (const b of [-0.21, 0.21])
          panel(u + a, h + b, 0.204, 0.39, 0.39, '#85817c', false, 0.68)
    }
    for (const end of front ? [-1, 1] : [Math.sign(c)]) {
      tile(end * (half - 0.63), 4.81)
      tile(end * (half - stride), 6.1)
      if (end === 1 || side) tile(end * (half - stride * 2), 7.26)
    }
  }

  // Dark glass wraps a short distance onto the returns. Thin frame bars
  // and a shaded lower band leave the mirrored sky brighter at the top.
  function glass(mid: number, span: number, entrance: boolean, key: number) {
    const sill = entrance || !north ? 0.09 : 0.68
    const head = north ? 3.97 : 4.03
    const h = head - sill, cy = (head + sill) / 2
    const panes = entrance ? 6 : Math.max(3, Math.round(span / 1.52))
    const step = span / panes
    box(mid, cy, 0.116, span + 0.21, h + 0.18, 0.157, ink)
    for (let i = 0; i < panes; i++) {
      const u = mid - span / 2 + step * (i + 0.5)
      const door = entrance && (i === 2 || i === 3)
      const warm = !day && (entrance || key === (north ? 0 : 3))
      const tint = warm
        ? ['#b88a60', '#dca46e', '#edd099', '#f1d3a3', '#eab77b', '#c99568'][i % 6]
        : day ? ['#51758a', '#547689', '#608192', '#526d80'][(key + i) % 4] : '#38465e'
      panel(u, cy, 0.205, step - 0.073, h - 0.04, tint, true, door ? 0.13 : 0.27)
      if (north) {
        const sky = warm ? '#f4d092' : day ? '#7796a4' : '#46536c'
        panel(u, head - 0.42, 0.212, step - 0.075, 0.76, sky, true, 0.69)
      }
      if (door) {
        box(u + (i === 2 ? 1 : -1) * (step / 2 - 0.16), 1.17, 0.247, 0.051, 0.81, 0.059, '#cfbfa4')
        box(u, 0.16, 0.222, step, 0.16, 0.047, '#485058')
      }
    }
    if (north || entrance) box(mid, head - 0.84, 0.228, span, 0.092, 0.065, ink)
    if (!north && !entrance) {
      box(mid, 1.05, 0.222, span, 0.058, 0.045, '#a5abb2')
      for (let i = 1; i < panes; i++)
        box(mid - span / 2 + step * i, cy, 0.221, 0.056, h, 0.05, '#a5abb2')
    }
    box(mid, head + 0.14, 0.209, span + 0.28, 0.17, 0.29, lintel)
    if (!entrance && north) box(mid, sill - 0.1, 0.18, span + 0.25, 0.15, 0.34, edge)
  }

  if (side) {
    const end = Math.sign(c)
    box(-end * (half - 0.23), (top - 0.4) / 2, 0.123, 0.46, top + 0.35, 0.29, edge)
    for (let i = 0; i < (north ? 3 : 2); i++)
      glass(end * (half - stride * (i + 0.5)), stride - 0.95, false, i + 4)
    return true
  }
  // Deep pilasters frame the recessed glass entry and its warm reveal.
  for (let i = 0; i < bays; i++) {
    const u = (i + 0.5) * stride - half
    const entry = i === (north ? 3 : 0)
    glass(u, stride - (entry ? 1.61 : 1.04), entry, i)
    if (entry) {
      for (const dir of [-1, 1]) {
        const x = u + dir * (stride / 2 - 0.33)
        box(x, 2.33, 0.316, 0.69, 5.31, 0.65, stone)
        box(x, 0.23, 0.33, 0.73, 0.5, 0.69, edge)
      }
      box(u, 4.48, 0.37, stride + 0.07, 0.79, 0.78, stone)
      box(u, 4.08, 0.44, stride - 1.33, 0.094, 0.56, ink)
      if (!north) panel(u + stride / 2 - 0.58, 4.49, 0.78, 0.61, 0.53, '#635e5d')
      if (!day) {
        add('box', u, 4.025, 0.51, 2.9, 0.058, 0.11, '#fff0be', 0, true)
        decor.lights.push([...loc(u, 1), 5.3])
      }
    }
  }
  decor.shadows.push([...loc(0, 0.16), half, -Math.atan2(s, c) + Math.PI / 2, 0.39])
  screening(wall, north)
  return true
}

// Stations run south along the 200 m straight fit. Offset is west, in
// metres. Restrict the low, soft foliage to the existing green strips.
// Leave the breaks in the parking surface and sight lines at Fairview.
function screening({ batch, map, decor }: Wall, north: boolean) {
  const yaw = Math.atan(0.16), c = Math.cos(yaw), s = Math.sin(yaw)
  const point = (t: number, d: number) => ({
    x: -3060.9976 + t * s - d * c,
    z: -1130 + t * c + d * s,
  })
  const beds = north
    ? [[22, 43, 10.95, 1.04], [45, 58, 11.53, 0.71], [58, 68, 11.53, 1.31]]
    : [[113, 126, 12.4, 1.24], [126, 142, 12.4, 0.86], [146, 157, 12.4, 1.17], [182, 190, 12, 0.74]]
  const leaf = ['#cad5ac', '#e4d79e', '#bdd4bb', '#fff1bf', '#bfd4cd']
  for (const [a, b, d, rise] of beds) {
    const mid = (a + b) / 2
    decor.paving.push({ ...point(mid, d - 0.88), yaw: -yaw, w: 4.74, d: b - a, color: '#626c49', grass: true })
    decor.paving.push({ ...point(mid, d), yaw: -yaw, w: 2.45, d: b - a, color: '#655643', grass: true })
    const count = Math.round((b - a) / 1.31)
    for (let j = 0; j < count; j++) {
      const t = a + (j + 0.5) * (b - a) / count
      const { x, z } = point(t, d + 0.23 * Math.sin(t * 2.19))
      const h = rise * (1 + 0.13 * Math.sin(t * 0.74))
      const y = map.height(x, z)
      batch.shape('shrub' + (j % 2), x, y - 0.105, z, 1.18, h + 0.1, 1.37, leaf[(j + a) % 5], t)
      decor.shadows.push([x, z, 1.16])
      if ((j + a) % 3 === 0) {
        const q = point(t - 0.23, d - 1.21)
        batch.shape('shrub1', q.x, map.height(q.x, q.z) - 0.08, q.z, 0.69, h * 0.63, 0.89, '#ffe499', t)
        decor.shadows.push([q.x, q.z, 0.72])
      }
    }
  }
}
