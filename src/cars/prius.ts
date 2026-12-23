// ZVW30 facelift liftback. Factory references and fit notes are in the lane handoff.
// All ordinates in metres, from the centre of the bumper-to-bumper length.
import type * as T from 'three'
import { type Design, mix, sat, smooth } from './shape'
import { type Palette, solid } from './finish'
import type { Face } from './face'
import type { Trim } from './rear'
import { patch, vec, steps, block, rail } from './surface'
import { axleFit } from './axles'

const sides = [-1, 1]
const circle = steps(24, 0, Math.PI * 2)
const bell = (x: number) => Math.exp(-x * x)
const sorted = (xs: number[]) => xs.sort((a, b) => a - b).filter((v, i, a) => !i || v - a[i - 1] > 0.0001)

// Hermite interpolation of the hood centre, shoulder, door top and half breadth.
// The first and last stations are the rolled edges shared with the fascia.
function loft(rows: number[][]) {
  return (z: number, k: number) => {
    let i = 0
    while (i < rows.length - 2 && z > rows[i + 1][0]) i++
    const a = rows[i],
      b = rows[i + 1],
      p = rows[Math.max(i - 1, 0)],
      q = rows[Math.min(i + 2, rows.length - 1)]
    const span = b[0] - a[0],
      u = sat((z - a[0]) / span)
    const m = (b[k] - p[k]) / (b[0] - p[0]),
      n = (q[k] - a[k]) / (q[0] - a[0])
    return mix(a[k], b[k], u * u * (3 - 2 * u)) + span * u * (1 - u) * ((1 - u) * m - u * n)
  }
}
const lower = loft([
  [-2.24, 0.755, 0.815, 0.816, 0.847],
  [-1.88, 0.84, 0.865, 0.837, 0.848],
  [-1.54, 0.937, 0.922, 0.853, 0.852],
  [-1.315, 0.988, 0.933, 0.869, 0.853],
  [-0.96, 1.002, 0.957, 0.894, 0.848],
  [-0.48, 1.01, 0.982, 0.922, 0.847],
  [0, 1.035, 1.012, 0.951, 0.846],
  [0.67, 1.072, 1.054, 0.993, 0.848],
  [1.2, 1.113, 1.088, 1.036, 0.854],
  [1.54, 1.132, 1.109, 1.063, 0.853],
  [1.89, 1.147, 1.124, 1.08, 0.847],
  [2.24, 1.16, 1.136, 1.081, 0.835],
])
const sill = 0.161
const frontEdge = -1.718,
  backEdge = 1.784
