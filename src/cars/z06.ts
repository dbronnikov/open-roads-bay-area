import type * as T from 'three'
import type { Face } from './face'
import type { Trim } from './rear'
import { solid, type Palette } from './finish'
import { mix, smooth, type Design } from './shape'
import { hull, glazing } from './performance'
import { patch, rail, block, vec, steps } from './surface'

// Original tiny crossed-flags relief, projected independently onto hood and tail.
function flags(f: Face, at: (x: number, y: number) => T.Vector3) {
  const white = solid('#f1efea'),
    red = solid('#d92021')
  for (const sign of [-1, 1]) {
    const field = (u: number, v: number) =>
      at(sign * (u * 0.079 + 0.008 + 0.03 * v), 0.012 * u + 0.043 * v + 0.004 * Math.sin(6 * u))
    patch(f.body, sign < 0 ? white : red, 8, 4, field)
    if (sign < 0)
      for (let i = 0; i < 4; i++)
        for (let j = 0; j < 3; j++) {
          if ((i + j) % 2 === 0)
            patch(f.body, f.black, [i / 4, (i + 1) / 4], [j / 3, (j + 1) / 3], (u, v) =>
              field(u, v).add(vec(0, 0.001, 0.001)),
            )
        }
    rail(f.body, [field(0, -0.38), field(0, 1), field(1, 1), field(1, 0), field(0, 0)], 0.0025, f.chrome)
  }
}

// One stamped hood cut shared by the exterior and the on-board mesh.
export function z06Bonnet(group: T.Group, top: ReturnType<typeof hull>['top'], gap: T.Material) {
  for (const sign of [-1, 1])
    rail(
      group,
      steps(38).map((t) => top(sign * (0.472 + 0.371 * t), -2.015 + 1.44 * t, 0.004)),
      0.0031,
      gap,
    )
  rail(
    group,
    steps(22, -1, 1).map((x) => top(0.472 * x, -2.04 + 0.025 * x * x, 0.003)),
    0.0031,
    gap,
  )
}

