import * as T from 'three'
import type { Batches } from './batch'
import { bucket, type Terrain } from './map'
import { curbs, grove, start, end } from './pinardPlan'

// One instanced silhouette for the rows, with lighter outer leaves,
// split grey trunks and small pendant sprays. Unit height above soil.
function forkedTree(compact: boolean) {
  const V = T.Vector3
  const xyz: number[] = [],
    colors: number[] = []
  const bark = new T.Color(0x937868),
    dark = new T.Color(0x265659),
    light = new T.Color(0x7ea45f)
  const radial = (a: number, r: number, y: number) => new V(Math.cos(a) * r, y, Math.sin(a) * r)
  function put(v: T.Vector3, c: T.Color, f: number) {
    xyz.push(v.x, v.y, v.z)
    colors.push(c.r * f, c.g * f, c.b * f)
  }
  function limb(p: T.Vector3, q: T.Vector3, r: number, w: number, n: number) {
    for (let j = 0; j < n; j++) {
      const a = (j * 2 * Math.PI) / n,
        b = ((j + 1) * 2 * Math.PI) / n
      const v = p.clone().add(radial(a, r, 0)),
        u = q.clone().add(radial(b, w, 0))
      const gain = j % 2 ? 0.77 : 1.12
      put(v, bark, gain * 0.74)
      put(q.clone().add(radial(a, w, 0)), bark, gain)
      put(u, bark, gain)
      put(v, bark, gain * 0.74)
      put(u, bark, gain)
      put(p.clone().add(radial(b, r, 0)), bark, gain * 0.74)
    }
  }
  const fork = new V(0.018, 0.287, 0.009)
  limb(new V(0, -0.085, 0), fork, 0.032, 0.02, 6)
  const shell = new T.IcosahedronGeometry(1, 0).getAttribute('position')
  const count = compact ? 5 : 8
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1),
      a = i * 2.4
    const o = radial(a, 0.315 * (1 - t * t), 0.52 + 0.27 * t + 0.058 * Math.cos(a))
    const r = (compact ? 0.29 : 0.235) - 0.035 * t
    limb(fork, o, 0.014, 0.006, 3)
    for (let j = 0; j < shell.count; j++) {
      const x = shell.getX(j),
        y = shell.getY(j),
        z = shell.getZ(j)
      const l = r * (1 + 0.15 * Math.cos(5 * x + 3 * z - a))
      const v = radial(a + Math.atan2(z, x), l * Math.hypot(x, z), y * l * 0.94 + 0.036 * x)
      put(
        v.add(o),
        dark.clone().lerp(light, 0.37 + 0.33 * y + 0.19 * t),
        0.94 + 0.37 * y + 0.14 * Math.sin(12 * x + a),
      )
    }
    if (!compact)
      for (let j = 0; j < 6; j++) {
        const b = a + j * 2.39
        const tip = o.clone().add(radial(b, r * 0.76, 0.073 * Math.sin(b)))
        put(tip, dark, 1.12)
        put(tip.clone().add(radial(b + 1.5, 0.088, 0.049)), light, 0.9)
        put(tip.clone().add(radial(b, 0.083, -0.058 + 0.036 * Math.cos(2 * b))), dark, 0.8)
      }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geo.computeBoundingBox()
  const size = geo.boundingBox!.getSize(new V())
  geo.scale(1 / size.x, 1 / geo.boundingBox!.max.y, 1 / size.z)
  geo.computeVertexNormals()
  return geo
}

// Already part of the base city, including when the Sierra ribbon is off.
// Stream once with the Piedmont district just north of the Pinard mouth.
const owner = bucket(1951.11, 1110.77)
export function pinard(batch: Batches, map: Terrain, key: number | null) {
  if (key !== owner) return
  const compact = document.documentElement.classList.contains('touch-ui')
  if (!batch.parts.has('pinardTree'))
    batch.parts.set('pinardTree', { geo: forkedTree(compact), mat: batch.parts.get('oak0')!.mat })
  for (const { x, z, h, w, color } of grove) {
    batch.shape('pinardTree', x, map.height(x, z), z, w, h, w * (0.91 + 0.08 * Math.cos(z)), color, z * 1.77)
  }

  // Sample both ends on the game mesh. Joined tops run along the grade,
  // even where the opposite lane is more than three metres lower.
  const o = batch.obj
  const taper = (z: number) => Math.max(0, 1 - Math.min(z - start, end - z) / 4.8) * 0.115
  for (const path of curbs)
    for (let i = 1; i < path.length; i++) {
      const [x, z] = path[i - 1],
        [u, v] = path[i]
      const y = map.height(x, z) - taper(z),
        q = map.height(u, v) - taper(v)
      o.position.set((x + u) * 0.5, (y + q) * 0.5 - 0.045, (z + v) * 0.5)
      o.rotation.set(0, Math.atan2(z - v, u - x), Math.atan2(q - y, Math.hypot(u - x, v - z)))
      o.scale.set(Math.hypot(u - x, q - y, v - z) - 0.012, 0.32, 0.204)
      batch.put('box', i % 4 === 0 ? '#b7aa98' : '#c7b9a8')
    }
}
