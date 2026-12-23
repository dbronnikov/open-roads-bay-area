import * as T from 'three'
import type { Props } from './streetscape/props'

// The young trees are under four metres tall on average. A single
// instanced forked silhouette is enough for the whole line of saplings.
function specimen() {
  const pos: number[] = [],
    rgb: number[] = []
  function copy(g: T.BufferGeometry, color: number, glow: number) {
    const p = g.attributes.position,
      c = new T.Color(color)
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i)
      const f = 0.61 + glow * y + 0.09 * Math.sin(i * 67.11)
      pos.push(p.getX(i), y, p.getZ(i))
      rgb.push(c.r * f, c.g * f, c.b * f)
    }
  }
  function stem(x: number, z: number, y: number, base: number, radius: number) {
    const dir = new T.Vector3(x, y - base, z)
    const g = new T.CylinderGeometry(radius * 0.35, radius, dir.length(), 5, 1, true).toNonIndexed()
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), dir.normalize()))
    g.translate(x / 2, (y + base) / 2, z / 2)
    copy(g, 0x775444, 0.25)
  }
  stem(0.018, 0.01, 0.94, 0, 0.024)
  for (let i = 0; i < 12; i++) {
    const a = i * 2.399,
      r = 0.32 - 0.019 * i,
      x = Math.cos(a) * r,
      z = Math.sin(a) * r,
      h = 0.48 + 0.038 * i
    stem(x, z, h, 0.23 + 0.04 * i, 0.012)
    const g = new T.IcosahedronGeometry(1, 0)
    g.scale(0.17, 0.153, 0.178)
      .rotateY(a)
      .rotateZ(-0.23 * Math.cos(a))
      .translate(x, h, z)
    copy(g, i < 4 ? 0x475f42 : i < 9 ? 0x557549 : 0x7b914d, 0.68)
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(rgb, 3))
  g.computeVertexNormals()
  return g
}
export function sapling(
  { batch, map, block, decor }: Props,
  x: number,
  z: number,
  h: number,
  w: number,
) {
  const key = 'hammond-sapling'
  if (!batch.parts.has(key)) batch.parts.set(key, { geo: specimen(), mat: batch.parts.get('oak0')!.mat })
  batch.shape(key, x, map.height(x, z) - 0.08, z, w, h, w, z % 3 ? '#eceac8' : '#bed3da', z * 2.4)
  block(x, z, 0.15, 0.15)
  decor.shadows.push([x - h * 0.16, z + 0.09, w * 0.37], [x, z, 0.31])
}
