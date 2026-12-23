import type * as T from 'three'
import type { DeckPanels } from './decks.ts'
import type { Terrain } from './map.ts'
import { bridgeHeight, bridgePoint, halfSpan } from './calaveras.ts'

// Caltrans 37-0302. The two mainlines and two weaving paths use a single
// skewed box-girder bridge. See evidence/records for dimensions and sources.
// u increases east, s increases south. All offsets below use this same frame.
const median = (u: number) => 0.93 + 0.0014 * u
const width = 36.75
const thickness = 1.3
const faceS = 21.8
type Vertex = [number, number, number]
function at(u: number, s: number, rise = 0): Vertex {
  const { x, z } = bridgePoint(u, s)
  // The approach grid is quantized at 20 mm. A small paving lip at the
  // two notches prevents grass triangles showing through the driving surface.
  const lip = 0.022 * Math.max(0, (4 * Math.abs(s)) / halfSpan - 3)
  return [x, bridgeHeight(u, s) + rise + lip, z]
}

// Pier count and flare are visual estimates. The bent follows the gap between
// the lower roadways, independently of the median on top of the bridge.
export const calaverasPiers = [-32, -24, -16, -8, 0, 8, 16, 24, 32].map((u) => {
  const s = median(u)
  return { u, s, ...bridgePoint(u, s), radius: 0.84 }
})

export function calaverasSoffit(u: number, s: number) {
  const bevel = Math.max(0, Math.min(1, (Math.abs(u) - 34.7) / 0.85))
  return bridgeHeight(u, s) - thickness + bevel * 0.91
}

