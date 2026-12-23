import * as T from 'three'
import type { Terrain } from './map.ts'
import type { Batches } from './batch.ts'
import { milmont, point } from './milmontPlan.ts'

// Crown groups in April 2020 returns and the 2022 ortho. Keep the
// south-west shade trees back from the measured lamp and parking bays.
// Widths and species are visual approximations.
export const crowns = [
  [-31, 17, 14.8, 11],
  [-36, 19, 13.7, 10],
  [-24, 31, 13.1, 10.4],
  [26, -30, 5.9, 5.8],
  [26, -50, 6.5, 5.7],
  [26, 30, 4.2, 5.1],
  [37, 26, 9.5, 8.7],
  [25, 81, 4.1, 5.3],
]
export function bankCrowns(batch: Batches, map: Terrain) {
  for (const [u, v, h, w] of crowns) {
    const [x, z] = point(u, v)
    batch.shape('oak0', x, map.height(x, z) - 0.18, z, w, h, w, u < 0 ? '#b5c4cd' : '#e8d3a3', u)
  }
}

// Two surveyed silhouettes on the east bank, built from a single instanced
// steel section. The conductor curves only join this pair. Their sag and
// the lattice pattern are reconstructed from the downstream reference.
export const towers = [
  [32, -103, 36.4],
  [31, 138, 36.7],
]
export function bankSkyline(map: Terrain, mobile: boolean) {
  const bars: T.Matrix4[] = [],
    colors: number[] = []
  const obj = new T.Object3D(),
    unit = new T.Vector3(0, 1, 0)
  function bar(a: number[], b: number[], width: number, color = 0x848388) {
    const axis = new T.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2])
    obj.position.fromArray(a).addScaledVector(axis, 0.5)
    obj.scale.set(width, axis.length(), width)
    obj.quaternion.setFromUnitVectors(unit, axis.normalize())
    obj.updateMatrix()
    bars.push(obj.matrix.clone())
    colors.push(color)
  }
  const levels = [
    [0, 0.86],
    [3, 0.55],
    [6, 0.62],
    [9, 0.71],
    [13, 0.74],
    [18, 1],
    [22, 1.49],
    [26, 1.98],
    [32, 2.68],
  ]
  for (const [u, v, top] of towers) {
    const foot = map.height(...point(u, v)) - 0.7
    for (let face = 0; face < 4; face++) {
      function corner(i: number, j: number) {
        const [d, r] = levels[i]
        const angle = ((face + j) * Math.PI) / 2 + Math.PI / 4
        return [
          u + Math.SQRT2 * r * Math.cos(angle),
          i === levels.length - 1 ? foot : top - d,
          v + Math.SQRT2 * r * Math.sin(angle),
        ]
      }
      for (let i = 1; i < levels.length; i++) {
        const a = corner(i - 1, 0),
          b = corner(i - 1, 1),
          c = corner(i, 0),
          d = corner(i, 1)
        bar(a, b, 0.087)
        bar(a, c, 0.126)
        bar(a, d, 0.073)
        bar(b, c, 0.062, 0x68686e)
      }
    }
    for (const s of [-1, 1])
      for (const h of [top - 2.9, top - 5.9, top - 9.2]) {
        const end = [u + s * 2.83, h, v]
        bar([u, h, v], end, 0.118)
        bar([u + s * 0.66, h + 1.19, v], end, 0.081)
        bar(end, [u + s * 2.83, h - 0.83, v], 0.106, 0x414247)
      }
  }
  for (const s of [-1, 1])
    for (const offset of [2.9, 5.9, 9.2]) {
      const path = (t: number) => [
        32 - t + s * 2.83,
        36.4 + 0.3 * t - offset - 0.83 - 24 * t * (1 - t),
        -103 + 241 * t,
      ]
      for (let i = 0; i < 12; i++) bar(path(i / 12), path((i + 1) / 12), 0.037, 0x524d5a)
    }
  const steel = mobile ? new T.CylinderGeometry(0.67, 0.67, 1, 3, 1, true) : new T.BoxGeometry()
  const mesh = new T.InstancedMesh(steel, new T.MeshLambertMaterial(), bars.length)
  const tint = new T.Color()
  bars.forEach((m, i) => {
    mesh.setMatrixAt(i, m)
    mesh.setColorAt(i, tint.setHex(colors[i]))
  })
  mesh.name = 'Milmont • East bank utility span'
  mesh.position.set(milmont.x, 0, milmont.z)
  mesh.rotation.y = milmont.angle
  mesh.computeBoundingSphere()
  return mesh
}
