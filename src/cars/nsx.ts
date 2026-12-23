// 1991 US coupe. +Z aft, Y=0 at the tire patches, control sections in metres.
// The nose, lamp covers and bonnet share a single parametrization with both
// driver views. Neither the suspension nor the collision model uses this skin.
import * as T from 'three'
import { mix, sat, smooth, type Design } from './shape'
import { matte, solid, type Palette } from './finish'
import { block, mesh, patch, rail, steps, vec } from './surface'
import { axleFit } from './axles'

const signs = [-1, 1]
const L = 2.2025
const bell = (x: number) => Math.exp(-x * x)
const sin = (x: number) => Math.sin(Math.PI * x)
const sorted = (a: number[]) => a.sort((a, b) => a - b).filter((v, i) => !i || v - a[i - 1] > 0.00005)

// Z, half breadth, centre height, fender peak, shoulder tangent.
// The centre dips between the pronounced front wings. Behind the side
// intake the belt rises and the plan narrows towards the rear lamp returns.
// prettier-ignore
const frames = [
  [-L,    .838,.487,.51, .469],
  [-2.08, .852,.536,.553,.496],
  [-1.85, .866,.602,.632,.561],
  [-1.60, .878,.657,.695,.623],
  [-1.30, .880,.7,  .743,.671],
  [-1.05, .874,.723,.751,.682],
  [-.79,  .867,.735,.753,.686],
  [-.48,  .865,.742,.758,.691],
  [ .02,  .868,.755,.769,.704],
  [ .47,  .878,.774,.791,.723],
  [ .8,   .892,.79, .818,.746],
  [1.24,  .8975,.81, .842,.764],
  [1.51,  .8925,.81,.856,.782],
  [1.82,  .872,.796,.865,.787],
  [2.04,  .86, .791,.847,.778],
  [L,     .848,.78,.789,.746],
]
function station(z: number) {
  let i = 0
  while (i < frames.length - 2 && frames[i + 1][0] < z) i++
  const a = frames[i],
    b = frames[i + 1],
    l = frames[Math.max(0, i - 1)],
    r = frames[Math.min(i + 2, frames.length - 1)]
  const h = b[0] - a[0],
    t = sat((z - a[0]) / h)
  const at = (j: number) =>
    mix(a[j], b[j], t * t * (3 - 2 * t)) +
    h * t * (1 - t) * (((1 - t) * (b[j] - l[j])) / (b[0] - l[0]) - (t * (r[j] - a[j])) / (r[0] - a[0]))
  return { width: at(1), centre: at(2), crest: at(3), edge: at(4) }
}
function bow(u: number, z: number) {
  const x = Math.abs(u)
  return z < 0
    ? (0.114 * x * x + 0.163 * x ** 14) * smooth(-1.527, -L, z)
    : -(0.061 * x * x + 0.165 * x ** 14) * smooth(1.65, L, z)
}
function top(u: number, z: number, lift = 0) {
  const { width, centre, crest, edge } = station(z)
  const x = Math.abs(u)
  const y =
    mix(centre, crest, smooth(0.36, 0.851, x)) -
    (crest - edge) * (Math.max(0, x - 0.85) / 0.15) ** 2.45 -
    0.007 * bell((x - 0.565) / 0.065) * bell((z + 1.42) / 0.51)
  return vec(
    u * (width - 0.036),
    y + lift,
    z + bow(x, z) + (z < 0 ? 0.066 : -0.101) * smooth(1.615, L, Math.abs(z)),
  )
}
const sill = (z: number) => 0.135 + 0.052 * smooth(0.55, 1.91, z)
function side(sign: number, z: number, y: number, offset = 0) {
  const { width, edge } = station(z)
  const end = smooth(1.615, L, Math.abs(z))
  const lip = 0.004 * bell((y - 0.422 - 0.024 * z) / 0.028)
  const belt = 0.623 + 0.031 * z
  // The channel starts at the door's leading seam, well ahead of its dark throat.
  const inlet = (0.46 * smooth(-0.744, -0.45, z) + 0.54 * smooth(-0.53, 0.55, z)) * smooth(0.684, 0.547, z)
  const lead = smooth(-0.744, 0.37, z)
  const relief =
    0.089 *
    inlet *
    smooth(0.287 - 0.013 * lead, 0.391 - 0.018 * lead, y) *
    smooth(belt + 0.033, belt - 0.087, y)
  const waist = 0.019 * bell(z / 0.81) * bell((y - 0.39) / 0.173)
  const flare = 0.005 * bell((z - 1.2) / 0.37) * bell((y - 0.49) / 0.24)
  const taper = 0.034 * smooth(0.338, 0.13, y) + 0.021 * smooth(0.215, 0.151, y)
  const turn = 1 - Math.sqrt(1 - sat(1 - (edge - y) / 0.112) ** 2)
  const x = width + mix(lip * (1 - inlet) - relief - waist + flare - taper, -0.036, turn)
  const bumper =
    z < 0
      ? 0.016 + 0.05 * smooth(0.34, edge, y) + 0.021 * smooth(0.276, 0.13, y)
      : 0.011 - 0.112 * smooth(0.472, 0.607, y) - 0.096 * smooth(0.412, 0.18, y)
  return vec(sign * (x + offset), y, z + bow(1, z) + end * bumper)
}
function face(u: number, y: number, end: number, depth = 0) {
  const z = end * L
  const corner = side(1, z, y)
  // A shallow lip above the radiator and a recessed number plate below
  // the tail bar. Keep the horizontal ledge clear of the two corner pieces.
  const well =
    end > 0 ? smooth(0.432, 0.255, Math.abs(u)) * smooth(0.233, 0.291, y) * smooth(0.49, 0.439, y) : 0
  const x = u * corner.x
  const s =
    corner.z -
    bow(1, z) +
    bow(u, z) +
    (end > 0 ? -0.0062 * smooth(0.606, 0.467, y) * smooth(0.19, 0.418, y) : 0) * (1 - u ** 4)
  return vec(x, y, mix(s, 2.096, well) + end * depth)
}
function skin(body: T.Group, d: Design, m: Palette) {
  const pairs = [axleFit(d.spec, true), axleFit(d.spec, false)]
  const zz = [...steps(45, -L, L), ...steps(12, 0.366, 0.722), ...frames.map((a) => a[0])]
  for (const a of pairs) {
    for (const theta of steps(23, 0, Math.PI)) zz.push(a.z + (a.radius + 0.044) * Math.cos(theta))
    for (const s of signs)
      for (const margin of [0.012, 0.024, 0.052]) zz.push(a.z + s * (a.radius + 0.044 + margin))
  }
  const zs = sorted(zz)
  const half = [...steps(12, 0, 0.88), 0.917, 0.947, 0.971, 0.989, 1]
  const us = [
    ...half
      .slice(1)
      .reverse()
      .map((x) => -x),
    ...half,
  ]
  // Include every fender station at the shoulder to avoid subpixel cracks.
  patch(body, m.paint, us, zs, top)
  block(body, m.black, vec(0, 0.226, 0), 1.05, 0.124, 3.98, 0.03)
  for (const sign of signs) {
    function hem(z: number) {
      const a = z < 0 ? pairs[0] : pairs[1]
      const r = a.radius + 0.044,
        dz = Math.abs(z - a.z)
      return mix(sill(z), a.radius + Math.sqrt(Math.max(0, r * r - dz * dz)), smooth(r + 0.023, r, dz))
    }
    const strip = (z: number, v: number) => side(sign, z, mix(hem(z), station(z).edge, v))
    const levels = [...steps(20, 0, 0.808), 0.844, 0.88, 0.915, 0.959, 0.988, 1]
    const flank = patch(body, m.paint, zs, levels, strip)
    // Sample the uncut surface for specular continuity above each wheel.
    const n = flank.geometry.attributes.normal,
      p = flank.geometry.attributes.position
    for (let j = 0; j < p.count; j++) {
      const z = zs[j % zs.length],
        y = p.getY(j)
      const dz = side(sign, z + 0.001, y).sub(side(sign, z - 0.001, y))
      const dy = side(sign, z, y + 0.001).sub(side(sign, z, y - 0.001))
      const q = dy.cross(dz).normalize()
      n.setXYZ(j, q.x, q.y, q.z)
    }
    patch(body, m.black, zs, [0, 1], (z, t) => strip(z, 0).add(vec(-sign * t * 0.366, 0.011 * t, 0)))
    patch(body, m.black, zs, [0, 1], (z, t) => {
      const q = strip(z, 0)
      return vec(q.x - sign * 0.366, mix(q.y + 0.011, sill(z), t), q.z)
    })
    for (const a of pairs) {
      const arc = steps(30, 0, Math.PI)
      patch(body, m.paint, arc, [0, 0.31, 0.61, 1], (theta, t) => {
        const r = a.radius + 0.044 + t * 0.021
        const z = a.z + r * Math.cos(theta),
          y = a.radius + r * Math.sin(theta)
        return side(sign, z, y, 0.002 + 0.004 * sin(t))
      })
      const arch = (theta: number) => {
        const r = a.radius + 0.044
        return side(sign, a.z + r * Math.cos(theta), a.radius + r * Math.sin(theta))
      }
      patch(body, m.trim, arc, [0, 1], (theta, t) => arch(theta).add(vec(-sign * t * 0.022, -0.003 * t, 0)))
    }
    const rocker = steps(31, -0.889, 0.891)
    patch(body, m.paint, rocker, [0, 0.165, 0.72, 0.924, 1], (s, t) =>
      side(sign, s, sill(s) + 0.078 * t, 0.003 + 0.005 * sin(t)),
    )
    rail(
      body,
      rocker.map((s) => side(sign, s, sill(s) + 0.078, 0.006)),
      0.0016,
      m.gap,
    )
    // Door shut and the duct's rolled lip. The forward wall of the mouth
    // belongs to the carved-out door, the aft wall returns to the haunch.
    const scoop = (u: number, v: number, off = 0) => {
      const cut = 0.023 * (2 * v - 1) ** 6
      const z = mix(0.499 + 0.082 * v + cut, 0.603 + 0.059 * v - cut, u)
      const y = mix(0.333 + 0.022 * u, 0.598 + 0.008 * u, v)
      return side(sign, z, y, 0.004 + off)
    }
    patch(body, m.black, 11, 13, scoop)
    for (const v of steps(7, 0.1, 0.9))
      rail(
        body,
        steps(7, 0.025, 0.96).map((u) => scoop(u, v, 0.003)),
        0.0025,
        m.trim,
      )
    for (const k of [0, 1]) {
      rail(
        body,
        steps(12).map((t) => scoop(t, k, 0.006)),
        0.005,
        m.paint,
      )
      rail(
        body,
        steps(14).map((t) => scoop(k, t, 0.004)),
        k ? 0.009 : 0.005,
        m.paint,
      )
    }
    patch(body, m.paint, 10, 16, (u, v) => {
      const a = scoop(1, v, 0.004)
      const b = side(sign, a.z + 0.059, a.y, -0.001)
      return a.lerp(b, u).add(vec(sign * 0.008 * sin(u), 0, 0))
    })
    // Circular lock below the black pillar handle.
    const lock = (a: number, t: number) =>
      side(sign, 0.413 + 0.014 * t * Math.cos(a), 0.695 + 0.014 * t * Math.sin(a), 0.004)
    patch(body, m.chrome, steps(18, 0, 2 * Math.PI), [0.32, 0.8], lock)
    rail(
      body,
      steps(18, 0, 2 * Math.PI).map((a) => lock(a, 0.95)),
      0.003,
      m.gap,
    )
    const back = (t: number) => 0.36 + 0.07 * t + 0.09 * smooth(0.68, 1, t)
    const base = 0.225
    for (const [z, dir] of [
      [-0.744, 1],
      [back(1), -1],
    ]) {
      const line = steps(31).map((t) => {
        const s = (dir === 1 ? z - 0.031 * sin(t) : back(t)) + 0.047 * dir * (1 - t) ** 10
        return side(sign, s, mix(base, station(s).edge, t), 0.005)
      })
      for (const x of [0.988, 0.963, 0.935, 0.896]) line.push(top(sign * x, z, 0.002))
      rail(body, line, 0.0028, m.gap)
    }
    rail(
      body,
      steps(25, -0.696, back(0) - 0.047).map((s) => side(sign, s, base, 0.003)),
      0.0025,
      m.gap,
    )
    // Only the bumper caps have a black break. The pressed door crease
    // is part of the painted surface and flows uninterrupted into the inlet.
    for (const [a, b, y] of [
      [-L, -1.566, 0.364],
      [1.623, L, 0.356],
    ]) {
      rail(
        body,
        steps(24, a, b).map((z) => side(sign, z, y, 0.003)),
        0.0024,
        m.gap,
      )
    }
  }
  // Rounded rectangular fuel door. Its upper edge parallels the belt.
  const sq = (v: number) => Math.sign(v) * Math.abs(v) ** 0.46
  rail(
    body,
    steps(32, 0, 2 * Math.PI).map((a) =>
      side(
        -1,
        0.819 + 0.077 * sq(Math.cos(a)) - 0.013 * sq(Math.sin(a)),
        0.678 + 0.067 * sq(Math.sin(a)),
        0.003,
      ),
    ),
    0.0019,
    m.gap,
  )
  for (const end of signs) {
    const z = end * L
    const levels = sorted([
      ...steps(14),
      0.023,
      0.063,
      0.293,
      0.364,
      0.431,
      0.504,
      0.573,
      0.65,
      0.873,
      0.93,
      0.97,
      0.99,
      0.997,
    ])
    patch(body, m.paint, us, levels, (u, t) => face(u, mix(sill(z), top(u, z).y, t), end))
    patch(body, m.black, us, 1, (u, t) => face(u, sill(z), end, -0.34 * t))
  }
}

