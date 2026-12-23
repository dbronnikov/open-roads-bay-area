import * as T from 'three'
import type { Face } from './face'
import type { Trim } from './rear'
import { type Palette } from './finish'
import { mix, smooth, sat, type Design } from './shape'
import { glazing } from './coachwork'
import { block, patch, rail, steps, vec } from './surface'
import { axleFit } from './axles'
import { crownOptics } from './crownOptics'

// Short-wheelbase P7E. Metres in the visual body frame, positive Z aft.
// Evaluate the flank on the continuous blank before cutting either opening.
export function crownBody(body: T.Group, d: Design, m: Palette, front: Face, rear: Face) {
  const { black, chrome, paint, trim, gap } = m
  const { L, W } = d
  const sill = 0.192
  const clearance = (z: number) => (z < 0 ? 0.082 : 0.057)
  const axles = [axleFit(d.spec, true), axleFit(d.spec, false)]
  const bell = (x: number) => Math.exp(-x * x)
  const half = (z: number) => (z < 0 ? front : rear)
  const end = (z: number) => sat((Math.abs(z) - (z < 0 ? 2.12 : 1.91)) / (L - (z < 0 ? 2.12 : 1.91)))
  const wheel = (z: number) => axles[+(z > 0)]
  const width = (z: number) => 0.939 + 0.014 * bell((z + 1.68) / 0.696) + 0.014 * bell((z - 1.42) / 0.834)
  function top(u: number, z: number, lift = 0) {
    const v = Math.abs(u),
      a = end(z),
      rim = half(z).edge(0.97 * u, 1)
    const bonnet = smooth(-1.12, -2.9, z)
    const bonnetBead = 0.016 * smooth(0.52, 0.425, v) * smooth(-1.05, -1.35, z) * smooth(-L, -2.438, z)
    const y =
      0.868 +
      0.096 * smooth(-0.33, 2.03, z) -
      0.085 * bonnet +
      bonnetBead -
      0.011 * v * v -
      0.065 * smooth(0.76, 1.082, v) ** 1.7 +
      0.028 * bell((z + 1.72) / 0.475) * smooth(0.56, 0.82, v)
    return vec(
      mix(width(z) * u, rim.x, a ** 3),
      mix(y, rim.y, a ** 2) + lift,
      z + (rim.z - Math.sign(z) * L) * a,
    )
  }
  function side(s: number, z: number, t: number, offset = 0) {
    const a = end(z),
      f = half(z),
      rim = f.edge(0.97, t)
    const y = mix(mix(sill, f.bottom, a), top(1, z).y, t)
    const ax = wheel(z)
    const r = Math.hypot(z - ax.z, Math.max(0, y - ax.radius)) - ax.radius - clearance(ax.z)
    const muscle = 0.009 * bell((r - 0.032) / 0.08)
    const shoulder = 0.012 * Math.sin(t * Math.PI) + 0.006 * smooth(0.56, 0.76, t)
    const bevel = 0.058 * smooth(0.241, -0.057, t) + 0.007 * smooth(0.57, 0.15, t)
    const x = width(z) + (muscle + shoulder - bevel) * smooth(1, 0.88, t)
    return vec(s * (mix(x, rim.x, a ** 3) + offset), y, z + (rim.z - Math.sign(z) * L) * a)
  }
  const stations = steps(56, -L, L)
  for (const axle of axles) {
    const r = axle.radius + clearance(axle.z)
    for (const a of steps(30, 0, Math.PI)) stations.push(axle.z + r * Math.cos(a))
    for (const step of [0.009, 0.027, 0.071]) for (const s of [-1, 1]) stations.push(axle.z + s * (r + step))
  }
  const zs = stations.sort((a, b) => a - b).filter((z, i, x) => !i || z - x[i - 1] > 0.0001)
  const us = front.xs.map((x) => x / 0.97)
  patch(
    body,
    paint,
    [
      ...us
        .slice(1)
        .reverse()
        .map((x) => -x),
      ...us,
    ],
    zs,
    top,
  )
  block(body, black, vec(0, sill + 0.09, 0), 0.928, 0.16, 2 * L - 0.43, 0.024)
  for (const s of [-1, 1]) {
    const lip = (z: number) => {
      const a = wheel(z),
        r = a.radius + clearance(a.z),
        dx = Math.abs(z - a.z)
      return (
        ((a.radius - sill + Math.sqrt(Math.max(0, r * r - dx * dx))) * smooth(r + 0.009, r, dx)) /
        (top(1, z).y - sill)
      )
    }
    const rows = front.ys
    const panel = patch(body, paint, zs, rows, (z, v) => side(s, z, mix(lip(z), 1, v)))
    const normals = panel.geometry.attributes.normal
    let i = 0
    for (const v of rows)
      for (const z of zs) {
        const t = mix(lip(z), 1, v)
        if (Math.abs(z) < 2.11) {
          const n = side(s, z, t + 0.003)
            .sub(side(s, z, t - 0.003))
            .cross(side(s, z + 0.003, t).sub(side(s, z - 0.003, t)))
            .normalize()
          normals.setXYZ(i, n.x, n.y, n.z)
        }
        i++
      }
    patch(body, black, zs, [0, 0.1, 0.71, 1], (z, v) => {
      const p = side(s, z, lip(z))
      p.x = mix(p.x, s * 0.446, sat(v / 0.71))
      // Raise the inner face of the well behind the rolled edge for
      // simultaneous steering, compression and body roll.
      if (z < 0) p.y += 0.026 * smooth(axles[0].radius, 0.59, p.y) * sat(v / 0.1)
      p.y = mix(p.y, sill, smooth(0.71, 1, v))
      return p
    })
    // Fold the bumper toe inboard to meet the dark underside of each cap.
    for (const end of [-1, 1]) {
      const cap = half(end)
      patch(body, trim, steps(10, 0.68, 0.97), [0, 1], (u, t) => {
        const p = cap.edge(s * u, 0)
        p.z -= end * t * (0.39 - 0.19 * smooth(0.68, 0.97, u))
        p.x *= 1 - 0.08 * t
        p.y += 0.018 * t
        return p
      })
    }
    for (const ax of axles) {
      const arc = steps(30, 0, Math.PI)
      patch(body, paint, arc, [0, 0.04, 0.19, 0.5, 1], (theta, v) => {
        const r = ax.radius + clearance(ax.z) + 0.016 * v
        const z = ax.z + r * Math.cos(theta),
          y = ax.radius + r * Math.sin(theta)
        return side(
          s,
          z,
          (y - sill) / (top(1, z).y - sill),
          v === 0 ? -0.016 : 0.002 + 0.002 * Math.sin(v * Math.PI),
        )
      })
    }
    // The painted bumper strips continue into the corners. Interrupt the
    // thin bright bead at each of the doors and leave the sill in body colour.
    for (const [a, b] of [
      [-L, -2.11],
      [-1.219, -1.067],
      [-1.042, 0.002],
      [0.027, 0.78],
      [1.694, L],
    ]) {
      const span = steps(16, a, b)
      const at = (z: number, t: number, offset: number) => {
        // A common datum keeps the chrome horizontal while the deck rises.
        // The bumper ends meet the exact elevations of the two cap strips.
        const a = end(z)
        const u = (t - 0.35) / 0.135
        const belt = mix(0.387, 0.463, u) + 0.016 * smooth(-1.22, 0.78, z)
        const y = mix(belt, mix(0.37, 0.448, u), smooth(1.1, L, z))
        const low = side(s, z, 0).y
        const v = (y - low) / (top(1, z).y - low)
        return side(s, z, v, offset * (1 - 0.67 * a))
      }
      patch(body, paint, span, [0, 0.17, 0.8, 1], (z, u) =>
        at(z, 0.352 + u * 0.142, 0.003 + 0.012 * Math.sin(u * Math.PI)),
      )
      for (const [t, r, material] of [
        [0.485, 0.005, chrome],
        [0.35, 0.003, trim],
      ] as const)
        rail(
          body,
          span.map((z) => at(z, t, 0.009)),
          r,
          material,
        )
    }
    // Front edge, B post cut and the rear-door dogleg. The handle stays
    // ahead of the dogleg and clears the rear tyre at full articulation.
    for (const z of [-1.055, 0.014, 0.966]) {
      const bottom = Math.min(z, 0.796)
      const seam = steps(22, 0.095, 1).map((t) =>
        side(
          s,
          mix(bottom, z, smooth(0.51, 0.92, t)) + (z < 0 ? 0.053 : -0.039) * smooth(0.276, 0.093, t),
          t,
          0.003,
        ),
      )
      for (const u of [0.993, 0.975, 0.952, 0.92]) seam.push(top(s * u, z, 0.002))
      rail(body, seam, 0.0031, gap)
      if (z < 0) continue
      const p = side(s, z - 0.176, 0.825, 0.008)
      block(body, black, p, 0.016, 0.048, 0.18, 0.008)
      block(body, chrome, p.clone().add(vec(0.009 * s, 0.006, 0)), 0.023, 0.029, 0.162, 0.011)
      if (z === 0.014)
        block(body, chrome, p.clone().add(vec(0.004 * s, -0.045, 0.07)), 0.012, 0.021, 0.022, 0.006)
    }
    rail(
      body,
      steps(26).map((v) => top(s * mix(0.735, 0.934, v), mix(-L, -1.141, v), 0.003)),
      0.0034,
      gap,
    )
    rail(
      body,
      steps(26).map((v) => top(s * mix(0.847, 0.706, v), mix(1.394, L, v), 0.003)),
      0.0034,
      gap,
    )
    rail(
      body,
      steps(14, -1.217, 0.798).map((z) => side(s, z, 0.077, 0.004)),
      0.006,
      trim,
    )
    if (s < 0)
      rail(
        body,
        steps(30, 0, 2 * Math.PI).map((v) =>
          side(s, 1.92 + 0.078 * Math.cos(v), 0.693 + 0.111 * Math.sin(v), 0.004),
        ),
        0.003,
        gap,
      )
  }
  const h = { top, side }
  glazing(body, { ...d, header: -0.635, roofEnd: 0.864, rear: 1.676, roofWidth: 0.758 }, m, h, {
    width: 0.929,
    sweep: 0.187,
    tailSweep: 0.199,
    crown: 0.032,
    bend: 0.024,
    rearWidth: 0.751,
    rearGlass: 0.891,
    rearCut: (v) => 0.252 - 0.056 * v + 0.062 * smooth(0.244, 0.022, v),
    rise: (u) => 0.015 * smooth(0.865, 1, u),
    bars: [0.014, 0.797],
    chrome: true,
  })
  // The LX door frames are painted over the dark rubber of the B post.
  // Reconstruct the section used by glazing at each height on the post.
  for (const s of [-1, 1]) {
    const post = (v: number, width: number) => {
      const bend = Math.sin(Math.PI * v)
      const a = mix(-1.137, -0.549, v) - 0.027 * bend,
        b = mix(1.477, 0.8, v) + 0.026 * bend
      const z = 0.014 + 0.055 * v + width,
        u = (z - a) / (b - a)
      const base = top(s * 0.929, mix(-1.137, 1.477, u))
      const x = s * W * (mix(0.758, 0.751, u) + 0.034 * Math.sin(Math.PI * u))
      const roof = d.H - 0.032 * (2 * u - 1) ** 2 - 0.072
      return vec(
        mix(base.x, x, v) + s * (0.024 + 0.017 * bend),
        mix(base.y, roof, v) + mix(0.023, 0.024, u) * bend,
        z,
      )
    }
    patch(body, paint, steps(13, 0.05, 0.908), [-0.044, 0, 0.044], post)
    rail(
      body,
      steps(13, 0.05, 0.908).map((v) => post(v, 0).add(vec(s * 0.002, 0, 0))),
      0.0035,
      gap,
    )
  }
  crownOptics(front, rear, m, side)
  return h
}

