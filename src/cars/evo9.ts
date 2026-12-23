import type * as T from 'three'
import type { Face } from './face'
import type { Trim } from './rear'
import { solid, type Palette } from './finish'
import { mix, smooth, type Design } from './shape'
import { hull, glazing } from './performance'
import { doors } from './coachwork'
import { patch, rail, block, vec, steps } from './surface'

type Skin = ReturnType<typeof hull>
const circle = steps(24, 0, 2 * Math.PI)

// Three beveled diamonds, authored in the plane of each end panel.
function diamonds(f: Face, y: number, size: number, depth: number) {
  for (let i = 0; i < 3; i++) {
    const a = (2 * Math.PI * i) / 3
    const point = (x: number, h: number, z: number) =>
      f.at(
        ((x * Math.cos(a) - h * Math.sin(a)) * size) / f.W,
        y + (x * Math.sin(a) + h * Math.cos(a)) * size,
        depth + z,
      )
    const contour = [
      [0, 0],
      [0.5, 0.866],
      [0, 1.732],
      [-0.5, 0.866],
      [0, 0],
    ]
    patch(f.body, f.chrome, [0, 1, 2, 3, 4], [0, 0.16, 0.9, 1], (j, t) => {
      const [x, v] = contour[j]
      return point(x * t, mix(0.866, v, t), 0.007 * (1 - t ** 8))
    })
  }
}

// Shared by the exterior and both on-board cameras. The edges of the tray
// follow the raised pressing so the cross-bars stay above the hood in motion.
export function evoBonnet(
  body: T.Group,
  top: Skin['top'],
  paint: T.Material,
  black: T.Material,
  trim: T.Material,
  gap: T.Material,
) {
  const us = steps(20, -1, 1)
  function tray(u: number, v: number, h = 0) {
    const radius = 0.025 * u ** 10 * (2 * v - 1)
    return top(u * mix(0.32, 0.396, v), -1.974 + 0.336 * v + 0.018 * u * u - radius, h)
  }
  patch(body, black, us, 8, (u, v) => tray(u, v, 0.008))
  for (const i of [0, 1]) {
    const end = 2 * i - 1
    patch(body, paint, us, [0, 0.18, 0.48, 1], (u, v) =>
      tray(u, i + end * 0.091 * v, 0.023 * (1 - v) + 0.006 * Math.sin(v * Math.PI)),
    )
    patch(body, trim, us, 1, (u, v) => tray(u, i - end * 0.025 * v, 0.023 - 0.016 * v))
    patch(body, paint, 8, [0, 0.18, 0.44, 1], (v, k) =>
      tray(end * (1 + 0.092 * k), v, 0.023 * (1 - k) + 0.006 * Math.sin(k * Math.PI)),
    )
    patch(body, trim, 8, 1, (v, k) => tray(end * (1 - 0.024 * k), v, 0.023 - 0.016 * k))
  }
  // Small diamond lattice, bounded by the stamped reinforcement ribs.
  for (const sign of [-1, 1]) {
    for (let x = -1.6; x < 0.99; x += 0.081) {
      const v0 = Math.max(0.012, (-0.98 - x) / 0.62)
      const v1 = Math.min(0.988, (0.98 - x) / 0.62)
      if (v1 > v0)
        patch(body, trim, steps(4, v0, v1), [-0.005, 0.005], (v, t) =>
          tray(sign * (x + 0.62 * v + t), v, 0.011 + sign * 0.0005),
        )
    }
    // Blend the returns around the tray's corners, closing the diagonal gaps.
    for (const k of [-1, 1]) {
      patch(body, paint, 5, [0, 0.18, 0.44, 1], (u, t) =>
        tray(
          k * (1 + 0.092 * u * t),
          (sign + 1) / 2 + sign * 0.091 * (1 - u) * t,
          0.023 * (1 - t) + 0.006 * Math.sin(t * Math.PI),
        ),
      )
    }
    const duct = (u: number, v: number, lift: number) =>
      top(
        sign * (0.486 + 0.055 * v + u * (0.025 + 0.057 * smooth(0.14, 0.91, v))),
        -1.685 + 0.282 * v + 0.016 * u - 0.024 * u * u * v ** 5,
        lift,
      )
    patch(body, gap, 6, 10, (u, v) => duct(u * 2 - 1, v, 0.007))
    patch(body, trim, 6, 6, (u, v) => duct(1.73 * u - 0.865, 0.035 + 0.72 * v, 0.01))
    for (const k of [-1, 1]) {
      const p = steps(10).map((v) => duct(k, v, 0.009))
      rail(body, p, 0.005, paint)
    }
    patch(body, paint, 8, [0, 0.1, 0.34, 0.73, 1], (u, v) =>
      duct(u * 2 - 1, 0.91 + 0.255 * v, 0.003 + 0.024 * (1 - v) * Math.sin(u * Math.PI)),
    )
    rail(
      body,
      steps(32).map((v) => top(sign * (0.445 + 0.415 * v ** 0.73), mix(-2.267, -1.003, v), 0.0025)),
      0.0031,
      gap,
    )
    rail(
      body,
      steps(8).map((v) => tray(sign * 0.331, v, 0.017)),
      0.008,
      trim,
    )
  }
  rail(
    body,
    us.map((u) => tray(u, 0.523, 0.017)),
    0.008,
    trim,
  )
}

