// 2006 wide bodies only. Stations use metres, +X passenger side and -Z forward.
import type * as T from 'three'
import type { Palette } from './finish'
import type { Face } from './face'
import { sat, mix, smooth, type Design } from './shape'
import { patch, rail, block, steps, vec } from './surface'
import { axleFit } from './axles'
import { glazing as sedanGlass } from './coachwork'

type HullOptions = Parameters<typeof import('./coachwork').hull>[5]
type GlassOptions = Parameters<typeof sedanGlass>[4]
const sorted = (a: number[]) => a.sort((x, y) => x - y).filter((x, i, b) => !i || x - b[i - 1] > 0.00001)

// Natural cubic station curves, adapted from the Z3 M refit. Do the
// tridiagonal solve once per car, then reuse the curves in the hood view.
function loft(rows: HullOptions['sections']) {
  const n = rows.length - 1
  const spans = rows.slice(1).map((r, i) => r[0] - rows[i][0])
  const fields = [1, 2, 3, 4].map((k) => {
    const y = rows.map((r) => r[k]),
      q = [0],
      d = [0]
    for (let i = 1; i < n; i++) {
      const a = spans[i - 1],
        b = spans[i],
        m = 2 * (a + b) - a * q[i - 1]
      q[i] = b / m
      d[i] = (6 * ((y[i + 1] - y[i]) / b - (y[i] - y[i - 1]) / a) - a * d[i - 1]) / m
    }
    d[n] = 0
    for (let i = n - 1; i > 0; i--) d[i] -= q[i] * d[i + 1]
    return (i: number, t: number) =>
      mix(y[i], y[i + 1], t) +
      (spans[i] ** 2 / 6) * ((t ** 3 - t) * d[i + 1] + ((1 - t) ** 3 - (1 - t)) * d[i])
  })
  const cache = new Map<number, number[]>()
  return (z: number) => {
    let p = cache.get(z)
    if (!p) {
      let i = 0
      while (i < n - 1 && rows[i + 1][0] < z) i++
      const t = sat((z - rows[i][0]) / spans[i])
      p = fields.map((f) => f(i, t))
      cache.set(z, p)
    }
    return p
  }
}

