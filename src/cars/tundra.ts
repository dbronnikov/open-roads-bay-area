import * as T from 'three'
import type { Face } from './face'
import type { Trim } from './rear'
import { solid, type Palette } from './finish'
import { sat, mix, smooth, type Design } from './shape'
import { block, mesh, patch, rail, steps, vec, type Point } from './surface'
import { axleFit } from './axles'

const ends = [-1, 1]
const tau = 2 * Math.PI
const sine = (x: number) => Math.sin(Math.PI * x)
const power = (x: number, e: number) => Math.sign(x) * Math.abs(x) ** e
const range = (zs: number[]) => zs.sort((a, b) => a - b).filter((p, i, a) => !i || p - a[i - 1] > 0.00001)
const bedStart = 1.037,
  bedEnd = bedStart + 1.694
const cabEnd = 0.972,
  pillar = -0.182
const sill = 0.404,
  radius = 0.512

// CrewMax, MY20 SR5 TRD Off-Road. All dimensions in metres. Use the shared
// end-panel rows at the bumper joins, but space the stations over the wheel
// houses in road coordinates to avoid squeezing the fender highlights.
export function tundraBody(body: T.Group, d: Design, m: Palette, front: Face, rear: Face) {
  const { paint, black, trim, gap, chrome } = m
  const { L, R, cowl } = d
  const wheels = [axleFit(d.spec, true).z, axleFit(d.spec, false).z]
  const axle = (z: number) => wheels[+(z > 0)]
  const face = (z: number) => (z < 0 ? front : rear)
  const corner = (z: number) => {
    const boundary = Math.abs(axle(z)) + radius + 0.028
    return sat((Math.abs(z) - boundary) / (L - boundary))
  }
  const hip = (z: number) => smooth(0.882, 0.44, Math.abs(z - axle(z)))
  const half = (z: number) => 0.954 + 0.025 * hip(z) + 0.003 * smooth(0.93, 1.04, z)
  const shoulder = (z: number) => 1.174 + 0.099 * smooth(-1.37, 1.25, z) + 0.046 * smooth(-1.41, -2.31, z)
  function top(u: number, z: number, lift = 0) {
    const a = Math.abs(u),
      f = face(z),
      k = corner(z)
    const hood = smooth(-1.25, -1.55, z),
      box = smooth(0.942, 1.013, z)
    const waist = shoulder(z) + mix(0.064, 0.043, box)
    const spine = mix(waist, 1.344 - 0.036 * smooth(-1.57, -2.879, z), hood)
    const y =
      spine -
      0.009 * a * a +
      hood *
        (0.024 * smooth(0.44, 0.545, a) - 0.046 * smooth(0.57, 0.675, a) + 0.019 * smooth(0.705, 0.838, a))
    const p = vec(half(z) * u, mix(y, shoulder(z), smooth(0.913, 1, a)), z)
    const q = f.edge(0.97 * u, 1)
    return p
      .lerp(q, k ** 3)
      .setZ(z + (q.z - Math.sign(z) * L) * k)
      .add(vec(0, lift, 0))
  }
  function side(sign: number, z: number, t: number, off = 0) {
    const k = corner(z),
      f = face(z)
    const y = mix(sill, shoulder(z), t)
    const dz = Math.abs(z - axle(z)),
      dy = Math.max(0, y - R)
    const contour = (dz ** 2.42 + dy ** 2.42) ** (1 / 2.42) - radius
    const flare = 0.026 * smooth(0.196, 0.059, contour)
    const rocker = 0.042 * smooth(0.167, 0, t) + 0.017 * smooth(0.285, 0.132, t)
    const roll = 0.009 * sine(t) + 0.012 * smooth(0.705, 0.838, t) - 0.014 * smooth(0.85, 0.989, t)
    const x = half(z) + (roll + flare - rocker) * smooth(1, 0.976, t)
    const q = f.edge(0.97 * sign, t)
    return vec(sign * x, y, z)
      .lerp(q, k * k)
      .setZ(z + (q.z - Math.sign(z) * L) * k)
      .add(vec(sign * off, 0, 0))
  }
  const at = (sign: number, z: number, y: number, off = 0) =>
    side(sign, z, (y - sill) / (shoulder(z) - sill), off)
  const zz = [-L, -0.01, cowl, cabEnd, bedStart, bedEnd, L, ...steps(47, -L, L)]
  for (const dir of ends)
    for (const dz of [0.012, 0.03, 0.052, 0.087, 0.119, 0.168, 0.21]) zz.push(dir * (L - dz))
  const angle = steps(26, 0, Math.PI)
  for (const a of wheels) {
    for (const v of angle) zz.push(a - radius * power(Math.cos(v), 2 / 2.42))
    for (const dir of ends) for (const dz of [0.016, 0.046, 0.085, 0.15]) zz.push(a + dir * (radius + dz))
  }
  const zs = range(zz)
  const ribs = [...front.xs.map((x) => x / 0.97), 0.546, 0.574, 0.645, 0.706, 0.83]
  const across = range([...ribs, ...ribs.map((x) => -x)])
  patch(
    body,
    paint,
    across,
    zs.filter((z) => z <= bedStart),
    top,
  )
  patch(
    body,
    paint,
    across,
    zs.filter((z) => z >= bedEnd),
    top,
  )
  block(body, black, vec(0, 0.431, 0), 0.914, 0.282, 5.3, 0.032)
  for (const sign of ends) {
    patch(
      body,
      paint,
      steps(7, 0.84, 1),
      zs.filter((z) => z >= bedStart && z <= bedEnd),
      (u, z) => top(sign * u, z),
    )
    const arch = (z: number) => {
      const dz = Math.abs(z - axle(z))
      if (dz >= radius - 1e-6) return sill
      return R + (radius ** 2.42 - dz ** 2.42) ** (1 / 2.42)
    }
    const bottom = (z: number) => (arch(z) - sill) / (shoulder(z) - sill)
    const rows = [
      0, 0.043, 0.087, 0.139, 0.201, 0.259, 0.32, 0.41, 0.56, 0.69, 0.776, 0.837, 0.882, 0.934, 0.977, 1,
    ]
    patch(body, paint, zs, rows, (z, t) => side(sign, z, mix(bottom(z), 1, t)))
    patch(body, black, zs, [0, 0.067, 0.78, 1], (z, t) => {
      const p = side(sign, z, bottom(z))
      p.x = sign * mix(Math.abs(p.x), 0.449, sat(t / 0.78))
      p.y = mix(p.y, 0.397, smooth(0.781, 1, t))
      return p
    })
    for (const a of wheels) {
      // Folded return, painted flare and inset wheel-house liner.
      const arc = (v: number, t: number) => {
        const r = radius + 0.069 * t
        return at(
          sign,
          a - r * power(Math.cos(v), 2 / 2.42),
          R + r * power(Math.sin(v), 2 / 2.42),
          0.002 + 0.007 * sine(t),
        )
      }
      patch(body, paint, angle, [0, 0.18, 0.8, 1], arc)
      patch(body, trim, angle, 1, (u, t) => arc(u, 0).add(vec(-0.018 * sign * t, -0.013 * t, 0)))
      const mud = block(body, black, vec(0.859 * sign, 0.374, a + radius + 0.024), 0.28, 0.268, 0.026, 0.012)
      mud.rotation.x = -0.142
      block(body, trim, vec(0.855 * sign, 0.293, a + radius + 0.052), 0.25, 0.009, 0.009, 0)
    }
    // Two nearly equal-length full doors and an independent box seam.
    for (const cut of [-1.346, pillar, 0.898, 0.994]) {
      const box = cut > 0.96
      const seam = steps(24, box ? 0 : 0.082, 1).map((t) =>
        side(sign, cut + (box ? 0 : cut < -0.8 ? 0.035 : -0.024) * smooth(0.235, 0.075, t), t, 0.003),
      )
      for (const u of [0.989, 0.969, 0.94, 0.921, 0.91]) seam.push(top(sign * u, cut, 0.003))
      rail(body, seam, box ? 0.011 : 0.0039, gap)
    }
    rail(
      body,
      steps(37, -1.311, 0.873).map((z) => side(sign, z, 0.082, 0.003)),
      0.004,
      gap,
    )
    rail(
      body,
      steps(36, -L + 0.045, cowl + 0.125).map((z) => {
        const t = Math.sqrt(sat((z + L) / (cowl + L)))
        return top(sign * mix(0.56, 0.809, t), z, 0.003)
      }),
      0.0035,
      gap,
    )
    for (const z of [pillar - 0.166, 0.724]) {
      const p = side(sign, z, 0.862, 0.002)
      block(body, paint, p, 0.026, 0.098, 0.174, 0.013)
      block(body, gap, p.clone().add(vec(sign * 0.012, 0, 0)), 0.012, 0.055, 0.158, 0.006)
      block(body, black, p.clone().add(vec(sign * 0.032, 0.006, 0)), 0.039, 0.04, 0.209, 0.017)
      for (const dz of [-0.088, 0.088])
        block(body, trim, p.clone().add(vec(sign * 0.018, 0.006, dz)), 0.048, 0.042, 0.04, 0.009)
    }
    if (sign < 0)
      rail(
        body,
        steps(26, 0, tau).map((v) =>
          at(sign, 1.15 + 0.082 * Math.cos(v), 1.078 + 0.082 * Math.sin(v), 0.003),
        ),
        0.0036,
        gap,
      )
    // Cab-height black steps, attached below both sills.
    block(body, trim, vec(sign * 0.951, 0.329, -0.211), 0.166, 0.065, 2.235, 0.026)
    for (const z of [-1.073, -0.25, 0.657])
      block(body, black, vec(sign * 0.818, 0.368, z), 0.177, 0.109, 0.066, 0.012)
    for (const x of [0.906, 0.942, 0.978, 1.013])
      block(body, black, vec(sign * x, 0.363, -0.211), 0.013, 0.005, 2.112, 0)
    // Close the dark back of each wheel well above the chassis rails.
    for (const a of wheels)
      patch(body, black, angle, 1, (v, t) =>
        vec(
          0.449 * sign,
          0.397 + t * (0.01 + radius * power(Math.sin(v), 2 / 2.42)),
          a - radius * power(Math.cos(v), 2 / 2.42),
        ),
      )
    // Wrap the bumper endcaps all the way to the wheel opening.
    for (const dir of ends) {
      const z0 = dir < 0 ? wheels[0] - radius : wheels[1] + radius
      const path = steps(20, z0, dir * L)
      const cap = face(dir)
      patch(body, black, 3, 20, (u, t) => {
        const p = cap.edge(sign * 0.97, t * (dir < 0 ? 0.527 : 0.417))
        return p.add(vec(sign * 0.009 * u, 0, dir * mix(0.005, 0.014, u)))
      })
      const seam = (z: number) =>
        dir < 0 ? 0.521 - 0.076 * smooth(-L, z0, z) : 0.399 - 0.056 * smooth(L, z0, z)
      patch(body, chrome, path, [0, 0.057, 0.47, 0.94, 1], (z, u) =>
        side(sign, z, mix(0.105, seam(z), u), 0.011 + 0.009 * sine(u)).add(
          vec(0, 0, 0.019 * dir * smooth(0.84, 1, corner(z))),
        ),
      )
      patch(body, black, path, [0, 0.074, 0.122, 0.137], (z, t) =>
        side(sign, z, t, 0.012).add(vec(0, 0, 0.012 * dir * smooth(0.84, 1, corner(z)))),
      )
      rail(
        body,
        path.map((z) => side(sign, z, seam(z), 0.008)),
        0.007,
        black,
      )
    }
  }
  cargo(body, m, wheels[1])
  crewCab(body, d, m, top, at)
  truckNose(front, m, side)
  return { top, side }
}

