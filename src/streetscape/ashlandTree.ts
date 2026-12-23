import * as T from 'three'
import type { Batches } from '../batch'

// Local ash and smaller yard crowns. Three leaf masses per primary limb
// leave visible forks and irregular sky gaps at windshield height. Keep
// each specimen below 1,100 triangles including bark and outer leaves.
function canopy(spreading: boolean) {
  const V = T.Vector3, C = T.Color
  let seed = spreading ? 667 : 89
  const random = () => (seed = (1664525 * seed + 1013904223) >>> 0) / 4294967296
  const radial = (a: number, r: number, h: number) => new V(Math.cos(a) * r, h, Math.sin(a) * r)
  const xyz: number[] = [], rgb: number[] = []
  const vertex = (p: T.Vector3, color: T.Color, value = 1) => {
    xyz.push(...p)
    rgb.push(color.r * value, color.g * value, color.b * value)
  }
  const lo = new C(0x313841), mid = new C(spreading ? 0x437645 : 0x477f53), hi = new C(0xacbf62)
  const bark = new C(0x896950)
  function branch(a: T.Vector3, b: T.Vector3, r: number, tip: number, sides = 4) {
    const v = b.clone().sub(a).normalize()
    const right = v.clone().cross(new V(0, 0, 1)).normalize()
    const up = right.clone().cross(v)
    const at = (p: T.Vector3, radius: number, t: number) =>
      p.clone().addScaledVector(right, radius * Math.sin(t)).addScaledVector(up, radius * Math.cos(t))
    for (let j = 0; j < sides; j++) {
      const u = j * 6.283185 / sides, v = (j + 1) * 6.283185 / sides
      const gain = .73 + .27 * random()
      const p = at(a, r, u), q = at(b, tip, v)
      vertex(p, bark, gain * .66)
      vertex(at(a, r, v), bark, gain * .78)
      vertex(q, bark, gain)
      vertex(p, bark, gain * .66)
      vertex(q, bark, gain)
      vertex(at(b, tip, u), bark, gain)
    }
  }
  const ico = new T.IcosahedronGeometry(1, 0).getAttribute('position')
  function leaves(center: T.Vector3, w: number, h: number, gain: number) {
    const tilt = new T.Euler(.7 * random(), 6.28 * random(), .6 * random())
    for (let i = 0; i < ico.count; i++) {
      const v = new V().fromBufferAttribute(ico, i).applyEuler(tilt)
      const t = T.MathUtils.clamp(.48 + v.y * .4 + (center.y - .61) * .7, 0, 1)
      const color = t < .54 ? lo.clone().lerp(mid, t / .54) : mid.clone().lerp(hi, (t - .54) * 2.17)
      v.multiplyScalar(1 + .13 * Math.sin(v.x * 19 + v.z * 7 + v.y * 51))
      vertex(center.clone().add(new V(v.x * w, v.y * h, v.z * w)), color, gain)
    }
  }
  const collar = new V(0, .037, 0)
  const fork = new V(.016, spreading ? .215 : .173, -.01)
  const hub = new V(-.024, .407, .018)
  branch(new V(), collar, .036, .023, 8)
  branch(collar, fork, .024, .019, 7)
  branch(fork, hub, .019, .013, 6)
  branch(hub, new V(.035, .86, 0), .013, .004)
  for (let j = 0; j < 10; j++) {
    const t = j / 10, a = j * 2.39996 + .34 * random()
    const radius = .321 - .187 * t ** 2 + .078 * random()
    const height = (spreading ? .505 : .423) + (spreading ? .35 : .43) * t + .07 * random()
    const elbow = radial(a + .36, radius * .52, height * .68)
    const center = radial(a, radius, height)
    const end = radial(a + .49, radius * .92, height + .072)
    branch(fork.clone().lerp(hub, Math.min(1, 1.5 * t)), elbow, .014, .009)
    branch(elbow, center, .009, .003)
    branch(elbow, end, .006, .002, 3)
    leaves(center, .195, .158, .87)
    leaves(end, .129, .121, 1.1)
    leaves(center.clone().add(radial(a + 1.3, .137, -.045)), .099, .091, .94)
    for (let k = 0; k < 12; k++) {
      // A small, tapered spray on the lobe rim. Keep a narrow silhouette
      // at grazing angles and a darker attachment below the leaf tip.
      const q = k * 2.4, d = .152 + .019 * random()
      const p = center.clone().add(radial(q, d, random() * .157 - .078))
      vertex(p.clone().add(radial(q - 1.8, .029, -.014)), mid, .75)
      vertex(p.clone().add(radial(q + 1.8, .031, -.021)), mid)
      vertex(p.clone().add(radial(q + .7, .056, .036)), hi, .87)
    }
  }
  leaves(new V(0, .822, 0), .253, .192, .92)
  leaves(new V(0, .603, 0), .291, .21, .78)
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(rgb, 3))
  g.computeVertexNormals()
  g.computeBoundingBox()
  const size = g.boundingBox!.getSize(new V()), gain = 1 / Math.max(size.x, size.z)
  g.scale(gain, 1 / size.y, gain)
  return g
}

export function ashlandTree(batch: Batches, spreading: boolean) {
  const name = spreading ? 'ashland-ash' : 'ashland-round'
  if (!batch.parts.has(name)) batch.parts.set(name, { geo: canopy(spreading), mat: batch.parts.get('oak0')!.mat })
  return name
}