// Painted pylons lean outwards and flare at the foot. Both ends of the dark
// center aerofoil disappear into the supports, including the lower surface.
function spoiler(body: T.Group, h: Skin, m: Palette) {
  const span = steps(22, -1, 1)
  const chord = [0, 0.016, 0.054, 0.12, 0.23, 0.43, 0.63, 0.79, 0.934, 0.986, 1]
  const blade = (u: number, v: number, t: number) => {
    const thick = 0.019 * Math.sqrt(4 * v * (1 - v)) * (1.32 - 0.78 * v) + 0.002
    return vec(
      u * (0.684 + 0.008 * v),
      1.215 + 0.056 * v + 0.009 * u * u - 0.015 * Math.sin(Math.PI * v) + t * thick,
      1.879 + 0.258 * v + 0.041 * (1 - u * u),
    )
  }
  for (const sign of [-1, 1]) {
    patch(body, sign > 0 ? m.trim : m.black, span, chord, (u, v) => blade(u, v, sign))
    patch(body, m.black, span, [-1, 1], (u, t) => blade(u, (sign + 1) / 2, t))
    function fin(u: number, v: number, lateral: number) {
      const bow = Math.sin(v * Math.PI)
      const x = 0.616 + 0.067 * v + 0.018 * u - 0.006 * bow
      const base = h.top(sign * (x / 0.856), 1.637 + 0.456 * u)
      const z = mix(base.z, 1.82 + 0.35 * u, v) + (0.041 - 0.057 * u) * bow
      const width = 0.016 + 0.028 * (1 - v) ** 9 + 0.008 * Math.sin(u * Math.PI)
      const end = 1.25 + 0.069 * u - 0.027 * Math.sin(u * Math.PI)
      const y = mix(base.y - 0.012, end, v)
      return vec(sign * (x + width * lateral), y, z)
    }
    const vertical = [0, 0.031, 0.072, 0.144, 0.28, 0.46, 0.68, 0.83, 0.956, 1]
    for (const k of [-1, 1]) {
      patch(body, m.paint, chord, vertical, (u, v) => fin(u, v, k))
      const i = (k + 1) / 2
      patch(body, m.paint, vertical, [-1, 0, 1], (v, l) => fin(i, v, l))
      patch(body, m.paint, chord, [-1, 0, 1], (u, l) => fin(u, i, l))
    }
    rail(
      body,
      chord.map((u) => fin(u, 0.046, 1)),
      0.004,
      m.gap,
    )
  }
}

// Run a diagonal screen across a trapezoid with no texture or transparency.
// The short strips keep the projected diagonal lines on the curved bumper.
function screen(
  f: Face,
  mat: T.Material,
  y: number,
  h: number,
  w0: number,
  w1: number,
  x: number,
  step: number,
  depth: number,
) {
  const delta = h / f.W
  for (const dir of [-1, 1]) {
    for (let a = -w0 - delta; a < w0; a += step) {
      const lo = Math.max(0, (-w0 - a) / (delta + w1 - w0))
      const hi = Math.min(1, (w0 - a) / (delta - w1 + w0))
      if (lo >= hi) continue
      patch(f.body, mat, steps(5, lo, hi), [-0.002, 0.002], (v, k) =>
        f.at(x + dir * (a + delta * v + k), y + h * v, depth + 0.0003 * dir),
      )
    }
  }
}