export function z06Body(body: T.Group, d: Design, m: Palette, f: Face, rear: Face) {
  const { paint, gap, black, chrome, trim } = m
  const { L } = d
  const gaussian = (x: number) => Math.exp(-x * x)
  const h = hull(body, d, m, f, rear, {
    sill: 0.124,
    gap: 0.041,
    lip: 0.017,
    ridge: 0.844,
    sections: [
      [-2.23, 0.897, 0.482, 0.522, 0.496],
      [-1.98, 0.907, 0.602, 0.647, 0.596],
      [-1.78, 0.922, 0.65, 0.719, 0.671],
      [-1.53, 0.938, 0.689, 0.772, 0.717],
      [-1.26, 0.943, 0.718, 0.797, 0.738],
      [-0.981, 0.932, 0.744, 0.791, 0.724],
      [-0.71, 0.91, 0.773, 0.782, 0.713],
      [-0.27, 0.891, 0.788, 0.787, 0.721],
      [0.218, 0.89, 0.794, 0.796, 0.735],
      [0.672, 0.904, 0.817, 0.825, 0.763],
      [1.08, 0.932, 0.846, 0.878, 0.81],
      [1.416, 0.944, 0.86, 0.906, 0.849],
      [1.717, 0.944, 0.87, 0.903, 0.843],
      [2.023, 0.943, 0.892, 0.898, 0.837],
      [2.23, 0.929, 0.903, 0.9, 0.833],
    ],
    fold: (z, v, arch) =>
      0.012 * gaussian((arch - 0.027) / 0.088) +
      0.009 * gaussian((v - 0.812) / 0.097) -
      0.054 * gaussian((v - 0.41 - 0.133 * z) / 0.245) * gaussian((z + 0.06) / 0.777) +
      0.015 * gaussian((v - 0.27 - 0.13 * z) / 0.071) * gaussian((z + 0.24) / 0.621),
    hood: (u, z) => {
      const bulge = smooth(-2.108, -1.663, z) * smooth(-0.656, -0.912, z)
      const rib = 0.215 + 0.113 * (z + 2.12)
      return (
        bulge *
        (0.046 * smooth(rib + 0.112, rib, u) -
          0.027 * gaussian((u - 0.565) / 0.117) +
          0.009 * gaussian((u - 0.795) / 0.061))
      )
    },
  })
  const { top, side } = h
  z06Bonnet(body, top, gap)
  glazing(body, d, m, h, {
    width: 0.898,
    sweep: 0.218,
    tailSweep: 0.865,
    crown: 0.021,
    bend: 0.032,
    rearWidth: 0.695,
    rearGlass: 1,
    rearCut: () => 0,
    rise: () => 0,
    bars: [],
    chrome: false,
  })
  const angles = steps(22, 0, Math.PI * 2)
  const reflector = solid('#c62326'),
    orange = solid('#f5891e'),
    pearl = solid('#f8fbff')
  for (const sign of [-1, 1]) {
    const shut = (z: number, t: number) => side(sign, z, t, 0.003)
    rail(
      body,
      steps(28, 0.123, 1).map((t) => shut(-0.464 + 0.044 * smooth(0.28, 0.12, t), t)),
      0.0031,
      gap,
    )
    rail(
      body,
      steps(25, 0.122, 1).map((t) =>
        shut(0.764 + 0.056 * smooth(0.38, 0.84, t) - 0.074 * smooth(0.25, 0.122, t), t),
      ),
      0.0031,
      gap,
    )
    rail(
      body,
      steps(21, -0.419, 0.689).map((z) => shut(z, 0.125)),
      0.003,
      gap,
    )

    rail(
      body,
      steps(24, 1.079, L).map((s) =>
        top(sign * mix(0.876, 0.83 / 0.97, (s - 1.079) / (L - 1.079)), s, 0.003),
      ),
      0.0037,
      gap,
    )
    // Open gill behind front tire. The blade overhangs the recessed duct.
    const gill = (u: number, v: number, lift: number) => {
      const s = -0.823 + 0.156 * v + u * (0.16 - 0.026 * v) - 0.012 * Math.sin(Math.PI * v)
      return side(sign, s, 0.173 + 0.553 * v - 0.022 * u - 0.033 * (2 * u - 1) ** 6 * (2 * v - 1), lift)
    }
    patch(body, black, 7, 13, (u, v) => gill(u, v, 0.008))
    for (const v of steps(10, 0.085, 0.905))
      rail(
        body,
        steps(5, 0.13, 0.94).map((u) => gill(u, v, 0.012)),
        0.004,
        trim,
      )
    patch(body, paint, 6, 13, (u, v) =>
      gill(-0.113 + 0.235 * u, v, 0.006 + 0.022 * u * Math.sin(v * Math.PI)),
    )
    rail(
      body,
      steps(12).map((v) => gill(1, v, 0.008)),
      0.006,
      trim,
    )
    // Cooling scoop carved ahead of the rear wheel, tucked into the rocker.
    patch(body, gap, 7, 8, (u, v) =>
      side(sign, 0.791 + 0.177 * u + 0.038 * v, 0.126 + 0.256 * v * (0.305 + 0.695 * u), 0.005 + 0.012 * u),
    )
    rail(
      body,
      steps(9).map((v) => side(sign, 0.968 + 0.038 * v, 0.126 + 0.256 * v, 0.018)),
      0.009,
      paint,
    )
    block(body, black, side(sign, 0.831, 0.917, 0.006), 0.029, 0.093, 0.052, 0.013).rotation.x = -0.077
    if (sign < 0)
      rail(
        body,
        steps(27, 0, Math.PI * 2).map((a) =>
          side(sign, 1.799 + 0.067 * Math.cos(a), 0.784 + 0.094 * Math.sin(a), 0.006),
        ),
        0.003,
        gap,
      )
    // Each projector sits in a separate chrome barrel, canted forward.
    // The body-colour bucket and perimeter gasket follow the fender slope.
    const bucket = (u: number, v: number, depth: number) => {
      const width = 0.353 - 0.149 * v
      const x = 0.508 + 0.217 * v + 0.026 * v * v + width * u
      const z = -2.209 + 0.52 * v + 0.06 * u * u - 0.04 * u + 0.017 * (2 * v - 1) ** 6 * (2 * u - 1) ** 6
      return top(sign * x, z, depth)
    }
    for (const k of [0, 1]) {
      rail(
        body,
        steps(16).map((v) => bucket(k, v, 0.01)),
        0.0038,
        gap,
      )
      rail(
        body,
        steps(12).map((u) => bucket(u, k, 0.01)),
        0.0038,
        gap,
      )
    }
    patch(body, black, 10, 13, (u, v) => bucket(u, v, 0.006))
    patch(body, paint, 10, 13, (u, v) => bucket(0.019 + 0.96 * u, 0.013 + 0.972 * v, 0.011))
    patch(body, orange, 3, 12, (u, v) => bucket(0.833 + 0.1 * u, 0.081 + 0.809 * v, 0.017))
    rail(
      body,
      steps(12).map((v) => bucket(0.804, 0.069 + 0.85 * v, 0.016)),
      0.003,
      chrome,
    )
    for (const [u, v, r] of [
      [0.317, 0.27, 0.062],
      [0.437, 0.641, 0.055],
    ]) {
      const p = bucket(u, v, 0.014)
      function optic(material: T.Material, rings: number[][]) {
        patch(body, material, angles, steps(rings.length - 1, 0, rings.length - 1), (a, i) => {
          const [scale, depth] = rings[i]
          const y = r * scale * Math.sin(a)
          return p
            .clone()
            .add(vec(sign * r * scale * Math.cos(a), y * 0.486 + depth * 0.874, y * 0.874 - depth * 0.486))
        })
      }
      optic(black, [
        [1.09, -0.031],
        [1.09, 0.004],
        [0.98, 0.009],
      ])
      optic(chrome, [
        [0.99, 0.011],
        [0.896, 0.019],
        [0.769, 0.014],
        [0.7, 0.008],
      ])
      optic(trim, [
        [0.71, 0.009],
        [0.57, 0.013],
        [0.48, 0.017],
      ])
      optic(pearl, [
        [0.49, 0.017],
        [0.33, 0.022],
        [0, 0.026],
      ])
    }
    // Single moulded cover over both lamp barrels.
    patch(body, m.screen, 12, 16, (u, v) =>
      bucket(u, v, 0.011 + 0.042 * Math.sin(Math.PI * u) ** 0.6 * Math.sin(Math.PI * v) ** 0.58),
    )
    // Flush side markers. The red reflectors stay dark when braking.
    for (const front of [true, false]) {
      const marker = (u: number, v: number, lift: number) => {
        const z = front ? -2.186 + 0.242 * u : 1.926 + 0.243 * u
        const h = front ? 0.684 - 0.059 * u : 0.713 + 0.021 * u
        return side(sign, z, h + v * 0.022 * (1 - 0.27 * (2 * u - 1) ** 8), lift)
      }
      patch(body, gap, 12, [-1, 1], (u, v) => marker(u, v, 0.003))
      patch(body, front ? orange : reflector, 12, [-1, 1], (u, v) =>
        marker(0.019 + 0.962 * u, 0.801 * v, 0.005),
      )
    }
    // The factory Z06 fender emblem sits above the cooling slot.
    const badge = (x: number, y: number, lift = 0.006) =>
      side(sign, -0.708 - sign * x, 0.789 + 0.094 * y, lift)
    patch(body, trim, 6, 3, (x, y) => badge((x - 0.5) * 0.154, y))
    const letter = (path: number[][], mat: T.Material) =>
      rail(
        body,
        path.map(([x, y]) => badge(x / 1000, y, 0.013)),
        0.004,
        mat,
      )
    letter(
      [
        [-64, 0.792],
        [-18, 0.792],
        [-58, 0.247],
        [-13, 0.247],
      ],
      reflector,
    )
    for (const dx of [0.011, 0.049]) {
      const p = steps(12, 0, Math.PI * 2).map((a) => [
        dx * 1000 + 14 * Math.cos(a) + 4 * Math.sin(a),
        0.524 + 0.289 * Math.sin(a),
      ])
      if (dx > 0.04) p.splice(1, 2, [dx * 1000, 0.493])
      letter(p, chrome)
    }
    // Recessed clear fog lamps with the bumper paint visible around them.
    const fog = (w: number, h: number, lift: number, mat: T.Material) => {
      const rounded = (v: number) => Math.sign(v) * Math.abs(v) ** 0.46
      patch(body, mat, angles, [0, 0.6, 1], (a, k) =>
        f.at(
          sign * (0.79 + k * w * rounded(Math.cos(a))),
          0.29 + k * h * rounded(Math.sin(a)),
          lift + 0.003 * (1 - k),
        ),
      )
    }
    fog(0.094, 0.047, 0.007, trim)
    fog(0.086, 0.041, 0.012, chrome)
    fog(0.061, 0.034, 0.017, pearl)
    for (const dx of [-0.038, 0, 0.038])
      patch(body, chrome, [-0.003, 0.003], [-0.033, 0.033], (x, y) =>
        f.at(sign * (0.79 + dx + x), 0.29 + y, 0.022))
  }
  const grille = (x: number, t: number, lift: number) =>
    f.at(x * (0.51 - 0.015 * t - 0.016 * x ** 10), 0.183 + 0.163 * t + 0.009 * x ** 12 * (1 - 2 * t), lift)
  const xs = steps(34, -1, 1)
  patch(body, black, xs, 7, (x, t) => grille(x, t, 0.002))
  for (const x of steps(34, -0.964, 0.964))
    patch(body, trim, [x - 0.005, x + 0.005], 4, (u, v) => grille(u, v, 0.006))
  for (const t of steps(6, 0.072, 0.932))
    patch(body, trim, xs, [t - 0.009, t + 0.009], (x, v) => grille(x, v, 0.008))
  for (const k of [0, 1]) {
    patch(body, trim, xs, 1, (x, t) => grille(x, k + (0.5 - k) * t * 0.112, 0.013 - 0.009 * t))
    patch(body, paint, xs, 2, (x, t) => grille(x, k + (k - 0.5) * t * 0.136, 0.013 * (1 - t * t)))
  }
  const lip = (x: number, t: number) =>
    f.at(x * 0.964, 0.114 + 0.017 * t + 0.026 * x ** 6, 0.006 + 0.022 * t)
  patch(body, black, xs, 3, lip)
  rail(
    body,
    xs.map((x) => lip(x, 1)),
    0.009,
    trim,
  )
  // A thin cooling inlet above the main grille is unique to this nose.
  const slot = (x: number, t: number, lift: number) =>
    f.at(x * (0.135 + 0.028 * t), 0.477 + 0.037 * t + 0.003 * x * x, lift)
  patch(body, black, xs, 4, (x, t) => slot(x, t, 0.007))
  patch(body, trim, xs, 1, (x, t) => slot(x, 0.25 + 0.073 * t, 0.011))
  patch(body, paint, xs, 2, (x, t) => slot(x, 1 + 0.254 * t, 0.016 * (1 - t)))
  flags(f, (x, y) => f.at(-x * 0.88, 0.413 + y * 0.82, 0.008))
  // Small body-coloured spoiler with the central high-mounted brake light.
  patch(body, paint, steps(30, -1, 1), [0, 0.26, 0.72, 1, 1.05], (x, v) => {
    const p = top(x * 0.544, 2.064 + 0.166 * Math.min(v, 1))
    p.y += 0.003 + 0.044 * smooth(0, 0.74, v) * (1 - x ** 6) * (v > 1 ? 0 : 1)
    return p
  })
  rear.line(
    [
      [-0.199, 0.884],
      [0.199, 0.884],
    ],
    0.008,
    m.tail,
    0.012,
  )
  return h
}