// 66.7 x 66.4 inches inside. The wheel tubs constrict the floor to 50 in.
function cargo(body: T.Group, m: Palette, a: number) {
  const { black, trim } = m
  const mid = (bedStart + bedEnd) / 2,
    floor = 0.772
  block(body, black, vec(0, floor - 0.029, mid), 1.275, 0.058, 1.727, 0)
  for (const x of steps(12, -0.588, 0.588))
    patch(body, trim, [-1, -0.78, 0.78, 1], [-1, -0.976, 0.976, 1], (u, t) =>
      vec(
        x + 0.032 * u,
        floor + 0.012 * (1 - Math.max(smooth(0.78, 1, Math.abs(u)), smooth(0.976, 1, Math.abs(t)))),
        mid + 0.827 * t,
      ),
    )
  for (const z of [bedStart, bedEnd]) {
    block(body, black, vec(0, 1.039, z + (z < mid ? -0.021 : 0.021)), 1.76, 0.557, 0.046, 0.014)
    for (const x of steps(10, -0.74, 0.74)) block(body, trim, vec(x, 1.036, z), 0.081, 0.436, 0.022, 0)
    block(
      body,
      trim,
      vec(0, 1.324, z + (z < mid ? -0.018 : 0.037)),
      1.702,
      0.027,
      z < mid ? 0.069 : 0.143,
      0.013,
    )
  }
  for (const sign of ends) {
    // Cut away both the floor and wall where they meet the open wheel tub.
    for (const [z0, z1] of [
      [bedStart, a - 0.456],
      [a + 0.456, bedEnd],
    ]) {
      const z = (z0 + z1) / 2
      block(body, black, vec(sign * 0.763, floor - 0.029, z), 0.254, 0.058, z1 - z0, 0)
      block(body, black, vec(sign * 0.883, 0.867, z), 0.082, 0.225, z1 - z0, 0)
      for (const x of [0.686, 0.784])
        block(body, trim, vec(sign * x, floor + 0.006, z), 0.058, 0.012, z1 - z0 - 0.017, 0)
    }
    block(body, black, vec(sign * 0.883, 1.137, mid), 0.082, 0.353, 1.695, 0.013)
    block(body, trim, vec(sign * 0.899, 1.318, mid + 0.019), 0.162, 0.045, 1.79, 0.014)
    for (const x of [0.851, 0.881, 0.911, 0.941])
      block(body, black, vec(sign * x, 1.341, mid + 0.019), 0.009, 0.003, 1.72, 0)
    patch(
      body,
      trim,
      [0, 0.03, 0.13, 0.23, 0.35, 0.99, 1],
      [0, 0.02, 0.08, 0.15, 0.85, 0.92, 0.98, 1],
      (u, v) => {
        const x = Math.min(u / 0.23, 1),
          z = sat((v - 0.15) / 0.7)
        const h = Math.min(x, v / 0.15, (1 - v) / 0.15)
        return vec(
          sign * (0.635 + 0.246 * u * u),
          floor + 0.226 * Math.sqrt(1 - (1 - h) ** 2),
          a + mix(-0.466, 0.466, 0.85 * z + 0.15 * v),
        )
      },
    )
    block(body, trim, vec(0.831 * sign, 1.233, mid), 0.036, 0.048, 1.652, 0.008)
    for (const z of [1.183, 2.565]) {
      block(body, black, vec(0.804 * sign, 1.233, z), 0.039, 0.072, 0.102, 0)
      block(body, trim, vec(0.779 * sign, 1.233, z), 0.021, 0.027, 0.135, 0)
    }
  }
}