function canopy(body: T.Group, m: Palette) {
  const { glass, black, gap, trim, paint } = m
  const roof = matte('#090a0f')
  roof.roughness = 0.37
  // Control grazing highlights on the black canopy under studio softboxes.
  roof.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      'outgoingLight /= 1.0 + 26.0 * outgoingLight;\n#include <opaque_fragment>',
    )
  }
  roof.metalness = 0.76
  const us = steps(28, -1, 1),
    vs = steps(12)
  function cap(u: number, t: number) {
    const width = 0.622 + 0.026 * t + 0.028 * sin(t)
    return vec(
      u * width,
      1.17 - 0.032 * (2 * t - 1) ** 2 - 0.035 * u * u - 0.021 * u ** 8,
      mix(-0.248 + 0.141 * u * u + 0.044 * u ** 8, 0.49 - 0.06 * u * u, t),
    )
  }
  patch(body, roof, us, vs, cap)
  // Wrap the windshield well back along the doors. The engine glass has
  // its own fall and a painted black surround at the base of the buttresses.
  function pane(u: number, v: number, back: boolean) {
    const z = back ? 1.36 - 0.101 * u * u : -0.99 + 0.251 * u * u + 0.061 * u ** 8
    const p = top(0.91 * u, z).lerp(cap(u, +back), v)
    p.x += 0.021 * u * sin(v)
    p.y += (back ? 0.009 : 0.036) * sin(v)
    p.z += (back ? 0.017 : -0.028) * sin(v)
    return p
  }
  for (const back of [true, false]) {
    const f = back ? 0.89 : 0.956
    const surf = (u: number, v: number) => pane(u, v, back)
    patch(
      body,
      glass,
      us.map((u) => f * u),
      vs,
      surf,
    )
    for (const s of signs) {
      patch(body, roof, steps(4, s * f, s), vs, surf)
      rail(
        body,
        vs.map((v) => surf(f * s, v)),
        0.006,
        gap,
      )
      rail(
        body,
        vs.map((v) => surf(s, v)),
        0.011,
        black,
      )
    }
    for (const v of [0, 1])
      rail(
        body,
        us.map((u) => surf(u, v)),
        v ? 0.01 : 0.013,
        black,
      )
    if (back) {
      for (const v of steps(6, 0.119, 0.716))
        rail(
          body,
          steps(18, -0.865, 0.865).map((u) => surf(u, v).add(vec(0, 0.002, 0.001))),
          0.0012,
          trim,
        )
    } else {
      for (const sign of signs) {
        const wiper = steps(16, -0.36, 0.36).map((t) =>
          surf(0.41 * sign + t, 0.072 + 0.081 * t).add(vec(0, 0.004, -0.004)),
        )
        rail(body, wiper, 0.007, black)
        rail(body, [surf(sign * 0.36 + 0.152, 0.018), wiper[7]], 0.008, trim)
      }
    }
  }
  for (const sign of signs) {
    function sideWindow(u: number, v: number, off = 0) {
      const a = pane(sign, v, false),
        b = pane(sign, v, true)
      const p = top(sign * 0.91, mix(-0.678, 1.259, u)).lerp(cap(sign, u), v)
      p.z = mix(a.z, b.z, u)
      p.y += mix(0.036, 0.009, u) * sin(v)
      p.x += sign * (0.021 * sin(v) + off)
      return p
    }
    const ss = steps(21)
    patch(body, roof, ss, vs, sideWindow)
    for (const v of [0, 1])
      rail(
        body,
        ss.map((u) => sideWindow(u, v)),
        0.008,
        gap,
      )
    // Fixed rear quarter, dark B-post with recessed vertical handle.
    for (const rear of [false, true]) {
      function lite(u: number, t: number) {
        const v = mix(0.043, rear ? 0.803 : 0.927, t)
        const dz = (z: number) =>
          (z - pane(sign, v, false).z) / (pane(sign, v, true).z - pane(sign, v, false).z)
        const cut = 0.045 * (2 * t - 1) ** 8
        const start = rear ? dz(0.696 - 0.245 * v + 0.38 * cut) : 0.036 + 0.03 * cut
        const end = rear ? 1 - 0.031 - 0.015 * t - 0.041 * t ** 6 : dz(0.456 - 0.113 * v - cut)
        return sideWindow(mix(start, end, u), v, 0.006)
      }
      patch(body, glass, 17, vs, lite)
      for (const k of [0, 1]) {
        rail(
          body,
          vs.map((v) => lite(k, v)),
          0.006,
          gap,
        )
        rail(
          body,
          ss.map((t) => lite(t, k)),
          0.006,
          gap,
        )
      }
    }
    function pull(v: number) {
      const a = pane(sign, v, false),
        b = pane(sign, v, true)
      return sideWindow((0.48 - 0.085 * v - a.z) / (b.z - a.z), v, 0.009)
    }
    rail(body, steps(6, 0.072, 0.34).map(pull), 0.029, gap)
    rail(
      body,
      steps(6, 0.06, 0.337).map((v) => pull(v).add(vec(sign * 0.018, 0, 0.006))),
      0.017,
      black,
    )

    const centre = vec(sign * 0.918, 0.846, -0.469)
    rail(body, [top(sign * 0.92, -0.576), vec(sign * 0.853, 0.801, -0.503), centre], 0.029, paint)
    const angles = steps(24, 0, Math.PI * 2)
    const power = (x: number) => Math.sign(x) * Math.abs(x) ** 0.762
    function shell(a: number, v: number) {
      const factor = Math.sqrt(1 - (1 - v) ** 2)
      const u = factor * power(Math.cos(a))
      return centre
        .clone()
        .add(
          vec(
            sign * 0.111 * u,
            0.056 * factor * power(Math.sin(a)) + 0.01 * u,
            0.154 * (v - 0.61) + 0.026 * u,
          ),
        )
    }
    patch(body, paint, angles, steps(8, 0.003, 1), shell)
    patch(body, black, angles, [0, 0.95, 1], (a, v) =>
      centre
        .clone()
        .add(vec(0, 0, 0.069))
        .lerp(shell(a, 1), v),
    )
    patch(body, glass, angles, [0, 0.91], (a, v) =>
      centre
        .clone()
        .add(vec(0, 0, 0.078))
        .lerp(shell(a, 1), v),
    )
    rail(
      body,
      angles.map((a) => shell(a, 1)),
      0.004,
      black,
    )
  }
}

