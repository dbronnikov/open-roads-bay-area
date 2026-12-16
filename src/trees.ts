import * as T from 'three'

type Species = 'palm' | 'oak' | 'cypress' | 'shrub'
const V = T.Vector3
const C = T.Color
const turn = 2 * Math.PI
const radial = (a: number, r: number, h = 0) => new V(Math.cos(a) * r, h, Math.sin(a) * r)
const ico = new T.IcosahedronGeometry(1, 0).getAttribute('position')

// One faceted, unit-height mesh per reusable variant. Colors are linear in
// the vertex buffer. Illumination and tree scale come from the scene.
export function treeGeo(kind: Species, variant: number): T.BufferGeometry {
  let seed = Math.imul(variant + 117, 1013904223)
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const jitter = (range: number) => range * (2 * rand() - 1)
  const pos: number[] = [],
    rgb: number[] = []
  function tri(a: T.Vector3, b: T.Vector3, c: T.Vector3, ca: T.Color, cb = ca, cc = ca) {
    pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z)
    rgb.push(ca.r, ca.g, ca.b, cb.r, cb.g, cb.b, cc.r, cc.g, cc.b)
  }
  function band(a: T.Vector3[], b: T.Vector3[], lo: T.Color, hi: T.Color) {
    for (let i = 0; i < a.length; i++) {
      const j = (i + 1) % a.length
      const f = 1 + jitter(0.13)
      const l = lo.clone().multiplyScalar(f),
        h = hi.clone().multiplyScalar(f)
      tri(a[i], b[i], a[j], l, h, l)
      tri(a[j], b[i], b[j], l, h, h)
    }
  }
  function ring(p: T.Vector3, radius: number, count: number) {
    return Array.from({ length: count }, (_, i) => radial((turn * i) / count, radius).add(p))
  }
  const bark = new C(0x805557)
  const darkBark = new C(0x493651)
  const cool = new C(0x353962)
  const green = new C(0x24796e).lerp(new C(0x50854e), rand() * 0.74)
  const tip = new C(0x71ae77).lerp(new C(0xccaa65), rand() * 0.6)

  if (kind === 'palm') {
    const lean = radial(turn * rand(), 0.016 + rand() * 0.032)
    const spine = (t: number) => new V(lean.x * t * t, t * 0.835, lean.z * Math.sin(t * 2.1))
    let last = ring(spine(0), 0.025, 7)
    // Flared base, scar rings on the trunk, and thick crown shaft.
    for (let i = 1; i <= 18; i++) {
      const t = i / 18
      const r = 0.013 + 0.006 * t ** 12 + 0.004 * (1 - t) ** 6 + jitter(0.0008)
      const next = ring(spine(t), r, 7)
      const light = new C(0xb48067).lerp(bark, 0.48 + jitter(0.22))
      band(last, next, bark.clone().multiplyScalar(0.7), light)
      last = next
    }
    const crown = spine(1)
    // Rust-colored skirt of older leaf bases below the crown.
    for (let i = 0; i < 17; i++) {
      const a = (i * turn) / 17
      const l = radial(a - 0.33, 0.016).add(crown)
      const r = radial(a + 0.33, 0.016).add(crown)
      const ridge = radial(a, 0.034, -0.026).add(crown)
      const end = radial(a + jitter(0.16), 0.037 + jitter(0.012), -0.092 + jitter(0.034)).add(crown)
      const russet = new C(0xad7158).lerp(bark, rand())
      tri(l, ridge, r, russet)
      tri(l, end, ridge, darkBark, russet, bark)
      tri(ridge, end, r, bark, russet, darkBark)
    }
    // Each frond is a curved central fold fringed with swept, pointed leaflets.
    for (let i = 0; i < 21; i++) {
      const a = i * 2.39996 + jitter(0.1)
      const tier = i < 7 ? 0 : i < 15 ? 1 : 2
      const dir = radial(a, 1),
        side = radial(a - Math.PI / 2, 1)
      const length = [0.191, 0.242, 0.144][tier] + jitter(0.022)
      const lift = [0.175, 0.245, 0.302][tier] + jitter(0.016)
      const end = [-0.132, -0.038, 0.107][tier] + jitter(0.032)
      const sweep = jitter(0.038),
        width = 0.024 + jitter(0.006)
      const base = cool.clone().lerp(green, [0.22, 0.45, 0.7][tier])
      const blade = green
        .clone()
        .lerp(tip, [0.06, 0.26, 0.64][tier])
        .multiplyScalar(1 + jitter(0.18))
      const at = (t: number) => {
        const p = crown.clone().addScaledVector(dir, length * Math.sin(t * 1.42))
        p.addScaledVector(side, sweep * t * t)
        p.y += t * lift - (lift - end) * t ** 2.3
        return p
      }
      for (const sign of [-1, 1]) {
        const n = tier === 2 ? 7 : 9
        const rib = (p: T.Vector3, w: number) =>
          p
            .clone()
            .addScaledVector(side, sign * w)
            .add(new V(0, -w * 0.54, 0))
        let p = crown,
          seam = rib(p, 0.002)
        for (let j = 1; j <= n; j++) {
          const t = j / n,
            q = at(t)
          const w = width * (0.1 + 0.9 * Math.sin(t * Math.PI) ** 0.7)
          const notch = rib(q, w * 0.41)
          const point = rib(q, w * (1 + jitter(0.15)) + 0.003).addScaledVector(dir, 0.012)
          point.y -= 0.007 * t
          const col = base.clone().lerp(blade, Math.min(1, t * 1.8))
          const edge = col.clone().multiplyScalar(0.69 + jitter(0.09))
          tri(p, q, seam, col, col, edge)
          tri(q, notch, seam, col, edge, edge)
          tri(seam, notch, point, edge, edge, col)
          p = q
          seam = notch
        }
      }
    }
  } else {
    // Clumps share a regular topology with varying pose, outline, and tint.
    function clump(center: T.Vector3, rx: number, ry: number, rz: number) {
      const rotation = new T.Euler(jitter(0.4), turn * rand(), jitter(0.4))
      const size = new V(rx, ry, rz)
      const leaf = green.clone().lerp(tip, rand() * 0.18)
      for (let i = 0; i < ico.count; i++) {
        const p = new V().fromBufferAttribute(ico, i).applyEuler(rotation)
        const h = (p.y + 1) * 0.5
        const shade = h < 0.6 ? cool.clone().lerp(leaf, h / 0.6) : leaf.clone().lerp(tip, (h - 0.6) * 1.95)
        p.multiplyScalar(1 + 0.084 * Math.sin(p.x * 14 + p.y * 7 + p.z * 9))
          .multiply(size)
          .add(center)
        pos.push(p.x, p.y, p.z)
        rgb.push(shade.r, shade.g, shade.b)
      }
    }
    if (kind === 'oak') {
      const fork = radial(turn * rand(), 0.031, 0.246)
      const bottom = ring(new V(), 0.049, 5),
        mid = ring(fork, 0.032, 5)
      band(bottom, mid, darkBark, bark)
      const axis = radial(turn * rand(), 0.042, 0.53)
      band(mid, ring(axis, 0.026, 5), bark, darkBark)
      clump(new V(0, 0.735, 0), 0.334, 0.313, 0.32)
      for (let i = 0; i < 4; i++) {
        const a = (i * turn) / 4 + jitter(0.27)
        const elbow = radial(a, 0.131, 0.341 + jitter(0.031))
        const top = radial(a, 0.233, 0.55)
        const l = ring(elbow, 0.021, 3)
        band(ring(fork, 0.028, 3), l, bark, darkBark)
        band(l, ring(top, 0.018, 3), darkBark, bark)
        clump(radial(a, 0.231, 0.581 + jitter(0.055)), 0.248, 0.215, 0.226)
        clump(radial(a + 0.76, 0.19, 0.729 + jitter(0.069)), 0.238, 0.229, 0.239)
      }
    } else if (kind === 'cypress') {
      band(ring(new V(), 0.027, 6), ring(new V(0, 0.21, 0), 0.019, 6), darkBark, bark)
      let last = ring(new V(0, 0.084, 0), 0.028, 8),
        prev = cool
      for (const [y, r] of [
        [0.141, 0.091],
        [0.21, 0.105],
        [0.267, 0.081],
        [0.292, 0.108],
        [0.418, 0.11],
        [0.512, 0.09],
        [0.54, 0.104],
        [0.641, 0.092],
        [0.78, 0.075],
        [0.86, 0.045],
        [0.94, 0.028],
        [1, 0.002],
      ]) {
        const next = ring(new V(0.018 * Math.sin(y * 5), y, 0), r, 8)
        for (const p of next) {
          if (y < 1) p.y += jitter(0.017)
          p.x += jitter(r * 0.13)
          p.z += jitter(r * 0.13)
        }
        const col = cool
          .clone()
          .lerp(green, Math.min(1, y * 1.42))
          .lerp(tip, y ** 4 * 0.59)
        band(last, next, prev, col)
        last = next
        prev = col
      }
    } else {
      clump(new V(0, 0.54, 0), 0.69, 0.545, 0.61)
      for (let i = 0; i < 6; i++)
        clump(radial((i * turn) / 6, 0.51, 0.405 + jitter(0.044)), 0.423, 0.414, 0.416)
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(rgb, 3))
  geo.computeBoundingBox()
  const { min, max } = geo.boundingBox!
  const height = max.y - min.y
  const width = kind === 'palm' ? 0.47 / Math.max(max.x - min.x, max.z - min.z) : 1 / height
  geo.translate(0, -min.y, 0)
  geo.scale(width, 1 / height, width)
  geo.computeVertexNormals()
  return geo
}
