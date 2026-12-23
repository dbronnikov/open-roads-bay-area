import * as T from 'three'
import type { Batches } from '../batch'

// One instanced crown per species. Hornbeams have a single tall leader,
// maples a wider vase and flashes of russet among the outer leaves.
export function abelTree(batch: Batches, maple: boolean) {
  const key = maple ? 'abelMaple' : 'abelHornbeam'
  if (batch.parts.has(key)) return key
  const compact = document.documentElement.classList.contains('touch-ui')
  const V = T.Vector3,
    C = T.Color
  const pos: number[] = [],
    rgb: number[] = []
  const put = (p: T.Vector3, c: T.Color, value = 1) => {
    pos.push(p.x, p.y, p.z)
    rgb.push(c.r * value, c.g * value, c.b * value)
  }
  const bark = new C(0x886859)
  function limb(a: T.Vector3, b: T.Vector3, r: number, s: number, n = 4) {
    const dir = b.clone().sub(a).normalize()
    const u = new V(0, 0, 1).cross(dir).normalize(),
      v = dir.clone().cross(u)
    const at = (i: number, p: T.Vector3, radius: number) =>
      p
        .clone()
        .addScaledVector(u, radius * Math.cos((i * 6.283) / n))
        .addScaledVector(v, radius * Math.sin((i * 6.283) / n))
    for (let i = 0; i < n; i++) {
      const p = at(i, a, r),
        q = at(i + 1, a, r),
        x = at(i, b, s),
        y = at(i + 1, b, s)
      put(p, bark, 0.58)
      put(q, bark, 0.58)
      put(x, bark)
      put(x, bark)
      put(q, bark, 0.58)
      put(y, bark)
    }
  }
  const ico = new T.IcosahedronGeometry(1)
  const points = ico.getAttribute('position')
  const leaf = new C(maple ? 0x687d3d : 0x397354)
  const cool = new C(0x283550)
  const sun = new C(maple ? 0xe19849 : 0xacba64)
  function spray(p: T.Vector3, r: number, h: number, angle: number) {
    const rot = new T.Euler(0.31 * Math.sin(angle), angle, 0.24 * Math.cos(angle))
    for (let i = 0; i < points.count; i++) {
      const v = new V().fromBufferAttribute(points, i).applyEuler(rot)
      const lit = T.MathUtils.clamp(0.48 + v.y * 0.39 + 0.6 * (p.y - 0.68), 0, 1)
      const tone = lit < 0.51 ? cool.clone().lerp(leaf, lit * 1.95) : leaf.clone().lerp(sun, (lit - 0.51) * 1.95)
      const scale = 1 + 0.13 * Math.sin(v.x * 17 + v.z * 9 + v.y * 13)
      put(
        v
          .multiply(new V(r, h, r * 0.87))
          .multiplyScalar(scale)
          .add(p),
        tone,
      )
    }
  }
  const foot = new V(0, 0.046, 0),
    fork = new V(0.014, 0.31, -0.013)
  const radius = maple ? 0.022 : 0.027
  limb(new V(), foot, radius * 1.63, radius, 7)
  limb(foot, fork, radius, radius * 0.78, 7)
  limb(fork, new V(-0.016, 0.83, 0.03), radius * 0.82, 0.005)
  const count = compact ? 8 : 12
  for (let i = 0; i < count; i++) {
    const k = i / count,
      a = i * 2.4
    const point = (d: number, y: number, turn = 0) => new V(Math.cos(a + turn) * d, y, Math.sin(a + turn) * d)
    const reach = maple ? 0.305 - 0.088 * k : 0.3 - 0.18 * k
    const y = 0.54 + k * 0.33 + 0.022 * Math.sin(a)
    const start = fork.clone().lerp(new V(0, 0.72, 0), k)
    const tip = point(reach, y)
    if (compact) limb(start, tip, 0.012, 0.005, 3)
    else {
      const elbow = point(reach * 0.56, y - 0.126, 0.22)
      limb(start, elbow, 0.012, 0.008)
      limb(elbow, tip, 0.008, 0.003, 3)
      spray(point(reach * 1.28, y + 0.027, -0.21), 0.105, 0.092, -a)
    }
    spray(tip, compact ? 0.222 : 0.185, maple ? 0.132 : 0.167, a)
  }
  spray(new V(0, 0.83, 0), 0.216, 0.175, 0.3)
  ico.dispose()
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(rgb, 3))
  geo.computeBoundingBox()
  const size = geo.boundingBox!.getSize(new V())
  const width = Math.max(size.x, size.z)
  geo.scale(1 / width, 1 / size.y, 1 / width)
  geo.computeVertexNormals()
  batch.parts.set(key, { geo, mat: batch.parts.get('oak0')!.mat })
  return key
}
