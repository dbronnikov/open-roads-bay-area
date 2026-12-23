import * as T from 'three'
import { bucket, type Terrain } from '../map'
import { ashlandTree } from './ashlandTree'
import type { Props } from './props'

// 2020 USGS canopy peaks along the western edge of Pinewood Park. The City
// arborist inventory places Canary Island pines along this windbreak.
// X east, Z south, height and estimated spread in metres. Keep v17 stems.
export const windbreak = [
  [-2219.4, 2842.8, 22, 10.1], [-2215.5, 2849.8, 19.4, 9.5],
  [-2211.6, 2856.9, 21.7, 10.6], [-2205.7, 2863.9, 22.1, 10.3],
  [-2195.8, 2876, 16.7, 8.4], [-2190.9, 2884.1, 19.5, 9.5],
  [-2186, 2892.2, 18.7, 9.2], [-2180.1, 2903.2, 20.6, 10.4],
  [-2175.2, 2909.3, 16.4, 8.9], [-2172.3, 2916.3, 21.7, 10.4],
]

// Three small trees from the 2022 City inventory, shifted to clear v17
// aprons and walks. The four tall silhouettes follow class 5 returns.
// Fitted positions © OpenStreetMap contributors, ODbL 1.0.
export const streetTrees = [
  [-2184.3, 2843, 3.5, 3.6], [-2117.8, 2875.9, 3.9, 3.4], [-2162.5, 2838.1, 4.4, 3.2],
  [-2189.2, 2793.3, 15.1, 12.4], [-2138.7, 2779.7, 11.4, 10.2],
  [-2094.9, 2795.2, 11.3, 8.1], [-2085, 2886.3, 15.4, 5.1],
]

// Use the normal post-draw retirement pass. This also catches a generated
// oak on an apron whose garage and street belong to different districts.
export function pinesFront(map: Terrain, x: number, z: number) {
  if (x < -2220 || x > -2060 || z < 2770 || z > 2917) return false
  if (windbreak.some(([a, b]) => a === x && b === z)) return true
  const hit = map.closest(x, z, 0)
  return hit.d < 12 && (hit.seg.road.way === 8933983 || hit.seg.road.way === 8934514)
}

// An open leader with upward-curving limbs and hanging sprays. Each spray
// has a dark underside and a broken, sunlit rim. All ten trees share a mesh.
function pine() {
  const xyz: number[] = [], rgb: number[] = []
  const V = T.Vector3, C = T.Color
  const radial = (a: number, r: number, y: number) => new V(r * Math.cos(a), y, r * Math.sin(a))
  const bark = new C(0x985f40), low = new C(0x173537), mid = new C(0x38755a), tip = new C(0x99ad58)
  function vertex(v: T.Vector3, c: T.Color, k: number) {
    xyz.push(v.x, v.y, v.z)
    rgb.push(c.r * k, c.g * k, c.b * k)
  }
  function limb(a: T.Vector3, b: T.Vector3, ra: number, rb: number, n = 3) {
    const axis = b.clone().sub(a).normalize()
    const u = axis.clone().cross(new V(1, 0, 0)).normalize(), v = axis.cross(u)
    const ring = (p: T.Vector3, r: number, i: number) => {
      const t = i * Math.PI * 2 / n
      return p.clone().addScaledVector(u, r * Math.cos(t)).addScaledVector(v, r * Math.sin(t))
    }
    for (let i = 0; i < n; i++) {
      const p = ring(a, ra, i), q = ring(a, ra, i + 1), r = ring(b, rb, i), s = ring(b, rb, i + 1)
      const k = .7 + .22 * Math.sin(13 * i)
      vertex(p, bark, k * .7); vertex(q, bark, k * .7); vertex(r, bark, k)
      vertex(q, bark, k * .7); vertex(s, bark, k); vertex(r, bark, k)
    }
  }
  function spray(p: T.Vector3, size: number, a: number, gain: number) {
    const top = p.clone().add(radial(a, size * .25, size * .56))
    const base = p.clone().add(radial(a, -.26 * size, -.33 * size))
    const edge = (j: number) => {
      const angle = a + j * Math.PI / 4
      return p.clone().add(radial(angle, size * (j % 2 ? .78 : 1), size * (j % 2 ? .04 : -.12)))
    }
    const crown = mid.clone().lerp(tip, .15 + .62 * p.y ** 3)
    for (let j = 0; j < 8; j++) {
      const left = edge(j), right = edge(j + 1)
      vertex(top, crown, gain); vertex(right, mid, gain); vertex(left, mid, gain)
      vertex(base, low, gain); vertex(left, mid, gain); vertex(right, mid, gain)
      const end = p.clone().add(radial(a + (j + .4) * Math.PI / 4, size, -size * (j % 2 ? .46 : .31)))
      vertex(left, mid, gain); vertex(right, mid, gain); vertex(end, low, gain)
    }
  }
  const fork = new V(0, .29, 0)
  limb(new V(), fork, .035, .022, 8)
  limb(fork, new V(0, .95, 0), .022, .004, 8)
  for (let j = 0; j < 23; j++) {
    const t = j / 23, a = j * 2.4 + .17 * Math.sin(j * 5)
    const y = .29 + .56 * t, r = .33 - .21 * t * t + .042 * Math.sin(j * 13)
    const elbow = radial(a, .48 * r, y + .027)
    const p = radial(a + .14, r, y + .09 + .035 * Math.sin(j))
    limb(new V(0, y, 0), elbow, .011, .007)
    limb(elbow, p, .007, .003)
    spray(p, .142 - t * .038, a, .79 + .25 * t)
    spray(radial(a - .4, r * .74, p.y - .038), .118, a, .82)
    spray(radial(a + .5, r * .76, p.y + .02), .102, a, 1.08)
  }
  spray(new V(0, .926, 0), .132, 1, 1)
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(rgb, 3))
  geo.computeVertexNormals()
  return geo
}

export function pinewood(key: number, { batch, map, decor, block }: Props) {
  for (const [x, z, h, w] of windbreak) {
    if (bucket(x, z) !== key) continue
    if (!batch.parts.has('pinewood')) batch.parts.set('pinewood', { geo: pine(), mat: batch.parts.get('oak0')!.mat })
    batch.shape('pinewood', x, map.height(x, z) - .1, z, w, h + .1, w, '#f5ffea', z)
    block(x, z, .34, .34)
    decor.shadows.push([x, z, .63], [x - .13 * h, z + .1, .44 * w])
  }
  for (const [x, z, h, w] of streetTrees) {
    if (bucket(x, z) !== key) continue
    const tint = ['#fff9ca', '#bde6cd', '#f8eaaa'][Math.floor(z) % 3]
    batch.shape(ashlandTree(batch, h > 8), x, map.height(x, z) - .06, z, w, h + .06, w, tint, x)
    const trunk = h > 8 ? .34 : .18
    block(x, z, trunk, trunk)
    decor.shadows.push([x, z, trunk * 1.6], [x - .13 * h, z + .1, .4 * w])
  }
}
