import * as T from 'three'
import type { Batches } from './batch'
import type { Flat } from './ground'
import { bucket, type Terrain } from './map'
import type { halo } from './signs'
import { palmPart } from './streetscape/ashlandPalm'
import { treePart } from './streetscape/crowns'
import { landessWalk, local, world, yaw } from './landessWalk'

// Southern magnolia. The same spreading limbs carry a deep green upper
// canopy, tawny leaf backs and small, folded sprays along the outline.
function magnolia(compact: boolean) {
  const V = T.Vector3, C = T.Color
  const xyz: number[] = [], rgb: number[] = []
  const radial = (a: number, r: number, y: number) => new V(Math.cos(a) * r, y, Math.sin(a) * r)
  function vertex(p: T.Vector3, color: T.Color, value: number) {
    xyz.push(p.x, p.y, p.z)
    rgb.push(color.r * value, color.g * value, color.b * value)
  }
  const bark = new C(0x9e8372), underside = new C(0x3b3640)
  const green = new C(0x366e57), gold = new C(0xa9b762), copper = new C(0xb8834a)
  function limb(p: T.Vector3, q: T.Vector3, r: number, R: number, n: number) {
    const axis = q.clone().sub(p).normalize()
    const a = axis.clone().cross(new V(1, 0, 0)).normalize()
    const b = axis.clone().cross(a)
    const ring = (o: T.Vector3, w: number, t: number) =>
      o.clone().addScaledVector(a, w * Math.cos(t)).addScaledVector(b, w * Math.sin(t))
    for (let i = 0; i < n; i++) {
      const t = i * Math.PI * 2 / n, u = (i + 1) * Math.PI * 2 / n
      const k = 0.84 + 0.16 * Math.sin(7 * i + 40 * r)
      const l = ring(p, r, t), m = ring(q, R, u)
      vertex(l, bark, k * 0.48)
      vertex(ring(p, r, u), bark, k * 0.54)
      vertex(m, bark, k)
      vertex(l, bark, k * 0.48)
      vertex(m, bark, k)
      vertex(ring(q, R, t), bark, k)
    }
  }
  const hull = new T.IcosahedronGeometry(1, 0)
  function mass(o: T.Vector3, a: number, w: number, h: number) {
    const pos = hull.attributes.position
    for (let i = 0; i < pos.count; i++) {
      const p = new V().fromBufferAttribute(pos, i)
      const t = a + Math.atan2(p.z, p.x)
      const r = w * Math.hypot(p.x, p.z) * (1 + 0.115 * Math.sin(9 * t + o.y * 25))
      const color = p.y < 0 ? green.clone().lerp(underside, -p.y) : green.clone().lerp(gold, 0.76 * p.y)
      vertex(radial(t, r, h * (p.y + p.x * 0.18)).add(o), color, 0.36 + o.y)
    }
    // Alternating lit tips and dark inner faces break up the large facets.
    for (let i = 0; i < (compact ? 3 : 8); i++) {
      const t = a + i * 2.4
      const root = radial(t, w * 0.53, h * 0.24 * Math.cos(4 * t)).add(o)
      const end = radial(t, w * 0.69, -h * (0.23 + 0.21 * Math.sin(t))).add(root)
      const ridge = radial(t, w * 0.48, h * 0.13).add(root)
      for (const sign of [-1, 1]) {
        vertex(root, green, 0.55)
        vertex(radial(t + sign * 1.56, w * 0.29, 0).add(ridge), green, 1.3)
        vertex(end, i % 5 ? gold : copper, 0.68)
      }
    }
  }
  const base = new V(0, -0.024, 0), knee = new V(0.009, 0.19, 0.003)
  limb(base, knee, 0.042, 0.021, 7)
  limb(knee, new V(-0.014, 0.81, 0), 0.024, 0.009, 6)
  for (let i = 0; i < 11; i++) {
    const t = 2.4 * i, y = 0.215 + 0.046 * i
    const root = new V(0.011 - y * 0.03, y, 0)
    const elbow = radial(t - 0.27, 0.121, y + 0.086)
    const head = radial(t, 0.247 - 0.00175 * i * i, y + 0.248 + 0.038 * Math.sin(t))
    limb(root, elbow, 0.016, 0.01, 4)
    limb(elbow, head, 0.011, 0.005, 3)
    mass(head, t, 0.216, 0.188)
    if (!compact) mass(radial(t + 1, 0.138, -0.012).add(head), -t, 0.111, 0.094)
  }
  hull.dispose()
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(rgb, 3))
  geo.computeBoundingBox()
  const size = geo.boundingBox!.getSize(new V())
  geo.scale(1 / size.x, 1 / geo.boundingBox!.max.y, 1 / size.z)
  geo.computeVertexNormals()
  return geo
}

