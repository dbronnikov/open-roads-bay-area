import * as T from 'three'
import { type Design, mix, smooth, sat } from './shape'
import type { Face } from './face'
import type { Palette } from './finish'
import { block, patch, rail, mesh, steps, vec } from './surface'

import { coupeFront as frontZ, coupeRear as rearZ } from './axles'
const bell = (v: number) => Math.exp(-v * v)
const sorted = (list: number[]) =>
  list.sort((a, b) => a - b).filter((v, i, a) => i === 0 || v - a[i - 1] > 0.00001)
const signs = [-1, 1]

// E36/8 local coordinates. The front fender runs into the long one-piece
// hood. Its horizontal cut continues through the gill and under the handle.
export function coupeShell(body: T.Group, d: Design, m: Palette, front: Face, back: Face) {
  const { L, R, cowl } = d
  const { paint, black, chrome, gap, trim } = m
  const arc = 0.354,
    bottom = 0.151
  const axle = (s: number) => (s < 0 ? frontZ : rearZ)
  const end = (s: number) => (s < 0 ? front : back)
  const blend = (s: number) => sat((Math.abs(s) - Math.abs(axle(s)) - arc) / (L - Math.abs(axle(s)) - arc))
  // Distinct front and rear tracks with a tucked waist between the axles.
  const width = (s: number) =>
    0.793 + 0.035 * bell((s - frontZ) / 0.504) + 0.061 * bell((s - rearZ) / 0.582) - 0.012 * bell(s / 0.423)
  function top(u: number, s: number, lift = 0) {
    const x = Math.abs(u),
      e = end(s).edge(u * 0.97, 1),
      k = blend(s)
    const nose = smooth(cowl, -L, s)
    const shoulder = smooth(0.083, 1.663, s)
    const wing = bell((s - frontZ) / 0.452)
    const lip = bell((s - rearZ) / 0.425)
    const center = 0.832 - 0.108 * nose - 0.036 * nose ** 4 + 0.082 * shoulder
    const y =
      center -
      0.016 * x * x -
      0.049 * x ** 12 +
      (0.035 * wing + 0.028 * lip) * bell((x - 0.884) / 0.196) -
      0.009 * nose * bell((x - 0.625) / 0.085)
    return vec(mix(u * width(s), e.x, k * k), mix(y, e.y, k * k) + lift, s + (e.z - Math.sign(s) * L) * k)
  }
  function side(sign: number, s: number, t: number, offset = 0) {
    const k = blend(s),
      f = end(s),
      edge = f.edge(0.97, t)
    const p = top(1, s)
    const y = mix(mix(bottom, f.bottom, k), p.y, t)
    const belt = 0.585 + 0.018 * s + 0.031 * smooth(0.53, 1.352, s)
    const relief = bell((Math.hypot(s - axle(s), Math.max(0, y - R)) - arc - 0.022) / 0.047)
    const crease = 0.012 * smooth(belt - 0.021, belt, y) - 0.012 * smooth(belt, belt + 0.105, y)
    const waist = 0.033 * bell(s / 0.82) * bell((y - 0.419) / 0.198)
    const skirt = 0.017 * bell((y - 0.19) / 0.05) - 0.014 * bell((y - 0.26) / 0.033)
    const form =
      (0.007 + crease + 0.012 * relief - waist + skirt - 0.016 * smooth(0.216, 0.142, y)) *
      smooth(1, 0.898, t)
    return vec(sign * (mix(width(s) + form, edge.x, k * k) + offset), y, s + (edge.z - Math.sign(s) * L) * k)
  }
  const u = front.xs.map((a) => a / 0.97)
  const zs = steps(59, -L, L)
  for (const a of [frontZ, rearZ]) {
    for (const t of steps(30, 0, Math.PI)) zs.push(a + arc * Math.cos(t))
    for (const sign of signs)
      for (const k of [0.009, 0.025, 0.048, 0.074, 0.105]) zs.push(a + sign * (arc + k))
  }
  const stations = sorted([...zs, cowl, 0.733, 1.68, 1.754])
  patch(
    body,
    paint,
    [
      ...u
        .slice(1)
        .reverse()
        .map((a) => -a),
      ...u,
    ],
    stations,
    top,
  )
  const sill = (s: number) => {
    const h = Math.abs(s - axle(s))
    if (h > arc + 0.01) return 0
    const y = R + Math.sqrt(Math.max(0, arc * arc - h * h))
    return sat((y - bottom) / (top(1, s).y - bottom)) * smooth(arc + 0.009, arc, h)
  }
  block(body, black, vec(0, 0.155, 0), 1.33, 0.051, 3.568)
  for (const sign of signs) {
    patch(body, paint, stations, front.ys, (s, t) => side(sign, s, mix(sill(s), 1, t)))
    patch(body, black, stations, 2, (s, t) => side(sign, s, sill(s), -0.206 * t))
    const at = (s: number, y: number, push = 0.003) =>
      side(sign, s, (y - bottom) / (top(1, s).y - bottom), push)
    const seam = (path: number[][], r = 0.003, mat = gap) =>
      rail(
        body,
        path.map(([s, y]) => at(s, y)),
        r,
        mat,
        true,
      )
    for (const a of [frontZ, rearZ]) {
      const local = stations.filter((s) => Math.abs(s - a) <= arc + 0.0091)
      patch(body, black, local, 1, (s, v) => side(sign, s, sill(s) * (1 - v), -0.181))
      rail(
        body,
        local.map((s) => side(sign, s, sill(s))),
        0.005,
        paint,
      )
    }
    rail(
      body,
      steps(36, -L + 0.012, cowl + 0.052).map((s) =>
        top(sign * (0.43 + 0.366 * smooth(-L, cowl, s)), s, 0.002),
      ),
      0.0023,
      gap,
    )
    rail(
      body,
      steps(37, frontZ + arc - 0.003, 0.806).map((s) =>
        at(s, 0.585 + 0.018 * s + 0.031 * smooth(0.53, 1.352, s)),
      ),
      0.0031,
      gap,
    )
    seam([
      [-0.396, 0.78],
      [-0.429, 0.678],
      [-0.435, 0.49],
      [-0.404, 0.275],
      [0.249, 0.27],
      [0.62, 0.273],
      [0.71, 0.461],
      [0.748, 0.677],
      [0.704, 0.809],
    ])
    seam(
      [
        [-0.843, 0.272],
        [-0.409, 0.275],
        [0.638, 0.274],
        [0.87, 0.268],
      ],
      0.0028,
    )
    rail(
      body,
      steps(26, -0.787, 0.818).map((s) => at(s, 0.178 + 0.03 * (s / 0.8) ** 8, 0.006)),
      0.009,
      paint,
    )
    rail(
      body,
      steps(18, 0.603, 0.906).map((t) => top(sign * t, 0.698 + 0.026 * t, 0.002)),
      0.0021,
      gap,
    )
    // M gills. The three diagonal fins flank a chromed horizontal spar.
    const gill = (t: number, v: number) =>
      at(-0.826 + 0.377 * t + 0.074 * (1 - v) * (1 - t), 0.602 + 0.077 * v + 0.006 * t, 0.006)
    patch(body, black, 16, 4, gill)
    for (const n of [0.27, 0.441, 0.612]) {
      rail(
        body,
        steps(6).map((v) => gill(n - 0.08 * v, v).add(vec(0.003 * sign, 0, 0))),
        0.006,
        trim,
      )
    }
    rail(
      body,
      steps(16).map((t) => gill(t, 0.43).add(vec(0.008 * sign, 0, 0))),
      0.0075,
      chrome,
    )
    block(body, chrome, at(-0.738, 0.542, 0.006), 0.015, 0.023, 0.066, 0.006)
    block(body, black, at(0.56, 0.694, 0.007), 0.02, 0.059, 0.182, 0.021)
    block(body, chrome, at(0.56, 0.701, 0.019), 0.021, 0.03, 0.164, 0.012)
    if (sign === 1)
      rail(
        body,
        steps(30, 0, Math.PI * 2).map((t) => at(0.853 + 0.07 * Math.sin(t), 0.68 + 0.07 * Math.cos(t))),
        0.003,
        gap,
      )
    // Return the lamp around the rear flank to meet the quarter panel seam.
    const corner = (t: number, v: number) => {
      const s = mix(1.837 + 0.153 * v * v, L, t)
      const h = mix(0.644, 0.79, v)
      const p = at(s, h, 0.007)
      return p.lerp(back.at(sign * 0.954, h, 0.016), smooth(0.963, 1, t))
    }
    patch(
      body,
      m.tail,
      [...steps(14), 0.978, 0.99].sort((a, b) => a - b),
      7,
      corner,
    )
    rail(
      body,
      steps(12).map((v) => corner(0, v)),
      0.0055,
      gap,
    )
    rail(
      body,
      steps(18, 1.594, 1.837).map((s) => at(s, 0.644)),
      0.003,
      gap,
    )
  }
  return { top, side }
}

