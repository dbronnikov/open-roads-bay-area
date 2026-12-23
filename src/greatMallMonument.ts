import * as T from 'three'
import type { Batches } from './batch'
import { mallEntries } from './mallEntries'

type Point = [number, number, number]
type Section = [x: number, height: number, z: number, halfWidth: number, halfDepth: number]

// An original folded-metal interpretation of the 20 ft public monument.
// Tapered octagonal sections, asymmetric bronze inlays and a swept mane.
export function greatMallMonument(batch: Batches, base: number, day: boolean) {
  const [x, z, yaw] = mallEntries[3]
  const vertices: number[] = [],
    colors: number[] = []
  const gold = new T.Color('#ffbf23'),
    sun = new T.Color('#ffdc54'),
    copper = new T.Color('#c65a13'),
    dark = new T.Color('#633626')
  function tri(p: Point, q: Point, r: Point, c: T.Color) {
    vertices.push(...p, ...q, ...r)
    for (let i = 0; i < 3; i++) colors.push(c.r, c.g, c.b)
  }
  function section(rows: Section[], horizontal = false, plain?: T.Color) {
    const sides = 8
    let prev: Point[] = []
    rows.forEach(([u, h, v, w, d], j) => {
      const cur: Point[] = []
      for (let i = 0; i < sides; i++) {
        const a = ((i + 0.5) * 2 * Math.PI) / sides
        const t = Math.cos(a) * w
        cur.push([u + (horizontal ? 0 : t), h + (horizontal ? t : 0), v + Math.sin(a) * d])
      }
      for (let i = 0; i < sides; i++) {
        const k = (i + 1) % sides
        if (!j || j === rows.length - 1) tri(cur[i], cur[k], [u, h, v], plain ?? gold)
        if (!j) continue
        const p = prev[i],
          q = prev[k],
          r = cur[k],
          s = cur[i]
        const amber = (i + j) % 3 === 0 ? sun : gold
        if (!plain && (i * 5 + j * 7) % 11 < 7) {
          const mid: Point = [
            (p[0] + q[0] + r[0] + s[0]) * 0.25,
            (p[1] + q[1] + r[1] + s[1]) * 0.25,
            (p[2] + q[2] + r[2] + s[2]) * 0.25,
          ]
          const inset = (a: Point): Point => [
            a[0] * 0.72 + mid[0] * 0.28,
            a[1] * 0.72 + mid[1] * 0.28,
            a[2] * 0.72 + mid[2] * 0.28,
          ]
          const outer = [p, q, r, s],
            inner = outer.map(inset)
          for (let l = 0; l < 4; l++) {
            const n = (l + 1) % 4
            tri(outer[l], outer[n], inner[n], amber)
            tri(outer[l], inner[n], inner[l], amber)
          }
          tri(inner[0], inner[1], inner[2], copper)
          tri(inner[2], inner[3], inner[0], copper)
        } else {
          tri(p, q, r, plain ?? amber)
          tri(p, r, s, plain ?? gold)
        }
      }
      prev = cur
    })
  }
  for (const side of [-1, 1]) {
    const v = side * 0.245
    for (const front of [false, true]) {
      const u = front ? -0.9 + side * 0.1 : 1.08 + side * 0.15
      section(
        [
          [u - 0.051, 0, v, 0.151, 0.119],
          [u, 0.144, v, 0.116, 0.096],
        ],
        false,
        dark,
      )
      section([
        [u, 0.14, v, 0.114, 0.098],
        [u, 0.65, v, 0.085, 0.08],
        [u + (front ? 0.04 : -0.12), 1.18, v, 0.126, 0.108],
        [u + (front ? 0.04 : -0.23), 1.35, v, 0.12, 0.094],
        [u + (front ? 0.08 : -0.39), 1.96, v, 0.185, 0.13],
        [front ? -0.72 : 0.65, 2.49, v * 0.72, 0.295, 0.21],
      ])
    }
    section([
      [-1.03, 5.65, v * 0.32, 0.079, 0.04],
      [-0.895, 5.83, v, 0.115, 0.05],
      [-0.805, 5.96, v * 1.32, 0.015, 0.012],
    ])
    section(
      [
        [-1.13, 5.77, v * 0.33, 0.05, 0.055],
        [-1.08, 6, v * 0.44, 0.047, 0.04],
        [-1.065, 6.09, v * 0.45, 0.064, 0.06],
      ],
      false,
      dark,
    )
  }
  section(
    [
      [-1.06, 2.65, 0, 0.35, 0.28],
      [-0.84, 2.61, 0, 0.59, 0.398],
      [-0.45, 2.59, 0, 0.62, 0.435],
      [0.03, 2.55, 0, 0.55, 0.44],
      [0.45, 2.49, 0, 0.47, 0.383],
      [0.79, 2.45, 0, 0.43, 0.35],
      [1.013, 2.38, 0, 0.254, 0.212],
    ],
    true,
  )
  section([
    [-0.54, 2.46, 0, 0.64, 0.394],
    [-0.66, 2.94, 0, 0.55, 0.36],
    [-0.78, 3.36, 0, 0.43, 0.28],
    [-0.88, 3.84, 0, 0.315, 0.232],
    [-1, 4.31, 0, 0.27, 0.21],
    [-1.09, 4.73, 0, 0.213, 0.179],
    [-1.15, 5.1, 0, 0.189, 0.154],
    [-1.2, 5.52, 0, 0.209, 0.145],
  ])
  section(
    [
      [-0.2, 3, 0, 0.079, 0.063],
      [-0.43, 3.5, 0, 0.102, 0.067],
      [-0.697, 4.37, 0, 0.074, 0.046],
      [-0.954, 5.56, 0, 0.044, 0.039],
    ],
    false,
    dark,
  )
  section(
    [
      [-1, 5.57, 0, 0.142, 0.13],
      [-1.19, 5.55, 0, 0.295, 0.2],
      [-1.45, 5.454, 0, 0.245, 0.216],
      [-1.76, 5.31, 0, 0.173, 0.15],
      [-2, 5.224, 0, 0.134, 0.156],
      [-2.064, 5.22, 0, 0.084, 0.078],
    ],
    true,
  )
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geo.computeVertexNormals()
  const mesh = new T.Mesh(
    geo,
    new T.MeshLambertMaterial({
      side: T.DoubleSide,
      vertexColors: true,
      emissive: day ? '#6d3104' : '#a24e09',
    }),
  )
  // Keep the entire base on the existing solid path. No new collision volume.
  const u = 6.75,
    v = 1.386
  mesh.position.set(x + Math.cos(yaw) * u + Math.sin(yaw) * v, base, z - Math.sin(yaw) * u + Math.cos(yaw) * v)
  mesh.rotation.y = yaw + 0.031
  mesh.userData.release = () => mesh.material.dispose()
  batch.attach(mesh)
}