type Surface = (u: number, z: number, lift?: number) => Point
function crewCab(body: T.Group, d: Design, m: Palette, top: Surface, at: Side) {
  const logo = graphics(body, at)
  const { paint, trim, glass, black, tail } = m
  const us = steps(20, -1, 1),
    vs = steps(11)
  function roof(u: number, t: number) {
    return vec(
      u * (0.816 + 0.025 * sine(t) + 0.017 * t),
      d.H - 0.037 * (2 * t - 1) ** 2 - 0.036 * u * u - 0.031 * u ** 10,
      mix(-0.865 + 0.084 * u * u, 0.898 - 0.035 * u * u, t),
    )
  }
  function screen(u: number, t: number, back = false) {
    const p = top(0.913 * u, back ? cabEnd - 0.021 * u * u : d.cowl + 0.118 * u * u).lerp(roof(u, +back), t)
    return p.add(vec(0.013 * u * sine(t), 0.015 * sine(t), (back ? 0.012 : -0.021) * sine(t)))
  }
  patch(body, paint, us, 20, roof)
  for (const back of [false, true]) {
    const edge = back ? 0.889 : 0.944,
      col = us.map((u) => edge * u)
    const pane = (u: number, t: number) => screen(u, back ? 0.019 + 0.907 * t : t, back)
    patch(body, glass, col, vs, pane)
    for (const t of [0, 1]) {
      rail(
        body,
        col.map((u) => pane(u, t)),
        0.013,
        black,
      )
      if (back) patch(body, paint, col, 2, (u, v) => pane(u, t).lerp(screen(u, t, true), v))
    }
    for (const sign of ends) {
      patch(body, paint, steps(5, edge * sign, sign), vs, (u, t) => screen(u, t, back))
      rail(
        body,
        vs.map((t) => pane(edge * sign, t)),
        0.011,
        black,
      )
      rail(
        body,
        vs.map((t) => screen(sign, t, back)),
        0.017,
        paint,
      )
      if (!back)
        rail(
          body,
          steps(10, -0.359, 0.378).map((u) =>
            pane(sign * 0.414 + u, 0.064 + 0.063 * u).add(vec(0, 0.008, -0.006)),
          ),
          0.009,
          black,
        )
    }
  }
  for (const v of steps(7, 0.132, 0.795))
    rail(
      body,
      us.map((u) => screen(0.761 * u, v, true).add(vec(0, 0, 0.003))),
      0.0014,
      trim,
    )
  block(body, black, vec(0, 1.868, 0.931), 0.396, 0.074, 0.052, 0.021)
  block(body, tail, vec(0, 1.869, 0.96), 0.26, 0.041, 0.012, 0.005)
  for (const sign of ends) {
    block(body, m.chrome, vec(sign * 0.16, 1.869, 0.96), 0.046, 0.041, 0.012, 0.005)
    rail(
      body,
      steps(24).map((t) => roof(sign * 0.902, t)),
      0.009,
      black,
    )
    const start = (v: number) => screen(sign, v).z,
      end = (v: number) => screen(sign, v, true).z
    function skin(z: number, v: number, off = 0) {
      const t = (z - start(v)) / (end(v) - start(v))
      const foot = top(0.913 * sign, mix(-1.346, cabEnd - 0.021, t))
      return foot
        .lerp(roof(sign, t), v)
        .setZ(z)
        .add(vec(sign * (off + 0.013 * sine(v)), 0.015 * sine(v), 0))
    }
    patch(body, paint, steps(18), vs, (u, v) => skin(mix(start(v), end(v), u), v))
    for (const rear of [false, true]) {
      // Four full-size door lights with a tall rear corner and separate
      // flush black sashes on either side of the central shut line.
      const glassAt = (u: number, t: number) => {
        const v = 0.043 + t * 0.86,
          r = 0.118 * (1 - Math.sqrt(1 - (2 * t - 1) ** 8))
        const left = rear ? pillar + 0.062 + r * 0.32 : start(v) + 0.106 + r
        const right = rear ? end(v) - 0.132 - r : pillar - 0.062 - r * 0.32
        return skin(mix(left, right, u), v, 0.009)
      }
      const along = steps(15)
      patch(body, glass, along, vs, glassAt)
      for (const k of [0, 1]) {
        rail(
          body,
          along.map((u) => glassAt(u, k)),
          0.013,
          black,
        )
        rail(
          body,
          vs.map((v) => glassAt(k, v)),
          0.013,
          black,
        )
      }
    }
    patch(body, black, [-0.072, 0, 0.072], steps(10, 0.023, 0.931), (u, t) => skin(pillar + u, t, 0.017))
    rail(
      body,
      vs.map((t) => skin(pillar, t, 0.021)),
      0.004,
      trim,
    )
    rail(
      body,
      steps(20).map((t) => skin(mix(start(0), end(0), t), 0)),
      0.009,
      paint,
    )
    rail(
      body,
      steps(24).map((t) => roof(sign, t)),
      0.015,
      paint,
    )
    const letters: number[] = []
    const nameplate = patch(body, logo, 6, 3, (u, t) => {
      letters.push(u, 1 - mix(492, 390, t) / 500)
      const v = 0.18 + 0.061 * t
      return skin(end(v) - 0.061 - sign * 0.096 * (u - 0.5), v, 0.007)
    })
    nameplate.geometry.setAttribute('uv', new T.Float32BufferAttribute(letters, 2))
    const mount = skin(-1.1, 0.115, 0.029)
    rail(body, [mount, vec(1.032 * sign, 1.325, -1.11), vec(1.124 * sign, 1.384, -1.09)], 0.033, black)
    const centre = vec(1.118 * sign, 1.423, -1.104)
    const mirror = (a: number, v: number) => {
      const k = Math.sqrt(1 - (1 - v) ** 2),
        x = k * power(Math.cos(a), 0.49)
      return centre
        .clone()
        .add(vec(sign * 0.132 * x, 0.104 * k * power(Math.sin(a), 0.49), 0.161 * (v - 0.62) + 0.025 * x))
    }
    const angles = steps(24, 0, tau)
    patch(body, trim, angles, 8, mirror)
    patch(body, glass, angles, [0, 0.81, 1], (u, v) =>
      centre
        .clone()
        .add(vec(0, 0, 0.076))
        .lerp(mirror(u, 1), v),
    )
    rail(
      body,
      angles.map((u) => mirror(u, 1)),
      0.011,
      black,
    )
  }
}