// Retracted by day and at sunset. The projector housings share
// the original lid's hinge line in the game's explicit night lighting mode.
export function nsxBonnet(body: T.Group, paint: T.Material, gap: T.Material) {
  const night =
    typeof location !== 'undefined' &&
    new URLSearchParams(location.search).has('night') &&
    !location.search.includes('daylight')
  const lamp = night ? solid('#beb9aa') : null
  const lens = night ? solid('#fffff2') : null
  const seam = steps(14)
  const lid = (s: number, u: number, v: number, rise = 0) => {
    const x = mix(0.482 + 0.063 * v, 0.871 + 0.024 * v, u)
    return top(s * x, mix(-2.092 + 0.006 * u, -1.768 - 0.073 * u, v), 0.002 + rise * (1 - v))
  }
  for (const s of signs) {
    for (const k of [0, 1]) {
      rail(
        body,
        seam.map((u) => lid(s, u, k)),
        0.0036,
        gap,
      )
      rail(
        body,
        seam.map((v) => lid(s, k, v)),
        0.0036,
        gap,
      )
    }
    const seamHood = steps(25).map((t) => top(s * mix(0.545, 0.767, t), mix(-1.768, -0.787, t), 0.002))
    rail(body, seamHood, 0.003, gap)
    if (lamp && lens) {
      const lift = 0.136
      const cover = (u: number, v: number) => lid(s, u, v, lift)
      patch(body, paint, 12, 9, cover)
      for (const u of [0, 1]) patch(body, gap, 9, 1, (v, t) => lid(s, u, v, lift * t))
      const window = (u: number, v: number, depth = 0) =>
        lid(s, u, 0, lift * v).add(vec(0, 0, 0.003 * v - depth))
      patch(body, gap, 12, 2, window)
      rail(
        body,
        seam.map((u) => cover(u, 0)),
        0.009,
        paint,
      )
      // A single rectangular glazing cover over the low and high beams.
      patch(body, lamp, steps(12, 0.068, 0.932), [0.13, 0.827], (u, v) => window(u, v, 0.005))
      const ring = steps(22, 0, 2 * Math.PI)
      for (const x of [0.287, 0.708]) {
        const projector = (a: number, r: number) =>
          window(x + 0.165 * r * Math.cos(a), 0.48 + 0.307 * r * Math.sin(a), 0.009 + 0.006 * (1 - r * r))
        patch(body, lens, ring, [0.01, 0.53, 0.92], projector)
        rail(
          body,
          ring.map((a) => projector(a, 1)),
          0.0033,
          gap,
        )
      }
    }
  }
  rail(
    body,
    steps(16, -0.482, 0.482).map((x) => top(x, -2.092, 0.002)),
    0.003,
    gap,
  )
}