export function hull(body: T.Group, d: Design, m: Palette, front: Face, rear: Face, o: HullOptions) {
  const axles = [axleFit(d.spec, true), axleFit(d.spec, false)]
  const { W, L } = d
  const c6 = d.id === 'z06'
  const sample = loft(o.sections)
  const section = (z: number) => {
    const a = axles[+(z >= 0)]
    const start = Math.abs(a.z) + a.radius + o.gap + 0.026
    const ratio = sat((Math.abs(z) - start) / (L - start))
    const t = ratio * (1 - 0.19 * (1 - ratio))
    return { a, f: z < 0 ? front : rear, t }
  }
  function top(u: number, s: number, lift = 0) {
    const { t, f } = section(s)
    const edge = f.edge(0.97 * u, 1)
    const z = s + (edge.z - Math.sign(s) * L) * t
    const [w, b, r, e] = sample(z)
    const x = Math.abs(u)
    const centre = mix(b, r, smooth(0.29, o.ridge, x))
    const y = mix(centre, e, sat((x - o.ridge) / (1 - o.ridge)) ** 2.15) + o.hood(x, z)
    return vec(mix(w * u, edge.x, t * t), mix(y, edge.y, t * t) + lift, z)
  }
  const floor = (s: number) => {
    const { t, f } = section(s)
    const rise = s > 0 ? smooth(axles[1].z + 0.28, L, s) : t * t
    return mix(o.sill, f.bottom, rise)
  }
  function side(sign: number, s: number, v: number, offset = 0) {
    const { a, f, t } = section(s)
    const edge = f.edge(0.97, v)
    const z = s + (edge.z - Math.sign(s) * L) * t
    const y = mix(floor(s), top(1, s).y, v)
    const distance = Math.hypot(s - a.z, Math.max(0, y - a.radius)) - a.radius - o.gap
    const sculpt = o.fold(s, v, distance) * smooth(1, 0.915, v)
    const roll = 0.027 * smooth(0.23, 0, v) + 0.008 * smooth(0.08, 0, v)
    const width = sample(z)[0] + sculpt - roll
    return vec(sign * (mix(width, edge.x, t * t) + offset), y, z)
  }
  const arc = (s: number) => {
    const { a } = section(s)
    const dist = Math.abs(s - a.z),
      r = a.radius + o.gap
    const base = floor(s)
    const y = a.radius + Math.sqrt(Math.max(0, r * r - dist * dist))
    return sat((y - base) / (top(1, s).y - base)) * sat(1 - (dist - r) / 0.018)
  }
  // Uniform stations on the doors. Around the cut switch to polar samples,
  // avoiding sliver quads where two near-identical stations would meet.
  const grid = steps(67, -L, L).filter((z) =>
    axles.every((a) => Math.abs(z - a.z) > a.radius + o.gap + 0.143),
  )
  for (const a of axles) {
    const r = a.radius + o.gap
    for (const angle of steps(28, 0, Math.PI)) grid.push(a.z + r * Math.cos(angle))
    for (const dir of [-1, 1])
      for (const k of [0.006, 0.012, 0.018, 0.033, 0.053, 0.076, 0.101, 0.129])
        grid.push(a.z + dir * (r + k))
  }
  const zs = sorted(grid)
  const u = front.xs.map((x) => x / 0.97)
  // Match the side tessellation along the edge and both bumper rims.
  const stations = zs
  patch(
    body,
    m.paint,
    [
      ...u
        .slice(1)
        .reverse()
        .map((x) => -x),
      ...u,
    ],
    stations,
    top,
  )
  block(body, m.black, vec(0, o.sill + 0.077, 0), W * 1.16, 0.15, 2 * L - 1.12, 0.024)
  const vs = front.ys
  for (const sign of [-1, 1]) {
    const lower = zs.map(arc)
    const skin = patch(body, m.paint, zs, vs, (s, v) => side(sign, s, mix(arc(s), 1, v)))
    // Evaluate normals on the uncut field, including at vertical tangencies
    // of the wheel opening. Compressed triangles never steer the reflection.
    const normals = skin.geometry.getAttribute('normal')
    const eps = 0.003
    for (const [j, v] of vs.entries())
      for (const [i, z] of zs.entries()) {
        const t = mix(lower[i], 1, v)
        const dz = side(sign, Math.min(L, z + eps), t).sub(side(sign, Math.max(-L, z - eps), t))
        const dv = side(sign, z, sat(t + eps)).sub(side(sign, z, sat(t - eps)))
        const n = dv.cross(dz).normalize()
        normals.setXYZ(j * zs.length + i, n.x, n.y, n.z)
      }
    // Roll the cut edge inward and return the lining to the dark undertray.
    patch(body, m.paint, zs, [0, 0.36, 0.69, 1], (s, t) => {
      const p = side(sign, s, arc(s), -o.lip * t * t)
      p.y -= 0.0045 * Math.sin((t * Math.PI) / 2)
      return p
    })
    patch(body, m.black, zs, [0, 0.68, 1], (s, t) => {
      const p = side(sign, s, arc(s), -o.lip)
      p.x = mix(p.x, sign * W * 0.56, sat(t / 0.68))
      p.y = mix(p.y - 0.0045, floor(s), sat((t - 0.68) / 0.32))
      return p
    })
    const skirt = steps(
      38,
      axles[0].z + axles[0].radius + o.gap + 0.018,
      axles[1].z - axles[1].radius - o.gap - 0.018,
    )
    patch(body, m.paint, skirt, [0, 0.08, 0.24, 0.5, 0.76, 1], (z, t) => {
      const p = side(sign, z, 0.124 * t, 0.002 + (c6 ? 0.032 : 0.04) * (1 - t ** 1.6))
      p.y -= 0.008 * (1 - t)
      return p
    })
    rail(
      body,
      skirt.map((z) => side(sign, z, 0, c6 ? 0.031 : 0.039)),
      0.008,
      m.black,
    )
  }
  return { top, side }
}

