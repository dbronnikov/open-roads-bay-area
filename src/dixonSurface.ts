import * as T from 'three'
import type { Batches } from './batch'
import type { Terrain } from './map'

// Four independent rock-filled islands. x,z are spine stations in the game
// grid. Widths are full widths, narrowed to the gap between v17 carriageways.
// Keep the existing south R4-7 and east R3-4 bases on the nose of each split.
type Section = [number, number, number]
const islands: Section[][] = [
  [
    [-2503, -2397.98, 1.83],
    [-2470, -2411.79, 2.05],
    [-2436, -2425.22, 2.13],
    [-2419, -2431.56, 2.02],
  ],
  [
    [-2385, -2444.56, 1.05],
    [-2356, -2456.94, 1.07],
    [-2351.33, -2458.32, 1.04],
  ],
  [
    [-2412.77, -2504, 1.28],
    [-2406.47, -2468, 1.36],
    [-2403.65, -2452, 1.39],
  ],
  [
    [-2402.32, -2418.7, 1.48],
    [-2391.62, -2358, 1.91],
    [-2388.72, -2341, 1.96],
    [-2381.52, -2314, 4.26],
  ],
]

export function dixonMedians(batch: Batches, map: Terrain) {
  const vertices: number[] = [],
    colors: number[] = []
  const tint = new T.Color()
  type Pt = [number, number, number]
  function quad(a: Pt, b: Pt, c: Pt, d: Pt, paint: string) {
    tint.set(paint)
    for (const p of [a, b, c, a, c, d]) {
      vertices.push(...p)
      colors.push(tint.r, tint.g, tint.b)
    }
  }
  for (const island of islands) {
    let previous: Pt[] | undefined
    let station = 0
    const last = island.at(-1)!
    const yaw = Math.atan2(last[1] - island[0][1], last[0] - island[0][0])
    const rightX = -Math.sin(yaw),
      rightZ = Math.cos(yaw)
    function slice(x: number, z: number, width: number, end = false) {
      const r = width / 2,
        lip = Math.min(r * 0.54, 0.164)
      const row: Pt[] = []
      // The toe goes below the grid. Each upper vertex is fitted independently
      // to the surface so the island follows both grade and crossfall.
      for (const [u, dy] of [
        [-r, -0.13],
        [-r, 0.123],
        [-r + 0.034, 0.159],
        [-r + lip, 0.159],
        [0, 0.14],
        [r - lip, 0.159],
        [r - 0.034, 0.159],
        [r, 0.123],
        [r, -0.13],
      ]) {
        const X = x + rightX * u,
          Z = z + rightZ * u
        row.push([X + 2403, map.height(X, Z) + dy, Z + 2437])
      }
      if (previous) {
        const stone = ['#90877c', '#8c8174', '#978e82', '#897e76', '#8c8174']
        for (let k = 0; k < 8; k++) {
          const color =
            k === 0 || k === 7
              ? '#a28d71'
              : k === 1 || k === 6
                ? '#e3b553'
                : k === 3 || k === 4
                  ? stone[(station + k) % stone.length]
                  : '#d6c7a9'
          quad(previous[k], row[k], row[k + 1], previous[k + 1], color)
        }
      }
      if (end) quad(row[0], row[2], row[6], row[8], '#d8ae5b')
      previous = row
      station++
    }
    for (let i = 1; i < island.length; i++) {
      const [x, z, w] = island[i - 1],
        [u, v, t] = island[i]
      const d = Math.hypot(u - x, v - z),
        n = Math.ceil(d / 1.07)
      // Short chamfers at the ends leave the pedestrian crossing clear.
      const start = i === 1,
        finish = i === island.length - 1
      if (start) slice(x, z, 0.32, true)
      const a = start ? 0.54 : 0,
        b = finish ? d - 0.54 : d
      for (let j = start ? 0 : 1; j <= n; j++) {
        const f = (a + ((b - a) * j) / n) / d
        slice(x + (u - x) * f, z + (v - z) * f, w + (t - w) * f)
      }
      if (finish) slice(u, v, 0.32, true)
    }
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geometry.computeVertexNormals()
  const mesh = new T.Mesh(geometry, new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }))
  mesh.position.set(-2403, 0, -2437)
  batch.attach(mesh)
}

// Four separate graph nodes leave a floating triangle and crossed edge
// stripes inside the actual paved intersection. Apply before control paint.
export function paintDixon(g: CanvasRenderingContext2D, asphalt: string) {
  g.save()
  g.fillStyle = asphalt
  g.beginPath()
  for (const [x, z] of [
    [-2414.7, -2442.7],
    [-2394.9, -2450.55],
    [-2391.25, -2426.91],
    [-2395.52, -2424.91],
    [-2395.58, -2418.88],
    [-2403.84, -2418.88],
    [-2404.28, -2421.74],
    [-2411.11, -2418.8],
  ])
    g.lineTo(x, z)
  g.closePath()
  g.fill()
  // The large south gap includes the real turn pocket. Retain v17's
  // driving edge and surveyed sign, with a paved buffer instead of lawn.
  g.fillStyle = '#716e73'
  g.beginPath()
  for (const [x, z] of [
    [-2403.55, -2419],
    [-2395.8, -2419],
    [-2385.82, -2362],
    [-2376.75, -2314],
    [-2384.57, -2314],
    [-2393.54, -2362],
  ])
    g.lineTo(x, z)
  g.closePath()
  g.fill()
  g.restore()
}
