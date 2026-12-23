// 611 S Milpitas Blvd. Local u runs northwest from the southeast bevel,
// v toward the boulevard. All dimensions are metres in the v17 projection.
import { Color } from 'three'
import type { Batches } from './batch'
import type { Terrain } from './map'
import type { Vertex } from './roof'

type Surface = {
  quad(a: Vertex, b: Vertex, c: Vertex, d: Vertex, color: Color, top?: Color): void
}
type Wall = { mx: number; mz: number; width: number; c: number; s: number; yaw: number }

const angle = 1.985935125
const cos = Math.cos(angle), sin = Math.sin(angle)
const xz = (u: number, v: number): [number, number] =>
  [-898.85 + cos * u + sin * v, 1251.62 - sin * u + cos * v]
const concrete = new Color(0xbab6b1), edge = new Color(0xd8cebf), joint = new Color(0x696674)
const shadow = new Color(0x464955), plaster = new Color(0xe5e3d9), blue = new Color(0x496781)
const reveal = new Color(0x8997a1), bronze = new Color(0x293442)

function walk(map: Terrain, shell: Surface) {
  // Fit the city's 1.6–1.9 m strip to the narrower game asphalt on
  // way 407479632. Lower and taper clear of both parking flares.
  const section = (u: number) => {
    const curb = 14.91 - 0.00155 * u
    const end = Math.min(u + 26.2, 90.72 - u)
    const rise = 0.035 + 0.112 * Math.min(1, end / 2.2)
    const width = Math.min(1.86 - 0.0026 * u,
      1.34 + Math.max(0, u + 20) * 0.14, 1.38 + Math.max(0, 84 - u) * 0.12)
    const at = (offset: number, h: number): Vertex => {
      const [x, z] = xz(u, curb - offset)
      return [x, map.height(x, z) + h, z]
    }
    return [at(0, -0.08), at(0, rise - 0.026), at(0.032, rise), at(0.188, rise),
      at(0.217, rise - 0.009), at(width, rise - 0.009), at(width, -0.08)]
  }
  let last = section(-26.2)
  const colors = [reveal, edge, edge, joint, concrete, joint]
  const tints = [concrete, new Color(0xb2b0ac), new Color(0xbebbb7), new Color(0xb9b6b2)]
  const close = (p: Vertex[]) => shell.quad(p[0], p[1], p[5], p[6], joint)
  close(last)
  const slab = (90.72 + 26.2) / 52
  for (let i = 0; i < 52; ++i) {
    colors[4] = tints[(i * 7 + Math.floor(i / 3)) % 4]
    for (const t of [0.48, 0.977, 1]) {
      const next = section(-26.2 + slab * (i + t))
      for (let j = 0; j < colors.length; ++j) {
        const face = t === 1 && j === 4 ? joint : colors[j]
        shell.quad(last[j], next[j], next[j + 1], last[j + 1], face)
      }
      last = next
    }
  }
  close(last)

  // Curve through the light strip in the 2022 NAIP sample, extending
  // its ambiguous ends to the wall and to the back edge of the sidewalk.
  const arc = (t: number) => {
    const k = 1 - t
    const u = 31.85 + 20 * t * t * (3 - 2 * t)
    const v = 0.05 + 17.1 * k * k * t + 2.16 * k * t * t + 13.15 * t ** 3
    const du = 120 * k * t
    const dv = 17.1 * k * k - 29.88 * k * t + 37.29 * t * t
    const length = Math.hypot(du, dv)
    return [-0.86, -0.68, 0.68, 0.86].map((r): Vertex => {
      const [x, z] = xz(u + r * dv / length, v - r * du / length)
      return [x, map.height(x, z) + 0.048 + 0.068 * t ** 6, z]
    })
  }
  const brick = new Color(0x976f5d)
  let p = arc(0)
  for (let i = 1; i <= 36; i++) {
    const q = arc(i / 36)
    for (let j = 0; j < 3; ++j)
      shell.quad(p[j], q[j], q[j + 1], p[j + 1], j === 1 ? concrete : brick)
    p = q
  }
}