// The decklid appliqué runs out to the diagonal cut of each outer lamp.
// The two fluted clear back-up lights occupy its centre, around the plate.
export function crownRear(f: Face, t: Trim): [number, number] {
  const { pair, line, chrome, black } = t
  const insertWidth = (v: number) => 0.678 - 0.116 * v
  patch(f.body, t.graphite, steps(30, -1, 1), [0, 0.035, 0.23, 0.47, 0.78, 0.974, 1], (u, v) =>
    f.at(insertWidth(v) * u, 0.752 - 0.237 * v, 0.009),
  )
  pair(() => {
    line(
      [
        [0.681, 0.01],
        [0.68, 0.169],
        [0.563, 0.407],
        [0, 0.407],
      ],
      0.0038,
      black,
      0.017,
    )
    line(
      [
        [0, 0.167],
        [0.675, 0.167],
      ],
      0.006,
      black,
      0.011,
    )
    line(
      [
        [0.225, 0.382],
        [0.566, 0.382],
        [0.788, 0.383],
        [0.914, 0.38],
        [0.968, 0.371],
      ],
      0.016,
      chrome,
      0.022,
    )
    line(
      [
        [0, 0.396],
        [0.194, 0.396],
        [0.225, 0.382],
      ],
      0.007,
      chrome,
      0.019,
    )
    line(
      [
        [0, 0.461],
        [0.819, 0.461],
        [0.969, 0.472],
      ],
      0.005,
      chrome,
      0.008,
    )
    line(
      [
        [0, 0.557],
        [0.791, 0.554],
        [0.969, 0.55],
      ],
      0.003,
      t.smoked,
      0.007,
    )
  })
  t.well(0.277, 0.202, false)
  t.badge('CROWN VICTORIA LX', -0.461, 0.331, 0.18, 0.025, false)
  t.badge('FLEX FUEL', 0.498, 0.332, 0.097, 0.021, false)
  t.panel(
    [
      [0.435, 0.318],
      [0.45, 0.324],
      [0.442, 0.341],
      [0.426, 0.343],
    ],
    new T.MeshBasicMaterial({ color: 0x47ac91 }),
    0.015,
  )
  t.disk(0.405, 0.275, 0.013, chrome, 0.014)
  t.disk(0.405, 0.275, 0.005, black, 0.017)
  return [0.779, 0.219]
}
