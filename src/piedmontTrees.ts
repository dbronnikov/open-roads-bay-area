import * as T from 'three'

// A single mesh across both verges and the median. A light fork divides
// below the canopy into spreading limbs with darker pendant leaf sprays.
// Horizontal scale follows crown diameter, vertical scale follows height.
export function piedmontTree(mobile: boolean) {
  const V = T.Vector3
  type P = T.Vector3
  const p: number[] = [],
    col: number[] = []
  let seed = 65464406
  const next = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
  const tip = (o: P, a: number, r: number, dy: number) =>
    new V(o.x + Math.cos(a) * r, o.y + dy, o.z + Math.sin(a) * r)
  function vertex(a: P, color: T.Color, k: number) {
    p.push(a.x, a.y, a.z)
    col.push(k * color.r, k * color.g, k * color.b)
  }
  const wood = new T.Color(0xbaa489)
  function branch(a: P, b: P, r: number, h: number, n: number) {
    const axis = b.clone().sub(a).normalize()
    const u = axis
      .clone()
      .cross(new V(0, 0, 1))
      .normalize()
    const v = axis.clone().cross(u)
    const rim = (o: P, w: number, i: number) =>
      o
        .clone()
        .addScaledVector(u, w * Math.cos((i * 2 * Math.PI) / n))
        .addScaledVector(v, w * Math.sin((i * 2 * Math.PI) / n))
    for (let i = 0; i < n; i++) {
      const l = rim(a, r, i),
        m = rim(b, h, i)
      const k = 0.53 + 0.54 * next()
      vertex(l, wood, k * 0.65)
      vertex(rim(a, r, i + 1), wood, k * 0.7)
      vertex(m, wood, k)
      vertex(m, wood, k)
      vertex(rim(a, r, i + 1), wood, k * 0.7)
      vertex(rim(b, h, i + 1), wood, k * 1.13)
    }
  }
  const hull = new T.IcosahedronGeometry(1, 0).attributes.position
  const leaf = new T.Color(0x365c4e),
    sun = new T.Color(0x8e994a)
  function crown(o: P, r: number, rise: number, a: number) {
    const tint = leaf.clone().lerp(sun, 0.63 * next())
    for (let i = 0; i < hull.count; i++) {
      const x = hull.getX(i),
        y = hull.getY(i),
        z = hull.getZ(i)
      const f = 1 + 0.17 * Math.sin(7 * x - 5 * y + 2 * z + a)
      vertex(
        tip(o, a + Math.atan2(z, x), r * f * Math.hypot(x, z), rise * f * (y + 0.11 * x)),
        tint,
        (0.84 + y * 0.6) * (0.87 + next() * 0.26),
      )
    }
    for (let i = 0; i < (mobile ? 4 : 9); i++) {
      const t = a + i * 2.4,
        q = tip(o, t, r * 0.72, (next() - 0.45) * rise)
      const end = tip(q, t, r * (0.3 + next() * 0.39), -rise * (0.27 + next() * 0.55))
      vertex(q, tint, 1.14)
      vertex(tip(q, t + 1.4, r * 0.41, rise * 0.14), tint, 1.63)
      vertex(end, tint, 0.56)
      if (!mobile) {
        vertex(q, tint, 1.14)
        vertex(end, tint, 0.56)
        vertex(tip(q, t - 1.5, r * 0.24, -rise * 0.25), tint, 0.82)
      }
    }
  }
  const knee = new V(0.018, 0.175, 0),
    fork = new V(-0.023, 0.31, -0.008)
  branch(new V(0, -0.058, 0), knee, 0.042, 0.029, 7)
  branch(knee, fork, 0.031, 0.022, 6)
  // Streaks of peeling bark continue onto the pale side of the fork.
  for (let j = 0; j < 7; j++) {
    const a = (j * 2 * Math.PI) / 7
    vertex(tip(new V(), a, 0.041, -0.02), wood, 0.26)
    vertex(tip(knee, a - 0.22, 0.033, 0.02), wood, 0.85)
    vertex(tip(knee, a + 0.19, 0.031, -0.04), wood, 1.32)
  }
  for (let i = 0; i < 10; ++i) {
    const a = i * 2.4 + 0.38 * next()
    const joint = tip(i < 3 ? knee : fork, a + next() * 0.41, 0.13, 0.18 + i * 0.013)
    const head = tip(joint, a, 0.193 - i * 0.023, 0.145 + 0.02 * i)
    branch(i < 3 ? knee : fork, joint, 0.019, 0.011, 4)
    branch(joint, head, 0.014, 0.005, 4)
    crown(head, 0.19 + next() * 0.047, 0.16, a)
    if (!mobile) crown(tip(head, a - 1.25, 0.164, -0.055), 0.123, 0.095, a + 1.4)
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(p, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(col, 3))
  geo.computeBoundingBox()
  const span = geo.boundingBox!.getSize(new V())
  geo.scale(1 / span.x, 1 / geo.boundingBox!.max.y, 1 / span.z)
  geo.computeVertexNormals()
  return geo
}
