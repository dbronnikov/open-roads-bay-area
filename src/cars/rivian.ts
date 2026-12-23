import type * as T from 'three'
import type { Face } from './face'
import type { Trim } from './rear'
import { solid, type Palette } from './finish'
import { type Design, mix, sat, smooth } from './shape'
import { block, patch, rail, steps, vec } from './surface'
import { axleFit } from './axles'
import { rivianLights } from './rivianLights'

// Gen 2 R1S. Coordinates in metres, front at -Z. Longitudinal stations
// run along the centreline, turning into both end caps at the corners.
const signs = [-1, 1]
const sill = 0.294
const shoulder = 0.919
const radius = 0.472
const turn = 2.155
const wave = (u: number) => Math.sin(Math.PI * u)
const crown = (z: number) => 1.257 + 0.033 * smooth(-1.29, 1.89, z) - 0.068 * smooth(-1.51, -2.55, z)
const lower = (z: number) => sill + 0.04 * smooth(1.46, 2.41, z)
const upper = (z: number) => crown(z) - 0.047
const trimY = (z: number) => 0.564 + 0.041 * smooth(-1.3, 1.2, z)
  + 0.115 * smooth(1.97, 2.55, z) + 0.088 * smooth(-2.11, -2.55, z)

export function rivianBody(body: T.Group, d: Design, m: Palette, front: Face, back: Face) {
  const { L } = d
  const { paint, gap, black, trim, chrome } = m
  const axles = [axleFit(d.spec, true).z, axleFit(d.spec, false).z]
  const cap = (z: number) => z < 0 ? front : back
  // Smooth the narrow, high-contrast simulated horizon across the broad doors.
  paint.fragmentShader = paint.fragmentShader.replace('horizon-.009,horizon+.023', 'horizon-.063,horizon+.097')
  paint.customProgramCacheKey = () => 'r1s-quad'
  function width(z: number, y: number) {
    const axle = Math.min(Math.abs(axles[0] - z), Math.abs(axles[1] - z))
    const tuck = smooth(1.008, upper(z), y)
    return 0.966 + 0.011 * (1 - smooth(0.38, 0.86, axle))
      - 0.052 * smooth(0.62, 0.29, y)
      - 0.011 * smooth(0.788, 0.643, y)
      + 0.01 * smooth(0.51, 0.61, y) - 0.01 * smooth(0.61, 0.705, y)
      - 0.013 * tuck - 0.008 * smooth(upper(z) - 0.034, upper(z), y)
  }
  function round(p: T.Vector3, q: T.Vector3, t: number) {
    const dir = Math.sign(p.z)
    // Ease onto the x/z tangent at the outermost station of makeFace.
    const z = dir * (turn + (Math.abs(q.z) - turn) * (1.38 * t - 0.38 * t * t))
    return p.lerp(q, t * t).setZ(z)
  }
  function side(sign: number, z: number, t: number, offset = 0) {
    const y = mix(lower(z), upper(z), t)
    const p = vec(sign * width(z, y), y, z)
    const k = sat((Math.abs(z) - turn) / (L - turn))
    if (k) round(p, cap(z).edge(sign * 0.97, t), k)
    p.x += sign * offset * (1 - k ** 3)
    p.z += Math.sign(z) * k ** 3 * offset
    return p
  }
  // Invert only the linear Y coordinate. Side returns of the lights must
  // keep the same physical height all the way around the corner.
  function at(sign: number, z: number, y: number, offset = 0) {
    const k = sat((Math.abs(z) - turn) / (L - turn)) ** 2
    const lo = mix(lower(z), cap(z).bottom, k)
    const hi = mix(upper(z), cap(z).rim(0.97), k)
    return side(sign, z, (y - lo) / (hi - lo), offset)
  }
  function top(u: number, z: number, lift = 0) {
    const a = Math.abs(u)
    const frunk = 1 - smooth(-1.54, -1.084, z)
    const k = sat((Math.abs(z) - turn) / (L - turn))
    const x = u * width(z, upper(z))
    const y = crown(z) + 0.014 * (1 - a * a)
      + frunk * (0.018 * smooth(0.48, 0.626, a) - 0.018 * smooth(0.752, 1, a))
      - 0.047 * smooth(0.887, 1, a)
    const p = vec(x, y, z)
    if (k) round(p, cap(z).edge(0.97 * u, 1), k)
    p.y += lift
    return p
  }
  const us = front.xs.map(x => x / 0.97)
  const across = us.slice(1).reverse().map(x => -x).concat(us)
  patch(body, paint, across, steps(84, -L, L), top)
  block(body, black, vec(0, 0.371, 0), 1.19, 0.15, 4.48, 0.027)
  const arc = steps(28, 0, Math.PI)
  const leg = 0.408
  function arch(a: number, extra: number) {
    const pow = (v: number) => Math.sign(v) * Math.abs(v) ** 0.645
    return [-pow(Math.cos(a)) * (radius + extra), leg + pow(Math.sin(a)) * (0.53 + extra)]
  }
  const amber = solid('#ff9c35')
  for (const sign of signs) {
    const sections = [[-L, axles[0] - radius], [axles[0] + radius, axles[1] - radius], [axles[1] + radius, L]]
    // Evaluate the underlying continuous flank normal before cutting the
    // wheel wells. This keeps the reflections independent of arch sampling.
    function panel(ss: number[], ys: number[], point: (a: number, t: number) => T.Vector3) {
      const geo = patch(body, paint, ss, ys, point).geometry
      const n = geo.getAttribute('normal')
      for (let i = 0; i < n.count; i++) {
        const p = point(ss[i % ss.length], ys[Math.floor(i / ss.length)])
        if (Math.abs(p.z) > turn - 0.009) continue
        const dx = width(p.z + 0.001, p.y) - width(p.z - 0.001, p.y)
        const dy = width(p.z, p.y + 0.001) - width(p.z, p.y - 0.001)
        const v = vec(0.002, -sign * dy, -sign * dx).normalize()
        if (n.getX(i) < 0) v.negate()
        n.setXYZ(i, v.x, v.y, v.z)
      }
    }
    for (const [a, b] of sections) {
      const ss = steps(Math.ceil((b - a) / 0.035), a, b)
      panel(ss, front.ys, (s, t) => side(sign, s, t))
      patch(body, black, ss, 1, (s, t) => side(sign, s, 0).lerp(vec(sign * 0.58, 0.31, s * 0.94), t))
      patch(body, trim, ss, [0, 0.12, 0.52, 0.834, 0.945, 1], (z, t) =>
        at(sign, z, mix(side(sign, z, 0).y, trimY(z), t), 0.011 + 0.022 * wave(t)))
      rail(body, ss.map(z => at(sign, z, trimY(z), 0.012)), 0.005, gap)
      patch(body, black, ss, [0, 0.28, 1], (z, t) =>
        at(sign, z, trimY(z) - 0.026 - 0.065 * t, 0.024 + 0.012 * t))
    }
    for (const axle of axles) {
      const contour = (a: number, e: number, off: number) => {
        const [z, y] = arch(a, e)
        return at(sign, axle + z, y, off)
      }
      panel(arc, [0, 0.11, 0.22, 0.39, 0.52, 0.62, 0.73, 0.81, 0.88, 0.93, 0.967, 1], (a, t) => {
        const [z, y] = arch(a, 0)
        return at(sign, axle + z, mix(y, upper(axle + z), t))
      })
      patch(body, gap, arc, 1, (a, t) =>
        vec(sign * 0.577, 0.39, axle).lerp(contour(a, 0, 0).setX(sign * 0.577), t))
      patch(body, black, arc, [0, 0.89, 1], (a, t) =>
        contour(a, 0, 0).setX(sign * mix(0.576, 0.995, t)))
      patch(body, trim, arc, [0, 0.06, 0.21, 0.75, 0.945, 1], (a, t) =>
        contour(a, 0.067 * t, 0).setX(sign * (0.995 + 0.012 * wave(t) - 0.011 * t ** 5)))
      patch(body, black, arc, [0, 0.14, 0.95, 1], (a, t) =>
        contour(a, 0.066 + 0.019 * t, 0).setX(sign * mix(0.985, Math.abs(contour(a, 0.085, 0).x), t)))
      for (const dir of signs) {
        const z = axle + dir * radius
        patch(body, trim, [0, 0.11, 0.77, 1], 2, (u, t) =>
          vec(sign * (0.994 + 0.012 * wave(u) - 0.011 * u ** 5 - 0.037 * (1 - t)), mix(lower(z), leg, t), z + dir * u * 0.067))
        patch(body, black, 1, 1, (u, t) =>
          vec(sign * mix(0.59, 0.994 - 0.037 * (1 - t), u), mix(lower(z), leg, t), z))
      }
      if (axle < 0) rail(body, steps(6, 0.15, 0.45).map(a => contour(a, 0.036, 0).setX(sign * 1.001)), 0.006, amber)
    }
    function cut(pairs: number[][], off = 0.0035) {
      rail(body, pairs.flatMap(([z, y], i) => !i ? [at(sign, z, y, off)] :
        steps(6).slice(1).map(t => at(sign, mix(pairs[i - 1][0], z, t), mix(pairs[i - 1][1], y, t), off))), 0.003, gap)
    }
    cut([[-1.064, 0.566], [-1.087, 0.756], [-1.084, 1.07], [-1.061, 1.207]])
    cut([[0.118, 0.582], [0.105, 0.88], [0.116, 1.112], [0.13, 1.22]])
    cut([[1.16, 1.006], [1.156, 1.098], [1.13, 1.236]])
    if (sign < 0) {
      cut([[-2.383, 1.02], [-2.394, 0.812], [-2.372, 0.78], [-2.323, 0.769],
        [-2.142, 0.769], [-2.069, 0.935], [-2.173, 1.029], [-2.383, 1.02]], 0.006)
    }
    cut([[2.55, 0.838], [2.406, 0.828], [2.249, 0.849], [2.154, 0.934], [2.214, 1.148]], 0.008)
    // Raised dark door wordmark. Read left to right from either side.
    const letters = [
      [[0, 0], [0, 1], [0.64, 1], [0.91, 0.81], [0.91, 0.64], [0.72, 0.5], [0.12, 0.5], [0.5, 0.5], [1, 0]],
      [[0.5, 0], [0.5, 1]], [[0, 1], [0.5, 0], [1, 1]], [[0.5, 0], [0.5, 1]],
      [[0, 0], [0.5, 1], [1, 0]], [[0, 0], [0, 1], [1, 0], [1, 1]],
    ]
    letters.forEach((path, i) => {
      const points = path.map(([x, y]) => at(sign, -0.612 - sign * ((i - 2.5) * 0.052 + (x - 0.5) * 0.03), 0.715 + 0.034 * y, 0.004))
      rail(body, points, 0.0038, gap)
      rail(body, points.map(p => p.add(vec(0.003 * sign, 0.001, 0))), 0.002, chrome)
    })
    for (const z of [-0.095, 0.905]) {
      const p = at(sign, z, z > 0 ? 1.124 : 1.105)
      block(body, gap, p, 0.019, 0.047, 0.218, 0.014)
      block(body, paint, p.add(vec(0.006 * sign, 0.002, 0)), 0.015, 0.036, 0.202, 0.016)
    }
    // Inset tread and lower sill shadow.
    patch(body, black, steps(24, -1, 1), 2, (u, v) => {
      const z = -0.132 + (0.914 - 0.061 * v) * u
      return at(sign, z, 0.318 + 0.066 * v, 0.033)
    })
    rail(body, steps(36, -L, d.cowl + 0.125).map(z =>
      top(sign * mix(0.56, 0.809, Math.sqrt(sat((z + L) / (d.cowl + L)))), z, 0.003)), 0.003, gap)
    rail(body, steps(9, 2.282, L).map(z => top(sign * 0.771 / 0.97, z, 0.004)), 0.003, gap)
  }
  rivianLights(body, m, front, back, at)
  return { top, side }
}

