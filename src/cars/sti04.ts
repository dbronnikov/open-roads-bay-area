import * as T from 'three'
import { mix, smooth, type Design } from './shape'
import { type Palette } from './finish'
import { vec, patch, rail, block, steps } from './surface'
import { axleFit } from './axles'
import { lenses } from './sti04Lamps'

const sides = [-1, 1]
const bell = (x: number) => Math.exp(-x * x)
const curve = (x: number) => Math.sin(Math.PI * x)
type Bonnet = (u: number, z: number, lift?: number) => T.Vector3

// The raised intake is open at the front. The top surface rolls down over
// the two cheeks and returns to the sheet at the base of the windshield.
export function sti04Scoop(body: T.Group, top: Bonnet, paint: T.Material, dark: T.Material) {
  const us = steps(28, -1, 1)
  const at = (u: number, t: number, inset = 0) => {
    const z = -1.591 + 0.438 * t + 0.045 * u * u - 0.019 * bell(t / 0.18)
    const p = top(u * (0.391 - 0.047 * t), z, 0.002)
    const fall = (1 - 0.88 * t ** 1.47) * (1 - smooth(0.78, 1, t))
    p.y += (0.109 + 0.009 * curve(t) - 0.011 * u * u - 0.086 * u ** 10) * fall - inset
    return p
  }
  patch(body, paint, us, 14, at)
  patch(body, dark, us, [0, 1], (u, v) => {
    const p = at(u, 0, 0.005).add(vec(0, 0, 0.006))
    return p.lerp(top(0.402 * u, p.z, 0.003), v)
  })
  rail(
    body,
    us.map((u) => at(u, 0, 0.003)),
    0.008,
    paint,
  )
  for (const u of [-0.43, 0, 0.43]) {
    const p = at(u, 0)
    p.z += 0.011
    rail(body, [p, top(0.402 * u, p.z, 0.004)], 0.003, dark)
  }
  for (const sign of sides) {
    patch(body, paint, steps(14), [0, 1], (t, v) => {
      const p = at(sign, t)
      return p.lerp(top(sign * (0.417 - 0.073 * t), p.z, 0.002), v)
    })
    rail(
      body,
      steps(29, -2.2075, -1.029).map((z) => top(sign * (0.818 - 0.04 * smooth(-1.66, -2.2075, z)), z, 0.002)),
      0.0027,
      dark,
    )
  }
  rail(
    body,
    us.map((u) => top(0.81 * u, -1.101 + 0.078 * u * u, 0.003)),
    0.0035,
    dark,
  )
}

