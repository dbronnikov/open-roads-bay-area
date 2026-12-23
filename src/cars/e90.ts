import * as T from 'three'
import { mix, sat, smooth, type Design } from './shape'
import type { Face } from './face'
import type { Palette } from './finish'
import { patch, rail, steps, vec, block } from './surface'

const sides = [-1, 1],
  pi = Math.PI
const bell = (v: number) => Math.exp(-v * v)
const axles = [-1.485, 1.276]
const mirrored = (a: number[]) => [
  ...a
    .slice(1)
    .reverse()
    .map((u) => -u),
  ...a,
]

// E90 sedan. The station coordinate is longitudinal distance from body center.
// The outermost sections wrap around the bumper maps past each wheel opening.
export function e90Body(body: T.Group, d: Design, m: Palette, front: Face, back: Face) {
  const { paint, gap, trim, chrome, black } = m
  const { L, cowl } = d
  const ruby = new T.MeshBasicMaterial({ color: 0x92172d })
  const arch = 0.369,
    R = 0.333,
    bottom = 0.136
  const axle = (z: number) => axles[+(z > 0)]
  const face = (z: number) => (z < 0 ? front : back)
  const turn = (z: number) => sat((Math.abs(z) - Math.abs(axle(z)) - arch) / (L - Math.abs(axle(z)) - arch))
  const shoulder = (z: number) => 0.987 + 0.035 * z - 0.064 * Math.max(0, -z - 0.75) ** 2
  const waist = (z: number) => 0.842 + 0.028 * bell((z + 1.49) / 0.57) + 0.035 * bell((z - 1.34) / 0.65)
  function top(u: number, z: number, lift = 0) {
    const a = Math.abs(u),
      t = turn(z),
      end = face(z),
      q = end.edge(0.97 * u, 1)
    const hood = smooth(-0.95, -1.24, z)
    const dome = 0.057 * bell((z + 1.54) / 0.51) * (1 - smooth(0.12, 0.36, a)) * hood
    const crease = 0.015 * bell((a - 0.58) / 0.076) * hood
    const fall = (0.033 * a ** 2 + 0.04 * a ** 12) * (1 - 0.59 * smooth(-1.58, -2.1, z))
    const y = shoulder(z) + dome + crease - fall + 0.025 * bell((a - 0.856) / 0.127) * bell((z + 1.5) / 0.56)
    return vec(mix(waist(z) * u, q.x, t * t), mix(y, q.y, t * t) + lift, z + (q.z - Math.sign(z) * L) * t)
  }
  function side(sign: number, z: number, t: number, offset = 0) {
    const f = face(z),
      b = turn(z),
      edge = f.edge(0.97, t)
    const y = mix(mix(bottom, f.bottom, b), top(1, z).y, t)
    const dist = Math.hypot(z - axle(z), Math.max(0, y - R)) - arch
    const flare = 0.026 * bell((dist - 0.019) / 0.114)
    const crease = 0.023 * smooth(0.77, 0.884, t) * (1 - smooth(0.884, 0.923, t))
    const scallop = 0.025 * bell((t - 0.36 - 0.08 * z) / 0.23)
    const undercut = 0.03 * smooth(0.19, 0, t)
    const x = waist(z) + (0.024 + flare + crease - scallop - undercut) * smooth(1, 0.92, t)
    return vec(
      sign *
        (mix(x - 0.014 * Math.log1p(Math.exp((x - 0.907) / 0.014)) * smooth(1, 0.94, t), edge.x, b * b) +
          offset),
      y,
      z + (edge.z - Math.sign(z) * L) * b,
    )
  }
  const cut = (z: number) => {
    const ds = Math.abs(z - axle(z))
    return ds > arch + 0.026
      ? 0
      : sat((R + Math.sqrt(Math.max(0, arch ** 2 - ds ** 2)) - bottom) / (top(1, z).y - bottom)) *
          smooth(arch + 0.026, arch, ds)
  }
  const stations = steps(46, -L, L)
  for (const a of axles) {
    stations.push(...steps(27, 0, pi).map((t) => a + arch * Math.cos(t)))
    for (const sign of sides)
      for (const k of [0.012, 0.026, 0.053, 0.112]) stations.push(a + sign * (arch + k))
  }
  const zs = stations.sort((a, b) => a - b).filter((z, i, a) => !i || z - a[i - 1] > 0.0001)
  patch(
    body,
    paint,
    mirrored(front.xs).map((x) => x / 0.97),
    zs,
    top,
  )
  block(body, black, vec(0, 0.2, 0), 1.25, 0.118, 4.04)
  for (const s of sides) {
    // Keep the shoulder crease level above the wheel apertures.
    const levels = [
      0, 0.073, 0.12, 0.16, 0.28, 0.44, 0.57, 0.68, 0.77, 0.85, 0.879, 0.884, 0.899, 0.923, 0.946, 0.98, 1,
    ]
    patch(body, paint, zs, levels, (z, v) => side(s, z, v < 0.77 ? mix(cut(z), 0.77, v / 0.77) : v))
    patch(body, black, zs, [0, 1, 2], (z, v) => {
      const p = side(s, z, cut(z))
      if (v) p.x = s * 0.61
      if (v === 2) p.y = bottom
      return p
    })
    for (const a of axles) {
      patch(body, paint, steps(32, 0, pi), [0, 0.13, 0.6, 1], (v, t) => {
        const r = arch + 0.027 * t,
          z = a + r * Math.cos(v)
        return side(
          s,
          z,
          (R + r * Math.sin(v) - bottom) / (top(1, z).y - bottom),
          0.0025 + 0.003 * Math.sin(pi * t),
        )
      })
      const end = Math.sign(a) * L
      rail(
        body,
        steps(16, a + Math.sign(a) * 0.4, end).map((z) =>
          side(s, z, 0.537 + 0.177 * smooth(1.7, 2.251, z), 0.002),
        ),
        0.0029,
        gap,
      )
    }
    const rocker = steps(28, -1.085, 0.876)
    patch(body, paint, rocker, [0, 0.15, 0.62, 0.85, 1], (z, t) =>
      side(s, z, t * (0.149 + 0.031 * z), 0.003 + 0.037 * Math.sin(t * pi) * (0.85 + 0.2 * z)),
    )
    rail(
      body,
      rocker.map((z) => side(s, z, 0.156, 0.003)),
      0.003,
      gap,
    )
    // Recessed, swept handles along the pressed shoulder. Rear door cuts
    // swing forwards around the front of the rear wheel well.
    for (const z of [-0.819, 0.218, 1.229]) {
      const path = steps(32, 0.156, 1).map((t) => {
        const j =
          z > 1
            ? 0.841 + 0.388 * smooth(0.365, 0.98, t)
            : z + (z < 0 ? 0.031 : -0.043) * bell((t - 0.19) / 0.22)
        return side(s, j, t, 0.003)
      })
      path.push(...steps(7, 0.99, 0.935).map((u) => top(s * u, z, 0.002)))
      rail(body, path, 0.0036, gap)
      if (z > 0) {
        const grip = (u: number, t: number = 0) =>
          side(s, z - 0.142 + 0.093 * u, 0.884 + t, 0.011 + 0.015 * (1 - u * u))
        patch(body, trim, steps(14, -1, 1), [-1, 1], (u, v) =>
          side(s, z - 0.142 + 0.067 * u, 0.884 + 0.038 * v * Math.sqrt(1 - u * u), 0.006),
        )
        rail(
          body,
          steps(12, -1, 1).map((u) => grip(u)),
          0.015,
          paint,
        )
        rail(body, [grip(0.68, -0.017), grip(0.68, 0.017)], 0.002, gap)
      }
    }
    // M gill, chrome blade and two louvered bonnet openings.
    const gill = (u: number, v: number) =>
      side(s, -1.107 + 0.258 * u + 0.018 * v, 0.813 + 0.021 * u + v * (0.036 + 0.012 * u), 0.007)
    patch(body, gap, 9, [-1, 0, 1], gill)
    rail(
      body,
      steps(12).map((u) => gill(u, 0.46).add(vec(s * 0.008, 0, 0))),
      0.011,
      chrome,
    )
    const vent = (u: number, v: number) =>
      top(s * (0.419 + 0.05 * u * (1 - 0.18 * v)), -1.43 + 0.093 * v - 0.035 * u, 0.004)
    patch(body, gap, steps(8, -1, 1), steps(8, -1, 1), vent)
    for (const v of [-0.65, -0.23, 0.17, 0.56])
      rail(
        body,
        steps(8, -1, 1).map((u) => vent(u, v)),
        0.005,
        trim,
      )
    rail(
      body,
      steps(32).map((t) => top(s * (0.721 + 0.191 * t), mix(-L, cowl + 0.18, t), 0.003)),
      0.0035,
      gap,
    )
    rail(
      body,
      steps(22).map((t) => top(s * mix(0.73, 0.638 / 0.97, t), mix(1.64, L, t), 0.003)),
      0.0036,
      gap,
    )
    // The outboard end of each tail lamp wraps past the trunk plane.
    const lens = (u: number, v: number) => {
      const edge = back.at(0.949 * s, 0.755 + v * 0.057, 0.014)
      const tip = side(s, L - 0.103, 0.777 + v * 0.025, 0.006)
      const mid = side(s, L, 0.777 + v * 0.064, 0.008)
      return u < 0.52 ? tip.lerp(mid, u / 0.52) : mid.lerp(edge, (u - 0.52) / 0.48)
    }
    patch(body, ruby, [0, 0.52, 1], [-1, 1], lens)
    for (const k of [-0.54, -0.15, 0.24])
      rail(
        body,
        steps(10, 0.032, 1).map((u) => lens(u, k).add(vec(0.004 * s, 0, 0.003))),
        0.006,
        m.tail,
      )
    if (s === 1)
      rail(
        body,
        steps(28, 0, 2 * pi).map((t) =>
          side(
            s,
            1.559 + 0.083 * Math.sign(Math.cos(t)) * Math.abs(Math.cos(t)) ** 0.49,
            0.814 + 0.072 * Math.sign(Math.sin(t)) * Math.abs(Math.sin(t)) ** 0.49,
            0.004,
          ),
        ),
        0.003,
        gap,
      )
  }
  return { top, side }
}