type Side = (sign: number, z: number, t: number, off?: number) => Point

// One hand-drawn half-fascia texture. The deep grille perimeter, slats,
// hood lip, LED bezels and bumper returns also carry profile geometry.
function truckNose(f: Face, m: Palette, side: Side) {
  const { body, chrome, black } = f,
    { trim } = m
  const turn = solid('#ff962c')
  const c = document.createElement('canvas')
  c.width = c.height = 1024
  const g = c.getContext('2d')!
  const top = 1.324
  g.setTransform(1.024, 0, 0, -1024 / (1000 * (top - f.bottom)), 0, (top * 1024) / (top - f.bottom))
  g.lineCap = g.lineJoin = 'round'
  function grad(a: number, b: number, ...colors: string[]) {
    const ramp = g.createLinearGradient(0, a, 0, b)
    colors.forEach((c, i) => ramp.addColorStop(i / (colors.length - 1), c))
    return ramp
  }
  const metal = (a: number, b: number) =>
    grad(a, b, '#34333f', '#858898', '#292b36', '#e0e6fc', '#949bae', '#474759')
  const dark = '#10101a',
    gray = '#282933',
    snow = '#f5fcff',
    amber = '#ff9f36'
  function draw(d: string | Path2D, fill: string | CanvasGradient, w = 0) {
    const path = typeof d === 'string' ? new Path2D(d) : d
    if (w) {
      g.lineWidth = w
      g.strokeStyle = fill
      g.stroke(path)
    } else {
      g.fillStyle = fill
      g.fill(path)
    }
  }
  function oval(x: number, y: number, rx: number, ry: number, fill: string | CanvasGradient, w = 0) {
    const path = new Path2D()
    path.ellipse(x, y, rx, ry, 0, 0, tau)
    draw(path, fill, w)
  }
  const grille = 'M-70 1184 H476 Q575 1184 553 1096 L481 760 Q469 718 421 718 H-70Z'
  draw(grille, dark)
  draw(grille, dark, 99)
  g.save()
  g.clip(new Path2D(grille))
  // SR5 mesh and the single dark bar behind the emblem.
  for (let row = 0; row < 31; row++) {
    const y = 714 + row * 16
    for (let x = (row % 2) * 33 - 66; x < 590; x += 66) {
      draw('M' + x + ' ' + y + 'l11 16h22l11 -16 -11 -16h-22Z', '#42424b', 4)
      draw('M' + x + ' ' + y + 'l11 16h22', '#686873', 2)
    }
  }
  draw('M-4 933H596V976H-4Z', grad(933, 976, '#101019', '#22222a', '#35353d', '#56565e'))
  g.restore()
  draw(grille, metal(684, 1238), 78)
  draw('M-3 1243 H473 Q529 1243 571 1225 L542 1267 H-3Z', dark)
  for (let x = 16; x <= 540; x += 19) draw('M' + x + ' 1246v16', gray, 5)
  oval(0, 954, 130, 88, dark)
  oval(0, 954, 119, 79, grad(876, 1035, '#22232c', '#070712', '#4a5266', '#10121d'))
  const ring = metal(876, 1034)
  oval(0, 954, 113, 75, ring, 10)
  oval(0, 954, 32, 68, ring, 10)
  oval(0, 981, 86, 27, ring, 9)
  const light = 'M607 1186 H883 Q973 1182 977 1121 L970 865 L894 848 H553Z'
  draw(light, dark, 15)
  draw(light, grad(843, 1184, '#c1cadb', '#2b2c35', '#464656', '#111423', '#b6b8ce'))
  draw('M622 1150H872L882 908H577Z', metal(908, 1150))
  for (const [x, y, r] of [
    [673, 1028, 66],
    [807, 1028, 57],
    [747, 609, 64],
  ]) {
    if (y < 700) {
      draw('M-4 680H490L566 825H964L972 482L841 405H-4Z', metal(411, 817))
      draw('M571 481 L643 711 H894 L893 482Z', dark)
      draw('M598 504 L662 691 H868L862 505Z', grad(500, 677, gray, dark, '#505260'))
    }
    if (y > 700) {
      const cup = 'M' + (x - r) + ' ' + (y + r) + 'h' + 2 * r + 'v-' + 2 * r + 'h-' + 2 * r + 'Z'
      draw(cup, metal(y - r, y + r))
      draw(cup, gray, 7)
      g.save()
      g.clip(new Path2D(cup))
      for (let v = -1; v <= 1; v += 0.333)
        draw(
          'M' + (x + r * v) + ' ' + (y + r) + 'L' + x + ' ' + y + 'L' + (x + r * v) + ' ' + (y - r),
          '#acb6ca',
          4,
        )
      g.restore()
      oval(x, y, r * 0.72, r * 0.71, metal(y - r * 0.71, y + r * 0.71))
      oval(x, y, r * 0.54, r * 0.54, snow)
      draw('M' + (x - 0.47 * r) + ' ' + (y - 7) + 'h' + 0.94 * r, '#cad7ef', 6)
      continue
    }
    oval(x, y, r + 8, r + 8, dark)
    oval(x, y, r, r, metal(y - r, y + r))
    oval(x, y, r * 0.84, r * 0.82, grad(y - r, y + r, '#536178', '#ced7e7', '#fff', '#848a9f', '#3b4055'))
    oval(x, y, r * 0.57, r * 0.53, '#ebf9ff')
    oval(x, y, r * 0.41, r * 0.39, snow)
    draw('M' + (x - r * 0.36) + ' ' + y + 'h' + r * 0.72, snow, 6)
  }
  draw('M900 1143L956 1123L956 891L909 896Z', amber)
  for (let y = 922; y < 1123; y += 18) draw('M911 ' + y + 'h38', '#ffcc70', 5)
  const drl = 'M608 1154 H856 Q878 1154 878 1130 V925 Q878 910 857 910 L589 899'
  draw(drl, '#a8c6ff', 26)
  draw(drl, snow, 15)
  draw('M-8 681 H443L560 497 L491 423 H-8Z', gray)
  draw('M-4 630 H427 L473 478 H-4Z', dark)
  for (let y = 491; y < 628; y += 27) draw('M-8 ' + y + 'h433', gray, 10)
  draw('M-8 443 H930L864 335H-8Z', grad(332, 442, dark, gray, dark))
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  const mat = new T.MeshBasicMaterial({ map, alphaTest: 0.32 })
  const uv: number[] = []
  const grid = f.xs
    .slice(1)
    .reverse()
    .map((x) => -x)
    .concat(f.xs)
  const art = patch(body, mat, grid, f.ys, (u, v) => {
    const p = f.edge(u, v)
    uv.push(Math.abs(u), (p.y - f.bottom) / (top - f.bottom))
    p.z -= 0.005
    return p
  })
  art.geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  const ribs = [
    [0, 1.223],
    [0.482, 1.223],
    [0.543, 1.215],
    [0.579, 1.186],
    [0.596, 1.147],
    [0.594, 1.109],
    [0.522, 0.766],
    [0.502, 0.717],
    [0.471, 0.688],
    [0.43, 0.677],
    [0, 0.677],
  ]
  for (const s of ends) {
    f.line(
      ribs.map(([x, y]) => [s * x, y]),
      0.009,
      chrome,
      0.013,
    )
    for (const y of [0.785, 0.878, 0.971, 1.064, 1.148])
      patch(body, trim, 7, [0, 0.42, 1], (u, v) =>
        f.at(s * mix(0.129, 0.423 + (y - 0.78) * 0.209, u), y - 0.009 * v, 0.008 + 0.009 * sine(v)),
      )
    f.line(
      [
        [0.557 * s, 0.844],
        [0.891 * s, 0.844],
        [0.97 * s, 0.857],
      ],
      0.006,
      black,
      0.009,
    )
    const wrap = (a: number, b: number, len: number, off: number, mat: T.Material) =>
      patch(body, mat, 9, 4, (u, v) => {
        const y = mix(a, b, v)
        const t = (y - f.bottom) / (f.rim(0.97) - f.bottom)
        return side(s, -f.L + u * len * (1 - 0.26 * v - 0.15 * (2 * v - 1) ** 4), t, off).add(
          vec(0, 0, -off * (1 - u)),
        )
      })
    wrap(0.863, 1.173, 0.273, 0.006, black)
    wrap(0.876, 1.165, 0.255, 0.01, chrome)
    wrap(0.889, 1.135, 0.155, 0.014, turn)
  }
}

