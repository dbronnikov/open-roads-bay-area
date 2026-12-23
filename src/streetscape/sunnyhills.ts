import * as T from 'three'
import { bucket } from '../map'
import { plant, type Props } from './props'
import { crescentFront } from './crescentFront'

// Metres east and south in a frame aligned to the commercial block.
// The road bearings drift along the block. Edges below are offsets from
// this common datum, not a second centreline or a new driving surface.
const yaw = 0.1712, c = Math.cos(yaw), s = Math.sin(yaw)
const origin = [-2378.24, -2300]
function point(u: number, v: number): [number, number] {
  return [origin[0] + c * u + s * v, origin[1] - s * u + c * v]
}

type Row = [number, number, number] // station, west edge, east edge
type Vertex = [number, number, number]
// Replace the default opposing sidewalks in the central gap before
// asphalt, lane markings, stop bars and crosswalks are drawn.
export function sunnyhillsMedian(ctx: CanvasRenderingContext2D, asphalt: string) {
  ctx.save()
  ctx.translate(origin[0], origin[1])
  ctx.rotate(-yaw)
  ctx.fillStyle = asphalt
  ctx.fillRect(-4.1, 3, 7.8, 245)
  ctx.restore()
}

const owner = bucket(...point(0, 120))

export function sunnyhills(key: number, p: Props) {
  if (key !== owner) return
  const { map, batch } = p
  const xyz: number[] = [], rgb: number[] = []
  const color = new T.Color()
  const surface = (u: number, v: number, lift: number): Vertex => {
    const [x, z] = point(u, v)
    return [x - origin[0], map.height(x, z) + lift, z - origin[1]]
  }
  function face(a: Vertex, b: Vertex, c: Vertex, d: Vertex, paint: number) {
    color.setHex(paint)
    for (const v of [a, b, c, a, c, d]) {
      xyz.push(...v)
      rgb.push(color.r, color.g, color.b)
    }
  }

  // Crown the concrete, recess the planting bed and bury the toe on
  // both sides. Each cross section is sampled on the existing heightfield.
  function strip(plan: Row[], kind: 'bed' | 'paving' | 'walk') {
    let prev: Vertex[] | undefined
    let seam = 0
    function section(v: number, a: number, b: number, joint = false) {
      const lip = Math.min(0.19, (b - a) * 0.39)
      const y = kind === 'bed' ? 0.085 : 0.137
      const row = [
        surface(a, v, -0.11), surface(a, v, 0.101), surface(a + 0.035, v, 0.143),
        surface(a + lip, v, 0.143), surface(a + lip, v, y), surface((a + b) / 2, v, y),
        surface(b - lip, v, y), surface(b - lip, v, 0.143), surface(b - 0.035, v, 0.143),
        surface(b, v, 0.101), surface(b, v, -0.11),
      ]
      if (prev) {
        const fill = kind === 'bed' ? (seam % 3 ? 0x706250 : 0x756650)
          : kind === 'paving' ? 0xad997f : (seam % 2 ? 0xb4a99b : 0xb7ad9f)
        const paints = [0x7e7576, 0xd6cab6, 0xc7bba9, 0x645954, fill, fill, 0x645954, 0xc7bba9, 0xd6cab6, 0x7e7576]
        const last = prev
        paints.forEach((tint, j) =>
          face(last[j], row[j], row[j + 1], last[j + 1], joint && kind !== 'bed' ? 0x897e77 : tint))
      }
      if (!prev || v === plan.at(-1)![0]) {
        face(row[0], row[1], row[9], row[10], 0x807574)
        face(row[1], row[2], row[8], row[9], 0xc7bba9)
      }
      prev = row
      seam++
    }
    section(...plan[0])
    for (let i = 1; i < plan.length; i++) {
      const [v, a, b] = plan[i - 1], [end, l, r] = plan[i]
      const n = Math.ceil((end - v) / 2.15)
      for (let k = 1; k <= n; k++) {
        const t = k / n
        const u = a + (l - a) * t, w = b + (r - b) * t
        const station = k === n ? end : v + (end - v) * t
        if (kind === 'walk' && n > 2 && k < n) section(station - 0.033, u, w)
        section(station, u, w, kind === 'walk' && n > 2 && k < n)
      }
    }
  }

  // Mature planted median, then a narrow hardscape divider alongside
  // the turn pocket. Leave both Sunnyhills crosswalks and the 76 cuts open.
  strip([[3, -2.74, 2.3], [6, -3.19, 2.75], [62, -3.18, 2.66],
    [86, -3.11, 2.49], [97, -2.9, 2.43], [105, -1.41, 2.39], [111, 0.48, 2.34]], 'bed')
  strip([[111, 0.48, 2.34], [118, 0.66, 2.23], [163, 0.51, 1.85],
    [165, 0.52, 1.84], [165.44, 0.68, 1.68], [165.63, 0.99, 1.37]], 'paving')
  strip([[191, -2.1, -1.76], [191.23, -2.39, -1.45], [191.63, -2.57, -1.27],
    [213, -2.58, -1.18], [227, -2.51, -0.97], [240, -1.25, 0.58], [248, -1.11, 0.7]], 'paving')

  // Flared sidewalk ends turn away from traffic on the approach to each
  // surveyed driveway. Widen the setback where the third lane starts.
  function walk(side: number, run: [number, number][]) {
    const [start, u] = run[0], [end, w] = run.at(-1)!
    const path = [[start - 1.85, u + 1.22], [start - 1.33, u + 0.56], [start - 0.72, u + 0.17],
      ...run, [end + 0.72, w + 0.17], [end + 1.33, w + 0.56], [end + 1.85, w + 1.22]]
    strip(path.map(([v, x]) => side === 1 ? [v, x, x + 1.88] : [v, -x - 1.88, -x]), 'walk')
  }
  walk(-1, [[9.8, 11.06], [72, 11.13]])
  walk(-1, [[87.6, 11.11], [109, 11.05], [113, 11.67], [116, 12.35], [120, 12.54], [167.5, 12.5]])
  walk(-1, [[190.3, 10.94], [228, 11.2], [237, 11.35], [242, 12.41], [246, 12.46]])
  walk(1, [[4, 10.62], [40, 10.54], [65.5, 10.5]])
  walk(1, [[81, 10.39], [122, 10.05]])
  walk(1, [[137.8, 9.99], [167.6, 9.69]])
  walk(1, [[227.8, 9.48], [246, 9.48]])

  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(rgb, 3))
  geo.computeVertexNormals()
  const mesh = new T.Mesh(geo, batch.parts.get('oak0')!.mat)
  mesh.position.set(origin[0], 0, origin[1])
  batch.attach(mesh)

  // Crown peaks from the local 3DEP tile, checked against the 2026 county
  // view. Keep the two extant median trees at 64 and 87 and the east row.
  for (const [u, v, height, spread] of [
    [0.15, 6.9, 11.4, 8.8], [-0.55, 21, 11.7, 10.8], [-0.27, 39, 10, 8.8], [0.32, 50, 12.5, 10.2],
    [-15.8, 31, 7.6, 6.5], [-15.63, 43, 8.2, 6.7], [-15.17, 57.8, 8.1, 7.4],
    [-15.99, 100.5, 8.3, 7], [-15.35, 111.9, 7, 6.8], [-16.4, 130.5, 10.3, 8.3],
    [-16.35, 143.5, 9.6, 7.2], [-16.07, 155.6, 8.8, 6.4],
    [15.22, 30, 12.3, 7.75], [15.86, 90.9, 13.5, 8.6], [15.59, 104.8, 12.8, 8.3],
    [13.97, 236, 13.9, 7.2],
  ]) {
    const [x, z] = point(u, v)
    if (u > 10 || (v > 35 && v < 46) || (v > 100 && v < 140)) {
      // The denser rows share the game's stock, mobile-scalable crown.
      batch.shape('oak0', x, map.height(x, z) - 0.06, z, spread, height, spread, '#d4e7bb', v)
      p.block(x, z, 0.44, 0.44)
      p.decor.shadows.push([x - 0.63, z, spread * 0.41])
    } else plant(p, [x, z, height, spread, 'round'])
  }

  for (const [u, v, n] of [[-0.7, 11.6, 4], [0.9, 27.6, 5], [-1, 43.4, 4], [0.48, 55, 3],
    [-0.96, 68, 8], [0.63, 92.7, 7], [-16.9, 47, 6], [-17, 91, 9], [-16.5, 137, 11],
    [-16.67, 155, 7], [14.32, 43.5, 10], [14.1, 98.7, 8], [14.25, 138.5, 11]]) {
    for (let i = 0; i < n; i += 2) {
      const [x, z] = point(u + Math.sin(i * 3.8) * 0.34, v + i * 1.44)
      batch.shape('shrub0', x, map.height(x, z) + (Math.abs(u) < 2 ? 0.064 : -0.06), z,
        1.02, 0.54 + 0.12 * Math.cos(i * 2.4), 1.34, i % 3 ? '#d5cd99' : '#becfbe', i * 4.1)
    }
  }
  crescentFront(p, point, yaw)
}