export function priusBody(body: T.Group, d: Design, m: Palette, front: Face, back: Face) {
  const { paint, black, gap, chrome, trim, glass, tail } = m
  const { L, R } = d
  const axes = [axleFit(d.spec, true).z, axleFit(d.spec, false).z]
  const opening = R + 0.062
  function section(z: number) {
    const nose = z < 0
    const t = nose ? sat((z - frontEdge) / (-L - frontEdge)) : sat((z - backEdge) / (L - backEdge))
    return { t, face: nose ? front : back, a: axes[+!nose] }
  }
  function top(u: number, z: number, lift = 0) {
    const v = Math.abs(u),
      { t, face } = section(z)
    const outer = face.edge(0.97 * u, 1)
    const width = lower(z, 4)
    const y = mix(lower(z, 1), lower(z, 2), smooth(0.23, 0.817, v))
    const shoulder = mix(y, lower(z, 3), Math.max(0, (v - 0.817) / 0.183) ** 2.4)
    const bead = 0.009 * bell((v - 0.615) / 0.083) * smooth(-1.18, -1.54, z)
    return vec(
      mix(u * width, outer.x, t * t),
      mix(shoulder + bead, outer.y, t * t) + lift,
      z + (outer.z - Math.sign(z) * L) * t,
    )
  }
  function side(sign: number, z: number, v: number, offset = 0) {
    const { a, t, face } = section(z)
    const edge = face.edge(0.97, v)
    const y = mix(mix(sill, face.bottom, t), top(1, z).y, v)
    const r = Math.hypot(z - a, Math.max(0, y - R)) - opening
    const fold = 0.008 * bell((v - 0.885) / 0.05) - 0.006 * bell((v - 0.794) / 0.073)
    const bodyLine = 0.014 * Math.sin(v * Math.PI) - 0.039 * smooth(0.235, 0, v)
    const arch = 0.009 * bell((r - 0.011) / 0.082) * smooth(0.008, 0.187, v)
    const taper = 0.009 * bell((z - 0.18) / 0.91) * bell((v - 0.36) / 0.21)
    const x = lower(z, 4) + (fold + bodyLine + arch - taper) * smooth(1, 0.938, v)
    return vec(sign * (mix(x, edge.x, t * t) + offset), y, z + (edge.z - Math.sign(z) * L) * t)
  }
  function aperture(z: number) {
    const { a } = section(z),
      dist = Math.abs(z - a)
    if (dist > opening + 0.013) return 0
    return (
      ((R + Math.sqrt(Math.max(0, opening ** 2 - dist ** 2)) - sill) *
        smooth(opening + 0.013, opening, dist)) /
      (top(1, z).y - sill)
    )
  }
  const zz = steps(46, -L, L)
  for (const a of axes) {
    for (const angle of steps(28, 0, Math.PI)) zz.push(a + opening * Math.cos(angle))
    for (const sign of sides) for (const dx of [0.013, 0.042, 0.091]) zz.push(a + sign * (opening + dx))
  }
  const stations = sorted(zz)
  const hood = sorted([
    ...steps(23, -L, frontEdge),
    ...steps(19, frontEdge, backEdge),
    ...steps(13, backEdge, L),
  ])
  const uu = front.xs.map((x) => x / 0.97)
  patch(
    body,
    paint,
    [
      ...uu
        .slice(1)
        .reverse()
        .map((u) => -u),
      ...uu,
    ],
    hood,
    top,
  )
  block(body, black, vec(0, 0.224, 0), 0.873, 0.151, 3.998, 0.029)
  const amber = solid('#fe8322'),
    solidRed = solid('#9c1628')
  for (const s of sides) {
    // Evaluate the uncut panel normal exactly where each stretched arch vertex
    // landed. Otherwise the nearly vertical faces at the foot distort the sky.
    const mesh = patch(body, paint, stations, front.ys, (z, t) => side(s, z, mix(aperture(z), 1, t)))
    const normal = mesh.geometry.attributes.normal
    let idx = 0
    for (const v of front.ys)
      for (const z of stations) {
        const y = mix(aperture(z), 1, v)
        const tangent = side(s, z + 0.001, y).sub(side(s, z - 0.001, y))
        const n = side(s, z, y + 0.001)
          .sub(side(s, z, y - 0.001))
          .cross(tangent)
          .normalize()
        normal.setXYZ(idx++, n.x, n.y, n.z)
      }
    patch(body, black, stations, [0, 0.18, 0.77, 1], (z, v) => {
      const p = side(s, z, aperture(z))
      p.x = mix(p.x, s * 0.417, sat(v / 0.77))
      // Raise the inner face of the well behind the rolled edge for
      // simultaneous steering, compression and body roll.
      if (z < 0) p.y += 0.026 * smooth(R, 0.59, p.y) * sat(v / 0.18)
      p.y = mix(p.y, sill, sat((v - 0.77) / 0.23))
      return p
    })
    for (const a of axes) {
      patch(body, paint, steps(28, 0, Math.PI), [0, 0.2, 0.65, 1], (theta, v) => {
        const r = opening + 0.023 * v
        const z = a + r * Math.cos(theta),
          y = R + r * Math.sin(theta)
        return side(s, z, (y - sill) / (top(1, z).y - sill), 0.002 + 0.003 * Math.sin(Math.PI * v))
      })
    }
    const rocker = steps(26, axes[0] + opening + 0.014, axes[1] - opening - 0.014)
    patch(body, paint, rocker, [0, 0.09, 0.71, 0.96, 1], (z, t) =>
      side(s, z, t * 0.169, 0.002 + 0.02 * Math.sin(t * Math.PI)),
    )
    rail(
      body,
      rocker.map((z) => side(s, z, 0.018, 0.012)),
      0.007,
      black,
    )
    // The shut line changes direction well above the rear wheel, meeting
    // the little fixed quarter light. Make the pulls follow the swage.
    for (const [i, z] of [-0.935, 0.214, 1.27].entries()) {
      const base = Math.min(z, 0.951)
      const cut = steps(28, 0.159, 1).map((v) => {
        let a = mix(base, z, smooth(0.19, 0.863, v))
        a += (i === 0 ? 0.065 : -0.062) * smooth(0.32, 0.156, v)
        if (i === 2) a += 0.047 * bell((v - 0.79) / 0.139)
        return side(s, a, v, 0.003)
      })
      for (const u of [0.982, 0.96, 0.93, 0.9]) cut.push(top(s * u, z, 0.002))
      rail(body, cut, 0.0031, gap)
      if (i === 0) continue
      const anchor = z - 0.182
      const pt = side(s, anchor, 0.826, 0.004)
      const arc = (a: number, t: number) =>
        pt
          .clone()
          .add(
            vec(
              s * (0.004 + 0.005 * t),
              0.032 * t * Math.sin(a) + 0.006 * t * Math.cos(a),
              0.084 * t * Math.cos(a),
            ),
          )
      patch(body, trim, circle, [0, 0.68, 1], arc)
      const handle = block(body, paint, pt.clone().add(vec(s * 0.012, 0.007, 0)), 0.028, 0.026, 0.178, 0.012)
      handle.rotation.x = -0.061
      rail(
        body,
        steps(6, -0.078, 0.078).map((v) => pt.clone().add(vec(0.026 * s, 0.011 + 0.061 * v, v))),
        0.0022,
        chrome,
      )
      rail(
        body,
        [pt.clone().add(vec(0.025 * s, -0.002, 0.054)), pt.clone().add(vec(0.025 * s, 0.018, 0.054))],
        0.0022,
        gap,
      )
    }
    rail(
      body,
      steps(21, -L, d.cowl + 0.129).map((z) =>
        top(s * mix(0.478, 0.813, Math.sqrt(sat((z + L) / (L + d.cowl)))), z, 0.002),
      ),
      0.003,
      gap,
    )
    if (s === 1)
      rail(
        body,
        steps(18, -0.466, 0.466).map((x) => front.at(x, front.rim(x) - 0.001, 0.005)),
        0.003,
        gap,
      )
    // The amber return runs onto the fender from the projector housing.
    const wrap = (u: number, v: number) => {
      const y = mix(0.648, 0.795, u) + v * 0.139 * (1 - u)
      const z = mix(-L, -1.656, u)
      return side(
        s,
        z,
        (y - mix(sill, front.bottom, section(z).t)) / (top(1, z).y - mix(sill, front.bottom, section(z).t)),
        0.005,
      )
    }
    patch(body, chrome, 10, 4, wrap)
    patch(body, amber, steps(9, 0, 0.706), [0.166, 0.773], (u, v) => wrap(u, v).add(vec(s * 0.003, 0, 0)))
    for (const v of [0, 1])
      rail(
        body,
        steps(11).map((u) => wrap(u, v)),
        0.0027,
        gap,
      )
    for (const v of [0.313, 0.482, 0.657])
      rail(
        body,
        steps(6, 0, 0.574).map((u) => wrap(u, v).add(vec(0.005 * s, 0, 0))),
        0.0016,
        chrome,
      )
    patch(body, chrome, 1, 6, (u, v) => front.at(0.965 * s, 0.648 + v * 0.139, 0.004).lerp(wrap(0, v), u))
    patch(body, amber, 1, [0.17, 0.739], (u, v) =>
      front.at(0.96 * s, 0.648 + v * 0.139, 0.006).lerp(wrap(0.05, v).add(vec(s * 0.004, 0, 0)), u),
    )
    rail(
      body,
      steps(9, -L, -1.65).map((z) => side(s, z, 0.739 - 0.11 * (z + L), 0.004)),
      0.0028,
      gap,
    )
    rail(
      body,
      steps(12, 1.725, L).map((z) =>
        side(s, z, 0.563 - 0.006 * (z - L) - 0.035 * smooth(1.86, 1.725, z), 0.004),
      ),
      0.0027,
      gap,
    )
    // Vertical clear corner with a red reflector triangular in side elevation.
    const corner = (u: number, v: number) => {
      const z = L - 0.209 * u,
        a = mix(sill, back.bottom, section(z).t)
      const y = mix(0.692, 1.009, u) + v * 0.337 * (1 - u)
      const point = side(s, z, (y - a) / (top(1, z).y - a), 0.004)
      return point.lerp(back.at(s * 0.96, y, 0.013), smooth(0.14, 0, u))
    }
    patch(body, chrome, 11, 6, corner)
    patch(body, solidRed, steps(7, 0.445, 0.915), [0.3, 0.944], (u, v) =>
      corner(u, v).add(vec(s * 0.003, 0, 0)),
    )
    for (const v of [0, 1])
      rail(
        body,
        steps(10).map((u) => corner(u, v)),
        0.003,
        gap,
      )
    if (s < 0)
      rail(
        body,
        circle.map((a) => side(s, 1.578 + 0.089 * Math.cos(a), 0.784 + 0.097 * Math.sin(a), 0.003)),
        0.003,
        gap,
      )
    // Chrome wing plaque ahead of the door.
    const badge = side(s, -1.087, 0.847, 0.005)
    block(body, chrome, badge, 0.011, 0.021, 0.131, 0.005).rotation.x = -0.077
    block(body, glass, badge.clone().add(vec(s * 0.006, 0, 0)), 0.003, 0.011, 0.115, 0).rotation.x = -0.077
    for (let i = -3; i <= 3; i++)
      block(body, chrome, badge.clone().add(vec(s * 0.008, 0.001 * i, 0.015 * i)), 0.002, 0.013, 0.009, 0)
  }
  greenhouse()
  return { top, side }

  function greenhouse() {
    // From the fixed front quarter pane to the spoiler, the roof has a single
    // continuous crown. The height of the belt changes independently of it.
    const crown = loft([
      [-1.25, 0.945, 0.771],
      [-1.05, 1.055, 0.752],
      [-0.752, 1.219, 0.712],
      [-0.422, 1.367, 0.668],
      [-0.104, 1.453, 0.643],
      [0.202, 1.487, 0.633],
      [0.393, 1.49, 0.632],
      [0.728, 1.466, 0.643],
      [0.95, 1.426, 0.66],
      [1.329, 1.341, 0.691],
      [1.69, 1.243, 0.73],
      [1.978, 1.149, 0.775],
    ])
    const start = -1.247,
      end = 1.948
    function cap(u: number, z: number) {
      const v = Math.abs(u)
      const base = top(0.915 * u, z)
      const fl = smooth(-0.37, start, z),
        rr = smooth(0.85, end, z)
      const dy = 0.025 * v * v + 0.015 * v ** 8
      const p = vec(crown(z, 2) * u, crown(z, 1) - dy, z)
      const nose = top(0.915 * u, start - 0.155 * (1 - u * u))
      const hatch = top(0.915 * u, end + 0.174 * (1 - u * u))
      p.x = mix(mix(p.x, nose.x, fl ** 2), hatch.x, rr ** 2)
      p.y += fl * (nose.y - (crown(start, 1) - dy)) + rr * (hatch.y - (crown(end, 1) - dy))
      p.z = z + (nose.z - start) * fl + (hatch.z - end) * rr
      p.y = Math.max(base.y - 0.002, p.y)
      return p
    }
    for (const [from, to, span] of [
      [start, -0.413, 0.946],
      [-0.413, 0.944, 0],
      [0.944, end, 0.858],
    ]) {
      const zs = steps(18, from, to)
      if (!span) patch(body, paint, steps(26, -1, 1), zs, cap)
      else {
        patch(body, glass, steps(26, -span, span), zs, cap)
        for (const s of sides) {
          patch(body, paint, steps(4, s * span, s), zs, cap)
          rail(
            body,
            zs.map((z) => cap(s * span, z)),
            0.007,
            black,
          )
        }
        for (const z of [from, to])
          rail(
            body,
            steps(24, -span, span).map((u) => cap(u, z)),
            0.008,
            black,
          )
      }
    }
    const edgeStations = steps(45, start, end)
    for (const s of sides) {
      const panel = (z: number, t: number, lift = 0) => {
        const a = top(s * 0.915, z)
        const b = cap(s, z)
        a.lerp(b, t)
        a.x += s * (lift + 0.021 * Math.sin(t * Math.PI))
        return a
      }
      patch(body, paint, edgeStations, steps(10), panel)
      rail(
        body,
        edgeStations.map((z) => cap(s, z)),
        0.011,
        paint,
      )
      rail(
        body,
        edgeStations.map((z) => panel(z, 0)),
        0.006,
        paint,
      )
      const pane = (z: number, t: number, lift = 0.009) => {
        const h = Math.max(0.006, cap(s, z).y - top(0.915 * s, z).y)
        const y = mix(0.014, h - 0.04, t)
        return panel(z, sat(y / h), lift)
      }
      const grid = steps(36)
      const windowPoint = (u: number, t: number) => {
        const frontCut = -1.144 + 0.045 * (1 - t) ** 4
        const rearCut = 1.314 + 0.173 * t - 0.073 * t ** 7 - 0.037 * (1 - t) ** 6
        return pane(mix(frontCut, rearCut, u), t)
      }
      patch(body, glass, grid, steps(11), windowPoint)
      for (const i of [0, 1]) {
        rail(
          body,
          grid.map((u) => windowPoint(u, i)),
          0.009,
          black,
        )
        rail(
          body,
          steps(11).map((t) => windowPoint(i, t)),
          0.009,
          black,
        )
      }
      for (const [from, to, w] of [
        [-0.773, -0.681, 0.02],
        [0.217, 0.279, 0.058],
        [1.264, 1.081, 0.021],
      ]) {
        const divider = (u: number, t: number) => pane(mix(from, to, t) + u * w, t, 0.022)
        patch(body, black, [-1, 0, 1], steps(12), divider)
        rail(
          body,
          steps(12).map((t) => divider(0, t)),
          0.0035,
          trim,
        )
      }
      const quarter = (u: number, t: number) => pane(-0.941 + u * 0.119, t * 0.412 * (1 - u), 0.017)
      patch(body, black, 4, 4, quarter)
      const center = vec(s * 0.926, 1.061, -0.765)
      rail(
        body,
        [panel(-0.821, 0.065), center.clone().add(vec(-s * 0.067, -0.066, 0.013)), center],
        0.023,
        black,
        true,
      )
      const pod = (a: number, t: number) => {
        const power = (n: number) => Math.sign(n) * Math.abs(n) ** 0.76
        const scale = Math.sqrt(1 - (1 - t) ** 2)
        const x = power(Math.cos(a)) * scale
        return center
          .clone()
          .add(
            vec(
              s * 0.114 * x,
              0.069 * scale * power(Math.sin(a)) - 0.012 * x,
              0.147 * (t - 0.551) + 0.04 * x,
            ),
          )
      }
      patch(body, paint, steps(14, 0, Math.PI), steps(8), pod)
      patch(body, black, steps(14, Math.PI, 2 * Math.PI), steps(8), pod)
      patch(body, glass, circle, [0, 0.89, 1], (a, t) =>
        center
          .clone()
          .add(vec(0, 0, 0.067))
          .lerp(pod(a, 1), t),
      )
      rail(
        body,
        circle.map((a) => pod(a, 1)),
        0.008,
        black,
      )
      rail(
        body,
        steps(13, -0.36, 0.353).map((u) => cap(u + s * 0.409, -1.203 + 0.054 * u).add(vec(0, 0.008, -0.004))),
        0.008,
        black,
      )
      rail(
        body,
        steps(21, -0.389, 0.894).map((z) => cap(s * 0.894, z).add(vec(0, 0.002, 0))),
        0.004,
        trim,
      )
    }
    for (const z of steps(7, 1.063, 1.808))
      rail(
        body,
        steps(17, -0.805, 0.805).map((u) => cap(u, z).add(vec(0, 0.002, 0))),
        0.0014,
        trim,
      )
    const wiper = (u: number, z: number) => cap(u, z).add(vec(0, 0.014, 0.002))
    rail(body, [wiper(0.094, 1.878), wiper(0.004, 1.745), wiper(-0.315, 1.739)], 0.009, black)
    rail(
      body,
      steps(10, -0.638, -0.043).map((u) => wiper(u, 1.742)),
      0.009,
      black,
    )
    block(body, black, cap(0, 0.839).add(vec(0, 0.012, 0)), 0.053, 0.026, 0.088, 0.012)
    rail(body, [cap(0, 0.84), vec(0, 1.592, 1.041)], 0.0055, black)
    const lip = (u: number, v: number) =>
      vec(0.691 * u, 1.172 - 0.029 * u * u + 0.018 * v, 2.029 - 0.09 * u * u + 0.163 * v)
    patch(body, black, steps(28, -1, 1), [0, 0.16, 0.92, 1], lip)
    patch(body, black, steps(28, -1, 1), [0, 1], (u, v) => lip(u, 1).add(vec(0, -0.035 * v, -0.006 * v)))
    patch(body, black, steps(28, -1, 1), [0, 1], (u, v) => lip(u, v).add(vec(0, -0.035, -0.006)))
    for (const s of sides)
      patch(body, black, [0, 1], [0, 1], (t, v) => lip(s, t).add(vec(0, -0.035 * v, -0.006 * v)))
    rail(
      body,
      steps(14, -0.273, 0.273).map((u) => lip(u, 1).add(vec(0, -0.02, 0.002))),
      0.009,
      tail,
    )
  }
}

