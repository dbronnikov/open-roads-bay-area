import * as T from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

export type Point = T.Vector3
export const vec = (x: number, y: number, z: number) => new T.Vector3(x, y, z)
export const steps = (n: number, start = 0, end = 1) =>
  Array.from({ length: n + 1 }, (_, i) => start + (i * (end - start)) / n)
export function mesh(parent: T.Group, geometry: T.BufferGeometry, material: T.Material, at?: Point) {
  const obj = new T.Mesh(geometry, material)
  if (at) obj.position.copy(at)
  parent.add(obj)
  return obj
}

// Indexed patches keep a smooth normal across each section. Separate patches
// at hard creases such as panel shut lines deliberately split the normals.
export function patch(
  group: T.Group,
  material: T.Material,
  u: number[] | number,
  v: number[] | number,
  point: (u: number, v: number) => Point,
) {
  const us = typeof u === 'number' ? steps(u) : u,
    vs = typeof v === 'number' ? steps(v) : v
  const xyz: number[] = [],
    ix: number[] = []
  const n = us.length
  for (const y of vs)
    for (const x of us) {
      const i = xyz.length / 3
      const p = point(x, y)
      xyz.push(p.x, p.y, p.z)
      if (i >= n && i % n) ix.push(i - n - 1, i - 1, i, i - n - 1, i, i - n)
    }
  const geom = new T.BufferGeometry()
  geom.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
  geom.setIndex(ix)
  geom.computeVertexNormals()
  material.side = T.DoubleSide
  return mesh(group, geom, material)
}

export function rail(group: T.Group, points: Point[], radius: number, material: T.Material, smooth = false) {
  if (points.length < 2) return
  const path = new T.CatmullRomCurve3(points)
  return mesh(
    group,
    new T.TubeGeometry(path, smooth ? points.length * 3 : points.length - 1, radius, radius < 0.01 ? 4 : 8),
    material,
  )
}
export function block(
  group: T.Group,
  material: T.Material,
  at: Point,
  w: number,
  h: number,
  d: number,
  r = 0.01,
) {
  const geom = r ? new RoundedBoxGeometry(w, h, d, r > 0.035 ? 2 : 1, r) : new T.BoxGeometry(w, h, d)
  return mesh(group, geom, material, at)
}

// Bake static components into a single draw per finish. Rolling assemblies
// stay independent so the front wheels can steer and the calipers stay put.
export function batch(group: T.Group) {
  const byMaterial = new Map<T.Material, T.BufferGeometry[]>()
  for (const part of [...group.children]) {
    if (!(part instanceof T.Mesh)) continue
    part.updateMatrix()
    // Each static part owns its geometry. Preserve patch indices instead
    // of expanding the curved sheet metal into a triangle soup on every swap.
    const geometry = part.geometry as T.BufferGeometry
    if (!geometry.index) {
      const count = geometry.getAttribute('position').count
      const indices = count < 65536 ? new Uint16Array(count) : new Uint32Array(count)
      for (let i = 0; i < count; i++) indices[i] = i
      geometry.setIndex(new T.BufferAttribute(indices, 1))
    }
    geometry.applyMatrix4(part.matrix)
    if (!part.material.map) geometry.deleteAttribute('uv')
    if (!geometry.hasAttribute('normal')) geometry.computeVertexNormals()
    if (!byMaterial.has(part.material)) byMaterial.set(part.material, [])
    byMaterial.get(part.material)!.push(geometry)
    part.removeFromParent()
  }
  for (const [material, parts] of byMaterial)
    mesh(group, parts.length === 1 ? parts[0] : mergeGeometries(parts), material)
}