// Windshields and sail panels use the same boundary curves. All glass edges
// are cut from the side loft, leaving no coincident painted panel behind them.
export function e90Cabin(body: T.Group, d: Design, m: Palette, { top }: ReturnType<typeof e90Body>) {
  const { paint, glass, black, trim, chrome, tail } = m
  const { cowl, header, L } = d
  const roof = (u: number, t: number) => {
    const z = mix(header + 0.092 * u * u, 1.077 - 0.095 * u * u, t)
    return vec(
      u * (0.638 + 0.049 * Math.sin(t * pi) + 0.012 * t),
      1.447 - 0.047 * ((t - 0.506) * 2) ** 2 - 0.044 * u * u - 0.019 * u ** 8,
      z,
    )
  }
  function pane(u: number, t: number, b: boolean) {
    const base = top(0.93 * u, b ? 1.803 - 0.145 * u * u : cowl + 0.179 * u * u)
    const p = base.lerp(roof(u, +b), t),
      bow = Math.sin(t * pi)
    p.z += (b ? 0.03 : -0.023) * bow
    p.y += 0.035 * bow
    p.x += 0.016 * u * bow
    return p
  }
  const across = steps(30, -1, 1),
    levels = steps(16)
  patch(body, paint, across, 18, roof)
  for (const b of [false, true]) {
    const span = b ? 0.829 : 0.916
    const at = (u: number, v: number) => pane(u, v, b)
    patch(
      body,
      glass,
      across.map((u) => span * u),
      levels,
      at,
    )
    for (const s of sides) {
      patch(body, paint, steps(6, span * s, s), levels, at)
      rail(
        body,
        levels.map((t) => at(span * s, t)),
        0.013,
        black,
      )
      rail(
        body,
        levels.map((t) => at(s, t)),
        0.009,
        paint,
      )
      if (!b)
        rail(
          body,
          steps(15, -0.356, 0.35).map((u) => at(0.42 * s + u, 0.045 + 0.053 * u).add(vec(0, 0.008, -0.007))),
          0.009,
          black,
        )
    }
    for (const v of [0, 1])
      rail(
        body,
        across.map((u) => at(span * u, v)),
        0.011,
        black,
      )
    if (b) {
      for (const v of steps(9, 0.14, 0.817))
        rail(
          body,
          steps(16, -0.745, 0.745).map((u) => at(u, v).add(vec(0, 0.003, 0.004))),
          0.0013,
          trim,
        )
      rail(
        body,
        steps(12, -0.27, 0.27).map((u) => at(u, 0.918).add(vec(0, 0.003, 0.006))),
        0.018,
        black,
      )
      rail(
        body,
        steps(12, -0.25, 0.25).map((u) => at(u, 0.918).add(vec(0, 0.014, 0.016))),
        0.011,
        tail,
      )
    }
  }
  for (const s of sides) {
    function point(u: number, t: number, h = 0) {
      const a = pane(s, t, false),
        b = pane(s, t, true)
      const p = a.lerp(b, u),
        foot = top(0.93 * s, mix(cowl + 0.179, 1.658, u))
      const head = roof(s, u)
      p.x = mix(foot.x, head.x, t) + s * (0.016 * Math.sin(t * pi) + h)
      const low = mix(pane(s, 0, false).y, pane(s, 0, true).y, u)
      p.y += (foot.y - low) * (1 - t) + t * (head.y - roof(s, 0).y)
      return p
    }
    function windowAt(u: number, v: number, h = 0) {
      const t = mix(0.052, 0.872, v)
      const z0 = pane(s, t, false).z,
        z1 = pane(s, t, true).z
      const a = z0 + 0.056 + 0.093 * v ** 11
      const b = 1.198 + 0.104 * smooth(-0.14, 0.37, v) - 0.179 * v ** 2 - 0.286 * v ** 5
      return point((mix(a, b, u) - z0) / (z1 - z0), t, h)
    }
    const us = steps(34)
    patch(body, glass, us, levels, windowAt)
    for (const k of [0, 1]) {
      patch(body, paint, us, 3, (u, t) => point(u, k ? mix(0.872, 1, t) : 0.052 * t))
      patch(body, paint, 5, levels, (u, v) => point(k, mix(0.052, 0.872, v)).lerp(windowAt(k, v), u))
      rail(
        body,
        levels.map((v) => windowAt(k, v)),
        k ? 0.024 : 0.014,
        black,
      )
      rail(
        body,
        us.map((u) => windowAt(u, k)),
        k ? 0.019 : 0.012,
        black,
      )
    }
    rail(
      body,
      us.map((u) => point(u, 1)),
      0.012,
      paint,
    )
    rail(
      body,
      us.map((u) => point(u, 0)),
      0.009,
      paint,
    )
    rail(
      body,
      us.map((u) => roof(0.913 * s, u)),
      0.0055,
      trim,
    )
    for (const z of [0.218, 0.925]) {
      const post = (u: number, v: number) => {
        if (z > 0.4) v *= 0.966
        const a = windowAt(0, v).z,
          b = windowAt(1, v).z
        const p = z + (z < 0.4 ? 0.036 : -0.027) * v + u * (z < 0.4 ? 0.07 : 0.021)
        return windowAt((p - a) / (b - a), v, 0.007)
      }
      patch(body, black, [-1, 0, 1], levels, post)
      rail(
        body,
        levels.map((v) => post(0, v)),
        0.003,
        trim,
      )
    }
    // M mirror bridge with a separate upper stay.
    const base = windowAt(0.027, 0)
    const center = vec(0.899 * s, base.y + 0.074, -0.667)
    const anchor = windowAt(0.015, 0.301)
    patch(body, black, 5, 3, (u, v) => anchor.clone().lerp(base.clone().add(vec(0, 0, 0.126 * u - 0.062)), v))
    rail(body, [base, center.clone().add(vec(-s * 0.055, -0.033, 0))], 0.019, black)
    rail(body, [anchor, center.clone().add(vec(-s * 0.057, 0.041, 0))], 0.012, black)
    function pod(u: number, v: number) {
      const r = Math.sqrt(1 - 0.97 * (1 - v) ** 2),
        power = (a: number) => Math.sign(a) * Math.abs(a) ** 0.744
      return center
        .clone()
        .add(
          vec(
            s * 0.098 * r * power(Math.cos(u)),
            0.057 * r * power(Math.sin(u)) + 0.006 * Math.cos(u),
            mix(-0.089, 0.049, v) - 0.021 * Math.cos(u),
          ),
        )
    }
    patch(body, paint, steps(14, 0, pi), 8, pod)
    patch(body, black, steps(14, pi, 2 * pi), 8, pod)
    const around = steps(26, 0, 2 * pi)
    for (const v of [0, 1])
      patch(body, v ? chrome : paint, around, 3, (u, t) =>
        pod(u, v).lerp(center.clone().add(vec(0, 0, v ? 0.056 : -0.093)), t),
      )
    rail(
      body,
      around.map((u) => pod(u, 1)),
      0.006,
      black,
    )
  }
  // Shark-fin antenna and low-profile deck lip.
  for (const s of sides)
    patch(body, paint, steps(11), [0, 0.34, 0.87, 1], (t, v) => {
      const p = roof(0.046 * s * (1 - v) * Math.sin(t * pi) ** 0.57, 0.733 + 0.136 * t)
      p.y += v * 0.063 * Math.sin(t * pi) ** 0.65 * t ** 0.25
      p.z += v * 0.026
      return p
    })
  const wing = (u: number, t: number) => {
    const p = top(u, L - 0.129 + 0.095 * t)
    p.y += 0.027 * t * t * (1 - (u / 0.8) ** 6)
    return p
  }
  const width = steps(32, -0.798, 0.798)
  patch(body, paint, width, 6, wing)
  patch(body, paint, width, 1, (u, t) => wing(u, 1).lerp(top(u, L - 0.025), t))
  rail(
    body,
    width.map((u) => wing(u, 1)),
    0.007,
    paint,
  )
}
