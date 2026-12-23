import * as T from 'three'
import type { Batches } from './batch'
import { bucket, type Terrain } from './map'
import { grove } from './levinSite.ts'

// A tall open fork with twisting, tapered limbs, ribbons of shed bark,
// and pendant leaf sprays. Positions are in crown widths horizontally
// and top heights vertically. One instanced draw per occupied batch.
const tau = Math.PI * 2
const vector = (x: number, y: number, z: number) => new T.Vector3(x, y, z)
type V = T.Vector3
function model(mobile: boolean) {
  let seed = 3126
  const r = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const p: number[] = [],
    colors: number[] = []
  const tri = (a: V, b: V, c: V, col: T.Color, k = 1, l = k, m = k) => {
    p.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z)
    for (const f of [k, l, m]) colors.push(f * col.r, f * col.g, f * col.b)
  }
  function limb(a: V, b: V, ra: number, rb: number, n = 5) {
    const axis = b.clone().sub(a).normalize()
    const u = axis
        .clone()
        .cross(vector(0, 0, 1))
        .normalize(),
      v = axis.clone().cross(u)
    const ring = (o: V, w: number, j: number) =>
      o
        .clone()
        .addScaledVector(u, w * Math.cos((j * tau) / n))
        .addScaledVector(v, w * Math.sin((j * tau) / n))
    for (let j = 0; j < n; j++) {
      const low = ring(a, ra, j),
        next = ring(a, ra, j + 1),
        tip = ring(b, rb, j),
        end = ring(b, rb, j + 1)
      const c = new T.Color(n > 5 ? 0x977860 : 0x715848).lerp(new T.Color(0xc7b797), r() * 0.72)
      const light = 0.6 + r() * 0.47
      tri(low, next, tip, c, light * 0.69, light * 0.68, light)
      tri(next, end, tip, c, light * 0.68, light, light)
      if (n > 5) {
        const t = r() * 0.63
        const edge = low.clone().lerp(next, t)
        const mid = tip
          .clone()
          .lerp(end, t + 0.16)
          .lerp(edge, r() * 0.38)
        tri(
          edge,
          low.clone().lerp(next, t + 0.18),
          mid.addScaledVector(edge.clone().sub(a), 0.045),
          c,
          0.27,
          0.32,
          0.79,
        )
      }
    }
  }
  const hull = new T.IcosahedronGeometry(1, 0).attributes.position
  const offset = (o: V, a: number, d: number, h: number) =>
    vector(o.x + d * Math.cos(a), o.y + h, o.z + d * Math.sin(a))
  function spray(o: V, w: number, h: number, c: T.Color) {
    const phi = tau * r()
    const point = (i: number) => {
      const x = hull.getX(i),
        y = hull.getY(i),
        z = hull.getZ(i)
      const f = 1 + 0.19 * Math.cos(7 * x + 3 * y - 2 * z + phi)
      return offset(o, Math.atan2(z, x) + phi, Math.hypot(x, z) * f * w, h * (y * f + 0.16 * x))
    }
    for (let j = 0; j < hull.count; j += 3) {
      const k = 0.74 + 0.4 * r()
      const light = (i: number) => k * (0.86 + 0.52 * hull.getY(i) + 0.12 * hull.getX(i))
      tri(point(j), point(j + 1), point(j + 2), c, light(j), light(j + 1), light(j + 2))
    }
    // Broken edges instead of flat, solid polygons at the canopy line.
    for (let j = 0; j < 7; j++) {
      const a = phi + j * 2.4
      const base = offset(o, a, w * 0.62, h * (0.54 - r()))
      const out = offset(base, a, w * (0.26 + r() * 0.46), h * 0.14)
      const low = offset(out, a + 0.68, w * 0.14, -h * (0.36 + r() * 0.62))
      tri(base, out, low, c, 0.58, 1.5, 0.86)
      if (!mobile) tri(out, offset(base, a + 0.9, w * 0.37, 0.02), low, c, 1.2, 1.49, 0.63)
    }
  }
  const root = vector(0, -0.077, 0),
    knee = vector(-0.017, 0.17, 0.009),
    fork = vector(0.011, 0.322, -0.016)
  limb(root, knee, 0.034, 0.025, 9)
  for (let j = 0; j < 5; j++) {
    const base = offset(vector(0, -0.023, 0), j * 1.26, 0.074, 0)
    limb(knee.clone().multiplyScalar(0.56), base, 0.014, 0.008, 4)
  }
  limb(knee, fork, 0.026, 0.019, 8)
  for (let i = 0; i < 9; i++) {
    const a = 2.4 * i + 0.18 * r()
    const leader = i >= 6
    const start = i < 3 ? knee : fork
    const elbow = offset(start, a, 0.092 + 0.08 * r(), 0.087 + 0.12 * r())
    const knuckle = offset(
      elbow,
      a + 0.61 * r() - 0.3,
      leader ? 0.035 : 0.104 + 0.077 * r(),
      0.047 + 0.15 * r(),
    )
    const head = offset(
      knuckle,
      a + 0.18,
      leader ? -0.055 : 0.064,
      (leader ? 0.81 + 0.044 * r() : 0.48 + i * 0.041 + 0.027 * r()) - knuckle.y,
    )
    limb(start, elbow, 0.016, 0.011, 6)
    limb(elbow, knuckle, 0.011, 0.008)
    limb(knuckle, head, 0.008, 0.004)
    const green = new T.Color(0x365543).lerp(new T.Color(0x859048), r() * 0.71)
    spray(head, 0.136, 0.108, green)
    for (let j = 0; j < 3; j++) {
      const angle = a + j * 2.16 + 0.34 * r()
      const twig = offset(head, angle, 0.079 + r() * 0.058, 0.086 * r() - 0.062)
      if (!mobile) limb(knuckle, twig, 0.006, 0.0025, 3)
      spray(twig, 0.069 + 0.063 * r(), 0.052 + 0.046 * r(), green.clone().multiplyScalar(0.77 + 0.58 * r()))
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(p, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  g.computeBoundingBox()
  const top = g.boundingBox!.max.y
  g.scale(1, 1 / top, 1)
  g.computeVertexNormals()
  return g
}

export function levinGrove(batch: Batches, map: Terrain, key: number) {
  if (!batch.parts.has('levinGum'))
    batch.parts.set('levinGum', {
      geo: model(document.documentElement.classList.contains('touch-ui')),
      mat: batch.parts.get('oak0')!.mat,
    })
  grove.forEach(([x, z, h, w], i) => {
    if (bucket(x, z) !== key) return
    batch.shape(
      'levinGum',
      x,
      map.height(x, z),
      z,
      w,
      h,
      w * (0.82 + 0.16 * Math.sin(i * 1.91)),
      ['#c7e1e5', '#e6e5bf', '#e9f2dc', '#c3dada'][i % 4],
      2.4 * i,
    )
  })
}