// A small decal sheet for the door script, engine plate and bedside striping.
function graphics(body: T.Group, at: Side) {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 500
  const g = c.getContext('2d')!
  g.textAlign = 'center'
  g.lineJoin = 'round'
  const metal = g.createLinearGradient(0, 0, 0, 95)
  for (const [t, col] of [
    [0, '#ffffff'],
    [0.46, '#b0b7c8'],
    [0.52, '#666277'],
    [0.84, '#fff6e3'],
  ] as const)
    metal.addColorStop(t, col)
  function label(
    text: string,
    x: number,
    y: number,
    w: number,
    size: number,
    ink: string | CanvasGradient,
    slant = false,
  ) {
    g.save()
    g.font = (slant ? 'italic ' : '') + '900 ' + size + 'px Arial'
    g.translate(x, y)
    g.scale(w / g.measureText(text).width, 1)
    g.lineWidth = 8
    g.strokeStyle = '#151421'
    g.strokeText(text, 0, 2)
    g.fillStyle = ink
    g.fillText(text, 0, 0)
    g.restore()
  }
  label('T U N D R A', 256, 81, 483, 84, metal)
  label('i-FORCE', 165, 148, 283, 49, '#eeeeef', true)
  label('5.7L', 165, 205, 278, 70, '#fc4136', true)
  label('V8', 403, 199, 179, 107, '#dbe0ec', true)
  label('TRD', 163, 310, 291, 96, '#e22a20', true)
  label('4×4', 413, 310, 165, 92, '#d6d4d8', true)
  label('O F F   R O A D', 254, 368, 439, 63, '#39383c', true)
  label('SR5', 256, 478, 455, 101, '#d8d9e0', true)
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  const decal = new T.MeshBasicMaterial({ map, alphaTest: 0.29 })
  for (const s of ends)
    for (const [z, y, w, h, start, end] of [
      [-1.037, 0.579, 0.387, 0.065, 0, 96],
      [-1.175, 1.04, 0.196, 0.069, 96, 218],
      [2.236, 1.169, 0.487, 0.118, 222, 384],
    ]) {
      const uv: number[] = []
      const panel = patch(body, decal, 9, 4, (u, v) => {
        uv.push(u, 1 - mix(end, start, v) / 500)
        return at(s, z - s * w * (u - 0.5), y + h * (v - 0.5), 0.006)
      })
      panel.geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    }
  return decal
}