function fascia(body: T.Group, m: Palette) {
  const { paint, black, gap, trim, chrome } = m
  const signal = solid('#ff9223'),
    lens = solid('#c6c1b9')
  const front = (x: number, y: number, t = 0.005) => face(x, y, -1, t)
  const across = steps(40, -1, 1)
  patch(body, black, across, [0, 0.43, 1], (u, t) => front(u, 0.135 + 0.03 * t, 0.007 + 0.009 * sin(t)))
  for (const s of signs)
    patch(body, black, 10, 2, (u, t) => side(s, mix(-L, -1.624, u), 0.135 + t * 0.03, 0.004 + 0.005 * sin(t)))
  rail(
    body,
    across.map((u) => front(u, 0.364 + 0.007 * u * u)),
    0.0035,
    gap,
  )
  // The low opening follows the rake of the bumper, with the slim divider
  // and condenser ducts turning around each outside corner.
  patch(body, gap, 30, 6, (u, v) =>
    front((2 * u - 1) * (0.458 - 0.038 * v - 0.019 * (2 * v - 1) ** 6), 0.188 + v * 0.166, 0.006),
  )
  // One shallow horizontal airfoil. Outer inlets share the lamp cut line.
  patch(body, paint, steps(26, -0.446, 0.446), steps(5), (u, v) =>
    front(u, 0.256 + 0.016 * v, 0.008 + 0.009 * sin(v)),
  )
  for (const s of signs) {
    const inset = (u: number, v: number, depth = 0) => {
      const cut = 0.026 * (2 * v - 1) ** 6
      return front(
        s * mix(0.493 + cut - 0.009 * v, 0.895 - cut + 0.022 * v, u),
        0.206 + v * 0.103 + 0.008 * u,
        0.006 + depth,
      )
    }
    patch(body, black, 12, 6, inset)
    rail(
      body,
      steps(13).map((u) => inset(u, 0.48, 0.008)),
      0.006,
      trim,
    )
    const wrap = (u: number, v: number, depth = 0) => {
      const x = 0.488 + 0.465 * u
      const y = 0.382 + 0.058 * v + 0.006 * u - 0.009 * u ** 8
      return front(s * x, y, 0.009 + depth)
    }
    patch(body, gap, 20, 6, wrap)
    patch(body, lens, steps(14, 0.021, 0.492), steps(6, 0.08, 0.91), (u, v) => wrap(u, v, 0.007))
    patch(body, lens, steps(15, 0.504, 0.98), steps(6, 0.11, 0.916), (u, v) => wrap(u, v, 0.007))
    for (const v of [0.29, 0.48, 0.72])
      rail(
        body,
        steps(17, 0.045, 0.96).map((u) => wrap(u, v, 0.008)),
        0.0015,
        chrome,
      )
    const marker = (frontLamp: boolean) => {
      const z = frontLamp ? -1.831 : 1.795,
        y = frontLamp ? 0.444 : 0.474
      const at = (a: number, t: number) => {
        const q = (n: number) => Math.sign(n) * Math.abs(n) ** 0.58
        return side(s, z + (frontLamp ? 0.125 : 0.113) * t * q(Math.cos(a)), y + 0.027 * t * q(Math.sin(a)), 0.006)
      }
      const angles = steps(18, 0, 2 * Math.PI)
      patch(body, frontLamp ? signal : m.tail, angles, [0.01, 0.52, 0.96], at)
      rail(
        body,
        angles.map((a) => at(a, 1)),
        0.004,
        m.gap,
      )
    }
    marker(true)
    marker(false)
  }
  // Draw the small caliper emblem as metal on an enamel recess.
  const badge = (x: number, y: number, depth: number) => top(x / 0.804, -2.151 + y, depth - 0.003)
  const arc = steps(32, 0, 2 * Math.PI)
  patch(body, black, arc, [0.01, 1], (a, t) => badge(0.044 * t * Math.cos(a), 0.032 * t * Math.sin(a), 0.007))
  rail(
    body,
    arc.map((a) => badge(0.043 * Math.cos(a), 0.032 * Math.sin(a), 0.013)),
    0.003,
    chrome,
  )
  for (const s of signs)
    rail(
      body,
      [badge(0.021 * s, -0.021, 0.014), badge(0.006 * s, 0.002, 0.014), badge(0.002 * s, 0.029, 0.014)],
      0.0037,
      chrome,
    )
  rail(body, [badge(-0.01, 0, 0.014), badge(0.01, 0, 0.014)], 0.003, chrome)
  nsxBonnet(body, paint, gap)
}