export function priusRear(f: Face, t: Trim): [number, number] {
  const { panel, line, lens, tail, black, white, deep, red, glint, graphite, chrome } = t
  panel(
    [
      [-0.752, 0.021],
      [0.752, 0.021],
      [0.679, 0.204],
      [-0.679, 0.204],
    ],
    black,
    0.009,
  )
  panel(
    [
      [-0.709, 0.046],
      [0.709, 0.046],
      [0.661, 0.185],
      [0, 0.178],
      [-0.661, 0.185],
    ],
    graphite,
    0.014,
  )
  t.toyota(0.257, true)
  t.badge('PRIUS', -0.498, 0.265, 0.187, 0.039, false)
  t.badge('HYBRID', 0.565, 0.261, 0.095, 0.03, false)
  panel(
    [
      [0.62, 0.245],
      [0.656, 0.245],
      [0.656, 0.276],
      [0.62, 0.276],
    ],
    solid('#388abd'),
    0.014,
  )
  t.well(0.444, 0.347, false)
  t.pair(() => {
    const arc = [
      [0.742, 0.029],
      [0.825, 0.054],
      [0.924, 0.095],
      [0.967, 0.131],
      [0.955, 0.314],
      [0.93, 0.466],
      [0.72, 0.491],
      [0.697, 0.267],
      [0.692, 0.18],
    ]
    lens(arc, chrome)
    line([...arc, arc[0]], 0.004, black, 0.015)
    const lensCut = [
      [0.728, 0.069],
      [0.864, 0.109],
      [0.897, 0.132],
      [0.911, 0.172],
      [0.9, 0.441],
      [0.889, 0.456],
      [0.726, 0.47],
      [0.716, 0.422],
      [0.838, 0.414],
      [0.838, 0.185],
      [0.716, 0.213],
      [0.704, 0.163],
    ]
    panel(lensCut, deep, 0.016)
    panel(
      [
        [0.729, 0.08],
        [0.867, 0.124],
        [0.894, 0.16],
        [0.886, 0.443],
        [0.733, 0.458],
        [0.731, 0.43],
        [0.851, 0.419],
        [0.854, 0.168],
        [0.718, 0.197],
      ],
      red,
      0.019,
    )
    panel(
      [
        [0.724, 0.208],
        [0.838, 0.182],
        [0.834, 0.408],
        [0.738, 0.417],
      ],
      white,
      0.018,
    )
    for (const y of [0.252, 0.322, 0.372])
      line(
        [
          [0.739, y],
          [0.834, y - 0.009],
        ],
        0.005,
        chrome,
        0.026,
      )
    for (let i = 0; i < 5; i++) {
      const x = 0.746 + 0.018 * i
      line(
        [
          [x, 0.213 - 0.004 * i],
          [x + 0.007, 0.405 - 0.002 * i],
        ],
        0.002,
        chrome,
        0.025,
      )
    }
    for (const y of [0.148, 0.172, 0.201, 0.23, 0.261, 0.292, 0.323, 0.354, 0.385, 0.416]) {
      line(
        [
          [0.856, y],
          [0.884, y - 0.006],
        ],
        0.006,
        tail,
        0.023,
      )
    }
    for (let i = 0; i < 5; i++) {
      const x = 0.735 + 0.022 * i
      line(
        [
          [x, 0.103 + 0.005 * i],
          [x - 0.009, 0.169 - 0.003 * i],
        ],
        0.006,
        tail,
        0.022,
      )
    }
    line(
      [
        [0.74, 0.442],
        [0.878, 0.432],
      ],
      0.007,
      tail,
      0.022,
    )
    line(
      [
        [0.74, 0.451],
        [0.873, 0.441],
      ],
      0.002,
      glint,
      0.029,
    )
    line(
      [
        [0.698, 0.197],
        [0.705, 0.323],
        [0.717, 0.493],
        [0.596, 0.592],
        [0.539, 0.613],
        [0, 0.614],
      ],
      0.0034,
      black,
      0.009,
    )
    line(
      [
        [0, 0.319],
        [0.705, 0.317],
      ],
      0.0035,
      black,
      0.008,
    )
    line(
      [
        [0.929, 0.466],
        [0.968, 0.475],
      ],
      0.003,
      black,
      0.007,
    )
    line(
      [
        [0, 0.862],
        [0.633, 0.857],
        [0.927, 0.827],
      ],
      0.006,
      black,
      0.006,
    )
  })
  return [0.866, 0.237]
}