export function rivianCabin(body: T.Group, d: Design, m: Palette, { top }: ReturnType<typeof rivianBody>) {
  const { H, cowl, header, roofEnd, rear, roofWidth, W } = d
  const { black, glass, gap, trim, chrome, paint, tail } = m
  const wide = steps(26, -1, 1)
  const zRows = [0, 0.019, 0.044, 0.09, 0.26, 0.49, 0.7, 0.82, 0.92, 0.96, 0.985, 1]
  function roof(u: number, t: number, off = 0) {
    const y = H - 0.01 - 0.023 * (2 * t - 1) ** 2 - 0.036 * u * u - 0.023 * u ** 12 - 0.026 * t ** 22
    return vec(W * roofWidth * u, y + off, mix(header + 0.089 * u * u, roofEnd - 0.042 * u * u, t))
  }
  function pane(u: number, v: number, aft: boolean) {
    const z = aft ? rear - 0.138 * u * u : cowl + 0.126 * u * u
    const p = top(u * shoulder, z).lerp(roof(u, aft ? 1 : 0), v)
    p.z += (aft ? 0.026 : -0.028) * wave(v)
    return p
  }
  patch(body, black, wide, zRows, roof)
  // Two distinct glazed openings. Sample the same curvature as the roof
  // frame including intermediate stations, avoiding a chord through it.
  for (const [a, b] of [[0.104, 0.633], [0.736, 0.93]]) {
    patch(body, glass, steps(22, -1, 1), [a, a + 0.011, ...zRows.filter(t => t > a + 0.011 && t < b - 0.011), b - 0.011, b],
      (u, t) => roof(u * (0.847 - 0.032 * (1 - smooth(0, 0.013, Math.min(t - a, b - t)))), t, 0.005))
  }
  // Tapered antenna and the two-piece brake light in the spoiler lip.
  patch(body, trim, steps(12, 0, Math.PI * 2), [0, 0.21, 0.76, 0.96, 1], (a, v) =>
    vec(0.036 * Math.cos(a) * (1 - 0.83 * v), H - 0.038 + 0.086 * v, 1.962 + 0.046 * v + 0.07 * (1 - v) * Math.sin(a)))
  patch(body, black, wide, [0, 0.18, 0.72, 0.92, 1], (u, t) => {
    const p = roof(u, 1)
    return p.add(vec(0, 0.013 * wave(t) - 0.031 * t ** 8, 0.132 * (1 - 0.22 * u ** 6) * t))
  })
  patch(body, trim, wide, 1, (u, t) => roof(u, 1).add(vec(0, -0.034, 0.132 * (1 - 0.22 * u ** 6) * t)))
  for (const sign of signs) {
    const lip = (u: number) => roof(sign * u, 1).add(vec(0, -0.02, 0.136))
    rail(body, steps(10, 0.118, 0.474).map(lip), 0.013, gap)
    rail(body, steps(10, 0.123, 0.469).map(u => lip(u).add(vec(0, 0, 0.009))), 0.0065, tail)
    patch(body, trim, 1, 1, (u, v) => roof(sign, 1).add(vec(0, -0.034 * v, u * 0.103)))
    for (const t of [0.132, 0.575, 0.824]) {
      block(body, trim, roof(sign * 0.928, t, 0.005), 0.062, 0.02, 0.137, 0.009)
      block(body, black, roof(sign * 0.928, t, 0.016), 0.033, 0.004, 0.074, 0)
    }
  }
  for (const aft of [true, false]) {
    const point = (u: number, v: number) => pane(u, v, aft)
    patch(body, glass, wide, 10, point)
    for (const v of [0, 1]) rail(body, wide.map(u => point(u, v)), v ? 0.019 : 0.012, black)
    for (const sign of signs) {
      patch(body, black, 3, 10, (u, v) => {
        const x = 0.902 + 0.022 * wave(v) - 0.078 * v ** 6
        return point(mix(x, 1, u) * sign, v).add(vec(0, 0, aft ? 0.006 : -0.006))
      })
    }
  }
  for (const v of steps(7, 0.151, 0.825)) {
    patch(body, black, steps(22, -0.908, 0.908), 1, (u, t) => pane(u, v + 0.004 * t, true).add(vec(0, 0, 0.005)))
  }
  for (const sign of signs) {
    const windowAt = (z: number, v: number, off = 0) => {
      const a = pane(sign, v, false)
      const b = pane(sign, v, true)
      const t = (z - a.z) / (b.z - a.z)
      const bottom = top(sign * shoulder, mix(cowl + 0.126, rear - 0.138, t))
      const p = bottom.lerp(roof(sign, t), v)
      p.x += sign * (off + 0.018 * wave(v) * wave(t))
      return p.setZ(z)
    }
    const boundary = (u: number, v: number) =>
      windowAt(mix(pane(sign, v, false).z, pane(sign, v, true).z, u), v)
    patch(body, glass, 34, 12, boundary)
    const band = (a: (v: number) => number, b: (v: number) => number) => {
      patch(body, black, 4, steps(14), (u, v) => windowAt(mix(a(v), b(v), u), v, 0.007))
    }
    band(v => pane(sign, v, false).z, v => pane(sign, v, false).z + 0.103 + 0.056 * v ** 7)
    band(v => 0.031 + 0.085 * v, v => 0.234 + 0.016 * v)
    band(v => 0.86 + 0.008 * v, v => 0.888 + 0.008 * v)
    band(v => 1.043 - 0.075 * (1 - v) ** 10, v => 1.373 - 0.085 * v + 0.104 * (1 - v) ** 9)
    band(v => pane(sign, v, true).z - 0.155 - 0.084 * v ** 6, v => pane(sign, v, true).z)
    for (const v of [0, 1]) {
      rail(body, steps(34).map(u => boundary(u, v).add(vec(sign * 0.004, 0, 0))), v ? 0.024 : 0.011, black)
      if (v) rail(body, steps(34).map(u => boundary(u, v).add(vec(sign * 0.026, 0.002, 0))), 0.005, trim)
    }
    for (const [z, lean] of [[0.13, 0.053], [1.13, -0.055], [2.195, -0.155]]) {
      rail(body, steps(10).map(v => windowAt(z + lean * v, v, 0.011)), 0.003, gap)
    }
    // Compass on the C-pillar.
    for (let k = 0; k < 4; k++) {
      const a = Math.PI * k / 2
      const point = (z: number, y: number) => windowAt(1.195 + z * Math.cos(a) - y * Math.sin(a),
        0.345 + (y * Math.cos(a) + z * Math.sin(a)) * 1.91, 0.016)
      rail(body, [point(-0.022, 0.008), point(0, 0.031), point(0.022, 0.008)], 0.004, chrome)
    }
    const mirror = vec(sign * 1.018, 1.343, -0.775)
    rail(body, [vec(sign * 0.872, 1.239, -0.919), vec(sign * 0.952, 1.279, -0.841), mirror], 0.031, black)
    const angles = steps(24, 0, Math.PI * 2)
    const cowling = (a: number, v: number) => {
      const rounded = (x: number) => Math.sign(x) * Math.abs(x) ** 0.69
      const size = Math.sqrt(1 - (1 - v) ** 2)
      const x = size * rounded(Math.cos(a))
      return mirror.clone().add(vec(sign * x * 0.1, 0.077 * size * rounded(Math.sin(a)), 0.154 * (v - 0.56) + 0.016 * x))
    }
    patch(body, paint, angles.slice(0, 13), 7, cowling)
    patch(body, black, angles.slice(12), 7, cowling)
    patch(body, chrome, angles, 1, (a, v) =>
      mirror.clone().add(vec(0, 0, 0.07)).lerp(cowling(a, 1), v))
    rail(body, angles.map(a => cowling(a, 1)), 0.005, black)
    rail(body, steps(9, 0.16, 0.82).map(v => cowling(-0.054, v)), 0.005, chrome)
    block(body, gap, mirror.clone().add(vec(0, -0.073, 0)), 0.042, 0.018, 0.047)
  }
}