// The greenhouse is bounded by one continuous shoulder and roof perimeter.
// Each pane occupies a real cell so the windows don't fight a painted skin.
export function coupeGlass(body: T.Group, d: Design, m: Palette, surface: ReturnType<typeof coupeShell>) {
  const { paint, black, gap, glass, chrome, tail } = m
  const { cowl, rear, H, header, roofEnd } = d
  const { top } = surface
  const roof = (u: number, v: number) => {
    const s = mix(header, roofEnd, v)
    const taper = 0.61 + 0.021 * Math.sin(Math.PI * v) - 0.017 * v
    return vec(
      u * taper,
      H - 0.037 * u * u - 0.026 * u ** 8 - 0.039 * (1 - v) ** 5 - 0.026 * v ** 6,
      s + u * u * mix(0.085, -0.042, v),
    )
  }
  patch(body, paint, steps(28, -1, 1), 19, roof)
  const lower = (sign: number, v: number) =>
    top(sign * (0.927 - 0.138 * smooth(0.44, 1, v)), mix(cowl + 0.105, rear - 0.132, v))
  const side = (sign: number, v: number, h: number) => {
    const a = lower(sign, v),
      b = roof(sign, v)
    const p = a.lerp(b, h)
    p.x += sign * 0.031 * Math.sin(h * Math.PI)
    p.y += 0.021 * Math.sin(h * Math.PI)
    return p
  }
  const wind = (u: number, h: number) => {
    const p = top(u * 0.927, cowl + 0.105 * u * u).lerp(roof(u, 0), h)
    p.x += u * 0.031 * Math.sin(h * Math.PI)
    p.y += 0.021 * Math.sin(h * Math.PI)
    p.z -= 0.038 * (1 - u * u) * Math.sin(h * Math.PI)
    return p
  }
  const hatch = (u: number, h: number) => {
    const p = top(u * 0.789, rear - 0.132 * u * u).lerp(roof(u, 1), h)
    p.x += u * 0.031 * Math.sin(h * Math.PI)
    p.y += 0.021 * Math.sin(h * Math.PI)
    p.z += 0.016 * (1 - u * u) * Math.sin(h * Math.PI)
    return p
  }
  const heights = sorted([
    ...steps(18),
    0.012,
    0.036,
    0.045,
    0.067,
    0.112,
    0.19,
    0.79,
    0.82,
    0.856,
    0.91,
    0.962,
    0.994,
  ])
  for (const panel of [wind, hatch]) {
    const front = panel === wind
    const border = (h: number) =>
      (front ? 0.946 : 0.855) - 0.077 * smooth(0.77, 0.94, h) - 0.032 * smooth(0.175, 0.035, h)
    const pane = (u: number, h: number) => panel(u * border(h), h)
    const cross = steps(26, -1, 1)
    const high = front ? 0.916 : 0.935
    patch(body, paint, cross, [0, 0.045], pane)
    patch(body, glass, cross, steps(14, 0.045, high), pane)
    patch(body, paint, cross, [high, 1], pane)
    for (const sign of signs) {
      patch(body, paint, 4, heights, (u, h) => panel(sign * mix(border(h), 1, u), h))
      rail(
        body,
        steps(16, 0.045, high).map((h) => pane(sign, h)),
        0.012,
        black,
      )
    }
    for (const h of [0.045, high])
      rail(
        body,
        cross.map((u) => pane(u, h)),
        0.012,
        black,
      )
  }
  for (const sign of signs) {
    const point = (v: number, h: number) => side(sign, v, h)
    // Aft-swept B-post, fixed vent pane, tall rear quarter with a rounded corner.
    const a = (h: number) =>
      0.029 + 0.076 * smooth(0.706, 0.95, h) * (1 - Math.sqrt(Math.max(0, 1 - ((h - 0.71) / 0.238) ** 2)))
    const vent = (h: number) => 0.201 - 0.119 * h
    const post = (h: number) => 0.537 - 0.009 * h
    const end = (h: number) =>
      0.908 - 0.043 * h - 0.115 * (1 - Math.sqrt(Math.max(0, 1 - sat((h - 0.58) / 0.337) ** 2)))
    const low = 0.036,
      high = 0.91
    const glassH = heights.filter((h) => h >= low && h <= high)
    patch(body, paint, 24, [0, low], point)
    patch(body, paint, 24, [high, 0.96, 1], point)
    patch(body, paint, 4, glassH, (u, h) => point(a(h) * u, h))
    patch(body, paint, 7, glassH, (u, h) => point(mix(end(h), 1, u), h))
    const between = (
      from: (h: number) => number,
      to: (h: number) => number,
      material: T.Material,
      n: number,
    ) => patch(body, material, n, glassH, (t, h) => point(mix(from(h), to(h), t), h))
    between(a, vent, glass, 6)
    between(vent, (h) => post(h) - 0.015, glass, 12)
    between(
      (h) => post(h) - 0.015,
      (h) => post(h) + 0.029,
      black,
      3,
    )
    between((h) => post(h) + 0.029, end, glass, 14)
    for (const f of [a, vent, post, end])
      rail(
        body,
        glassH.map((h) => point(f(h), h)),
        f === vent ? 0.009 : 0.012,
        black,
      )
    for (const h of [low, high])
      rail(
        body,
        steps(23, a(h), end(h)).map((v) => point(v, h)),
        0.011,
        black,
      )
    rail(
      body,
      steps(19).map((v) => roof(sign * 0.912, v)),
      0.003,
      gap,
    )
    rail(
      body,
      steps(14).map((h) => point(1, h)),
      0.003,
      gap,
    )
    rail(
      body,
      steps(12).map((t) => top(sign * mix(0.789, 0.506 / 0.97, t), mix(rear - 0.132, d.L, t), 0.002)),
      0.003,
      gap,
    )
    const ellipse = (
      material: T.Material,
      x: number,
      y: number,
      z: number,
      w: number,
      h: number,
      r: number,
    ) => {
      const part = mesh(body, new T.SphereGeometry(1, 18, 12), material, vec(sign * x, y, z))
      part.scale.set(w, h, r)
      part.rotation.z = -sign * 0.135
      return part
    }
    rail(
      body,
      [vec(sign * 0.756, 0.743, -0.088), vec(sign * 0.798, 0.808, -0.075), vec(sign * 0.863, 0.872, -0.096)],
      0.026,
      paint,
      true,
    )
    ellipse(paint, 0.869, 0.875, -0.108, 0.101, 0.06, 0.071)
    ellipse(black, 0.873, 0.877, -0.071, 0.092, 0.053, 0.036)
    ellipse(chrome, 0.875, 0.877, -0.055, 0.081, 0.043, 0.024)
  }
  // Rear window heater, wiper pivot and roof-mounted brake strip.
  for (let i = 0; i < 7; i++)
    rail(
      body,
      steps(18, -0.805, 0.805).map((u) => hatch(u, 0.175 + 0.079 * i).add(vec(0, 0.001, 0.001))),
      0.0012,
      gap,
    )
  rail(
    body,
    [vec(0.085, 0.895, 1.843), hatch(0.073, 0.128), hatch(-0.536, 0.119)].map((p) =>
      p.add(vec(0, 0.01, 0.011)),
    ),
    0.009,
    black,
  )
  rail(
    body,
    steps(14, -0.684, 0.126).map((u) => hatch(u, 0.119).add(vec(0, 0.014, 0.011))),
    0.008,
    black,
  )
  const wing = (u: number, v: number) =>
    roof(0.964 * u, 1).add(vec(0, 0.008 + 0.008 * v - 0.012 * u * u, 0.01 + 0.119 * v * (1 - 0.305 * u * u)))
  patch(body, paint, steps(22, -1, 1), 5, wing)
  patch(body, black, steps(22, -1, 1), 3, (u, t) => wing(u, 1).add(vec(0, -0.039 * t, -0.013 * t)))
  rail(
    body,
    steps(18, -0.503, 0.503).map((u) => wing(u, 1).add(vec(0, -0.018, 0))),
    0.012,
    tail,
  )
  rail(body, [roof(0, 0.798), vec(0, H + 0.022, 1.095), vec(0, H + 0.202, 1.237)], 0.0045, black)
}