function markings(body: T.Group) {
  // One transparent atlas with original vector/text artwork. No network or
  // downloaded images. The number plate follows the game's other coupes.
  const sheet = document.createElement('canvas')
  sheet.width = 512
  sheet.height = 384
  const g = sheet.getContext('2d')!
  g.textAlign = 'center'
  g.fillStyle = '#141322'
  g.beginPath()
  g.roundRect(0, 0, 512, 256, 19)
  g.fill()
  g.strokeStyle = '#d0a773'
  g.lineWidth = 5
  g.beginPath()
  g.roundRect(10, 10, 492, 236, 12)
  g.stroke()
  g.fillStyle = '#ffce74'
  g.font = 'bold 38px Arial'
  g.fillText('C A L I F O R N I A', 256, 58)
  g.font = 'bold 143px Arial'
  g.fillText('AFTRHRS', 256, 201, 444)
  for (const x of [81, 428]) {
    g.fillStyle = '#a19c9a'
    g.beginPath()
    g.arc(x, 29, 7, 0, 2 * Math.PI)
    g.fill()
  }
  g.font = 'bold 89px Arial'
  g.fillStyle = '#160f19'
  g.fillText('A C U R A', 256, 366, 482)
  g.fillStyle = '#471424'
  g.fillText('A C U R A', 256, 360, 482)
  const map = new T.CanvasTexture(sheet)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  const material = new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false })
  function panel(y: number, z: number, w: number, h: number, badge: boolean) {
    const geom = new T.PlaneGeometry(w, h)
    const uv = geom.attributes.uv
    for (let i = 0; i < 4; i++) uv.setY(i, badge ? uv.getY(i) / 3 : (1 + 2 * uv.getY(i)) / 3)
    mesh(body, geom, material, vec(0, y, z))
  }
  panel(0.362, 2.134, 0.312, 0.156, false)
  panel(0.685, 2.134, 0.182, 0.037, true)
}
function tailPanel(body: T.Group, m: Palette) {
  const { paint, tail, black, trim, gap, chrome } = m
  // Carry through the live brake color. Falloff across each incandescent
  // pocket keeps the rear graphic continuous with the center reflector.
  const bulbs = tail.clone()
  bulbs.color = tail.color
  bulbs.vertexColors = true
  const ruby = solid('#a00a20'),
    garnet = solid('#630b1a'),
    clear = solid('#afa4a1')
  // The taillight returns sweep around the narrowing quarter. The center
  // reflector stays dark red as the two outboard pairs brighten on braking.
  const back = (u: number, y: number, t = 0.005) => face(u, y, 1, t)
  const faceLine = steps(48, -1, 1)
  function bar(u: number, v: number, depth = 0) {
    const x = u * (0.956 - 0.052 * v - 0.014 * (2 * v - 1) ** 8)
    const y = 0.602 + 0.151 * v - 0.023 * u ** 6 + 0.008 * u * u
    return back(x, y, 0.012 + depth + 0.005 * sin(v))
  }
  patch(body, gap, faceLine, 9, bar)
  patch(body, ruby, steps(48, -0.994, 0.994), steps(9, 0.062, 0.942), (u, v) => bar(u, v, 0.006))
  for (const v of [0.234, 0.82])
    rail(
      body,
      faceLine.map((u) => bar(u, v, 0.008)),
      0.002,
      garnet,
    )
  for (const sign of signs)
    rail(
      body,
      steps(18, 0.29, 1).map((u) => back(sign * u, 0.358)),
      0.003,
      gap,
    )
  for (const s of signs) {
    const uRange = (a: number, b: number) => steps(10, s * a, s * b)
    const paintBand = (mat: T.Material, from: number, to: number, a: number, b: number, depth: number) => {
      patch(body, mat, uRange(from, to), steps(2, a, b), (x, v) => bar(x, v, depth))
    }
    paintBand(garnet, 0.129, 0.256, 0.133, 0.857, 0.009)
    paintBand(clear, 0.142, 0.243, 0.164, 0.816, 0.012)
    for (const v of [0.362, 0.51])
      rail(
        body,
        uRange(0.142, 0.243).map((x) => bar(x, v, 0.014)),
        0.0017,
        chrome,
      )
    rail(
      body,
      steps(9, 0.026, 0.982).map((v) => bar(0.334 * s, v, 0.013)),
      0.003,
      gap,
    )
    for (const [a, b] of [
      [0.352, 0.645],
      [0.648, 0.964],
    ]) {
      paintBand(garnet, a, b, 0.116, 0.863, 0.009)
      paintBand(ruby, a + 0.003, b - 0.003, 0.149, 0.831, 0.013)
      const colors: number[] = []
      const pocket = patch(body, bulbs, 12, 8, (u, v) => {
        const hot = sin(u) ** 1.6 * sin(v) ** 1.2
        colors.push(0.37 + 0.63 * hot, 0.09 + 0.91 * hot, 0.43 + 0.57 * hot)
        return bar(s * mix(a + 0.007, b - 0.007, u), 0.17 + 0.635 * v, 0.017)
      })
      pocket.geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
      for (const v of [0.39, 0.575]) paintBand(ruby, a + 0.018, b - 0.018, v, v + 0.013, 0.019)
    }
    rail(
      body,
      steps(15, 1.331, L).map((z) => top(0.736 * s, z, 0.003)),
      0.0028,
      gap,
    )
  }
  // Dark valance with the two tunnels dividing the broad painted bumper.
  patch(body, black, faceLine, 7, (u, v) =>
    back(u, 0.187 + v * (0.109 * smooth(0.889, 0.642, Math.abs(u))), 0.006),
  )
  for (const s of signs) {
    patch(body, trim, 14, 4, (u, v) =>
      back(s * (0.073 + u * 0.448), 0.196 + v * (0.099 - 0.036 * u ** 5), 0.011),
    )
    const ring = steps(30, 0, 2 * Math.PI)
    const pipe = (a: number, r: number, z: number) =>
      vec(s * 0.563 + 0.056 * r * Math.cos(a), 0.227 + 0.039 * r * Math.sin(a), z)
    patch(body, black, ring, [0, 1], (a, t) => pipe(a, t, 2.126))
    patch(body, gap, ring, [0, 1], (a, t) => pipe(a, 0.88, mix(2.124, 2.176, t)))
    patch(body, chrome, ring, [0, 0.14, 0.47, 1], (a, t) =>
      pipe(a, 0.89 + 0.14 * smooth(0, 0.19, t), 2.182 - 0.14 * t ** 2),
    )
    rail(
      body,
      ring.map((a) => pipe(a, 0.94, 2.181)),
      0.004,
      chrome,
    )
  }
  block(body, black, vec(0, 0.362, 2.096), 0.334, 0.179, 0.071, 0.009)
  markings(body)
  return (sign: number) => bar(sign * 0.652, 0.476, 0.065)
}