export function makeCalaverasDeck(map: Terrain, panels: DeckPanels, concrete: T.Material) {
  const { face } = panels
  // Match the analytic crown to within a millimeter without a second overlay
  // mesh sitting in the road. Every longitudinal profile shares these cuts.
  const stations = Array.from({ length: 9 }, (_, i) => halfSpan * (i / 4 - 1))
  const cuts = [-width, -35.55, -34.7, -25, -8, -0.35, 0.35, 8, 24, 27, 34.7, 35.55, width]
  function strip(
    u: number,
    v: number,
    h: number,
    k: number,
    tint: number,
    start = -halfSpan,
    end = halfSpan,
  ) {
    for (let j = 1; j < stations.length; j++) {
      const a = Math.max(stations[j - 1], start),
        b = Math.min(stations[j], end)
      if (a < b) face(at(u, a, h), at(v, a, k), at(v, b, k), at(u, b, h), tint)
    }
  }
  function band(u: number, v: number, tint: number, h = 0, start = -halfSpan, end = halfSpan) {
    strip(u, v, h, h, tint, start, end)
  }
  function wall(u: number, v: number, s: number, h: number, k: number, tint: number) {
    face(at(u, s, h), at(v, s, h), at(v, s, k), at(u, s, k), tint)
  }
  function block(u: number, v: number, s: number, d: number, h: number, k: number, tint: number, top = tint) {
    const a = s - d / 2,
      b = s + d / 2
    wall(u, v, a, h, k, tint)
    wall(u, v, b, h, k, tint)
    strip(u, u, h, k, tint, a, b)
    strip(v, v, h, k, tint, a, b)
    band(u, v, top, k, a, b)
    band(u, v, 0x373249, h, a, b)
  }

  // Shoulder panels, texture changes at the collector boundaries and
  // flush concrete between the northbound ramp and the through lanes.
  for (let i = 1; i < cuts.length; i++) {
    const a = cuts[i - 1],
      b = cuts[i]
    band(a, b, 0x46495d)
    for (const side of [-1, 1]) {
      const joint = side * (halfSpan - 0.095)
      band(a, b, 0x2f3046, 0.008, joint - 0.046, joint + 0.046)
      band(a, b, 0x848091, 0.009, joint - 0.064, joint - 0.046)
      wall(a, b, side * halfSpan, -0.42, 0, 0x655d72)
    }
  }
  band(22.45, 23.9, 0x898491, 0.003)
  for (const u of [22.45, 23.9]) band(u - 0.038, u + 0.038, 0xb7a9aa, 0.005)
  for (let j = -4; j <= 4; j++) band(22.45, 23.9, 0x56536a, 0.006, j * 6 - 0.026, j * 6 + 0.026)
  function lanes(center: number, count: number, lane: number, sb: boolean, main: boolean, phase: number) {
    const left = center - (count * lane) / 2,
      right = center + (count * lane) / 2
    // Small lateral drift at the two weaving paths carries through to their
    // approach centrelines. Both strips remain open, with no division stripe.
    const taper = main ? 0 : sb ? -0.0148 : -0.0111
    function ribbon(u: number, v: number, y: number, tint: number) {
      for (let j = 1; j < stations.length; j++) {
        const a = stations[j - 1],
          b = stations[j]
        face(
          at(u + a * taper, a, y),
          at(v + a * taper, a, y),
          at(v + b * taper, b, y),
          at(u + b * taper, b, y),
          tint,
        )
      }
    }
    for (let i = 0; i < count; i++) {
      const u = left + i * lane
      ribbon(u, u + lane, 0.002, main ? (i % 2 ? 0x595c6e : 0x5c5e71) : 0x52556a)
      for (const wheel of [-0.84, 0.84]) {
        const t = u + lane / 2 + wheel
        ribbon(t - 0.39, t + 0.39, 0.004, main ? 0x56596d : 0x4e5167)
        ribbon(t - 0.2, t + 0.2, 0.005, main ? 0x52556a : 0x4a4e63)
      }
      if (!main || !i) continue
      band(u - 0.028, u + 0.028, 0x3a3a50, 0.007)
      // The southbound express-lane paint continues across both paving
      // notches. In this east-positive frame its left lane is the last one.
      if (sb && i === count - 1) {
        for (const m of [u - 0.18, u + 0.18]) band(m - 0.075, m + 0.075, 0xf4eee4, 0.015)
        continue
      }
      for (let d = -phase % 12.19; d < halfSpan * 2; d += 12.19) {
        const a = Math.max(0, d),
          b = Math.min(halfSpan * 2, d + 3.05)
        if (a >= b) continue
        const m = sb ? a - halfSpan : halfSpan - b,
          n = sb ? b - halfSpan : halfSpan - a
        band(u - 0.08, u + 0.08, 0xe2dfdb, 0.015, m, n)
        band(u - 0.07, u + 0.07, 0xfff5cd, 0.019, m, Math.min(n, m + 0.16))
      }
    }
    for (const side of [-1, 1]) {
      const u = side < 0 ? left : right
      const yellow = sb ? side > 0 : side < 0
      ribbon(u - 0.093, u + 0.093, 0.014, yellow ? 0xffc461 : 0xeae5db)
      if (main) {
        const r = u + side * 0.39
        for (let s = -halfSpan + 0.2; s < halfSpan - 0.2; s += 0.4)
          band(r - 0.12, r + 0.12, 0x373950, 0.006, s, s + 0.16)
      }
      for (let s = -25; s < 28; s += 6.095) {
        const k = u + s * taper
        band(k - 0.057, k + 0.057, yellow ? 0xffe68c : 0xffffeb, 0.019, s, s + 0.17)
      }
    }
    if (main)
      for (let s = -phase % 6.095; s < 2 * halfSpan; s += 6.095) {
        if (s < 0.1) continue
        const t = sb ? s - halfSpan : halfSpan - s
        band(left, right, 0x48495e, 0.009, t - 0.018, t + 0.018)
        band(left, right, 0x6a6b7a, 0.01, t + 0.018, t + 0.047)
      }
  }
  lanes(-13.44, 4, 3.65, true, true, map.decks.get(51383539)?.[0].clover?.[0].s ?? 0)
  lanes(13.9, 3, 3.65, false, true, map.decks.get(51383538)?.[0].clover?.[0].s ?? 0)
  lanes(-30.9, 2, 3.6, true, false, 0)
  lanes(29.1, 2, 3.6, false, false, 0)

  // Three longitudinal full-length rail quantities in the inventory.
  // The west collector divider follows the separate surveyed alignment.
  for (const u of [0, -24.88]) {
    for (const side of [-1, 1]) {
      const a = u + 0.34 * side,
        b = u + 0.19 * side,
        c = u + 0.11 * side
      band(a, a + side * 0.24, 0x38384e, 0.002)
      strip(a, a, -0.025, 0.1, 0x625f73)
      strip(a, b, 0.1, 0.34, side === 1 ? 0x92889c : 0xba9f9e)
      strip(b, c, 0.34, 0.92, side === 1 ? 0x716d85 : 0xa8939c)
      for (const end of [-halfSpan, halfSpan]) {
        face(at(u, end), at(a, end), at(b, end, 0.34), at(u, end, 0.34), 0x645f77)
        face(at(u, end, 0.34), at(b, end, 0.34), at(c, end, 0.92), at(u, end, 0.92), 0x716c82)
      }
    }
    band(u - 0.11, u + 0.11, 0xd3b6a9, 0.92)
    for (let s = -26; s < 28; s += 6) {
      block(u - 0.12, u + 0.12, s, 0.11, 0.92, 1.027, 0x443f53)
      block(u - 0.075, u + 0.075, s, 0.12, 0.955, 1.012, 0xffba53)
    }
  }
  for (const sign of [-1, 1]) {
    const edge = sign * width,
      inside = edge - sign * 0.4,
      post = edge - sign * 0.19
    const lip = (a: number, b: number, h: number, k: number, tint: number) =>
      strip(edge - sign * a, edge - sign * b, h, k, tint)
    lip(0.4, 0.4, -0.02, 0.12, 0x716b80)
    lip(0.4, 0.29, 0.12, 0.46, 0xb19ba0)
    lip(0.29, 0.29, 0.46, 0.59, 0x93889b)
    lip(0.29, 0, 0.59, 0.59, 0xe0bfab)
    lip(0, 0, 0.59, -0.2, sign > 0 ? 0x9f909e : 0xb89da2)
    lip(0, 0.025, -0.2, -0.25, 0x6d6077)
    lip(0.025, 0.025, -0.25, -0.39, 0x82748a)
    lip(0, 0.05, -0.39, -0.39, 0x706379)
    // Galvanized rail with a chamfered crown, footplates and delineators.
    lip(0.34, 0.34, 0.84, 0.967, 0x898ba6)
    lip(0.34, 0.304, 0.967, 1.005, 0xf2d6bd)
    lip(0.304, 0.055, 1.005, 1.005, 0xd2b5ae)
    lip(0.055, 0.055, 1.005, 0.84, 0xaaa3b6)
    lip(0.055, 0.34, 0.84, 0.84, 0x4d485e)
    for (const end of [-halfSpan, halfSpan]) {
      wall(inside, edge, end, 0, 0.46, 0x776f83)
      wall(edge - sign * 0.29, edge, end, 0.46, 0.59, 0x8b8196)
      wall(edge - sign * 0.34, edge - sign * 0.055, end, 0.84, 1.005, 0x746e86)
    }
    for (let i = 0; i <= 18; i++) {
      const s = (i / 9 - 1) * (halfSpan - 0.21)
      block(post - 0.091, post + 0.091, s, 0.25, 0.59, 0.638, 0x504e67, 0xaaa0b4)
      block(post - 0.063, post + 0.063, s, 0.131, 0.638, 0.846, 0x817e99)
      if (i % 2 === 0) {
        block(post - 0.08, post + 0.08, s, 0.11, 1.005, 1.125, 0x4a475d)
        block(post - 0.057, post + 0.057, s, 0.12, 1.04, 1.105, 0xfff6cf)
      }
      if (i % 3 === 1)
        strip(edge + 0.002 * sign, edge + 0.002 * sign, -0.19, 0.59, 0x726477, s - 0.017, s + 0.017)
    }
  }

  // Continuous concrete soffit. The outer boxes taper into a thinner
  // overhang. Dark recesses and construction joints distinguish the spans.
  for (let i = 1; i < cuts.length; i++) {
    const a = cuts[i - 1],
      b = cuts[i]
    const ha = calaverasSoffit(a, 0) - bridgeHeight(a, 0),
      hb = calaverasSoffit(b, 0) - bridgeHeight(b, 0)
    const outer = Math.max(Math.abs(a), Math.abs(b))
    strip(
      a,
      b,
      ha,
      hb,
      outer > 35.55 ? 0x645970 : outer > 34.7 ? 0x84768a : outer >= 25 ? 0x514d63 : 0x44445b,
    )
    for (const side of [-1, 1]) {
      const end = side * halfSpan
      face(at(a, end, -0.39), at(b, end, -0.39), at(b, end, hb), at(a, end, ha), 0x4e485d)
    }
    // Vertical facing along the two approach embankments and recessed seat.
    for (const side of [-1, 1]) {
      const t = side * faceS
      wall(a, b, t + side * 0.14, -10, -0.38, 0x3d3a50)
      block(a, b, t + side * 0.01, 0.31, -1.99, -1.3, 0x5a536a)
      block(a, b, t - side * 0.05, 0.25, -2.07, -1.99, 0x81768a)
    }
  }
  for (const side of [-1, 1]) {
    for (let j = -15; j < 15; j++) {
      const u = 2.4 * j + 0.025,
        v = 2.4 * (j + 1) - 0.025,
        t = faceS * side
      wall(u, v, t, -10, -2.08, j % 2 ? 0x797184 : 0x736d81)
      wall(u, v, t - side * 0.005, -2.7, -2.08, 0x605a70)
      wall(u, v, t - side * 0.006, -5.91, -5.85, 0x585568)
      wall(u, v, t - side * 0.008, -8.45, -6.77, 0x534f67)
      if (j % 4 === 0) block(u, u + 0.15, t - side * 0.075, 0.145, -7.61, -1.93, 0x5a556b)
    }
  }
  // A concrete toe follows the boulevard grade. Anchor it on the flat
  // shoulder rather than the stepped terrain hidden behind each wall.
  for (const side of [-1, 1]) {
    const toe = (u: number, s: number, h: number): Vertex => {
      const foot = bridgePoint(u, 12 * side)
      const point = bridgePoint(u, s * side)
      return [point.x, map.height(foot.x, foot.z) + h, point.z]
    }
    const section = [
      [19.8, -0.32],
      [19.8, 0.18],
      [19.92, 0.27],
      [20.32, 0.27],
      [21.62, 0.91],
      [21.87, 0.91],
    ]
    const tones = [0x4c495e, 0x9991a0, 0x81798b, 0x696579, 0x504c61]
    for (let j = 0; j < 30; j++) {
      const u = -width + j * 2.45,
        v = u + 2.45
      for (let k = 1; k < section.length; k++) {
        const [a, y] = section[k - 1],
          [b, z] = section[k]
        face(toe(u, a, y), toe(v, a, y), toe(v, b, z), toe(u, b, z), tones[k - 1])
        if (k >= 2 && j > 0)
          face(
            toe(u, a, y + 0.006),
            toe(u + 0.035, a, y + 0.006),
            toe(u + 0.035, b, z + 0.006),
            toe(u, b, z + 0.006),
            0x464357,
          )
        if (j === 0 || j === 29) {
          const end = j === 0 ? u : v
          face(toe(end, a, y), toe(end, b, z), toe(end, b, -0.32), toe(end, a, -0.32), 0x5e566c)
        }
      }
      if (j % 4 === 2)
        face(
          toe(u + 0.72, 19.788, 0.05),
          toe(u + 1.73, 19.788, 0.05),
          toe(u + 1.73, 19.788, 0.14),
          toe(u + 0.72, 19.788, 0.14),
          0x29283a,
        )
    }
  }
  // Lightweight surface-mounted underpass luminaires and dark conduits.
  for (const side of [-1, 1]) {
    const s = side * 3.5 + 0.93
    for (let u = -33; u <= 31; u += 4) {
      const lo = u,
        hi = Math.min(33, u + 4)
      // Split steep crown and slope changes to keep fixtures against the soffit.
      const breaks = [lo, ...cuts.filter((c) => c > lo && c < hi), hi]
      for (let i = 1; i < breaks.length; i++)
        band(breaks[i - 1], breaks[i], 0x302e42, -thickness - 0.015, s - 0.032, s + 0.032)
    }
    for (const u of [-26, -10, 10, 26]) {
      block(u - 0.78, u + 0.78, s, 0.54, -1.4, -1.29, 0x37364d)
      band(u - 0.67, u + 0.67, 0xffcd91, -1.406, s - 0.204, s + 0.204)
      band(u - 0.61, u + 0.61, 0xfff0c5, -1.41, s - 0.135, s + 0.135)
    }
  }
  for (const u of [-24, -8, 8, 24]) {
    band(u - 0.05, u + 0.05, 0x2f2f43, -thickness - 0.006)
    band(u + 0.05, u + 0.11, 0x5b5266, -thickness - 0.007)
  }
  // Continuous cap over the protected center island. Its side faces stay
  // more than a metre outside the lower street pavement.
  for (let i = 3; i < cuts.length - 2; i++) {
    const a = cuts[i - 1],
      b = cuts[i],
      p = median(a),
      q = median(b)
    for (const side of [-1, 1]) {
      face(
        at(a, p + 1.14 * side, -1.27),
        at(b, q + 1.14 * side, -1.27),
        at(b, q + 1.14 * side, -1.94),
        at(a, p + 1.14 * side, -1.94),
        0x746b82,
      )
      face(
        at(a, p + 1.14 * side, -1.94),
        at(b, q + 1.14 * side, -1.94),
        at(b, q + 0.97 * side, -2.09),
        at(a, p + 0.97 * side, -2.09),
        0x514d64,
      )
    }
    face(
      at(a, p - 0.97, -2.09),
      at(b, q - 0.97, -2.09),
      at(b, q + 0.97, -2.09),
      at(a, p + 0.97, -2.09),
      0x3c394e,
    )
  }
  for (const u of [-34.7, 34.7]) {
    const s = median(u)
    face(
      at(u, s - 1.14, -1.27),
      at(u, s + 1.14, -1.27),
      at(u, s + 0.97, -2.09),
      at(u, s - 0.97, -2.09),
      0x796f84,
    )
  }
  for (const { x, z, u, s, radius } of calaverasPiers) {
    const base = map.height(x, z),
      head = bridgeHeight(u, s) - 2.04
    const levels = [
      [base - 0.55, radius],
      [base + 0.42, radius],
      [base + 0.52, 0.755],
      [head - 1.0, 0.755],
      [head - 0.3, 0.884],
      [head, 1.055],
    ]
    function corner(i: number, j: number): Vertex {
      const a = (i * Math.PI) / 8,
        [y, r] = levels[j]
      return [x + r * Math.cos(a), y, z + r * Math.sin(a)]
    }
    for (let i = 0; i < 16; i++) {
      const shade = Math.cos(((i + 0.5) * Math.PI) / 8) * Math.sign(u || 1)
      for (let j = 1; j < levels.length; j++) {
        const tint =
          j === 1
            ? 0x504c63
            : j === 2
              ? 0x968698
              : j === 5
                ? 0x57546b
                : shade > 0.8
                  ? 0xa292a2
                  : shade > 0.25
                    ? 0x92879a
                    : shade > -0.4
                      ? 0x7c7289
                      : 0x686279
        face(corner(i, j - 1), corner(i + 1, j - 1), corner(i + 1, j), corner(i, j), tint)
      }
    }
  }
  const mesh = panels.mesh(concrete)
  mesh.name = 'Calaveras Boulevard Separation • 37-0302'
  return mesh
}
