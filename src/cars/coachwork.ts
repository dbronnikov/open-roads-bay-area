import type * as T from 'three'
import type { Palette } from './finish'
import type { Face } from './face'
import { sat, mix, smooth, type Design } from './shape'
import { patch, rail, block, steps, vec } from './surface'

import { axleFit } from './axles'

// Coordinates in metres, fender height sampled at its crest. Cubic Hermite
// interpolation avoids a stepped silhouette between the section drawings.
type Station = [z: number, halfWidth: number, centre: number, fender: number, edge: number]
function sections(stations: Station[]) {
  const last = stations.length - 1
  return (z: number) => {
    let i = 0
    while (i < last - 1 && stations[i + 1][0] < z) i++
    const a = stations[i],
      b = stations[i + 1],
      prev = stations[Math.max(i - 1, 0)],
      next = stations[Math.min(i + 2, last)]
    const span = b[0] - a[0],
      t = sat((z - a[0]) / span)
    return [1, 2, 3, 4].map((k) => {
      const slope0 = (b[k] - prev[k]) / (b[0] - prev[0])
      const slope1 = (next[k] - a[k]) / (next[0] - a[0])
      return mix(a[k], b[k], t * t * (3 - 2 * t)) + span * t * (1 - t) * ((1 - t) * slope0 - t * slope1)
    })
  }
}

type HullOptions = {
  sections: Station[]
  sill: number
  gap: number
  lip: number
  ridge: number
  fold: (s: number, t: number, arch: number) => number
  hood: (u: number, s: number) => number
}

