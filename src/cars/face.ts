import * as T from 'three'
import { mix, sat, smooth, type Design } from './shape'
import { vec, mesh, patch, rail, steps } from './surface'

export interface Finishes {
  paint: T.Material
  chrome: T.Material
  black: T.Material
  tail: T.MeshBasicMaterial
}
export function makeFace(body: T.Group, d: Design, materials: Finishes, end: 1 | -1) {
  const { spec, W, L, boxy, sporty } = d
  const front = end < 0,
    top = front ? d.nose : d.deck,
    bottom = front ? d.chin : d.apron
  const bow = boxy ? 0.052 : front ? (sporty ? 0.184 : 0.16) : 0.117
  const corner = boxy ? 0.147 : front ? 0.188 : 0.192
  function rim(x: number) {
    const u = Math.abs(x)
    const crown = front ? (sporty ? 0.04 : boxy ? 0.006 : 0.018) : -0.008
    return top + crown * smooth(0.37, 0.806, u) - (boxy ? 0.032 : 0.054) * smooth(0.82, 1.007, u)
  }
  // One mapping for the painted bumper, lighting, trim, and the two boundary
  // curves where the front/rear panels join the fenders and the hood.
  function at(x: number, y: number, depth = 0) {
    const u = Math.abs(x),
      t = sat((y - bottom) / (rim(x) - bottom))
    const setback = bow * u * u + corner * u ** 15
    const bevel =
      0.049 * (1 - smooth(0, 0.168, t)) +
      0.015 * (1 - smooth(0, 0.035, t)) +
      0.031 * smooth(0.89, 1, t) +
      0.021 * smooth(0.977, 1, t)
    const bumper = 0.033 * smooth(0.358, 0.51, t) + 0.014 * smooth(0.52, 0.84, t)
    const z = L - setback - bevel - bumper + depth
    const inset = (0.057 * smooth(0.25, 0, t) + 0.018 * smooth(0.963, 1, t)) * u ** 4
    return vec(x * (W - inset), y, end * z)
  }
  const xs = [
    ...steps(11, 0, 0.748),
    0.786,
    0.79734,
    0.823,
    0.851,
    0.876,
    0.897,
    0.918,
    0.939,
    0.953,
    0.965,
    0.97,
  ]
  const ys = [
    0, 0.016, 0.04, 0.092, 0.137, 0.182, 0.25, 0.352, 0.399, 0.449, 0.501, 0.55, 0.636, 0.713, 0.75, 0.775,
    0.801, 0.836, 0.889, 0.927, 0.954, 0.975, 0.986, 0.995, 1,
  ]
  const edge = (x: number, t: number) => at(x, mix(bottom, rim(x), t))
  patch(
    body,
    materials.paint,
    [
      ...xs
        .slice(1)
        .reverse()
        .map((x) => -x),
      ...xs,
    ],
    ys,
    edge,
  )
  patch(body, materials.black, steps(42, -0.97, 0.97), 1, (x, t) => {
    const p = edge(x, 0)
    p.z -= end * t * 0.17
    return p
  })

  // Subdivide the longest unsupported edges so wide strips and light lenses
  // follow the curved corners without sinking inside the shell.
  function poly(points: number[][], mat: T.Material, depth = 0.006) {
    const src = points.map(([x, y]) => new T.Vector2(x, y))
    const triangles = T.ShapeUtils.triangulateShape(src, [])
    const xyz: number[] = []
    const measure = (a: T.Vector2, b: T.Vector2) =>
      Math.max(
        Math.abs(a.x - b.x) * (Math.max(Math.abs(a.x), Math.abs(b.x)) > 0.795 ? 46 : 14),
        Math.abs(a.y - b.y) * 28,
      )
    function fill(a: T.Vector2, b: T.Vector2, c: T.Vector2) {
      const ab = measure(a, b),
        bc = measure(b, c),
        ca = measure(c, a)
      if (Math.max(ab, bc, ca) <= 1) {
        for (const v of [a, b, c]) {
          const p = at(v.x, v.y, depth)
          xyz.push(p.x, p.y, p.z)
        }
        return
      }
      if (bc > ab && bc >= ca) return fill(b, c, a)
      if (ca > ab) return fill(c, a, b)
      const m = a.clone().lerp(b, 0.5)
      fill(a, m, c)
      fill(m, b, c)
    }
    for (const [i, j, k] of triangles) fill(src[i], src[j], src[k])
    if (!xyz.length) return
    const geom = new T.BufferGeometry()
    geom.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
    geom.computeVertexNormals()
    mat.side = T.DoubleSide
    mesh(body, geom, mat)
  }
  function line(points: number[][], radius: number, mat: T.Material, depth = 0.006) {
    const pts = [at(points[0][0], points[0][1], depth)]
    for (let i = 1; i < points.length; i++) {
      const [x, y] = points[i - 1],
        [xx, yy] = points[i]
      const count = Math.ceil(Math.hypot(xx - x, yy - y) * 35)
      for (let j = 1; j <= count; j++) pts.push(at(mix(x, xx, j / count), mix(y, yy, j / count), depth))
    }
    rail(body, pts, radius, mat)
  }
  return { spec, body, W, L, top, bottom, ...materials, poly, line, at, edge, xs, ys, rim }
}
export type Face = ReturnType<typeof makeFace>
