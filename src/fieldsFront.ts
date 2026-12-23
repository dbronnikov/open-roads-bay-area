// The Fields, Great Mall Parkway only. Local U follows the long retail wall
// toward McCandless. V increases into the building. No signs or colliders.
import { Color, ShapeUtils, Vector2 } from 'three'
import type { Batches } from './batch'
import type { Lot, Terrain } from './map'
import type { Vertex } from './roof'
import { footprint } from './businessEvidence.ts'
import { fieldsWalk } from './fieldsWalk.ts'

export type Panels = {
  quad(a: Vertex, b: Vertex, c: Vertex, d: Vertex, color: Color, top?: Color): void
}
const angle = Math.atan2(34.07, 60.55)
const c = Math.cos(angle),
  s = Math.sin(angle)
const x0 = -1443.97,
  z0 = 2514.24

// Compare wall midpoints on both the rounded roof perimeter and the OSM
// plan. Keep the corner returns on McCandless and the creek side intact.
export function fieldsFace(x: number, z: number) {
  const u = (x - x0) * c + (z - z0) * s
  const v = (z - z0) * c - (x - x0) * s
  return u > -0.1 && u < 137 && v < 0.12
}

export function fieldsFront(
  lot: Lot,
  batch: Batches,
  map: Terrain,
  wall: Panels,
  glass: Panels,
  points: Vertex[],
  floor: number,
) {
  if (lot.plan || lot.suites || lot.fallback == null || footprint(lot.ring) !== 268858620) return
  const base = lot.base!
  const add = batch.frame(x0, base, z0, -angle)
  const pt = (u: number, v: number, h: number): Vertex => [x0 + u * c - v * s, base + h, z0 + u * s + v * c]
  const box = (u: number, v: number, h: number, w: number, d: number, height: number, color: string, lit = false) =>
    add('box', u, h, v, w, height, d, color, 0, lit)
  const panel = (
    u: number,
    v: number,
    h: number,
    w: number,
    height: number,
    color: string,
    top?: string,
    lit = false,
  ) => {
    const a = u - w / 2,
      b = u + w / 2,
      y = h - height / 2,
      t = h + height / 2
    const surface = lit ? glass : wall
    surface.quad(pt(b, v, y), pt(a, v, y), pt(a, v, t), pt(b, v, t), new Color(color), new Color(top ?? color))
  }
  const dark = '#293142',
    basalt = '#465165',
    plaster = '#e2ded0',
    zinc = '#839498',
    bronze = '#a56a48'
  const day = typeof location !== 'undefined' && location.search.includes('daylight')

  // Cut two shallow notches in this lot's decoded flat roof. Keep its
  // original perimeter indices for contact and seeded facade generation.
  // 3DEP's parcel-wide 25.6 m top hides a 19.5 m and a 22.7 m wing.
  const top = base + lot.survey!
  const outline: number[] = []
  const count = points.length
  for (let i = 0; i < count; i++) {
    const p = points[i],
      q = points[(i + 1) % count]
    outline.push(i)
    if (!fieldsFace((p[0] + q[0]) / 2, (p[2] + q[2]) / 2)) continue
    const width = Math.hypot(p[0] - q[0], p[2] - q[2])
    if (width < 40) continue
    const inset = width > 60 ? 11.4 : 9.2
    const back = ([x, , z]: Vertex): Vertex => [x - s * inset, top, z + c * inset]
    // The short rounded return at U=0 leans 1 cm into the recess.
    // Leave a narrow cap over it so the new roof polygon stays simple.
    const start: Vertex = width > 60 ? [p[0] + c * 0.11, top, p[2] + s * 0.11] : p
    if (start !== p) outline.push(points.push(start) - 1)
    const a = back(start),
      b = back(q)
    outline.push(points.length, points.length + 1)
    points.push(a, b)
    const shade = new Color('#6e7980')
    for (const [l, r] of [
      [start, a],
      [a, b],
      [b, q],
    ])
      wall.quad([l[0], base + 18, l[2]], [r[0], base + 18, r[2]], r, l, shade, new Color(zinc))
  }
  const polygon = outline.map((i) => new Vector2(points[i][0], points[i][2]))
  const indices = ShapeUtils.triangulateShape(polygon, []).flatMap((t) => t.map((i) => outline[i]))

  // Solid backs and returns behind the stepped parapets. The narrower
  // cheeks retain the high fallback lid and the shallow storefront recess.
  const foot = floor - base
  for (const [a, b, v, depth, h] of [
    [0, 46, 0, 11.44, 19.5],
    [46, 52, 0, 11.44, 25.86],
    [52, 69.51, 0, 11.44, 22.7],
    [69.51, 76.7, -8.28, 1.82, 25.6],
    [76.7, 127.98, -6.61, 9.26, 22.7],
    [127.98, 137.23, -8.37, 1.82, 25.6],
  ])
    box((a + b) / 2, v + depth / 2 + 0.035, (foot + h) / 2, b - a, depth + 0.07, h - foot, '#9b9ca1')
  for (const [u, v, w] of [
    [69.5, -4.14, 8.28],
    [76.7, -7.45, 1.67],
    [127.98, -7.49, 1.77],
  ]) {
    const f = u === 69.5 ? 0 : -1
    box(u + 0.03 + f * 0.06, v, 12.1, 0.16, w, 26.95, basalt)
    for (let i = 0; i < 5; i++) box(u - 0.06, v, 6.36 + i * 3.66, 0.14, w, 0.12, zinc)
  }
  // Narrow raised screen on the creek-side wing, 27–28.6 m in 3DEP.
  box(49, 4.74, 16.9, 6.1, 10.75, 20.4, basalt)
  box(50.6, 4.4, 17.75, 2.88, 11.4, 21.52, plaster)
  box(50.6, 4.4, 28.54, 3.12, 11.65, 0.17, dark)
  for (let i = 0; i < 6; i++) box(46.18 + i * 0.52, -0.75, 16.85, 0.13, 0.43, 20.6, bronze)

  // U limits, V alignment, local parapet height and grouping of upper
  // bays. Wall finishes, lights, fenestration and deck details estimated.
  const wings = [
    [0, 14, 0, 24.88, 4],
    [14, 32, 0, 20.64, 5],
    [32, 46, 0, 20.73, 4],
    [52, 69.49, 0, 23.86, 5],
    [69.5, 76.7, -8.28, 25.64, 2],
    [76.7, 94, -6.61, 23.93, 5],
    [94, 111, -6.61, 25.06, 5],
    [111, 127.98, -6.61, 23.96, 5],
    [127.98, 137.23, -8.37, 25.65, 3],
  ]
  for (const [i, [a, b, v, h, n]] of wings.entries()) {
    const w = b - a,
      mid = (a + b) / 2,
      pier = i === 4 || i === 8,
      deep = i === 0 || i === 6 || pier
    const color = pier ? basalt : deep ? '#697e83' : plaster
    const f = v - (deep ? 0.52 : 0.22)
    box(mid, f + 0.19, (h + 5.8) / 2, w, 0.48, h - 5.8, color)
    // Close the raised end and center screens behind the front cap.
    if (i === 0 || i === 6) {
      const y = i === 0 ? 19.5 : 22.7
      box(mid, v + 1.41, (y + h) / 2, w, 3.55, h - y, zinc)
    }
    box(mid, f + 0.34, h - 0.095, w + 0.05, 1.22, 0.22, '#c0c2bc')
    box(mid, f - 0.095, h - 0.33, w, 0.21, 0.14, dark)
    const rows = h < 21 ? 4 : 5
    const bay = w / n,
      pitch = (h - 6.97) / rows
    for (let j = 0; j < n; j++) {
      const u = a + (j + 0.5) * bay,
        balcony = !pier && (j === 1 || j === n - 2) && i !== 0
      const jamb = i === 2 || i === 7 ? bronze : dark
      if (balcony) panel(u, f - 0.065, (h + 5.85) / 2, bay - 0.06, h - 6.15, dark, basalt)
      else if (j % 3 === 0) panel(u, f - 0.076, (h + 6.3) / 2, bay * 0.82, h - 7.55, jamb)
      for (let row = 0; row < rows; row++) {
        const bottom = 6.2 + pitch * row,
          high = balcony ? 2.49 : 2.05,
          y = bottom + 1.57,
          width = bay * (balcony ? 0.8 : 0.68)
        const warm = !day && (i * 67 + j * 31 + row * 19) % 13 < 4
        const g = f - 0.123
        panel(u, g + 0.032, y, width + 0.17, high + 0.17, dark)
        panel(
          u,
          g,
          y,
          width,
          high,
          warm ? '#be7950' : '#283547',
          warm ? '#ffdf9f' : day ? '#84a0b6' : '#506384',
          true,
        )
        panel(u + 0.12 * width, g - 0.03, y, 0.072, high, dark)
        panel(u, g - 0.035, y + 0.49, width, 0.068, dark)
        if (balcony) {
          box(u, f - 0.51, bottom, bay - 0.04, 1.08, 0.15, '#afa9a4')
          panel(u, f - 1, bottom + 0.48, bay - 0.19, 0.79, '#445b67', '#77919a')
          box(u, f - 1, bottom + 0.97, bay, 0.08, 0.078, dark)
          for (const side of [-1, 1])
            box(u + side * (bay / 2 - 0.075), f - 0.55, bottom + 0.97, 0.08, 0.94, 0.078, dark)
        }
      }
    }
  }

  // The deep return is visible almost head-on from the eastbound lanes.
  for (let row = 0; row < 5; row++) {
    const h = 8.04 + row * 3.66
    for (const v of [-2.1, -5.9]) {
      box(69.37, v, h, 0.12, 2.79, 2.41, dark)
      box(69.28, v, h, 0.09, 2.6, 2.21, day ? '#6a849c' : row % 2 ? '#475679' : '#e5af79', true)
      box(69.205, v, h, 0.08, 0.085, 2.2, dark)
      box(69.19, v, h - 1.17, 0.19, 2.85, 0.11, plaster)
    }
  }
  for (let j = 0; j < 5; j++) {
    const v = -1.16 - 1.5 * j
    const pane = day || j === 2
    glass.quad(
      pt(69.23, v - 0.67, 0.18),
      pt(69.23, v + 0.67, 0.18),
      pt(69.23, v + 0.67, 3.91),
      pt(69.23, v - 0.67, 3.91),
      new Color(pane ? '#273344' : '#784235'),
      new Color(pane ? '#718694' : '#f4c888'),
    )
    box(69.19, v, 1.14, 0.09, 1.41, 0.072, zinc)
    box(69.18, v - 0.74, 2.05, 0.15, 0.14, 3.92, dark)
    box(69.19, v, 3.01, 0.09, 1.41, 0.09, dark)
  }
  box(68.88, -4.21, 4.12, 1.46, 8.36, 0.23, dark)
  // Continuous glazed plinth wrapping the projecting market wing.
  for (const [a, b, v, n] of [
    [0, 46, 0, 7],
    [46, 69.5, 0, 4],
    [69.5, 76.7, -8.28, 1],
    [76.7, 127.98, -6.61, 8],
    [127.98, 137.23, -8.37, 2],
  ]) {
    const mid = (a + b) / 2,
      w = b - a,
      span = w / n,
      projection = a === 76.7 ? 2.22 : a < 69 ? 1.84 : 1.15
    box(mid, v - 0.18, 2.53, w, 0.42, 7.33, dark)
    box(mid, v - 0.5, 5.32, w, 0.62, 1.76, basalt)
    box(mid, v - 0.57, 6.21, w + 0.04, 0.73, 0.22, plaster)
    box(mid, v - 0.41, 4.91, w, 0.85, 0.13, zinc)
    for (let j = 0; j < n; j++) {
      const u = a + (j + 0.5) * span,
        aisle = j === 1 || j === n - 2
      for (let k = 0; k < 4; k++) {
        const pitch = (span - 0.46) / 4,
          x = u + (k - 1.5) * pitch
        const door = aisle && (k === 1 || k === 2)
        const warm = !day && (j + k) % 5 !== 1
        panel(
          x,
          v - 0.41,
          1.59,
          pitch - 0.072,
          2.89,
          warm ? '#66423a' : '#263143',
          warm ? '#efb66e' : day ? '#718694' : '#536281',
          true,
        )
        panel(x, v - 0.41, 3.51, pitch - 0.072, 0.79, '#314057', day ? '#8cabb9' : '#796264', true)
        // Reflected horizon and recessed lights behind the transoms.
        const horizon = 1.57 + 0.24 * Math.sin(x * 0.47)
        panel(
          x,
          v - 0.434,
          horizon,
          pitch - 0.09,
          0.47,
          warm ? '#a36745' : '#364656',
          warm ? '#d19768' : day ? '#617386' : '#525976',
          true,
        )
        panel(x, v - 0.448, 2.78, pitch * 0.72, 0.047, day ? '#b3bdba' : '#ffd092', undefined, true)
        panel(x, v - 0.46, 1.12, pitch - 0.07, 0.087, door ? plaster : zinc)
        if (door) box(x + (k === 1 ? 0.36 : -0.36), v - 0.53, 1.31, 0.057, 0.07, 0.92, plaster)
        else panel(x, v - 0.46, 0.29, pitch - 0.068, 0.32, basalt)
      }
      box(u - span / 2 + 0.14, v - 0.56, 2.51, 0.42, 0.53, 6.83, j % 3 === 0 ? bronze : '#b4ada0')
      box(u, v - 0.67, 3.89, span - 0.14, 0.34, 0.25, '#212335')
      for (const side of [-1, 1]) {
        const x = u + side * (span / 2 - 0.34)
        wall.quad(
          pt(x, v - 0.53, 5.14),
          pt(x, v - projection - 0.14, 4.18),
          pt(x, v - projection - 0.14, 4.26),
          pt(x, v - 0.53, 5.22),
          new Color(zinc),
        )
      }
      box(u, v - projection / 2 - 0.26, 4.07, span - 0.08, projection, 0.24, dark)
      box(u, v - projection - 0.28, 4.17, span - 0.09, 0.17, 0.16, zinc)
      if (!day) panel(u, v - projection - 0.37, 4.156, span - 0.55, 0.06, '#ffd199', undefined, true)
    }
  }
  fieldsWalk(batch, map, wall, pt)
  return Uint16Array.from(indices)
}