export function hull(group: T.Group, d: Design, m: Palette, front: Face, rear: Face, o: HullOptions) {
  const pairs = [axleFit(d.spec, true), axleFit(d.spec, false)]
  const { W, L } = d
  const stations = sections(o.sections)
  const cache = new Map<number, number[]>()
  function sample(z: number) {
    if (!cache.has(z)) cache.set(z, stations(z))
    return cache.get(z)!
  }
  function section(s: number) {
    const a = s < 0 ? pairs[0] : pairs[1]
    const f = s < 0 ? front : rear
    const limit = Math.abs(a.z) + a.radius + o.gap + 0.025
    const t = sat((Math.abs(s) - limit) / (L - limit))
    return { a, f, t }
  }
  function height(u: number, s: number) {
    const v = Math.abs(u),
      [, base, ridge, edge] = sample(s)
    const { f, t } = section(s)
    const centre = mix(base, ridge, smooth(0.38, o.ridge, v))
    const y = mix(centre, edge, Math.max(0, (v - o.ridge) / (1 - o.ridge)) ** 2.65)
    return mix(y + o.hood(v, s), f.rim(0.97 * u), t ** 3)
  }
  function top(u: number, s: number, lift = 0) {
    const { f, t } = section(s),
      [width] = sample(s),
      p = f.edge(0.97 * u, 1)
    return vec(mix(width * u, p.x, t ** 3), height(u, s) + lift, s + (p.z - Math.sign(s) * L) * t)
  }
  function side(sign: number, s: number, v: number, offset = 0) {
    const { a, f, t } = section(s),
      [width] = sample(s)
    const p = f.edge(0.97, v)
    const y = mix(mix(o.sill, f.bottom, t), height(1, s), v)
    const arch = Math.hypot(s - a.z, Math.max(0, y - a.radius)) - a.radius - o.gap
    const fold = o.fold(s, v, arch) * smooth(1, 0.91, v) - 0.038 * smooth(0.19, 0, v)
    return vec(sign * (mix(width + fold, p.x, t ** 3) + offset), y, s + (p.z - Math.sign(s) * L) * t)
  }
  function aperture(s: number) {
    const { a } = section(s)
    const r = a.radius + o.gap,
      dz = Math.abs(s - a.z)
    if (dz > r + 0.013) return 0
    const y = (a.radius + Math.sqrt(Math.max(0, r * r - dz * dz)) - o.sill) * smooth(r + 0.013, r, dz)
    return sat(y / (height(1, s) - o.sill))
  }
  const zz = steps(57, -L, L)
  for (const a of pairs) {
    const r = a.radius + o.gap
    for (const v of steps(24, 0, Math.PI)) zz.push(a.z + r * Math.cos(v))
    for (const span of [0.013, 0.026, 0.054, 0.089]) for (const x of [-1, 1]) zz.push(a.z + x * (r + span))
  }
  for (const delta of [0.012, 0.032, 0.055, 0.113, 0.19, 0.28]) zz.push(-L + delta, L - delta)
  const zs = zz.sort((a, b) => a - b).filter((v, i, a) => !i || v - a[i - 1] > 0.0001)
  const cross = front.xs.map((x) => x / 0.97)
  patch(
    group,
    m.paint,
    [
      ...cross
        .slice(1)
        .reverse()
        .map((x) => -x),
      ...cross,
    ],
    zs,
    top,
  )
  block(group, m.black, vec(0, o.sill + 0.075, 0), W * 1.21, 0.148, 2 * L - 0.425, 0.032)
  for (const sign of [-1, 1]) {
    patch(group, m.paint, zs, front.ys, (s, v) => side(sign, s, mix(aperture(s), 1, v)))
    patch(group, m.black, zs, [0, 0.7, 1], (s, v) => {
      const p = side(sign, s, aperture(s))
      p.x = mix(p.x, sign * W * 0.59, sat(v / 0.7))
      p.y = mix(p.y, o.sill, sat((v - 0.7) / 0.3))
      return p
    })
    for (const a of pairs) {
      patch(group, m.paint, steps(28, 0, Math.PI), [0, 0.13, 0.38, 0.78, 1], (theta, v) => {
        const r = a.radius + o.gap + o.lip * v
        const z = a.z + r * Math.cos(theta),
          y = a.radius + r * Math.sin(theta)
        return side(sign, z, (y - o.sill) / (height(1, z) - o.sill), 0.002 + 0.006 * Math.sin(Math.PI * v))
      })
    }
    const rocker = steps(
      24,
      pairs[0].z + pairs[0].radius + o.gap + 0.018,
      pairs[1].z - pairs[1].radius - o.gap - 0.018,
    )
    patch(group, m.paint, rocker, [0, 0.24, 0.68, 1], (s, t) =>
      side(sign, s, 0.122 * t, 0.002 + 0.029 * Math.sin(t * Math.PI)),
    )
    rail(
      group,
      rocker.map((z) => side(sign, z, 0.013, 0.017)),
      0.01,
      m.black,
    )
  }
  return { top, side }
}
type Hull = ReturnType<typeof hull>
type GlassOptions = {
  width: number
  sweep: number
  tailSweep: number
  crown: number
  bend: number
  rearWidth: number
  rearGlass: number
  // Window ends in local metres along Z, relative to the outer windshield.
  rearCut: (v: number) => number
  rise: (u: number) => number
  wrap?: (v: number) => number
  bars: number[]
  chrome: boolean
}
export function glazing(body: T.Group, d: Design, m: Palette, h: Hull, o: GlassOptions) {
  const { top } = h
  const { W, H, header, roofEnd, cowl, rear, roofWidth } = d
  const us = steps(28, -1, 1),
    vs = steps(16),
    ss = steps(30)
  function roof(u: number, t: number) {
    const span = mix(roofWidth, o.rearWidth, t) + 0.034 * Math.sin(t * Math.PI)
    const y = H - o.crown * (2 * t - 1) ** 2 - 0.044 * u * u - 0.028 * u ** 8
    return vec(W * span * u, y, mix(header + 0.086 * u * u, roofEnd - 0.064 * u * u, t))
  }
  function windowAt(u: number, v: number, back = false) {
    const p = top(o.width * u, back ? rear - o.tailSweep * u * u : cowl + o.sweep * u * u).lerp(
      roof(u, +back),
      v,
    )
    p.z += (back ? 0.026 : -0.027) * Math.sin(Math.PI * v)
    p.y += (back ? o.bend : 0.023) * Math.sin(Math.PI * v)
    p.x += 0.017 * u * Math.sin(Math.PI * v)
    return p
  }
  patch(body, m.paint, us, ss, roof)
  if (o.bars.length)
    rail(
      body,
      steps(12, -0.157, 0.157).map((u) => windowAt(u, 0.092, true).add(vec(0, 0.005, 0.006))),
      0.01,
      m.tail,
    )
  for (const back of [false, true]) {
    const edge = back ? o.rearGlass : 0.946
    const pane = (u: number, v: number) => windowAt(u, v, back)
    const span = us.map((u) => u * edge)
    patch(body, m.glass, span, vs, pane)
    for (const v of [0, 1])
      rail(
        body,
        span.map((u) => pane(u, v)),
        0.011,
        m.black,
      )
    for (const sign of [-1, 1]) {
      patch(body, m.paint, steps(3, edge * sign, sign), vs, pane)
      rail(
        body,
        vs.map((v) => pane(sign * edge, v)),
        0.009,
        m.black,
      )
      rail(
        body,
        vs.map((v) => pane(sign, v)),
        0.018,
        m.paint,
      )
      if (!back) {
        rail(
          body,
          steps(14, -0.36, 0.37).map((u) =>
            pane(u + sign * 0.422, 0.046 + 0.061 * u).add(vec(0, 0.009, -0.008)),
          ),
          0.009,
          m.black,
        )
      }
    }
    if (back) {
      for (const v of steps(7, 0.144, 0.81))
        rail(
          body,
          steps(18, -edge + 0.072, edge - 0.072).map((u) => pane(u, v).add(vec(0, 0.003, 0.003))),
          0.00125,
          m.trim,
        )
    }
  }
  for (const sign of [-1, 1]) {
    function panel(u: number, v: number, offset = 0) {
      const a = windowAt(sign, v),
        b = windowAt(sign, v, true)
      const foot = top(sign * o.width, mix(cowl + o.sweep, rear - o.tailSweep, u)),
        head = roof(sign, u)
      const p = foot.lerp(head, v)
      p.z = mix(a.z, b.z, u)
      p.x += sign * (offset + 0.017 * Math.sin(Math.PI * v))
      p.y += mix(0.023, o.bend, u) * Math.sin(Math.PI * v)
      return p
    }
    patch(body, m.paint, ss, vs, panel)
    function glass(u: number, t: number) {
      const low = 0.045 + o.rise(u),
        v = mix(low, 0.906, t)
      const a = windowAt(sign, v).z,
        b = windowAt(sign, v, true).z
      const cut = 0.063 * (1 - Math.sqrt(1 - (2 * t - 1) ** 8))
      return panel(mix((0.066 + cut) / (b - a), 1 - (o.rearCut(v) + cut) / (b - a), u), v, 0.008)
    }
    patch(body, m.glass, ss, vs, glass)
    for (const i of [0, 1]) {
      const strip = ss.map((u) => glass(u, i))
      rail(body, strip, 0.012, m.black)
      if (o.chrome)
        rail(
          body,
          strip.map((p) => p.clone().add(vec(sign * 0.009, i ? 0.005 : -0.005, 0))),
          0.007,
          m.chrome,
        )
      rail(
        body,
        vs.map((v) => glass(i, v)),
        0.012,
        m.black,
      )
      rail(
        body,
        ss.map((u) => panel(u, i)),
        i ? 0.014 : 0.007,
        m.paint,
      )
    }
    if (o.wrap) {
      // Glass wraps around the quarter panels, behind the structural hoop.
      const corner = (u: number, v: number) => {
        const y = 0.062 + v * 0.813,
          span = windowAt(sign, y, true).z - windowAt(sign, y).z
        return panel(1 - (0.029 + o.wrap!(y) * u) / span, y, 0.008)
      }
      patch(body, m.glass, 8, vs, corner)
      for (const k of [0, 1])
        rail(
          body,
          vs.map((v) => corner(k, v)),
          0.009,
          m.black,
        )
      rail(
        body,
        steps(8).map((u) => corner(u, 0)),
        0.008,
        m.black,
      )
    }
    for (const z of o.bars) {
      const q = (k: number, v: number) => {
        const a = windowAt(sign, v).z,
          b = windowAt(sign, v, true).z
        const thickness = z > 0.6 ? 0.013 : 0.054
        return panel((z + v * (z > 0.6 ? -0.078 : 0.055) + k * thickness - a) / (b - a), v, 0.017)
      }
      // Clip the quarter-light divider at the sloping edge of the sail.
      let limit = 0.91
      if (z > 0.6)
        while (limit > 0.24 && windowAt(sign, limit, true).z - o.rearCut(limit) < z - 0.078 * limit)
          limit -= 0.005
      patch(body, m.black, [-1, 0, 1], steps(13, 0.049, limit), q)
      rail(
        body,
        steps(13, 0.054, limit).map((v) => q(0, v)),
        0.004,
        m.trim,
      )
    }
    const base = panel(0.057, 0),
      centre = base.clone().add(vec(sign * (o.bars.length ? 0.14 : 0.185), 0.101, 0.052))
    rail(body, [base, base.clone().add(vec(sign * 0.075, 0.074, 0.037)), centre], 0.024, m.black)
    const pod = (angle: number, v: number) => {
      const power = (n: number) => Math.sign(n) * Math.abs(n) ** 0.72
      const r = 0.2 + 0.8 * Math.sqrt(1 - (1 - v) ** 2)
      const x = r * power(Math.cos(angle))
      return centre
        .clone()
        .add(vec(sign * 0.111 * x, 0.059 * r * power(Math.sin(angle)), 0.138 * (v - 0.61) + 0.024 * x))
    }
    patch(body, m.paint, steps(22, 0, Math.PI * 2), 8, pod)
    patch(body, m.glass, steps(22, 0, Math.PI * 2), [0, 0.93, 1], (u, v) =>
      centre
        .clone()
        .lerp(pod(u, 1), v)
        .add(vec(0, 0, 0.053 * (1 - v))),
    )
    rail(
      body,
      steps(22, 0, Math.PI * 2).map((u) => pod(u, 1)),
      0.007,
      m.black,
    )
  }
}