// Parametric GD saloon. Local Z grows toward the trunk. End patches turn
// through 90 degrees and meet the flanks ahead of and behind the axle cuts.
export function sti04(body: T.Group, d: Design, m: Palette) {
  const { paint, chrome, gap, trim, black } = m
  const { L } = d
  const front = axleFit(d.spec, true),
    rear = axleFit(d.spec, false)
  const end = 1.776
  const lettering = document.createElement('canvas')
  lettering.width = 512
  lettering.height = 32
  const ctx = lettering.getContext('2d')!
  ctx.font = 'bold italic 23px Arial'
  ctx.fillStyle = '#cdc6b2'
  ctx.fillText('SUBARU TECNICA INTERNATIONAL', 3, 26, 443)
  ctx.fillStyle = '#df2b55'
  ctx.font = 'bold italic 30px Arial'
  ctx.fillText('STi', 453, 27, 56)
  const doorMap = new T.CanvasTexture(lettering)
  doorMap.colorSpace = T.SRGBColorSpace
  const script = new T.MeshBasicMaterial({ map: doorMap, alphaTest: 0.34, alphaToCoverage: true })
  const center = (z: number) => 0.915 - 0.077 * smooth(-0.96, -end, z) + 0.091 * smooth(-0.68, 1.64, z)
  const shoulder = (z: number) => 0.866 - 0.049 * smooth(-0.86, -end, z) + 0.068 * smooth(-0.88, 1.65, z)
  const width = (z: number) => 0.815 + 0.014 * bell((z - front.z) / 0.56) + 0.024 * bell((z - rear.z) / 0.57)
  const bottom = (z: number) => 0.181 + 0.052 * smooth(1.32, 1.76, z)
  const axle = (z: number) => (z < 0 ? front : rear)
  // FS-2 and RS-2 specify axle center to arch crown. Keep horizontal
  // cut widths independent of the vertical radii at both ends.
  const lipR = 0.374
  const rise = (z: number) => z < 0 ? 0.386 : 0.366
  const hubY = (z: number) => axle(z).radius + (z < 0 ? 0.00068 : 0.00218)
  function side(sign: number, z: number, y: number, offset = 0) {
    const a = axle(z)
    const t = (y - bottom(z)) / (shoulder(z) - bottom(z))
    const lip = Math.hypot(z - a.z, Math.max(0, y - hubY(z)) * lipR / rise(z)) - lipR
    const arch =
      smooth(end, end - 0.071, Math.abs(z)) *
      (0.032 + 0.009 * Number(z < 0)) *
      (1 - smooth(0.029, 0.132, lip)) *
      (1 - smooth(0.79, 0.975, t))
    const skirt = 0.042 * smooth(0.27, 0, t)
    const section = 0.011 * curve(t) + 0.018 * bell((t - 0.741) / 0.27) - 0.009 * bell((t - 0.348) / 0.19)
    const x = width(z) + arch + section * (1 - smooth(0.87, 1, t)) - skirt
    return vec(sign * (Math.min(0.864, x) + offset), y, z)
  }
  const bonnet = (u: number, z: number) => {
    const x = Math.abs(u)
    const r =
      (0.016 * bell((x - 0.773) / 0.17) - 0.009 * bell((x - 0.537) / 0.108)) * smooth(-0.82, -1.34, z)
    return (
      center(z) - 0.018 * x * x + r * (1 - smooth(0.88, 1, x)) + (shoulder(z) - center(z) + 0.018) * x ** 12
    )
  }
  // z is the nominal longitudinal station. At the bumpers it sweeps
  // back with the leading edge, including the raised outer headlight.
  function edge(sign: number, u: number, y: number, lift = 0) {
    const x = Math.abs(u),
      back = sign > 0
    const cut = back
      ? 0.081 * smooth(0.513, 0.612, y) + 0.038 * smooth(0.864, 1.005, y) + 0.092 * smooth(0.387, 0.226, y)
      : 0.043 * smooth(0.473, 0.578, y) + 0.048 * smooth(0.59, 0.748, y) + 0.019 * smooth(0.231, 0.146, y)
    const plate = back ? 0.044 * smooth(0.34, 0.219, x) * smooth(0.227, 0.28, y) * smooth(0.495, 0.438, y) : 0
    const plane =
      (L - 0.0038 - cut - plate) * (1 - x ** 9) + end * x ** 9 - (back ? 0.118 : 0.145) * x * x * (1 - x ** 7)
    const sx = side(1, sign * end, y).x
    return vec(
      (sx + lift * x ** 5) * u * (1 + (x ** 3 - x ** 6) / 3),
      y,
      sign * (plane + lift * (1 - x ** 7)),
    )
  }
  function edgeY(sign: number, u: number) {
    const x = Math.abs(u)
    return (
      mix(sign > 0 ? 1.009 : 0.745, shoulder(end * sign), x ** 3) +
      (sign > 0 ? 0.011 : 0.033) * bell((x - 0.735) / 0.182) * (1 - x ** 8)
    )
  }
  function top(u: number, z: number, lift = 0) {
    const sign = z < 0 ? -1 : 1,
      s = Math.min(end, Math.abs(z)) * sign
    const p = vec(width(s) * u, bonnet(u, s), s)
    if (Math.abs(z) > end) {
      const t = (Math.abs(z) - end) / (L - end)
      p.lerp(edge(sign, u, edgeY(sign, u)), t)
      p.y += (sign < 0 ? 0.011 : 0.016) * curve(t) * (1 - u ** 6)
    }
    p.y += lift
    return p
  }
  const us = steps(44, -1, 1)
  patch(
    body,
    paint,
    us,
    [...steps(8, -L, -end).slice(0, -1), ...steps(52, -end, end), ...steps(8, end, L).slice(1)],
    top,
  )
  sti04Scoop(body, top, paint, gap)
  for (const sign of sides) {
    const zs = steps(50, -end, end)
    for (const a of [front, rear]) {
      for (const theta of steps(26, 0, Math.PI)) zs.push(a.z + lipR * Math.cos(theta))
      for (const k of sides) for (const v of [0.014, 0.031, 0.061, 0.098]) zs.push(a.z + k * (lipR + v))
    }
    const stations = zs.sort((a, b) => a - b).filter((v, i, x) => !i || v - x[i - 1] > 0.0002)
    const low = (z: number) => {
      const a = axle(z),
        dz = Math.abs(z - a.z)
      const arch = hubY(z) + rise(z) * Math.sqrt(Math.max(0, 1 - (dz / lipR) ** 2))
      return mix(bottom(z), arch, smooth(lipR + 0.014, lipR, dz))
    }
    const levels = [
      0, 0.033, 0.095, 0.18, 0.27, 0.36, 0.45, 0.54, 0.63, 0.72, 0.81, 0.87, 0.92, 0.96, 0.984, 1,
    ]
    const flank = patch(body, paint, stations, levels, (z, t) => side(sign, z, mix(low(z), shoulder(z), t)))
    // Independent derivatives on the *uncut* side prevent the normals
    // above the wheel from following the steep triangulation at the gap.
    const { position, normal } = flank.geometry.attributes
    for (let i = 0; i < position.count; i++) {
      const y = position.getY(i),
        z = position.getZ(i)
      const dz = side(sign, z + 0.001, y).sub(side(sign, z - 0.001, y))
      const dy = side(sign, z, y + 0.001).sub(side(sign, z, y - 0.001))
      const n = dy.cross(dz).normalize()
      normal.setXYZ(i, n.x, n.y, n.z)
    }
    patch(body, black, stations, [0, 0.6, 1], (z, t) => {
      const p = side(sign, z, low(z))
      p.x = mix(p.x, sign * 0.51, Math.min(1, t / 0.6))
      p.y = mix(p.y, bottom(z), smooth(0.6, 1, t))
      return p
    })
    for (const a of [front, rear]) {
      patch(body, paint, steps(34, 0, Math.PI), [0, 0.18, 0.58, 1], (ang, t) => {
        const r = lipR + 0.024 * t
        return side(sign, a.z + r * Math.cos(ang), hubY(a.z) + (rise(a.z) + 0.024 * t) * Math.sin(ang), 0.001 + 0.003 * curve(t))
      })
    }
    // Deep sill extension, raised door protector and four separate door cuts.
    const skirt = steps(18, front.z + 0.382, rear.z - 0.382)
    patch(body, paint, skirt, [0, 0.08, 0.29, 0.54, 0.76, 0.94, 1], (z, t) =>
      vec(sign * (0.779 + 0.072 * Math.sin(Math.PI * t) ** 0.47 + 0.01 * z * z), 0.146 + 0.119 * t, z),
    )
    rail(
      body,
      skirt.map((z) => vec(sign * (0.84 + 0.01 * z * z), 0.171, z)),
      0.005,
      trim,
    )
    for (const z of [skirt[0], skirt.at(-1)!])
      block(body, paint, vec(sign * 0.808, 0.205, z), 0.081, 0.111, 0.026)
    patch(body, paint, steps(25, -0.831, 0.877), [0, 0.25, 0.64, 1], (z, t) => {
      const fade = smooth(-0.831, -0.78, z) * smooth(0.877, 0.647, z)
      return side(sign, z, 0.472 + 0.038 * t * fade + 0.017 * z, 0.002 + fade * 0.015 * curve(t))
    })
    // Metallic door script and pink monogram just beneath the rubbing strip.
    const coords: number[] = []
    const label = patch(body, script, 12, 1, (u, t) => {
      const z = -0.635 - 0.309 * sign * (u - 0.5)
      coords.push(u, t)
      return side(sign, z, 0.447 + 0.017 * z + 0.019 * t, 0.003)
    })
    label.geometry.setAttribute('uv', new T.Float32BufferAttribute(coords, 2))
    for (const z0 of [-0.856, 0.16, 1.088]) {
      const seam = steps(28).map((t) => {
        const y = mix(0.247, shoulder(z0), t)
        const z =
          z0 === 1.088
            ? Math.min(
                1.088,
                rear.z -
                  Math.sqrt(Math.max(0, 0.424 ** 2 - Math.max(0, y - 0.31) ** 2)) -
                  0.018 -
                  0.05 * smooth(0.61, 0.697, y),
              )
            : z0
        const fit = z0 === 1.088 ? mix(z, 1.088, smooth(0.561, 0.744, y)) : z + 0.035 * smooth(0.72, 1, t)
        return side(sign, fit, y, 0.003)
      })
      const z = seam.at(-1)!.z
      seam.push(...steps(5, 1, 0.908).map((u) => top(sign * u, z, 0.003)))
      rail(body, seam, 0.0028, gap)
    }
    for (const z of [-0.026, 0.916]) {
      const y = 0.786 + 0.025 * z
      block(body, gap, side(sign, z, y, 0.004), 0.022, 0.063, 0.134, 0.021)
      block(body, paint, side(sign, z, y + 0.003, 0.013), 0.032, 0.027, 0.151, 0.01)
      if (z < 0 && sign < 0) block(body, chrome, side(sign, z + 0.078, y, 0.028), 0.006, 0.015, 0.015, 0.006)
    }
    if (sign > 0) {
      rail(
        body,
        steps(32, 0, Math.PI * 2).map((a) => {
          const f = (x: number) => Math.sign(x) * Math.abs(x) ** 0.4
          return side(sign, 1.563 + 0.108 * f(Math.cos(a)), 0.801 + 0.087 * f(Math.sin(a)), 0.003)
        }),
        0.0026,
        gap,
      )
    }
    rail(
      body,
      steps(15, -end, -1.619).map((z) => side(sign, z, 0.536, 0.002)),
      0.003,
      gap,
    )
    rail(
      body,
      steps(14, 1.57, end).map((z) => side(sign, z, mix(0.565, 0.596, smooth(1.65, end, z)), 0.003)),
      0.003,
      gap,
    )
    rail(
      body,
      steps(12, 1.39, L).map((z) => top(sign * 0.638, z, 0.0025)),
      0.003,
      gap,
    )
  }
  block(body, black, vec(0, 0.234, 0), 1.15, 0.108, 3.938, 0.02)
  for (const sign of sides) {
    const low = sign > 0 ? 0.232 : 0.146
    const ys = steps(34)
    const panel = (u: number, v: number, offset = 0) =>
      edge(sign, u, mix(mix(low, bottom(sign * end), u ** 6), edgeY(sign, u), v), offset)
    const ts = steps(72, -1, 1)
    patch(body, paint, ts, ys, panel)
    patch(body, black, ts, 1, (u, v) => panel(u, 0).lerp(vec(0.58 * u, low + 0.036 * u ** 4, 1.78 * sign), v))
    lenses(body, sign, ts, ys, panel, edge, m)
    for (const k of sides)
      rail(
        body,
        steps(20, sign < 0 ? 0.529 : 0.489, 1).map((u) => edge(sign, u * k, sign < 0 ? 0.536 : 0.596, 0.003)),
        0.0027,
        gap,
      )
    if (sign < 0) {
      block(body, paint, vec(0, 0.451, -2.1915), 0.405, 0.045, 0.027, 0.008)
      block(body, paint, vec(0, 0.429, -2.1915), 0.286, 0.037, 0.027, 0.007)
      for (const x of [-0.116, 0.116]) block(body, trim, vec(x, 0.43, -2.2055), 0.012, 0.012, 0.004, 0.004)
      // The corner spats step down below the center of the front bumper.
      for (const k of sides) {
        patch(body, paint, steps(16, 0.561, 0.996), [0, 0.2, 0.67, 1], (u, t) =>
          edge(sign, k * u, 0.145 + 0.070 * t + 0.018 * smooth(0.89, 1, u), 0.003 + 0.014 * curve(t)),
        )
        patch(body, paint, steps(10, 0.878, 0.999), [0, 0.19, 0.57, 1], (u, t) => {
          const p = edge(sign, k * u, 0.253 + 0.048 * t + 0.019 * smooth(0.878, 1, u), 0.002)
          p.x += k * 0.026 * curve(t) * curve((u - 0.878) / 0.121)
          return p
        })
      }
    }
  }
  // Single polished exhaust on the driver side.
  const ring = steps(24, 0, 2 * Math.PI)
  const pipe = (a: number, t: number) =>
    vec(-0.486 + 0.055 * Math.sin(a), 0.265 + 0.055 * Math.cos(a), 2.04 + 0.146 * t)
  patch(body, chrome, ring, 1, pipe)
  patch(body, black, ring, [0, 1], (a, t) => vec(-0.486, 0.265, 2.176).lerp(pipe(a, 1), t))
  rail(
    body,
    ring.map((a) => pipe(a, 1)),
    0.004,
    chrome,
  )
  greenhouse(body, m, top)
  wing(body, m, top)
  return { top, halo: (sign: number) => edge(1, sign * 0.738, 0.698, 0.059) }
}

