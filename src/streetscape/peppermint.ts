import * as T from 'three'
import type { Batches } from '../batch'

// Nichols' peppermint on the Stemel bend. A high irregular fork with
// grey-green sprays hanging below the outer branches. One shared part.
export function peppermint(batch: Batches) {
  const key = 'evans-peppermint'
  if (batch.parts.has(key)) return key
  const V = T.Vector3
  const polar = (theta: number, r: number, y: number) => new V(Math.cos(theta) * r, y, Math.sin(theta) * r)
  const xyz: number[] = [], rgb: number[] = []
  const bark = new T.Color(0x977f6b), shade = new T.Color(0x253f45)
  const leaf = new T.Color(0x5f8875), sun = new T.Color(0xb8bb79)
  const vertex = (p: T.Vector3, color: T.Color, s: number) => {
    xyz.push(...p)
    rgb.push(s * color.r, s * color.g, s * color.b)
  }
  function bough(a: T.Vector3, b: T.Vector3, r: number, tip: number, n = 4) {
    const axis = b.clone().sub(a).normalize()
    const u = axis.clone().cross(new V(0, 0, 1)).normalize(), v = axis.cross(u)
    const rim = (p: T.Vector3, size: number, i: number) => {
      const angle = 2 * Math.PI * i / n
      return p.clone().addScaledVector(u, size * Math.cos(angle)).addScaledVector(v, size * Math.sin(angle))
    }
    for (let i = 0; i < n; i++) {
      const p = rim(a, r, i), q = rim(b, tip, i + 1)
      const light = .8 + .2 * Math.sin(i * 8)
      vertex(p, bark, light * .65)
      vertex(rim(a, r, i + 1), bark, light * .73)
      vertex(q, bark, light)
      vertex(q, bark, light)
      vertex(rim(b, tip, i), bark, light)
      vertex(p, bark, light * .65)
    }
  }
  const cluster = new T.IcosahedronGeometry(1, 0).getAttribute('position')
  function spray(p: T.Vector3, theta: number, size: number) {
    const tilt = new T.Euler(.4, theta, -.3)
    const fill = leaf.clone().lerp(sun, Math.max(0, p.y - .55))
    for (let i = 0; i < cluster.count; i++) {
      const q = new V().fromBufferAttribute(cluster, i).applyEuler(tilt)
      const gain = .59 + q.y * .41
      q.multiply(new V(size, size * .49, size * .88))
      vertex(q.add(p), shade.clone().lerp(fill, gain), .98)
    }
    // Small leaf fans overhang the clump with uneven, tapering ends.
    for (let i = 0; i < 12; i++) {
      const a = theta + 2.4 * i
      const tip = p.clone().add(polar(a, size * (1 + .19 * Math.cos(7 * a)), -size * (.54 + .31 * Math.sin(9 * a))))
      vertex(p.clone().add(polar(a - .22, size * .82, size * .08)), fill, .94)
      vertex(p.clone().add(polar(a + .23, size * .79, size * .14)), fill, .74)
      vertex(tip, shade, 1.1)
    }
  }
  const root = new V(), heel = new V(.003, .039, 0)
  const fork = new V(-.02, .28, .018), crown = new V(.03, .61, -.03)
  bough(root, heel, .043, .028, 8)
  bough(heel, fork, .028, .022, 8)
  bough(fork, crown, .021, .011, 6)
  for (let j = 0; j < 13; ++j) {
    const a = 2.4 * j, t = j / 12
    const base = fork.clone().lerp(crown, t)
    const elbow = polar(a - .26, .16 - .06 * t, base.y + .145)
    const radius = .33 - .21 * t ** 3 + .044 * Math.sin(2 * j)
    const end = polar(a, radius, .53 + .36 * t - .04 * Math.cos(7 * j))
    const side = polar(a + .42, radius * .84, end.y + .066)
    bough(base, elbow, .013, .008)
    bough(elbow, end, .008, .003)
    bough(elbow, side, .006, .002)
    spray(end, a, .173)
    spray(side, a + 1, .136)
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(rgb, 3))
  g.computeBoundingBox()
  const size = g.boundingBox!.getSize(new V()), scale = 1 / Math.max(size.x, size.z)
  g.scale(scale, 1 / size.y, scale)
  g.computeVertexNormals()
  batch.parts.set(key, { geo: g, mat: batch.parts.get('oak0')!.mat })
  return key
}