export function tundraRear(f: Face, t: Trim): [number, number] {
  const { body, black, chrome } = f
  const { tail, red, deep, white, graphite, smoked } = t
  // Red lenses continue onto the bedsides. The clear insert faces aft.
  // Use indexed strips for the wide chrome and plastic bumper caps.
  const stripe = (
    s: number,
    mat: T.Material,
    left: number,
    right: number,
    top: number,
    bottom: number,
    depth: number,
  ) => {
    patch(body, mat, steps(right - left > 0.34 ? 16 : 9, left, right), 5, (x, v) =>
      f.at(s * x, f.top - mix(top, bottom, v), depth),
    )
  }
  for (const s of ends) {
    stripe(s, black, 0, 0.97, 0.591, 0.978, 0.009)
    stripe(s, chrome, 0.267, 0.97, 0.633, 0.863, 0.013)
    stripe(s, graphite, 0.268, 0.97, 0.609, 0.643, 0.024)
    stripe(s, graphite, 0, 0.959, 0.859, 0.938, 0.013)
    stripe(s, black, 0.749, 0.971, 0.048, 0.576, 0.008)
    stripe(s, red, 0.759, 0.975, 0.062, 0.565, 0.014)
    stripe(s, deep, 0.774, 0.971, 0.079, 0.507, 0.019)
    stripe(s, chrome, 0.778, 0.931, 0.238, 0.372, 0.022)
    stripe(s, white, 0.793, 0.91, 0.252, 0.352, 0.026)
    stripe(s, chrome, 0.8, 0.901, 0.298, 0.309, 0.029)
    for (const y of [0.273, 0.333])
      f.line(
        [
          [s * 0.795, f.top - y],
          [s * 0.909, f.top - y],
        ],
        0.004,
        white,
        0.03,
      )
    stripe(s, red, 0.787, 0.951, 0.514, 0.55, 0.026)
    for (const y of [0.111, 0.398]) {
      stripe(s, red, 0.793, 0.925, y - 0.013, y + 0.086, 0.027)
      stripe(s, tail, 0.803, 0.906, y + 0.002, y + 0.066, 0.031)
      for (const v of [0.007, 0.024, 0.041, 0.058])
        f.line(
          [
            [s * 0.801, f.top - y - v],
            [s * 0.91, f.top - y - v],
          ],
          0.0037,
          t.glint,
          0.034,
        )
    }
    f.line(
      [
        [s * 0.748, 1.314],
        [s * 0.746, 0.775],
        [s * 0.706, 0.746],
        [0, 0.746],
      ],
      0.005,
      black,
      0.01,
    )
    f.line(
      [
        [s * 0.753, 1.289],
        [s * 0.948, 1.278],
      ],
      0.005,
      black,
      0.007,
    )
    f.line(
      [
        [0, 1.286],
        [s * 0.726, 1.286],
      ],
      0.009,
      black,
      0.022,
    )
    f.line(
      [
        [0.278 * s, 0.708],
        [0.82 * s, 0.709],
        [0.967 * s, 0.719],
      ],
      0.006,
      smoked,
      0.023,
    )
    f.line(
      [
        [0, 0.961],
        [s * 0.59, 0.958],
        [s * 0.736, 0.94],
      ],
      0.005,
      f.paint,
      0.011,
    )
    f.line(
      [
        [0, 0.926],
        [s * 0.59, 0.923],
        [s * 0.736, 0.908],
      ],
      0.004,
      f.paint,
      0.012,
    )
    const wrap = (mat: T.Material, y0: number, y1: number, extent: number, off: number) => {
      patch(body, mat, 8, 5, (u, v) => {
        const y = mix(y0, y1, v),
          p = f.at(0.97 * s, y)
        p.x += s * mix(0.001, off, smooth(0, 0.41, u))
        p.z += off - u * (extent - 0.082 * (y - 0.754) - 0.014 * (2 * v - 1) ** 6)
        return p
      })
    }
    wrap(black, 0.751, 1.275, 0.24, 0.011)
    wrap(red, 0.762, 1.26, 0.235, 0.014)
    wrap(deep, 0.818, 1.251, 0.221, 0.019)
    for (const h of [0.89, 1.18]) {
      wrap(red, h - 0.054, h + 0.052, 0.169, 0.021)
      rail(body, [vec(s * 1.005, h, 2.636), vec(s * 1.009, h, 2.704), vec(s * 1.002, h, 2.719)], 0.006, red)
    }
  }
  t.well(0.743, 0.25, false)
  block(body, black, vec(0, 0.364, 2.819), 0.148, 0.109, 0.156, 0.012)
  block(body, smoked, vec(0, 0.364, 2.895), 0.095, 0.086, 0.018, 0.007)
  block(body, black, vec(0, 0.364, 2.903), 0.061, 0.057, 0.009, 0)
  block(body, black, vec(0, 1.189, 2.853), 0.335, 0.084, 0.046, 0.018)
  block(body, graphite, vec(0, 1.196, 2.878), 0.232, 0.032, 0.017, 0.008)
  t.disk(0.137, 0.149, 0.012, chrome, 0.026)
  t.badge('4×4', -0.58, 0.503, 0.142, 0.068, true)
  t.badge('T U N D R A', 0, 0.479, 0.741, 0.106, false)
  // Single right-side exhaust under the rear fender.
  rail(body, [vec(0.582, 0.369, 2.105), vec(0.714, 0.35, 2.348), vec(0.948, 0.337, 2.422)], 0.047, chrome)
  const bore = mesh(body, new T.CircleGeometry(0.04, 18), black, vec(0.95, 0.337, 2.422))
  bore.rotation.y = 1.268
  return [0.846, 0.149]
}