function frontTrim(f: Face, m: Palette) {
  const { black, trim, chrome, paint, gap } = m
  const steel = solid('#707889'),
    pearl = solid('#fffbeb'),
    amber = solid('#ff8b25')
  const xs = steps(30, -1, 1)
  const opening = (u: number, v: number, depth = 0.004) =>
    f.at(
      u * (0.325 + 0.089 * v - 0.016 * (2 * v - 1) ** 8),
      0.554 + 0.208 * v - 0.007 * u ** 8 * (2 * v - 1),
      depth,
    )
  patch(f.body, black, xs, 10, opening)
  screen(f, trim, 0.567, 0.184, 0.306, 0.377, 0, 0.035, 0.009)
  for (const i of [0, 1]) {
    const dir = 2 * i - 1
    patch(f.body, trim, xs, 1, (x, t) => opening(x, i - dir * t * 0.066, 0.018 - 0.014 * t))
    patch(f.body, paint, xs, 3, (x, t) => opening(x, i + dir * t * 0.062, 0.018 * (1 - t ** 2)))
    patch(f.body, trim, 8, 1, (v, t) => opening(dir * (1 - t * 0.042), v, 0.018 - 0.014 * t))
  }
  diamonds(f, 0.634, 0.041, 0.02)

  // The condenser and horizontal intercooler core sit behind the lower lip.
  const mouth = (u: number, v: number, depth = 0.004) =>
    f.at(
      u * (0.357 - 0.008 * v - 0.029 * (2 * v - 1) ** 12),
      0.192 + 0.251 * v - 0.01 * u ** 10 * (2 * v - 1),
      depth,
    )
  patch(f.body, black, xs, 10, mouth)
  patch(f.body, trim, steps(20, -0.315, 0.315), 10, (x, v) => f.at(x, 0.201 + 0.207 * v, 0.006))
  for (const y of steps(16, 0.21, 0.399))
    patch(f.body, steel, steps(20, -0.308, 0.308), [0, 0.005], (x, t) => f.at(x, y + t, 0.009))
  for (const x of [-0.314, -0.156, 0.156, 0.314])
    patch(f.body, Math.abs(x) > 0.3 ? steel : trim, [-0.008, 0.008], 8, (k, t) =>
      f.at(x + k, 0.207 + 0.2 * t, 0.011),
    )

  for (const sign of [-1, 1]) {
    const side = (path: number[][]) => path.map(([x, y]) => [x * sign, y])
    const edge = (p: number[][], r: number, mat: T.Material, d: number) => f.line(side(p), r, mat, d)
    const panel = (p: number[][], mat: T.Material, d: number) => f.poly(side(p), mat, d)
    const ring = (
      x: number,
      y: number,
      r: number,
      ry: number,
      z: number,
      material: T.Material,
      inner = 0,
      dz = 0,
    ) =>
      patch(f.body, material, circle, [inner, 1], (a, u) =>
        f.at(
          sign * (x + (r * u * Math.cos(a)) / f.W),
          y + ry * u * Math.sin(a),
          z + (dz * (1 - u)) / (1 - inner),
        ),
      )

    // Smoke-grey reflector pockets, continuous corner indicator and clear top lip.
    const lamp = [
      [0.419, 0.757],
      [0.468, 0.77],
      [0.659, 0.784],
      [0.806, 0.779],
      [0.894, 0.76],
      [0.966, 0.728],
      [0.969, 0.66],
      [0.939, 0.632],
      [0.864, 0.603],
      [0.77, 0.594],
      [0.544, 0.593],
      [0.495, 0.608],
      [0.43, 0.721],
    ]
    panel(lamp, gap, 0.009)
    edge([...lamp, lamp[0]], 0.0044, black, 0.009)
    edge(lamp.slice(0, 6), 0.0032, chrome, 0.012)
    panel(
      [
        [0.489, 0.643],
        [0.548, 0.611],
        [0.836, 0.614],
        [0.931, 0.637],
        [0.791, 0.653],
      ],
      steel,
      0.012,
    )
    for (const [x, y, r] of [
      [0.563, 0.686, 0.066],
      [0.733, 0.691, 0.076],
    ]) {
      ring(x, y, r + 0.009, r + 0.006, 0.014, black)
      ring(x, y, r, r, 0.016, chrome, 0.77, 0.005)
      ring(x, y, 0.77 * r, 0.77 * r, 0.021, trim, 0.48, -0.004)
      ring(x, y, 0.53 * r, 0.53 * r, 0.024, steel)
      ring(x, y, 0.407 * r, 0.407 * r, 0.026, pearl, 0, 0.004)
      ring(x - 0.016, y + 0.026, 0.012, 0.005, 0.028, pearl)
    }
    panel(
      [
        [0.841, 0.757],
        [0.903, 0.748],
        [0.961, 0.719],
        [0.958, 0.661],
        [0.921, 0.642],
        [0.852, 0.629],
        [0.821, 0.661],
      ],
      chrome,
      0.015,
    )
    panel(
      [
        [0.891, 0.744],
        [0.952, 0.716],
        [0.952, 0.665],
        [0.917, 0.646],
        [0.89, 0.649],
        [0.873, 0.691],
      ],
      amber,
      0.02,
    )
    for (const x of [0.901, 0.92, 0.939])
      edge(
        [
          [x, 0.667],
          [x, 0.715],
        ],
        0.0017,
        steel,
        0.023,
      )
    edge(
      [
        [0.481, 0.761],
        [0.594, 0.773],
        [0.765, 0.774],
        [0.83, 0.77],
      ],
      0.0028,
      steel,
      0.016,
    )

    // Split feed above the intercooler, with a narrow painted bridge.
    const feed = (u: number, v: number, depth: number) =>
      f.at(sign * (0.026 + 0.301 * u - 0.014 * u ** 6 * (2 * v - 1) ** 4), 0.467 + 0.043 * v, depth)
    patch(f.body, black, 10, 4, (u, v) => feed(u, v, 0.006))
    patch(f.body, trim, 10, 1, (u, v) => feed(u, 0.16 * v, 0.009))

    // Each oval is low in the divider beside the intercooler.
    ring(0.446, 0.283, 0.079, 0.056, 0.008, paint, 0.86, 0.009)
    ring(0.446, 0.283, 0.068, 0.048, 0.018, steel, 0.84, -0.011)
    ring(0.446, 0.283, 0.058, 0.041, 0.008, black)
    const corner = [
      [0.559, 0.429],
      [0.818, 0.428],
      [0.914, 0.409],
      [0.914, 0.373],
      [0.873, 0.228],
      [0.836, 0.207],
      [0.651, 0.2],
      [0.606, 0.213],
      [0.55, 0.392],
    ]
    panel(corner, black, 0.006)
    screen(f, trim, 0.228, 0.149, 0.108, 0.139, sign * 0.739, 0.038, 0.011)
    edge([...corner, corner[0]], 0.007, trim, 0.012)
    edge(
      [
        [0.551, 0.393],
        [0.603, 0.209],
        [0.65, 0.194],
        [0.843, 0.203],
        [0.879, 0.222],
      ],
      0.008,
      paint,
      0.017,
    )
    patch(f.body, trim, 10, [0, 1], (v, t) => mouth(sign * (1 - 0.061 * t), v, 0.016 - t * 0.011))
    patch(f.body, paint, 10, [0, 0.23, 1], (v, t) => mouth(sign * (1 + 0.04 * t), v, 0.016 - t * 0.016))
    const lip = (x: number, v: number) =>
      f.at(
        sign * x,
        0.136 + 0.025 * smooth(0.445, 0.63, x) + 0.009 * smooth(0.831, 0.96, x) + 0.031 * v,
        0.022 * (1 - v) + 0.012 * Math.sin(Math.PI * v),
      )
    const strip = steps(32, 0, 0.968)
    patch(f.body, paint, strip, 5, lip)
    rail(
      f.body,
      strip.map((x) => lip(x, 0)),
      0.011,
      black,
    )
    edge(
      [
        [0.486, 0.58],
        [0.663, 0.578],
        [0.839, 0.586],
        [0.962, 0.62],
      ],
      0.0025,
      gap,
      0.004,
    )
  }
}

