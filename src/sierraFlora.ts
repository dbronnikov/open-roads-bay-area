// Small original low-poly models. A distant oak keeps the fork and all
// primary crowns. Fine leaves, twigs and seed heads fade in separately.
import * as T from 'three'
import { randomAt } from './sierraData'

type V = [number, number, number]
const tau = Math.PI * 2
const color = (hex: number) => new T.Color(hex)
const along = (p: V, a: number, r: number, y: number): V => [
  p[0] + Math.cos(a) * r,
  p[1] + y,
  p[2] + Math.sin(a) * r,
]
const ico = new T.IcosahedronGeometry(1, 0).attributes.position

export function specimen(kind: string) {
  const p: number[] = [],
    c: number[] = []
  const oakVariant = kind.endsWith('1') ? 1 : 0
  const rnd = randomAt(3733 + oakVariant * 917)
  function tri(a: V, b: V, d: V, base: T.Color, sa = 1, sb = sa, sd = sa) {
    p.push(...a, ...b, ...d)
    for (const s of [sa, sb, sd]) c.push(base.r * s, base.g * s, base.b * s)
  }
  // Low-poly clusters with nonuniform silhouette, shadow underneath and
  // sunward edges. Identical vertices receive the same distortion.
  function clump(o: V, rx: number, ry: number, rz: number, tint: T.Color, tilt = 0, irregular = 0.135) {
    const phase = rnd() * tau
    for (let j = 0; j < ico.count; j += 3) {
      const shade = 0.83 + rnd() * 0.31
      for (let i = j; i < j + 3; i++) {
        const x = ico.getX(i),
          y = ico.getY(i),
          z = ico.getZ(i)
        const k = 1 + irregular * Math.cos(phase + x * 4 + y * 6 - z * 7)
        const u = (x * Math.cos(phase) - z * Math.sin(phase)) * k
        const v = (z * Math.cos(phase) + x * Math.sin(phase)) * k
        p.push(o[0] + rx * u, o[1] + ry * y * k + u * tilt, o[2] + rz * v)
        const a = shade * (0.78 + 0.51 * y + 0.075 * u)
        c.push(tint.r * a, tint.g * a, tint.b * a)
      }
    }
  }
  function stem(a: V, b: V, w: number, w2: number, bark: T.Color, sides = 4) {
    const u = new T.Vector3(...b).sub(new T.Vector3(...a)).normalize()
    const s = new T.Vector3(1, 0, 0).cross(u).normalize()
    const t = new T.Vector3().crossVectors(u, s)
    const rim = (o: V, r: number, i: number): V => {
      const yaw = (tau * i) / sides
      return new T.Vector3(...o)
        .addScaledVector(s, r * Math.cos(yaw))
        .addScaledVector(t, r * Math.sin(yaw))
        .toArray()
    }
    for (let i = 0; i < sides; i++) {
      const k = 0.65 + 0.54 * rnd()
      const l = rim(a, w, i),
        r = rim(a, w, i + 1),
        m = rim(b, w2, i),
        n = rim(b, w2, i + 1)
      tri(l, m, n, bark, k * 0.62, k, k)
      tri(l, n, r, bark, k * 0.62, k, k * 0.62)
    }
  }
  const origin: V = [0, 0, 0]
  if (kind === 'bendOak') {
    // One leaning, forked silhouette. The stem stays on the bank while
    // the crown reaches over the road. Local X and Z span 16 m per unit.
    const trunk = color(0x513b31)
    const root: V = [0, -0.08, 0]
    const fork: V = [-0.021, 0.21, 0.025]
    const crotch: V = [0.032, 0.35, 0.016]
    stem(root, fork, 0.055, 0.038, trunk, 9)
    stem(fork, crotch, 0.039, 0.033, trunk, 8)
    for (let j = 0; j < 7; j++)
      stem(fork, along(root, j * 0.9, 0.10, 0.05), 0.022, 0.014, trunk)
    // Primary bough ends on the bank, upstream and above the outside lane.
    const fans: V[] = [
      [-0.28, 0.62, -0.21], [-0.21, 0.59, 0.14], [-0.04, 0.67, 0.37],
      [0.05, 0.68, -0.33], [0.29, 0.69, -0.24], [0.44, 0.72, -0.09],
      [0.14, 0.74, 0.26], [0.33, 0.65, 0.31], [0.42, 0.67, 0.14],
      [0.02, 0.79, -0.06], [0.24, 0.85, 0.12],
    ]
    for (const [i, tip] of fans.entries()) {
      const [x, y, z] = tip
      const a = Math.atan2(z, x)
      const start = i < 4 ? fork : crotch
      const knee = along(start, a + 0.32, 0.16, 0.13)
      const wrist: V = [x * 0.87, y - 0.16, z * 0.92]
      stem(start, knee, 0.026, 0.018, trunk, 5)
      stem(knee, wrist, 0.019, 0.013, trunk)
      stem(wrist, tip, 0.014, 0.005, trunk)
      const green = color(0x3f5a36).lerp(color(0x697843), 0.62 * rnd())
      clump(tip, 0.205, 0.15, 0.18, green, 0.016)
      for (let j = 0; j < 6; j++) {
        const angle = a + j * 2.4
        const bud = along(tip, angle, 0.14 + rnd() * 0.055, rnd() * 0.12 - 0.08)
        const r = 0.055 + 0.062 * rnd()
        stem(wrist, bud, 0.008, 0.002, trunk, 3)
        clump(bud, r, 0.82 * r, r, green.clone().multiplyScalar(0.79 + rnd() * 0.54))
      }
    }
    // Pin the uppermost vertex to the measured return group. Blend the
    // offset above the fork to keep the root fixed in the terrain.
    let top = 0
    for (let i = 3; i < p.length; i += 3) if (p[i + 1] > p[top + 1]) top = i
    const dx = 4.79 / 16 - p[top], dz = 2.32 / 16 - p[top + 2], height = p[top + 1]
    for (let i = 0; i < p.length; i += 3) {
      const t = T.MathUtils.smoothstep(p[i + 1], 0.26, height)
      p[i] += dx * t
      p[i + 1] /= height
      p[i + 2] += dz * t
    }
  } else if (kind.startsWith('oak') || kind.startsWith('leaf')) {
    const detail = kind.startsWith('leaf')
    const oak = color(oakVariant ? 0x596839 : 0x436040)
    const bark = color(0x4c3734)
    const base: V = [0.013, -0.16, 0.009]
    const hinge: V = [-0.032, 0.18, 0.013]
    const fork: V = [0.012, 0.292, -0.04]
    // Consume identical random events for the two additive layers.
    const crowns: { o: V; r: number; a: number; knee: V; end: V }[] = []
    for (let j = 0; j < 8; j++) {
      const a = 2.39996 * j + 0.75 * rnd()
      const knee = along(j % 2 ? hinge : fork, a, 0.058 + 0.125 * rnd(), 0.055 + rnd() * 0.198)
      const end = along(knee, a - 0.52 + rnd(), 0.09 + 0.138 * rnd(), 0.035 + 0.133 * rnd())
      const o = along(end, a + 0.25, 0.043, (j < 5 ? 0.123 : 0.21) + rnd() * 0.057)
      crowns.push({ o, r: 0.16 + rnd() * 0.114, a, knee, end })
    }
    crowns.push({ o: [0.01, 0.81, 0.01], r: 0.283, a: 2.4, knee: fork, end: [0.05, 0.61, 0] })
    if (!detail) {
      stem(base, hinge, 0.062, 0.039, bark, 7)
      stem(hinge, fork, 0.044, 0.036, bark, 6)
      for (const [i, { knee, end, o, r }] of crowns.entries()) {
        stem(i % 2 ? hinge : fork, knee, 0.032, 0.019, bark, 3)
        stem(knee, end, 0.021, 0.009, bark, 3)
        stem(end, o, 0.012, 0.004, bark, 3)
        clump(o, r, r * 0.72, r * 1.1, oak.clone().multiplyScalar(0.85 + rnd() * 0.36))
      }
    } else {
      for (let i = 0; i < 6; i++) stem(hinge, along(base, i * 1.05, 0.092, 0.117), 0.021, 0.009, bark, 3)
      for (const { o, knee, r, a, end } of crowns) {
        const tip = along(end, a + 1.5, 0.11, 0.09)
        stem(knee, tip, 0.012, 0.004, bark, 3)
        for (let j = 0; j < 5; j++) {
          const angle = j * 2.4 + a
          const twig = along(o, angle, r * (0.68 + rnd() * 0.36), r * (0.52 * rnd() - 0.28))
          const radius = r * (0.29 + 0.29 * rnd())
          const green = oak.clone().lerp(color(0x87944e), rnd() * 0.42)
          clump(twig, radius, radius * 0.83, radius, green)
          // Outer planes pick up rim light and keep the silhouette ragged.
          for (let m = 0; m < 4; m++) {
            const b = rnd() * tau
            const e = along(twig, b, radius * (0.78 + rnd() * 0.47), radius * (rnd() - 0.48))
            const l = along(e, b + 1.4, 0.039, 0.016),
              t = along(e, b - 1.57, 0.032, -0.025)
            tri(e, l, t, green, 0.72, 1.48, 0.52)
          }
        }
      }
    }
  } else if (kind === 'sage') {
    const olive = color(0x747645),
      petal = color(0x9c994e)
    for (let i = 0; i < 4; i++) {
      const a = i * 2.4,
        r = 0.29 + rnd() * 0.2
      const o = along(origin, a, i === 0 ? 0 : 0.35, (i === 0 ? 0.53 : 0.23) + rnd() * 0.16)
      clump(o, r, r * 0.95, r, olive.clone().lerp(color(0x3f5a46), rnd() * 0.86), 0.05)
      for (let j = 0; j < 3; j++) {
        const e = along(o, a + j, 0.17, r * 0.44)
        tri(e, along(e, a, 0.086, 0.24), along(e, a + 2, 0.13, 0.15), petal, 0.48, 1.3, 0.65)
      }
    }
  } else if (kind === 'grass' || kind === 'heads') {
    const heads = kind === 'heads'
    const n = heads ? 10 : 14
    for (let i = 0; i < n; i++) {
      const a = tau * rnd()
      const o = along(origin, a, 0.32 * rnd(), -0.12)
      const tip = along(o, a, 0.08 + rnd() * 0.44, 0.36 + 0.76 * rnd())
      const straw = color(0xb7894c).lerp(color(0xe4bd72), rnd() * 0.82)
      if (!heads) {
        const b = along(o, a + 1.44, 0.08 + rnd() * 0.09, 0)
        tri(o, tip, b, straw, 0.27, 1.32, 0.41)
      } else {
        const joint = along(o, a, 0.061, 0.55)
        const edge = along(joint, a + 1.3, 0.018, 0)
        tri(o, edge, joint, straw, 0.23, 0.83, 0.72)
        const end = along(joint, a, 0.08 + 0.27 * rnd(), 0.49 + rnd() * 0.44)
        tri(edge, end, joint, straw, 0.68, 1.26, 0.75)
        if (i % 2 === 0) {
          const k = along(end, a + 1.42, 0.027, -0.14)
          const l = along(end, a - 1.7, 0.024, -0.17)
          tri(k, end, l, straw, 0.84, 1.72, 0.76)
        }
      }
    }
  } else if (kind === 'rock' || kind === 'chip') {
    const stone = color(kind === 'rock' ? 0x897465 : 0x9f8971)
    clump([0, 0.19, 0], 0.55, 0.63, 0.48, stone, 0.11, 0.25)
    if (kind === 'rock') {
      clump([-0.31, 0.12, 0.16], 0.46, 0.41, 0.38, color(0x775e53), -0.04, 0.15)
      clump([0.22, 0.45, -0.01], 0.37, 0.48, 0.36, color(0x9c8169), 0.03, 0.18)
    }
  }
  const geo = new T.InstancedBufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(p, 3))
  geo.setAttribute('tint', new T.Float32BufferAttribute(c, 3))
  geo.computeVertexNormals()
  return geo
}