function greenhouse(body: T.Group, m: Palette, top: Bonnet) {
  const { paint, glass, trim, black, gap } = m
  const cross = steps(30, -1, 1)
  const roof = (u: number, v: number) => {
    const k = curve(v)
    return vec(
      u * (0.627 + 0.028 * k - 0.032 * v),
      1.43 - 0.051 * (2 * v - 1) ** 2 - 0.032 * u * u - 0.022 * u ** 8,
      mix(-0.428 + 0.089 * u * u, 0.849 - 0.086 * u * u, v),
    )
  }
  patch(body, paint, cross, 20, roof)
  function pane(u: number, t: number, back: number) {
    const base = top(u * 0.91, back ? 1.51 - 0.123 * u * u : -1.108 + 0.218 * u * u)
    return base
      .lerp(roof(u, back), t)
      .add(vec(0.015 * u * curve(t), 0.023 * curve(t), (back ? 0.013 : -0.033) * curve(t)))
  }
  for (const back of [0, 1]) {
    const cut = back ? 0.909 : 0.952
    patch(body, glass, steps(30, -cut, cut), 16, (u, v) => pane(u, v, back))
    for (const k of sides) {
      patch(body, paint, steps(4, cut * k, k), 16, (u, v) => pane(u, v, back))
      rail(
        body,
        steps(16).map((v) => pane(k * cut, v, back)),
        0.009,
        black,
      )
      rail(
        body,
        steps(16).map((v) => pane(k, v, back)),
        0.013,
        paint,
      )
    }
    for (const v of [0, 1])
      rail(
        body,
        cross.map((u) => pane(u * cut, v, back)),
        0.009,
        black,
      )
    if (back)
      for (const v of steps(7, 0.136, 0.846))
        rail(
          body,
          cross.map((u) => pane(u * 0.859, v, 1).add(vec(0, 0.002, 0.002))),
          0.0012,
          trim,
        )
    else
      for (const k of sides)
        rail(
          body,
          steps(18, -0.411, 0.34).map((u) =>
            pane(u + k * 0.448, 0.06 + 0.077 * u, 0).add(vec(0, 0.007, -0.006)),
          ),
          0.008,
          trim,
        )
  }
  for (const k of sides) {
    function panel(u: number, t: number, lift = 0) {
      const a = pane(k, t, 0),
        b = pane(k, t, 1)
      const foot = top(k * 0.91, mix(-0.89, 1.387, u))
      const p = foot.lerp(roof(k, u), t)
      p.z = mix(a.z, b.z, u)
      p.x += k * (lift + (0.015 + 0.012 * curve(u)) * curve(t))
      p.y += 0.023 * curve(t)
      return p
    }
    const low = 0.047,
      high = 0.91
    function limits(t: number) {
      const a = pane(k, t, 0).z,
        b = pane(k, t, 1).z
      const q = Math.max(-1, Math.min(1, (2 * (t - low)) / (high - low) - 1))
      const r = 1 - Math.sqrt(1 - q ** 8)
      return [(0.036 + 0.047 * r) / (b - a), 1 - (0.192 - 0.082 * t + 0.062 * r + 0.024 * curve(t)) / (b - a)]
    }
    const ts = steps(20, low, high)
    const paneAt = (u: number, t: number) => panel(mix(limits(t)[0], limits(t)[1], u), t)
    patch(body, glass, 28, ts, paneAt)
    patch(body, paint, 28, [0, low], panel)
    patch(body, paint, 28, [high, 0.965, 1], panel)
    patch(body, paint, 3, ts, (u, t) => panel(u * limits(t)[0], t))
    patch(body, paint, 8, ts, (u, t) => panel(mix(limits(t)[1], 1, u), t))
    for (const i of [0, 1]) {
      rail(
        body,
        steps(30).map((u) => paneAt(u, i ? high : low)),
        i ? 0.014 : 0.011,
        black,
      )
      rail(
        body,
        ts.map((t) => paneAt(i, t)),
        0.011,
        black,
      )
      rail(
        body,
        steps(24).map((v) => roof(0.919 * k, v)),
        0.005,
        gap,
      )
    }
    const strip = (x: number, t: number) => {
      const a = pane(k, t, 0),
        b = pane(k, t, 1)
      return panel((0.191 + 0.045 * t + x - a.z) / (b.z - a.z), t, 0.006)
    }
    patch(body, black, [-0.033, 0, 0.034], ts, strip)
    rail(
      body,
      ts.map((t) => strip(0, t)),
      0.0032,
      trim,
    )
    patch(body, black, 5, 6, (u, v) => panel((0.022 + 0.078 * u) * (1 - v), low + 0.312 * v, 0.008))
    // Painted teardrop pod on a short satin black plinth.
    const mount = panel(0.057, 0.138)
    const center = mount.clone().add(vec(0.168 * k, 0.046, 0.022))
    rail(body, [mount, mount.clone().add(vec(0.075 * k, 0, 0)), center], 0.029, black)
    const angles = steps(20, 0, Math.PI * 2)
    const pod = (a: number, v: number) => {
      const f = (n: number) => Math.sign(n) * Math.abs(n) ** 0.747
      const r = Math.sqrt(1 - (v - 1) ** 2)
      const x = f(Math.cos(a)) * r
      return center
        .clone()
        .add(vec(k * x * 0.112, 0.066 * r * f(Math.sin(a)) + 0.008 * x, 0.134 * (v - 0.59) + x * 0.033))
    }
    patch(body, paint, angles, 8, pod)
    patch(body, glass, angles, [0, 0.87, 1], (a, t) =>
      center
        .clone()
        .add(vec(0, 0, 0.057))
        .lerp(pod(a, 1), t),
    )
    rail(
      body,
      angles.map((a) => pod(a, 1)),
      0.006,
      black,
    )
  }
}