export function z06Rear(f: Face, t: Trim): [number, number] {
  // Curved red lenses with fluted reflector bowls and a dark perimeter seal.
  const { pair, disk, ring, black, red, deep, tail, glint, white, chrome, line } = t
  const circle = steps(32, 0, Math.PI * 2)
  for (const sign of [-1, 1])
    for (const x of [0.495, 0.771]) {
      const lens = (angle: number, r: number, lift: number) =>
        f.at(sign * (x + (r * Math.cos(angle)) / f.W), f.top - 0.166 + r * Math.sin(angle), lift)
      function bezel(mat: T.Material, profile: number[][]) {
        patch(f.body, mat, circle, steps(profile.length - 1, 0, profile.length - 1), (a, i) =>
          lens(a, profile[i][0], profile[i][1]),
        )
      }
      bezel(black, [
        [0.108, 0.003],
        [0.104, 0.006],
        [0.096, 0.006],
      ])
      bezel(deep, [
        [0.097, 0.007],
        [0.091, 0.009],
        [0.082, 0.01],
      ])
      bezel(red, [
        [0.083, 0.01],
        [0.077, 0.011],
        [0.045, 0.014],
      ])
      bezel(tail, [
        [0.075, 0.012],
        [0.063, 0.015],
        [0.048, 0.016],
        [0.042, 0.017],
      ])
      bezel(deep, [
        [0.042, 0.017],
        [0.038, 0.018],
      ])
      bezel(tail, [
        [0.038, 0.018],
        [0.023, 0.02],
        [0, 0.021],
      ])
      for (const a of circle.slice(1)) {
        patch(f.body, red, [a - 0.031, a + 0.031], [0, 1], (u, v) =>
          lens(u, 0.05 + 0.021 * v, 0.017 - 0.003 * v),
        )
      }
      rail(
        f.body,
        steps(12, 0.681, 2.311).map((a) => lens(a, 0.086, 0.011)),
        0.0024,
        glint,
      )
      rail(
        f.body,
        steps(10, 3.855, 5.693).map((a) => lens(a, 0.031, 0.021)),
        0.0016,
        glint,
      )
    }
  pair(() => {
    line(
      [
        [0.83, 0.024],
        [0.309, 0.019],
        [0, 0.019],
      ],
      0.003,
    )
    disk(0.314, 0.564, 0.044, black, 0.012)
    disk(0.314, 0.564, 0.035, white, 0.017)
    ring(0.314, 0.564, 0.031, chrome, 0.004, 0.022)
  })
  t.well(0.306, 0.305)
  flags(f, (x, y) => f.at(x, 0.772 + y, 0.012))
  t.badge('CORVETTE', 0.604, 0.355, 0.361, 0.038)
  t.valance(0.864, 0.237, [0.422, 0.613, 0.725])
  t.pipes(0, 4, 0.052)
  return [0.63, 0.163]
}