type Specimen = [number, number, number, number, ('box' | 'palm' | 'unknown')?]
// [along, across, height, spread] in metres. These v18 trunks already
// coincide with or sit near recorded trees. Re-skin in place so the
// deterministic planting sequence and the collision grid are untouched.
const retained: Specimen[] = [
  [-70.85, -11.93, 11.9, 9.8], [-59.54, -13.51, 12.6, 9.7], [-38.09, -12.74, 10.5, 8.3],
  [18.31, -12.58, 13.1, 10.5], [32.19, -12.61, 11.4, 8.8], [43.78, -10.59, 10.3, 8.4],
  [78.4, -12.65, 9.5, 8.3], [94.02, -11.7, 13.4, 9.9], [107.57, -13.18, 12.5, 8.4],
  [196.58, -11.5, 10.6, 7.9], [204.83, -13.76, 10.1, 6.1, 'box'],
  [-69.06, 11.07, 11.58, 11.89], [-45.37, 11.95, 9.75, 11.58],
  [20.01, 12.66, 19.51, 5.49, 'palm'],
  // Adjacent record 89772 has no identified species. Keep the existing
  // broadleaf shape, adjusting only its proportions to the inventory.
  [24.96, 11.99, 20.12, 5.49, 'unknown'], [52.28, 12.73, 8.53, 7.01],
  [141.06, 10.72, 10.06, 10.06], [157.95, 13.52, 10.06, 10.06], [195.58, 12.91, 3.05, 2.74],
]
// Fill gaps using the two municipal inventories. Allow space for the
// nine working aprons, the three surveyed signs and the existing lamps.
const infill: Specimen[] = [
  [-81.8, -11.98, 10.2, 8], [-49, -12.1, 11.7, 9.3], [-24.8, -11.7, 9.2, 6.4],
  [55.6, -11.35, 11.6, 6.7, 'box'], [67.2, -11.3, 10.9, 6.6, 'box'],
  [158.7, -10.35, 9.2, 6.8], [175.7, -10.1, 10.9, 6.7, 'box'],
  [180.4, -10.3, 9.6, 6.2, 'box'], [184.7, -10.1, 9.4, 5.9, 'box'], [200.3, -10.2, 9.6, 5.5, 'box'],
  [35.2, 11.78, 7.32, 6.4], [87.2, 12.68, 5.49, 6.4], [131.65, 12.91, 5.49, 7.38],
  [181.2, 13.12, 7.92, 9.14], [200.3, 13.4, 3.05, 1.83],
]
function tree(batch: Batches, [u, , h, w, kind]: Specimen, x: number, y: number, z: number) {
  const id = kind === 'palm' ? palmPart(batch)
    : kind === 'box' ? treePart(batch, 'gum', 0, true)
    : kind === 'unknown' ? 'oak1' : 'landess-magnolia'
  if (!batch.parts.has(id)) batch.parts.set(id, {
    geo: magnolia(document.documentElement.classList.contains('touch-ui')),
    mat: batch.parts.get('oak0')!.mat,
  })
  const tint = kind ? '#fff5dd' : u % 3 > 1 ? '#d3e3c9' : u % 3 < -1 ? '#f2d6ae' : '#f3f6de'
  batch.shape(id, x, y, z, w, h, w * 0.96, tint, u * 2.4)
}
export function landessCrown(batch: Batches, map: Terrain, x: number, z: number) {
  if (x < 1173 || x > 1457 || z < 1816 || z > 2003) return false
  const [u, v] = local(x, z)
  const record = retained.find(([a, b]) => Math.abs(a - u) < 0.03 && Math.abs(b - v) < 0.03)
  if (!record) return false
  tree(batch, record, x, map.height(x, z), z)
  return true
}