export function evo9Body(body: T.Group, d: Design, m: Palette, f: Face, back: Face) {
  const { black, trim, gap, paint } = m
  const h = hull(body, d, m, f, back, {
    sill: 0.131,
    gap: 0.041,
    lip: 0.023,
    ridge: 0.825,
    // Cabin sides run inside the blistered fenders. The longitudinal hood
    // pressings crest at the outside of the tray and ease out at the cowl.
    sections: [
      [-2.267, 0.849, 0.776, 0.785, 0.742],
      [-1.942, 0.849, 0.81, 0.825, 0.763],
      [-1.696, 0.849, 0.843, 0.857, 0.79],
      [-1.335, 0.85, 0.89, 0.891, 0.82],
      [-1.06, 0.847, 0.899, 0.894, 0.83],
      [-0.699, 0.838, 0.903, 0.894, 0.836],
      [-0.208, 0.832, 0.913, 0.901, 0.84],
      [0.394, 0.834, 0.92, 0.913, 0.849],
      [0.853, 0.845, 0.93, 0.927, 0.86],
      [1.293, 0.85, 0.946, 0.945, 0.875],
      [1.682, 0.851, 0.963, 0.961, 0.887],
      [1.98, 0.849, 0.97, 0.958, 0.89],
      [2.267, 0.844, 0.96, 0.951, 0.89],
    ],
    fold: (z, v, a) =>
      0.025 * smooth(0.136, 0.021, a) +
      0.003 * smooth(0.055, 0.009, a) +
      0.008 * smooth(0.732, 0.809, v) -
      0.012 * smooth(0.833, 0.974, v) -
      0.013 * Math.sin(Math.PI * v) * smooth(1.224, 0.39, Math.abs(z)) +
      0.006 * smooth(0.075, 0.213, v) * smooth(0.46, 0.206, v),
    hood: (u, z) => {
      const s = smooth(-2.204, -1.869, z) * smooth(-1.111, -1.376, z)
      const rib = 0.376 + (z + 2) * 0.185
      return (
        s * (0.032 * smooth(rib + 0.102, rib, u) - 0.009 * smooth(0.089, 0.027, Math.abs(u - rib - 0.151)))
      )
    },
  })
  const { side, top } = h
  glazing(body, d, m, h, {
    width: 0.948,
    sweep: 0.159,
    tailSweep: 0.111,
    crown: 0.048,
    bend: 0.02,
    rearWidth: 0.737,
    rearGlass: 0.85,
    rearCut: (v) => 0.252 - 0.127 * v + 0.077 * smooth(0.31, 0, v),
    rise: (u) => 0.036 * smooth(0.836, 1, u),
    bars: [d.pillar, 0.823],
    chrome: false,
  })
  doors(body, m, h, [-0.91, d.pillar, 1.094], 0.861)
  evoBonnet(body, top, paint, black, trim, gap)
  frontTrim(f, m)
  spoiler(body, h, m)
  // A short roof whip, standard painted pillars and fixed wing. No MR fins.
  const foot = vec(0, d.H - 0.033, d.roofEnd - 0.119)
  block(body, black, foot, 0.063, 0.041, 0.099, 0.017).rotation.x = 0.117
  rail(body, [foot, foot.clone().add(vec(0, 0.06, 0.034))], 0.012, black)
  rail(body, [foot.clone().add(vec(0, 0.046, 0.027)), foot.clone().add(vec(0, 0.202, 0.137))], 0.005, trim)
  const amber = solid('#ffa047')
  for (const sign of [-1, 1]) {
    rail(
      body,
      steps(22).map((v) =>
        top(sign * mix(0.825, 0.532 / 0.97, smooth(0.812, 1, v)), mix(1.403, 2.267, v), 0.003),
      ),
      0.003,
      gap,
    )
    rail(
      body,
      steps(30, -0.879, 0.848).map((z) => side(sign, z, 0.134, 0.003)),
      0.0034,
      gap,
    )
    // Follow the bumper around the corner into the wheel opening.
    const fore = (0.62 - f.bottom) / (f.rim(0.97) - f.bottom)
    const aft = (0.599 - back.bottom) / (back.rim(0.97) - back.bottom)
    rail(
      body,
      steps(18).map((v) => side(sign, mix(-2.267, -1.673, v), mix(fore, 0.61, v), 0.003)),
      0.003,
      gap,
    )
    rail(
      body,
      steps(20).map((v) => side(sign, mix(1.577, 2.267, v), mix(0.651, aft, v), 0.003)),
      0.003,
      gap,
    )
    const indicator = side(sign, -0.958, 0.722, 0.007)
    block(body, trim, indicator, 0.013, 0.037, 0.087, 0.009)
    block(body, amber, indicator.clone().add(vec(sign * 0.006, 0, 0)), 0.013, 0.024, 0.075, 0.007)
    if (sign < 0) {
      const squircle = (k: number) => Math.sign(k) * Math.abs(k) ** 0.43
      rail(
        body,
        circle.map((a) =>
          side(sign, 1.66 + 0.084 * squircle(Math.cos(a)), 0.799 + 0.097 * squircle(Math.sin(a)), 0.004),
        ),
        0.0027,
        gap,
      )
    }
  }
  return h
}