// Reuse the cell's ordinary opaque and glass buffers. The rear suite,
// original shell, roof triangles and all perimeter contacts stay in place.
export function milpitasOffice(e: Wall, y: number, map: Terrain, batch: Batches, shell: Surface, lit: Surface) {
  const outward = e.s * sin + e.c * cos
  if (outward < 0.6) return false
  const long = outward > 0.99
  if (long) walk(map, shell)
  const w = e.width
  // Miter the two projecting parapet returns where the three walls meet.
  const south = e.c > 0
  const point = (u: number, h: number, v: number): Vertex => {
    if (u === 0 && !south) u -= v * (long ? 0.439 : 0.425)
    if (u === w && (long || south)) u += v * (long ? 0.425 : 0.439)
    return [e.mx + (u - w / 2) * e.c + v * e.s, y + h, e.mz - (u - w / 2) * e.s + v * e.c]
  }
  const strip = (a: number, b: number, lo: number, hi: number, v: number, col: Color, top = col, surface = shell) =>
    surface.quad(point(a, lo, v), point(b, lo, v), point(b, hi, v), point(a, hi, v), col, top)
  const ledge = (a: number, b: number, h: number, v: number, d: number, col: Color) =>
    shell.quad(point(a, h, v), point(b, h, v), point(b, h, d), point(a, h, d), col)
  const jamb = (u: number, lo: number, hi: number, v: number, d: number, col: Color) =>
    shell.quad(point(u, lo, v), point(u, lo, d), point(u, hi, d), point(u, hi, v), col)

  // April 2020 class 6 returns show a low deck behind a ~6.3 m rim,
  // interrupted over a four-metre span on the straight face.
  strip(0, w, -1.2, 0.64, 0.09, shadow, reveal)
  strip(0, w, 0.64, 5.62, 0.09, concrete, plaster)
  for (const [a, b, high] of long ? [[0, 16, 6.32], [16, 20, 5.68], [20, w, 6.32]] : [[0, w, 6.32]]) {
    strip(a, b, 5.29, high, 0.125, concrete, plaster)
    strip(a, b, high - 0.105, high, 0.165, reveal)
    ledge(a, b, high, -0.16, 0.165, edge)
    strip(a, b, 5.61, high, -0.16, reveal)
    if (south || (long && a === 20)) jamb(a, 5.49, high, -0.16, 0.125, concrete)
    if ((!long && !south) || (long && b === 16)) jamb(b, 5.49, high, -0.16, 0.125, concrete)
  }

  const daylight = typeof location !== 'undefined' && location.search.includes('daylight')
  const dark = new Color(daylight ? 0x475360 : 0x22293d)
  const sky = new Color(daylight ? 0x8fb5c6 : 0x59668a)
  const warm = new Color(0xf8d2a0), shade = new Color(0x85655c)
  const cool = new Color(daylight ? 0xb5c6ca : 0x526079)
  // Window spacing and finish subdivisions are estimates. The two
  // chamfered ends have a wider recess in the middle of the lidar edge.
  const groups = long ? [[0.8, 15.6, 3], [20.4, 43.6, 5], [44.7, w - 0.8, 5]]
    : [[0.85, w * 0.29, 1], [w * 0.315, w * 0.685, 2], [w * 0.71, w - 0.85, 1]]
  for (const [group, [a, b, count]] of groups.entries()) {
    const center = !long && group === 1
    const low = center ? 0.46 : 0.85
    const high = center ? 3.77 : 3.18
    const pitch = (b - a) / count
    strip(a, b, low - 0.17, high + 0.25, 0.122, shadow, bronze)
    if (center) {
      strip(a, b, high + 0.25, 5.28, 0.122, blue, reveal)
      for (let j = 1; j < 6; j++) {
        const u = a + (j / 6) * (b - a)
        strip(u - 0.03, u + 0.03, high + 0.25, 5.28, 0.146, bronze)
      }
    }
    for (let j = 0; j < count; ++j) {
      const left = a + j * pitch
      const on = !daylight && (j + 2 * group + (long ? 0 : 1)) % 4 === 1
      for (let k = 0; k < 3; ++k) {
        const x = left + 0.185 + k * ((pitch - 0.37) / 3)
        const end = x + (pitch - 0.37) / 3 - 0.071
        const blind = (j * 3 + k + group) % 7 === 2
        strip(x, end, low, high - 0.49, 0.147, on ? shade : dark, on ? warm : sky, lit)
        if (blind) strip(x, end, high - 1.34, high - 0.49, 0.163, on ? warm : cool, on ? shade : dark, lit)
        strip(x, end, high - 0.425, high, 0.147, on ? warm : sky, on ? shade : dark, lit)
      }
      if (j > 0) {
        strip(left - 0.15, left + 0.11, low - 0.17, high + 0.25, 0.223, reveal, edge)
        for (const u of [left - 0.15, left + 0.11]) jamb(u, low - 0.17, high + 0.25, 0.12, 0.223, shadow)
        strip(left - 0.029, left + 0.019, high + 0.25, 5.29, 0.111, reveal)
      }
    }
    for (const u of [a, b]) jamb(u, low - 0.18, high + 0.25, 0.09, 0.235, reveal)
    ledge(a, b, low - 0.06, 0.1, 0.265, edge)
    strip(a, b, low - 0.17, low - 0.06, 0.265, concrete)
    ledge(a, b, high + 0.15, 0.1, 0.24, shadow)
    strip(a, b, high + 0.15, high + 0.27, 0.24, blue)
    ledge(a, b, high + 0.27, 0.09, 0.24, reveal)
  }

  // Low, discontinuous planting at the foot of the walls. Preserve the
  // grass setback, existing tree positions, street hardware and sight lines.
  for (let i = 0; i < w - 1; i += 2.1) {
    if (south && i < 2) continue
    if (long && (Math.abs(i - 9) < 2 || Math.abs(i - 31) < 3 || Math.abs(i - 55) < 1.8)) continue
    const [x, , z] = point(0.94 + i, 0, 1.22 + Math.cos(i * 0.52) * 0.25)
    const h = 0.86 + 0.245 * Math.sin(i * 1.51)
    batch.shape(i % 3 > 1.5 ? 'shrub0' : 'shrub1', x, map.height(x, z) - 0.13, z,
      1.5, h, 1.04, i % 4 < 2 ? '#e1d29e' : '#bacdb2', e.yaw)
  }
  return true
}
