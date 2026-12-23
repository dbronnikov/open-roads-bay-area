// Five warehouse roofs beside the Milpitas rail yard. Hammond uses more
// detailed return profiles. The other four use v15's fitted roof meshes.
// Detail extents are local estimates from the overhead reference.
import { hammondShed } from './hammondShed'
import { Color } from 'three'
import type { Lot } from './map.ts'
import type { Vertex } from './roof.ts'

const north = 1445305779,
  solar = 1445305780,
  hammond = 743777618,
  west = 157809715,
  topaz = 881401364
export const yardIndustryIds = new Set([north, solar, hammond, west, topaz])

type Shell = {
  tri(a: Vertex, b: Vertex, c: Vertex, color: Color): void
  quad(a: Vertex, b: Vertex, c: Vertex, d: Vertex, color: Color, top?: Color): void
}
const palette = new Map<number, Color>()
function tone(value: number) {
  if (!palette.has(value)) palette.set(value, new Color(value))
  return palette.get(value)!
}

export function yardIndustry(
  lot: Lot,
  shell: Shell,
  points: Vertex[],
  indices: Uint16Array,
  perimeter: number,
  foot: number,
) {
  const id = lot.osmId
  if (!yardIndustryIds.has(id)) return false
  if (id === hammond) {
    hammondShed(lot, shell, foot)
    return true
  }
  const metal = id === west
  const wall =
    id === topaz
      ? 0xd3bca7
      : id === solar
        ? 0xb8bab7
        : id === north
          ? 0xc4c1b8
          : 0x99a39f
  const cladding = tone(wall)
  const roof = tone(
    id === north
      ? 0xc7c4b7
      : id === solar
        ? 0xe4dfd4
        : id === topaz
          ? 0xe6dfd0
          : 0xc8cbc8,
  )
  const shade = cladding.clone().multiplyScalar(0.64)
  const joint = cladding.clone().multiplyScalar(0.47)
  const fascia = tone(id === topaz ? 0x875746 : metal ? 0x6c7279 : 0x8c9292)
  const y = lot.base!
  // Keep the source triangulation, including pitch breaks and stepped planes.
  for (let i = 0; i < indices.length; i += 3) {
    shell.tri(points[indices[i]], points[indices[i + 1]], points[indices[i + 2]], roof)
  }
  // Cast plinths and alternating recessed folds, modeled within the original
  // perimeter. No window or shopfront generator runs on these broad walls.
  for (let i = 0; i < perimeter; i++) {
    const a = points[i],
      b = points[(i + 1) % perimeter]
    const dx = b[0] - a[0],
      dz = b[2] - a[2],
      len = Math.hypot(dx, dz)
    if (len < 0.02) continue
    const at = (d: number, h: number, inset = 0): Vertex => [
      a[0] + (dx * d - dz * inset) / len,
      h,
      a[2] + (dz * d + dx * inset) / len,
    ]
    const high = (d: number) => a[1] + ((b[1] - a[1]) * d) / len
    const base = y + (metal ? 0.43 : 0.78)
    const strip = (h: number, k: number, c: Color, top = c) =>
      shell.quad(at(len, h), at(0, h), at(0, k), at(len, k), c, top)
    strip(foot, base - 0.12, tone(0x656574), tone(0x8c8585))
    strip(base - 0.12, base, fascia)
    const n = Math.ceil(len / (metal ? 1.15 : 4.55)),
      pitch = len / n
    const seam = Math.min(0.054, pitch * 0.13)
    function panel(l: number, r: number, left: number, right: number, color: Color, end: Color) {
      shell.quad(
        at(r, base, right),
        at(l, base, left),
        at(l, high(l) - 0.27, left),
        at(r, high(r) - 0.27, right),
        color,
        end,
      )
    }
    for (let j = 0; j < n; j++) {
      const l = j * pitch,
        r = l + pitch
      const finish = j % 4 === 0 ? cladding.clone().multiplyScalar(0.95) : cladding
      panel(l, r - seam * 2, 0, 0, shade, finish)
      panel(r - seam * 2, r - seam, 0, 0.028, joint, shade)
      panel(r - seam, r, 0.028, 0, shade, cladding)
    }
    for (const [low, hi, color] of [
      [0.27, 0.19, 0x565363],
      [0.19, 0, fascia.getHex()],
    ] as const) {
      shell.quad(at(len, b[1] - low), at(0, a[1] - low), at(0, a[1] - hi), at(len, b[1] - hi), tone(color))
    }
  }

  // Use easting and southing axes aligned with each building, independent
  // of its orientation to the road or to the adjacent tracks.
  const angle = id === topaz ? 0.409 : 0.196,
    c = Math.cos(angle),
    s = Math.sin(angle)
  const [x0, z0] = lot.ring[0]
  function point(u: number, v: number, lift: number): Vertex {
    const x = x0 + c * u + s * v,
      z = z0 - s * u + c * v
    let level = points[0][1]
    if (metal)
      for (let i = 0; i < indices.length; i += 3) {
        const a = points[indices[i]],
          b = points[indices[i + 1]],
          d = points[indices[i + 2]]
        const dx = b[0] - a[0],
          dz = b[2] - a[2],
          ex = d[0] - a[0],
          ez = d[2] - a[2]
        const det = dx * ez - dz * ex
        if (Math.abs(det) < 1e-7) continue
        const p = ((x - a[0]) * ez - (z - a[2]) * ex) / det,
          q = (dx * (z - a[2]) - dz * (x - a[0])) / det
        if (p < -0.0001 || q < -0.0001 || p + q > 1.0001) continue
        level = a[1] + p * (b[1] - a[1]) + q * (d[1] - a[1])
        break
      }
    return [x, level + lift, z]
  }
  function tile(u: number, v: number, w: number, d: number, h: number, color: number, rise = 0) {
    shell.quad(
      point(u, v, h),
      point(u, v + d, h + rise),
      point(u + w, v + d, h + rise),
      point(u + w, v, h),
      tone(color),
    )
  }
  function box(
    u: number,
    v: number,
    w: number,
    d: number,
    start: number,
    h: number,
    top: number,
    side: number,
  ) {
    tile(u, v, w, d, start + h, top)
    const ring = [
      [u, v],
      [u + w, v],
      [u + w, v + d],
      [u, v + d],
    ]
    for (let i = 0; i < 4; i++) {
      const [a, b] = ring[i],
        [e, f] = ring[(i + 1) % 4]
      shell.quad(
        point(e, f, start),
        point(a, b, start),
        point(a, b, start + h),
        point(e, f, start + h),
        tone(side),
      )
    }
  }
  function panels(u: number, v: number, columns: number, rows: number) {
    const w = 1.03,
      d = 1.93
    box(u - 0.08, v - 0.08, w * columns + 0.16, d * rows + 0.16, 0, 0.14, 0x9da1ac, 0x41414f)
    for (let i = 0; i < columns; i++)
      for (let j = 0; j < rows; j++) {
        const a = u + w * i,
          b = v + d * j
        tile(a, b, w - 0.043, d - 0.06, 0.152, (i + 3 * j) % 5 ? 0x39485b : 0x414f64, 0.103)
        tile(a, b + d * 0.48, w - 0.043, 0.022, 0.212, 0x78818a)
      }
  }
  if (id === solar) {
    // Offset blocks on the smaller NW warehouse. Leave the roof border and
    // the step in the south edge clear between groups.
    for (const [u, v, n, m] of [
      [2, 4, 9, 10],
      [12.6, 3, 8, 11],
      [23.1, 3, 9, 10],
      [35, 2, 8, 10],
      [46, 3, 9, 9],
      [56.7, 6, 8, 8],
      [68, 2, 11, 3],
      [68, 16.3, 10, 3],
      [63, 26, 12, 4],
    ])
      panels(u, v, n, m)
  } else if (id === north) {
    // The long center well has two parallel lines of small roof features.
    tile(12.8, 5.5, 21, 139, 0.022, 0xaaa99f)
    for (const u of [12.55, 33.6]) box(u, 5.25, 0.34, 139.45, 0, 0.64, 0xded8ca, 0x797885)
    for (const v of [5.25, 144.4]) box(12.55, v, 21.39, 0.3, 0, 0.64, 0xe0dbc9, 0x757281)
    tile(12.96, 5.65, 20.54, 1.35, 0.036, 0x72727b)
    for (let j = 0; j < 9; j++)
      for (const u of [15.3, 28.9]) {
        const v = 10.4 + j * 15.7
        box(u, v, 2.08, 2.62, 0.03, 0.52, 0x9c9fa1, 0x686774)
        tile(u + 0.14, v + 0.19, 1.8, 2.23, 0.56, 0x626672)
      }
    for (let j = 0; j < 25; j++) tile(1.35, 2 + j * 6.34, 10.9, 0.086, 0.028, 0x9f9a94)
    for (const v of [48, 112]) {
      for (let j = 0; j < 8; j++) tile(35.1, v + j * 3.8, 19.46, 0.08, 0.028, 0x9a978d)
    }
  } else if (id === topaz) {
    // Two legs of dark modules and contrasting terracotta bands are visible
    // above the white roof. Their positions follow the jogs in the footprint.
    panels(2.35, 37.3, 6, 19)
    panels(2.35, 76.1, 17, 5)
    panels(20.55, 76.1, 11, 5)
    for (const [u, v, w, d] of [
      [0.8, 2, 3.7, 30.5],
      [4.5, 26.7, 29.6, 5.8],
      [34.1, 11.3, 8.5, 67.2],
      [19.1, 71.7, 15, 3.8],
    ]) {
      box(u, v, w, d, 0, 0.26, 0xb57351, 0x936042)
      for (let k = 0.16; k < w; k += 0.38) tile(u + k - 0.06, v, 0.12, d, 0.276, 0xd49160)
    }
    box(11.1, 35.4, 0.4, 34.7, 0, 0.83, 0xe3ded4, 0xab9b95)
    box(11.1, 70.1, 19.8, 0.4, 0, 0.83, 0xe3ded4, 0xab9b95)
    for (const v of [38, 51, 63]) box(24, v, 3, 3.4, 0, 0.74, 0xb9b6ae, 0x888384)
  } else {
    // West shed standing seams and transverse laps.
    const sheets = [
      [0.55, -86.97, 1.35, 86.08],
      [2.39, -86.97, 16.4, 86.08],
    ]
    for (const [u, v, w, d] of sheets) {
      for (let j = 0.19; j < w - 0.08; j += 0.74) {
        tile(u + j, v, 0.073, d, 0.029, 0x8e8c8b)
        tile(u + j + 0.073, v, 0.046, d, 0.031, 0xd5cfc1)
      }
      for (let j = 6; j < d; j += 6.2) tile(u, v + j, w, 0.06, 0.046, 0x8d8986)
    }
    tile(2.1, -86.96, 0.29, 86.1, 0.061, 0xdcdad0)
    tile(2.6, -86.75, 16.1, 23, 0.014, 0xe5e2d8)
  }
  return true
}