export function evo9Rear(f: Face, t: Trim): [number, number] {
  const { pair, lens, line, black, smoked, chrome, optic, white, disk, graphite, ring } = t
  pair(() => {
    const lamp = [
      [0.336, 0.107],
      [0.395, 0.073],
      [0.532, 0.031],
      [0.701, 0.026],
      [0.837, 0.037],
      [0.923, 0.061],
      [0.969, 0.101],
      [0.968, 0.23],
      [0.916, 0.237],
      [0.783, 0.235],
      [0.535, 0.226],
      [0.427, 0.195],
      [0.353, 0.16],
      [0.332, 0.135],
    ]
    lens(lamp, graphite)
    line([...lamp, lamp[0]], 0.004, black, 0.014)
    line(lamp.slice(0, 7), 0.003, smoked, 0.016)
    line(lamp.slice(7, 13), 0.0027, chrome, 0.017)
    // Reverse pocket on the boot lid, separate from the two red reflectors.
    t.panel(
      [
        [0.36, 0.121],
        [0.419, 0.089],
        [0.506, 0.061],
        [0.505, 0.199],
        [0.419, 0.171],
        [0.362, 0.145],
      ],
      smoked,
      0.017,
    )
    disk(0.455, 0.131, 0.04, black, 0.019, 0.046)
    ring(0.455, 0.131, 0.035, chrome, 0.004, 0.021, 0.042)
    disk(0.455, 0.131, 0.026, white, 0.024, 0.032)
    optic(0.803, 0.136, 0.089)
    optic(0.622, 0.141, 0.069)
    t.panel(
      [
        [0.912, 0.088],
        [0.963, 0.113],
        [0.962, 0.214],
        [0.911, 0.216],
      ],
      t.deep,
      0.017,
    )
    line(
      [
        [0.927, 0.116],
        [0.932, 0.199],
      ],
      0.008,
      t.red,
      0.021,
    )
    line(
      [
        [0.943, 0.125],
        [0.947, 0.199],
      ],
      0.004,
      t.glint,
      0.024,
    )
    line(
      [
        [0.532, 0.031],
        [0.533, 0.222],
        [0.505, 0.31],
        [0.488, 0.329],
        [0.458, 0.339],
        [0, 0.339],
      ],
      0.0037,
      black,
      0.019,
    )
    line(
      [
        [0.498, 0.345],
        [0.728, 0.349],
        [0.882, 0.355],
        [0.967, 0.361],
      ],
      0.0032,
      black,
      0.006,
    )
    // Shallow US bumper. Keep the outer apron painted down to the rolled edge.
    line(
      [
        [0.957, 0.607],
        [0.844, 0.616],
        [0.75, 0.635],
        [0.677, 0.655],
        [0.572, 0.663],
        [0.477, 0.662],
        [0, 0.662],
      ],
      0.0028,
      graphite,
      0.006,
    )
    t.panel(
      [
        [0, 0.709],
        [0.454, 0.709],
        [0.576, 0.705],
        [0.756, 0.689],
        [0.866, 0.673],
        [0.806, 0.757],
        [0, 0.769],
      ],
      graphite,
      0.009,
    )
  })
  diamonds(f, 0.902, 0.029, 0.01)
  t.well(0.213, 0.261)
  t.badge('LANCER', -0.39, 0.263, 0.126, 0.026, false)
  t.badge('Evolution', -0.374, 0.298, 0.179, 0.035)
  disk(0.386, 0.283, 0.016, black, 0.009)
  ring(0.386, 0.283, 0.013, chrome, 0.003, 0.013)
  line(
    [
      [0.38, 0.283],
      [0.392, 0.283],
    ],
    0.002,
    smoked,
    0.016,
  )
  t.pipes(0.659, 1, 0.054)
  return [0.803, 0.136]
}
