import { Color } from 'three'
import type { Lot } from './map'
import type { Vertex } from './roof'

// Exterior only, OSM 743777618. Local metres go across and down the roof.
// The 2020 class 6 returns resolve two different ridges and a low south lip
// that disappear when the largest fitted planes are extended to the outline.
// Use ring interpolation at every break to keep the v15 wall colliders.
type Skin = {
  quad(a: Vertex, b: Vertex, c: Vertex, d: Vertex, color: Color, top?: Color): void
}
type Plan = [number, number]
type Edge = [Plan, Plan]
const shade = (hex: number, gain = 1) => new Color(hex).multiplyScalar(gain)
const mix = (a: Plan, b: Plan, t: number): Plan => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
const length = (a: Plan, b: Plan) => Math.hypot(b[0] - a[0], b[1] - a[1])
const point = ([x, z]: Plan, y: number): Vertex => [x, y, z]
const drip = shade(0x68757d),
  zinc = shade(0xb6bfc1),
  dark = shade(0x413f47)
const trim = shade(0xd5d2c2),
  chalk = shade(0xf9f5df),
  mortar = shade(0x656673)

export function hammondShed(lot: Lot, skin: Skin, foot: number) {
  const [nw, ne, east, wing, se, sw, step, inner] = lot.ring
  const base = lot.base!
  const evening = typeof location !== 'undefined' && !location.search.includes('daylight')
  const w = mix(step, sw, (71.65 - 17.35) / (81.65 - 17.35))
  const innerEast = mix(ne, east, 17.35 / 71.65)
  const lipW = mix(step, sw, (80.22 - 17.35) / (81.65 - 17.35))
  const lipE = mix(wing, se, (80.22 - 71.65) / 10)
  const ridge = (edge: Edge, offset: number) => mix(...edge, offset / length(...edge))
  const n = ridge([nw, ne], 13.57),
    m = ridge([inner, innerEast], 13.57)
  const south = ridge([w, wing], 19.66),
    end = ridge([lipW, lipE], 19.66)
  // High bay, narrow western extension, then the much wider transverse end.
  // Each pair is a roof cross section with left/right eave heights in metres.
  function sheet(a: Plan, b: Plan, c: Plan, d: Plan, l: number, r: number, paint: number) {
    const count = Math.ceil(length(a, b) / 0.86)
    const at = (u: number, v: number, lift = 0) =>
      point(mix(mix(a, b, u), mix(c, d, u), v), base + l + (r - l) * u + lift)
    for (let i = 0; i < count; i++) {
      const j = i / count,
        k = (i + 1) / count,
        q = k - 0.041 / count
      const sheet = shade(paint, 0.955 + 0.046 * Math.sin(13.72 * i))
      skin.quad(at(j, 0), at(j, 1), at(q, 1), at(q, 0), sheet)
      skin.quad(at(q, 0), at(q, 1), at(k, 1, 0.036), at(k, 0, 0.036), drip)
      skin.quad(at(k, 0, 0.036), at(k, 1, 0.036), at(k, 1), at(k, 0), zinc)
    }
    // Narrow transverse laps and the strip of shade under the adjoining step.
    for (let i = 6.1; i < length(a, c) - 0.2; i += 6.1) {
      const v = i / length(a, c)
      skin.quad(
        at(0, v, 0.009),
        at(1, v, 0.009),
        at(1, v + 0.075 / length(a, c), 0.009),
        at(0, v + 0.075 / length(a, c), 0.009),
        drip,
      )
    }
  }
  sheet(nw, n, inner, m, 4.95, 6.13, 0xc9c7bd)
  // Close the small change of pitch above the north-west jog.
  const jog = mix(step, m, length(step, inner) / length(step, m))
  const join = 4.18 + ((6.13 - 4.18) * length(step, inner)) / length(step, m)
  skin.quad(
    point(jog, base + join - 0.01),
    point(inner, base + 4.95),
    point(m, base + 6.13),
    point(m, base + 6.12),
    drip,
  )
  sheet(n, ne, m, innerEast, 6.13, 5.16, 0xbab8b2)
  sheet(step, m, w, south, 4.18, 6.13, 0xc6c5bc)
  sheet(m, innerEast, south, east, 6.13, 5.16, 0xb2b2aa)
  sheet(w, south, lipW, end, 3.64, 5.24, 0xb8a89a)
  sheet(south, wing, end, lipE, 5.24, 3.49, 0xafa297)
  sheet(lipW, lipE, sw, se, 2.89, 2.89, 0xccc8b9)

  // Vertical runs follow the actual roof plane, including the folded rake,
  // recess below the eaves, and pale pressed ribs over a grey lower course.
  // Small fittings, joinery, vent sizes and weathering are interpretations.
  function elevation(a: Plan, b: Plan, left: number, right: number, low = 0, far = false) {
    const span = length(a, b)
    const dx = (b[0] - a[0]) / span,
      dz = (b[1] - a[1]) / span
    const p = (u: number, h: number, out = 0): Vertex => [
      a[0] + u * dx + dz * out,
      base + h,
      a[1] + u * dz - dx * out,
    ]
    const top = (u: number) => left + ((right - left) * u) / span
    const face = (u: number, v: number, h: number, k: number, col: Color, high = col, out = 0) =>
      skin.quad(p(v, h, out), p(u, h, out), p(u, k, out), p(v, k, out), col, high)
    const band = (lo: number, hi: number, d1: number, d2: number, col: Color) =>
      skin.quad(
        p(span, right + lo, d1),
        p(0, left + lo, d1),
        p(0, left + hi, d2),
        p(span, right + hi, d2),
        col,
      )
    if (!low) {
      face(0, span, foot - base, 0.39, mortar, shade(0xaea497))
      face(0, span, 0.39, 1.26, shade(0x6b767d), shade(0x9eadae))
      face(0, span, 1.26, 1.34, drip)
    }
    const sill = low || 1.34
    const count = Math.ceil(span / (far ? 1.15 : 0.314))
    for (let i = 0; i < count; ++i) {
      const u = (span * i) / count,
        v = (span * (i + 1)) / count
      const bay = Math.floor(i / 4)
      const age = 0.954 + 0.059 * Math.sin(17.5 * bay) + 0.026 * Math.cos(i * 4.01)
      const west = dz < -0.94
      // Bake a soft tree shadow and the reflected light of the two nearest
      // solar poles into the metal, without enabling dynamic point lights.
      const along = a[1] + u * dz
      const crown = west
        ? Math.max(0, 1 - Math.abs(along - 1493.8) / 5.2, 1 - Math.abs(along - 1435.5) / 5.3)
        : 0
      const pool =
        evening && west
          ? Math.max(0, 1 - Math.min(Math.abs(along - 1497), Math.abs(along - 1444)) / 16) ** 2
          : 0
      const wear = bay % 11 === 3 ? 0xccc0a9 : 0xc3c3bd
      const z = shade(wear, age * (1 - 0.26 * crown)),
        panel = shade(0xfffef4, age * (1 - 0.37 * crown))
      if (pool) {
        const warm = shade(0xffc073, pool * 0.72)
        z.add(warm)
        panel.add(warm)
      }
      const strip = (s: number, t: number, r: number, q: number, color: Color, light: Color) => {
        skin.quad(
          p(t, sill, q),
          p(s, sill, r),
          p(s, top(s) - 0.29, r),
          p(t, top(t) - 0.29, q),
          color,
          light,
        )
      }
      strip(u, v - 0.048, 0, 0, z, panel)
      strip(v - 0.048, v - 0.019, 0, 0.028, trim, chalk)
      strip(v - 0.019, v, 0.028, 0, drip, zinc)
    }
    band(-0.29, -0.146, 0, 0, shade(0x898987))
    band(-0.146, -0.1, 0, 0.22, dark)
    band(-0.1, 0.022, 0.22, 0.22, drip)
    band(0.022, 0.05, 0.22, 0.18, zinc)
    band(0.05, 0, 0.18, 0, trim)
    // Pressed metal vents high on the two gables. No lettering or signs.
    const louvre = (u: number, height: number, width: number, rows: number) => {
      const v = u + width
      face(u - 0.043, v + 0.043, height - 0.043, height + 0.075 * rows + 0.043, drip, zinc, 0.042)
      face(u, v, height, height + 0.075 * rows, dark, shade(0x3c4852), 0.05)
      for (let i = 0; i < rows; i++) {
        const h = height + 0.075 * i
        skin.quad(
          p(v, h, 0.091),
          p(u, h, 0.091),
          p(u, h + 0.042, 0.052),
          p(v, h + 0.042, 0.052),
          drip,
          zinc,
        )
      }
    }
    if (a === nw || a === n || a === lipE || a === end) {
      louvre(left > right ? 0.23 : span - 1.61, Math.max(left, right) - 1.36, 1.38, 9)
    }
    if (low || far || span < 3) return
    // Projecting corner caps and shallow box-section rain leaders.
    for (const u of [0.04, span - 0.13]) face(u, u + 0.095, 0.39, top(u) - 0.16, drip, zinc, 0.05)
    if (span > 8 && left === right) {
      const pipes = Math.ceil(span / 19)
      for (let i = 0; i <= pipes; i++) {
        const u = 0.55 + ((span - 1.1) * i) / pipes
        face(u - 0.055, u + 0.23, 0.16, left - 0.15, shade(0x737577), shade(0x999a96), 0.038)
        face(u - 0.06, u + 0.06, 0.18, left - 0.097, drip, zinc, 0.166)
        for (const s of [-0.06, 0.06])
          skin.quad(
            p(u + s, 0.18, 0.04),
            p(u + s, 0.18, 0.166),
            p(u + s, left - 0.097, 0.166),
            p(u + s, left - 0.097, 0.04),
            drip,
          )
        for (const h of [0.35, 1.7, 3.15])
          if (h < left - 0.28) face(u - 0.08, u + 0.08, h, h + 0.064, dark, drip, 0.17)
      }
    }
    if (a === se) {
      // Narrow, low south return. The facade is sealed, with no interior.
      for (let u = 0.42; u < span - 0.6; u += 4.5) {
        face(u, u + 0.16, 0.17, 2.64, drip, zinc, 0.062)
        face(u + 0.16, u + 0.22, 0.17, 2.6, mortar, drip, 0.039)
        if (u + 4.2 < span && (u < 8 || u > 31 || (u > 17 && u < 25))) {
          louvre(u + 0.48, 1.94, 1.65, 6)
          louvre(u + 2.19, 1.94, 1.65, 6)
        }
      }
    }
  }
  // Clockwise outline and short exposed vertical steps between planes.
  elevation(nw, n, 4.95, 6.13)
  elevation(n, ne, 6.13, 5.16)
  elevation(ne, east, 5.16, 5.16, 0, true)
  elevation(east, wing, 4.35, 3.49, 0, true)
  elevation(wing, lipE, 3.49, 3.49, 0, true)
  elevation(lipE, se, 2.89, 2.89)
  elevation(se, sw, 2.89, 2.89)
  elevation(sw, lipW, 2.89, 2.89)
  elevation(lipW, w, 3.64, 3.64)
  elevation(w, step, 4.18, 4.18)
  elevation(step, inner, 4.18, join)
  elevation(inner, nw, 4.95, 4.95)
  elevation(lipE, end, 3.49, 5.24, 2.88)
  elevation(end, lipW, 5.24, 3.64, 2.88)
  elevation(east, south, 5.16, 6.13, 4.29, true)
  elevation(south, w, 6.13, 4.18, 3.59, true)
}