export function rivianRear(f: Face, t: Trim): [number, number] {
  const { badge, panelGap, panel, line, pair, well, graphite, black, deep, red, smoked, white, h } = t
  // Rear lettering above the split tailgate, with the US plate on its lower half.
  badge('R  I  V  I  A  N', 0, 0.238, 0.73, 0.079, false)
  panelGap([[0.771, 0.294]])
  well(0.433, 0.217, false)
  badge('R1S', -0.628, 0.462, 0.125, 0.057, false)
  badge('Q U A D', 0.638, 0.46, 0.129, 0.038, false)
  line([[0.583, 0.483], [0.691, 0.483]], 0.0034, solid('#50c6fb'), 0.017)
  panelGap([[0.698, 0.583], [0.771, 0.583]])
  panel([[-0.042, 0.292], [0.042, 0.292], [0.027, 0.319], [-0.027, 0.319]], black, 0.015)
  t.disk(0, 0.305, 0.009, smoked, 0.019)
  const span = f.xs.slice(1).reverse().map(x => -x).concat(f.xs)
  const bumper = (x: number) => 0.586 + 0.004 * smooth(0, 0.78, Math.abs(x))
  patch(f.body, graphite, span, steps(12), (x, v) => f.at(x, f.top - mix(bumper(x), h, v), 0.012))
  patch(f.body, black, span, 2, (x, v) => f.at(x, f.top - bumper(x) - 0.024 * v, 0.015))
  patch(f.body, smoked, span, 4, (x, v) => {
    const a = Math.abs(x)
    return f.at(x * mix(0.733, 0.81, v), f.top - 0.701 - 0.034 * smooth(0.36, 0.28, a) - 0.115 * v, 0.019)
  })
  patch(f.body, black, span, 4, (x, v) => f.at(x * mix(0.637, 0.657, v), f.top - mix(0.773, h, v), 0.023))
  panel([[-0.24, 0.771], [0.24, 0.771], [0.207, 0.88], [0.187, 0.894], [-0.187, 0.894], [-0.207, 0.88]], graphite, 0.027)
  pair(() => {
    line([[0.771, 0.029], [0.771, 0.584]], 0.004, black, 0.008)
    line([[0.771, 0.065], [0.771, 0.181]], 0.004, black, 0.021)
    line([[0.768, 0.302], [0.804, 0.404], [0.86, 0.452], [0.973, 0.472]], 0.003, black, 0.008)
    line([[0.364, 0.811], [0.566, 0.811]], 0.021, deep, 0.03)
    line([[0.375, 0.811], [0.556, 0.811]], 0.012, red, 0.044)
    line([[0.398, 0.812], [0.526, 0.812]], 0.005, white, 0.056)
    for (const x of [0.291, 0.775]) t.disk(x, 0.652, 0.013, black, 0.019)
  })
  return [0.767, 0.123]
}