export function glazing(body: T.Group, d: Design, m: Palette, h: ReturnType<typeof hull>, o: GlassOptions) {
  if (d.id !== 'z06') return sedanGlass(body, d, m, h, o)
  // Fixed roof. The painted bridge is full depth at the B pillar. Behind it,
  // a single piece of curved glass turns down to both quarter panels.
  const { top } = h
  const { glass, black, paint, trim } = m
  const u = steps(44, -1, 1),
    v = steps(16),
    phi = Math.PI * 0.5
  const roof = (x: number, t: number) =>
    vec(
      x * d.W * (d.roofWidth + 0.029 * Math.sin(Math.PI * t) + 0.016 * t),
      d.H - o.crown * (2 * t - 1) ** 2 - 0.046 * x * x - 0.023 * x ** 8,
      mix(d.header + 0.095 * x * x, d.roofEnd - 0.064 * x * x, t),
    )
  const wind = (x: number, t: number) => {
    const p = top(x * o.width, d.cowl + o.sweep * x * x).lerp(roof(x, 0), t)
    const arc = Math.sin(Math.PI * t)
    p.x += 0.023 * x * arc
    p.y += 0.029 * arc
    p.z -= 0.034 * arc
    return p
  }
  function hatch(x: number, t: number) {
    const angle = x * phi
    const base = top(0.876 * Math.sin(angle), d.rear - o.tailSweep * (1 - Math.cos(angle)))
    const p = base.lerp(roof(x, 1), t)
    const arc = Math.sin(Math.PI * t)
    p.x += 0.019 * arc * x
    p.y += arc * (0.032 - 0.012 * x * x)
    p.z += arc * (0.038 - 0.062 * x * x)
    return p
  }
  patch(body, paint, u, v, roof)
  patch(
    body,
    glass,
    u.map((x) => 0.938 * x),
    v,
    wind,
  )
  patch(body, glass, u, v, hatch)
  for (const t of [0, 1]) {
    rail(
      body,
      u.map((x) => wind(0.938 * x, t)),
      0.007,
      black,
    )
    rail(
      body,
      u.map((x) => hatch(x, t)),
      0.008,
      black,
    )
  }
  for (const y of steps(7, 0.11, 0.847)) {
    patch(
      body,
      trim,
      u.map((x) => x * (0.945 - 0.028 * y)),
      [-0.002, 0.002],
      (x, dy) => {
        const p = hatch(x, y + dy)
        p.y += 0.002
        return p
      },
    )
  }
  for (const sign of [-1, 1]) {
    patch(body, paint, steps(4, 0.938 * sign, sign), v, wind)
    rail(
      body,
      v.map((t) => wind(0.938 * sign, t)),
      0.007,
      black,
    )
    rail(
      body,
      v.map((t) => wind(sign, t)),
      0.012,
      paint,
    )
    rail(
      body,
      v.map((t) => hatch(sign, t)),
      0.008,
      black,
    )
    rail(
      body,
      steps(14, -0.31, 0.31).map((x) =>
        wind(x + 0.413 * sign, 0.036 + 0.034 * x).add(vec(0, 0.005, -0.003)),
      ),
      0.008,
      black,
    )
    function side(s: number, t: number, depth = 0) {
      const p = top(sign * mix(o.width, 0.876, s), mix(d.cowl + o.sweep, d.rear - o.tailSweep, s)).lerp(
        roof(sign, s),
        t,
      )
      const arc = Math.sin(Math.PI * t)
      p.z += mix(-0.034, -0.024, s) * arc
      p.x += sign * (depth + mix(0.023, 0.019, s) * arc)
      p.y += mix(0.029, 0.02, s) * arc
      return p
    }
    const ss = steps(28)
    patch(body, paint, ss, v, side)
    rail(
      body,
      ss.map((x) => side(x, 1)),
      0.009,
      paint,
    )
    const pane = (x: number, t: number) => {
      const y = 0.026 + t * 0.893 + 0.015 * x * x
      const z0 = side(0, y).z,
        z1 = side(1, y).z
      const radius = 0.08 * (1 - Math.sqrt(1 - (2 * t - 1) ** 8))
      const start = z0 + 0.053 + radius
      const end = 0.823 - 0.142 * y - 0.014 * y ** 3 - radius
      return side((mix(start, end, x) - z0) / (z1 - z0), y, 0.0075)
    }
    patch(body, glass, ss, v, pane)
    for (const k of [0, 1]) {
      rail(
        body,
        ss.map((x) => pane(x, k)),
        0.009,
        black,
      )
      rail(
        body,
        v.map((t) => pane(k, t)),
        0.009,
        black,
      )
    }
    // Forward-swept mirror stalk, painted cap, rubber rebate and glass.
    const foot = side(0.091, 0.041)
    const centre = foot.clone().add(vec(sign * 0.151, 0.067, 0.024))
    rail(body, [foot, foot.clone().add(vec(sign * 0.055, 0.038, -0.011)), centre], 0.023, paint)
    const angles = steps(20, 0, Math.PI * 2)
    const pod = (a: number, t: number) => {
      const power = (n: number) => Math.sign(n) * Math.abs(n) ** 0.787
      const radius = Math.sqrt(Math.max(0, t * (2 - t)))
      const x = power(Math.cos(a)) * radius
      return centre
        .clone()
        .add(
          vec(
            sign * 0.107 * x,
            0.059 * power(Math.sin(a)) * radius + 0.008 * x,
            0.162 * (t - 0.64) + 0.03 * x,
          ),
        )
    }
    patch(body, paint, angles, steps(9, 0, 1), pod)
    patch(body, glass, angles, [0, 0.6, 1], (a, t) =>
      centre
        .clone()
        .lerp(pod(a, 1), t)
        .add(vec(0, 0, 0.068 * (1 - t))),
    )
    rail(
      body,
      angles.map((a) => pod(a, 1)),
      0.007,
      black,
    )
  }
}