function wing(body: T.Group, m: Palette, top: Bonnet) {
  const { paint, tail, black } = m
  // Upper foil arches toward the center. A lower bridge joins both
  // rising endplates to the trailing edge of the deck.
  const profile = steps(16, 0, Math.PI * 2)
  const blade = (x: number, a: number, high: boolean) => {
    const w = high ? 0.632 : 0.655
    const y = high ? 1.262 - 0.018 * x * x : 1.029 - 0.009 * x * x
    const chord = high ? 0.108 + 0.019 * x * x : 0.136
    return vec(
      w * x,
      y + (high ? 0.016 : 0.027) * Math.sin(a) + 0.015 * Math.cos(a),
      (high ? 2.046 : 1.978) + chord * Math.cos(a) - 0.033 * x * x,
    )
  }
  for (const high of [false, true]) patch(body, paint, steps(24, -1, 1), profile, (u, a) => blade(u, a, high))
  for (const k of sides) {
    const post = (a: number, t: number) => {
      const f = (v: number) => Math.sign(v) * Math.abs(v) ** 0.364
      const x = 0.63 - 0.025 * t + (0.061 - 0.026 * t) * f(Math.cos(a))
      const z = 1.944 + 0.062 * t + (0.195 - 0.08 * t) * f(Math.sin(a))
      return vec(k * x, mix(top((k * x) / 0.85, z).y - 0.013, 1.258, t), z)
    }
    patch(body, paint, profile, 8, post)
    for (const i of [0, 1])
      patch(body, paint, profile, [0, 1], (a, t) => post(a, i).lerp(post(a + Math.PI, i), 0.5 * t))
    rail(
      body,
      profile.map((a) => post(a, 1)),
      0.009,
      paint,
    )
  }
  // The production stop strip is in the lower bridge, just above SUBARU.
  const span = steps(12, -0.254, 0.254)
  rail(
    body,
    span.map((x) => blade(x, 0, false)),
    0.012,
    black,
  )
  rail(
    body,
    span.map((x) => blade(x, 0, false).add(vec(0, 0, 0.006))),
    0.009,
    tail,
  )
}