// Swept, cambered bridge. The pylons begin over the trailing edges of the
// rear wheels and blend into the *ends* of the aerofoil, leaving daylight
// between the deck and the third brake lamp.
function spoiler(body: T.Group, m: Palette) {
  const { paint, gap, tail } = m
  const span = sorted([...steps(32, -1, 1), -0.98, -0.886, 0.886, 0.98])
  const chords = [0, 0.04, 0.108, 0.245, 0.45, 0.72, 0.884, 0.962, 1]
  function wing(u: number, v: number, t: number) {
    const w = 0.802 + 0.014 * sin(v) - 0.012 * v
    const y = 0.878 + 0.004 * u * u + 0.019 * v - 0.011 * u ** 10
    const foil = 0.017 + 0.006 * Math.sqrt(Math.max(0, sin(v))) - 0.002 * v
    return vec(u * w, y + t * foil + 0.007 * sin(v), 1.914 + 0.183 * v - 0.038 * u * u - 0.03 * u ** 10)
  }
  for (const k of [-1, 1]) patch(body, paint, span, chords, (u, v) => wing(u, v, k))
  for (const k of [0, 1]) patch(body, paint, span, [-1, 1], (u, t) => wing(u, k, t))
  for (const s of signs) {
    const joint = (v: number, t: number, out: boolean) => {
      const p = wing(s * (out ? 1 : 0.886), v, out ? 1 : -1)
      // The pylon grows out of the outer shoulder just behind the tire.
      // Curl the foot against the quarter and sweep the crown into the blade.
      const q = top(s * (out ? 0.972 : 0.79), mix(1.425, L, v), -0.004)
      const x = mix(q.x, p.x, t) + s * (out ? 0.008 : 0.009) * sin(t)
      const h = t * t * (3 - 2 * t)
      return vec(x, mix(q.y, p.y, mix(h, t, 0.72)), mix(q.z, p.z, t) + sin(t) * mix(0.031, 0.012, v))
    }
    for (const out of [true, false]) patch(body, paint, chords, 9, (v, t) => joint(v, t, out))
    for (const k of [0, 1]) {
      const jointFace = (u: number, t: number) => joint(k, t, false).lerp(joint(k, t, true), u)
      patch(body, paint, 6, 9, jointFace)
      patch(body, paint, 6, 1, (u, t) => jointFace(u, 1).lerp(wing(s * mix(0.886, 1, u), k, -1), t))
    }
  }
  for (const [mat, w, h, off] of [
    [gap, 0.403, 0.773, 0.003],
    [tail, 0.388, 0.499, 0.005],
  ] as const)
    patch(body, mat, steps(18, -w, w), [-h, h], (u, t) => wing(u, 1, t).add(vec(0, 0, off)))
}
export function nsxShell(body: T.Group, d: Design, m: Palette) {
  // Filter the narrow skyline reflections over the red solid enamel.
  m.paint.customProgramCacheKey = () => 'na1-enamel'
  m.paint.fragmentShader = m.paint.fragmentShader
    .replace('env*(.088+.47*edge)', 'env*(.046+.27*edge)')
    .replace('horizon-.009,horizon+.023', 'horizon-.04,horizon+.071')
    .replace('vec3(.082,.071,.151)', 'vec3(.06,.04,.067)')
  skin(body, d, m)
  canopy(body, m)
  fascia(body, m)
  spoiler(body, m)
  const lamp = tailPanel(body, m)
  return { surfaces: { top, side }, lamp }
}