export function doors(
  body: T.Group,
  m: Palette,
  h: Hull,
  stations: number[],
  bottomEnd: number,
  chrome = false,
) {
  for (const sign of [-1, 1]) {
    for (const z of stations) {
      const bottom = Math.min(z, bottomEnd)
      const seam = steps(24, 0.122, 1).map((t) => {
        const a = mix(bottom, z, smooth(chrome ? 0.599 : 0.437, chrome ? 0.977 : 0.87, t))
        return h.side(sign, a + (z === stations[0] ? 0.046 : -0.041) * smooth(0.3, 0.12, t), t, 0.002)
      })
      for (const x of [0.987, 0.967, 0.939, 0.91, 0.88]) seam.push(h.top(sign * x, z, 0.002))
      rail(body, seam, 0.004, m.gap)
      if (z === stations[0]) continue
      const s = z - 0.152
      const pivot = h.side(sign, s, 0.826, 0.009)
      const gap = block(body, m.black, pivot, 0.021, 0.035, 0.174, 0.015)
      const grip = block(
        body,
        chrome ? m.chrome : m.paint,
        pivot.clone().add(vec(0.01 * sign, 0.008, 0)),
        0.024,
        0.025,
        0.158,
        0.012,
      )
      grip.rotation.y = gap.rotation.y =
        (h.side(sign, s + 0.066, 0.825).x - h.side(sign, s - 0.066, 0.825).x) / 0.132
    }
  }
}