const owner = bucket(...world(0, 0))
export function landessEast(key: number, batch: Batches, map: Terrain, decor: Flat, glow: typeof halo) {
  if (key !== owner) return
  landessWalk(batch, map, [...retained, ...infill])
  for (const t of infill) {
    const [x, z] = world(t[0], t[1])
    tree(batch, t, x, map.height(x, z), z)
    decor.shadows.push([x - 0.45, z, t[3] * 0.41])
  }
  // Low 3DEP returns behind the walk. Approximate the groups rather than
  // treating returns over the bike lane or apron mouths as vegetation.
  for (const [a, b, v, h] of [
    [25, 42, -14.5, 1.88], [108, 119, -15.1, 1.19], [153, 159, -14.1, 0.96],
    [176, 183, -14.5, 1.68], [13, 19, 15.1, 0.98], [25, 31, 16.2, 1.27],
    [49, 55, 16.4, 0.69], [90, 94, 16.7, 1.41], [105.35, 107.5, 17.6, 1.42],
    [115.9, 118.5, 18.2, 1.34], [178, 183, 18.3, 1.44], [194, 200, 16.4, 0.7],
  ]) {
    for (let u = a; u < b; u += 1.01 * h) {
      const [x, z] = world(u, v + 0.16 * Math.cos(3 * u))
      const rise = h * (0.92 + 0.13 * Math.sin(2 * u))
      batch.shape('shrub0', x, map.height(x, z) - 0.09, z, h * 1.39, rise, h * 0.93,
        u % 4 < 2 ? '#cbd29e' : '#eae1b5', yaw + 0.15 * Math.cos(u))
      decor.shadows.push([x, z, h * 0.87])
    }
  }
  // San José street lights 56558, 28968, 378, 8768. The third record has
  // an 8 ft arm but no pole height. Use the midpoint of the other three.
  const day = location.search.includes('daylight')
  for (const [u, v] of [[-65.7, 11.8], [17.65, 11.65], [105.15, 11.64], [183.9, 12.04]]) {
    const [x, z] = world(u, v), y = map.height(x, z), h = 8.23
    const add = batch.frame(x, y, z, yaw)
    const point = (d: number, t: number) => {
      const [a, b] = world(u, v - d)
      return [a, y + t, b]
    }
    add('cylinder', 0, 0.16, 0, 0.41, 0.45, 0.41, '#afa69a')
    add('cylinder', 0, 0.54, 0, 0.29, 0.42, 0.29, '#626271')
    add('cylinder', 0, 2.31, 0, 0.194, 3.32, 0.194, '#95969d')
    add('cylinder', 0, 5.96, 0, 0.145, 4.1, 0.145, '#b2b2ad')
    add('cylinder', 0, 7.64, 0, 0.187, 0.24, 0.187, '#646270')
    batch.beam(point(0, 7.65), point(0.97, 8.12), 0.102, '#a4a1a2')
    batch.beam(point(0.97, 8.12), point(2.44, h), 0.084, '#c0bbb6')
    add('box', 0, h, -2.44, 0.41, 0.15, 0.84, '#696a77')
    add('box', 0, h - 0.101, -2.51, 0.34, 0.08, 0.62, day ? '#eee5d5' : '#fff4cd', 0, !day)
    if (!day) {
      const [a, b, c] = point(2.51, h - 0.16)
      glow(batch, a, b, c, 3.31, '#ffdb9f', 0.68)
      decor.lights.push([a, c, 10.9])
    }
  }
}
