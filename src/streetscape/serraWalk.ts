import * as T from 'three'
import { bucket } from '../map'
import { plant, type Props } from './props'

// Origin at Serra Way. U follows South Main south, V is positive east.
// Milpitas Edge of Pavement and Right of Way, fitted to the baked 13.4 m
// street and parking flares. Each row is [station, curb, back, rise].
type Section = [number, number, number, number?]
const strips: Section[][] = [
  [
    [-137, -7.04, -9.63, 0.035],
    [-134, -7, -9.61],
    [-123, -6.82, -9.5],
    [-96, -6.82, -9.43],
    [-79, -6.82, -9.4],
    [-76, -6.82, -11.72],
    [-49, -6.82, -11.28],
    [-46, -6.82, -9.36],
    [-16, -6.82, -9.27],
    [-13.8, -7.05, -9.74],
    [-12, -7.68, -10.76, 0.05],
    [-10.7, -8.46, -12.4, 0.034],
    [-9.48, -9.6, -14.36, 0.034],
    [-8.42, -11.22, -14.65, 0.115],
    [-7.46, -14.41, -14.82, 0.05],
  ],
  [
    [9.03, -14.36, -14.79, 0.04],
    [9.48, -12.06, -14.22, 0.093],
    [10.05, -10.5, -12.04, 0.034],
    [11.45, -8.84, -10.18, 0.034],
    [13.1, -7.76, -10.44, 0.05],
    [15.4, -6.95, -10.44],
    [18.9, -6.74, -10.32],
    [28.2, -6.71, -10.06],
    [32.55, -6.7, -9.1, 0.035],
  ],
  [
    [42.3, -6.61, -9.02, 0.035],
    [44.7, -6.56, -9.02],
    [61, -6.49, -8.95],
    [67, -6.45, -8.93, 0.035],
  ],
  [
    [-137, 6.62, 10.76, 0.035],
    [-134, 6.67, 10.75],
    [-130, 6.73, 10.74],
    [-128.1, 6.76, 10.74, 0.035],
  ],
  [
    [-118.34, 6.81, 10.77, 0.035],
    [-116, 6.81, 10.76],
    [-84, 6.81, 10.74],
    [-82.1, 6.81, 10.74, 0.035],
  ],
  [
    [-72.34, 6.81, 10.78, 0.035],
    [-70, 6.81, 10.78],
    [-33, 6.81, 10.87],
    [-31.33, 6.81, 10.87, 0.035],
  ],
  [
    [-21.3, 6.81, 10.9, 0.035],
    [-19, 6.81, 10.91],
    [-10, 6.81, 10.94],
    [-7.7, 6.82, 10.94, 0.04],
    [-5.9, 6.82, 10.94, 0.04],
    [-4.6, 6.82, 10.95],
    [4.12, 6.84, 10.95],
    [6.17, 6.86, 10.95, 0.035],
  ],
  [
    [16.05, 6.9, 11, 0.035],
    [18.6, 6.91, 11],
    [37, 6.97, 11.03],
    [44.6, 7.08, 11.07],
    [64, 7.19, 11.14],
    [67, 7.21, 11.16, 0.035],
  ],
]

const angle = Math.atan(0.195),
  s = Math.sin(angle),
  c = Math.cos(angle)
const origin = [-1941.79, 794.3]
function point(u: number, v: number): [number, number] {
  return [origin[0] + s * u + c * v, origin[1] + c * u - s * v]
}

// City arborist inventory, within the reported height classes. The two
// crown forms are visual proxies. Move trunks off asphalt into tree wells.
const wells = [
  [-132.7, -8, 3.92, 2.54],
  [-123.3, -7.86, 4.35, 2.75],
  [-117.15, -7.97, 6.28, 3.69],
  [-90.8, -8.06, 5.62, 3.85],
  [-64.39, -8.15, 8.19, 4.15],
  [-58.24, -7.94, 4.06, 2.8],
  [-52.14, -7.94, 11.65, 5.1],
  [-32.71, -7.82, 3.82, 2.76],
  [-22.98, -7.81, 4.32, 2.87],
  [29.63, -7.74, 4.15, 2.75],
  [46.22, -7.83, 3.4, 2.43],
  [56.99, -7.81, 3.82, 2.66],
  [-133.82, 7.84, 5.45, 3.61],
  [-107, 7.91, 4.21, 2.98],
  [-89.77, 7.84, 4.4, 2.65],
  [-58.64, 7.86, 4.32, 2.96],
  [-45.88, 7.93, 3.88, 2.39],
  [-18.11, 7.89, 6.85, 4.15],
  [24.52, 7.99, 4.1, 2.7],
  [31.23, 8.04, 6.86, 4.13],
  [36.79, 8.04, 7.76, 4.2],
  [43.44, 8.14, 5.51, 3.55],
  [57.64, 8.28, 6.73, 4.8],
]

type Vertex = [number, number, number]
const concrete = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide })

export function serraWalk(key: number, props: Props) {
  if (key !== bucket(origin[0], origin[1])) return
  const { batch, map } = props
  const compact = document.documentElement.classList.contains('touch-ui')
  for (const [u, v, h, w] of wells) {
    const [x, z] = point(u, v)
    const gum = u === -64.39 || u === -52.14 || u === 31.23 || u === 36.79
    plant(props, [x, z, h, w, gum ? 'gum' : 'round'], compact || !gum)
    const add = batch.frame(x, map.height(x, z), z, angle - Math.PI / 2)
    add('box', 0, 0.139, 0, 1.46, 0.067, 1.16, '#574637')
    for (const i of [-1, 1]) {
      add('box', 0.73 * i, 0.156, 0, 0.076, 0.078, 1.28, '#7e7063')
      add('box', 0, 0.156, 0.6 * i, 1.39, 0.078, 0.079, '#88786c')
    }
  }

  const pos: number[] = [],
    rgb: number[] = [],
    color = new T.Color()
  const night = location.search.includes('night')
  function quad(a: Vertex, b: Vertex, d: Vertex, e: Vertex, tint: number, light = 1) {
    for (const [u, v, h] of [a, b, d, a, d, e]) {
      pos.push(s * u + c * v, h, c * u - s * v)
      let shade = 1
      for (const [i, j, , w] of wells) {
        if (Math.abs(i - u) > 5) continue
        const r = ((u - i) ** 2 + (v - j) ** 2) / (w * w * 0.78)
        if (r < 1) shade *= 1 - 0.69 * (1 - r) ** 2
      }
      color.setHex(tint).multiplyScalar(light * shade)
      if (night && v < 0) {
        const glow = Math.max(
          0,
          1 - Math.min((u + 71) ** 2, (u + 62) ** 2, (u + 53.5) ** 2, (u - 13) ** 2, (u - 21) ** 2) / 18,
        )
        color.r += glow * 0.37
        color.g += glow * 0.18
        color.b += glow * 0.046
      }
      rgb.push(color.r, color.g, color.b)
    }
  }
  // Profiles include a beveled curb, narrow cast strip, the pedestrian
  // panels, setback paving and a buried skirt. Ramp down at every opening.
  function section(u: number, a: number, b: number, h = 0.146) {
    const dir = Math.sign(b - a),
      w = Math.abs(b - a)
    const edge = Math.min(0.21, w * 0.24)
    function p(d: number, lift: number): Vertex {
      const v = a + dir * d
      return [u, v, map.height(...point(u, v)) + lift]
    }
    return [
      p(0, -0.072),
      p(0, h - 0.021),
      p(0.038, h),
      p(edge, h),
      p(0.34 * w, h),
      p(0.66 * w, h),
      p(w, h),
      p(w, -0.072),
    ]
  }
  const colors = [0x887f7a, 0xffeed3, 0xd8cdba, 0xb7a897, 0xcabfb1, 0xc5b9ac, 0x91827b]
  for (const strip of strips) {
    let last = section(...strip[0])
    const cap = (row: Vertex[]) => {
      const low = ([u, v]: Vertex): Vertex => [u, v, map.height(...point(u, v)) - 0.072]
      for (let i = 1; i < 6; i++) quad(low(row[i]), row[i], row[i + 1], low(row[i + 1]), 0x92867c)
    }
    cap(last)
    for (let j = 1; j < strip.length; j++) {
      const [u, a, b, h = 0.146] = strip[j - 1],
        [t, d, e, k = 0.146] = strip[j]
      const n = Math.ceil(Math.max(t - u, Math.abs(d - a), Math.abs(e - b)) / 1.52)
      for (let i = 1; i <= n; i++) {
        const tone = 1 + 0.043 * Math.sin(17 * u + 29 * i)
        for (const seam of [false, true]) {
          const f = (i - (seam ? 0 : 0.022)) / n
          const row = section(u + f * (t - u), a + f * (d - a), b + f * (e - b), h + f * (k - h))
          for (let m = 0; m < 7; m++) quad(last[m], last[m + 1], row[m + 1], row[m], colors[m], seam ? 0.43 : tone)
          last = row
        }
      }
    }
    cap(last)
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(rgb, 3))
  geo.computeVertexNormals()
  const mesh = new T.Mesh(geo, concrete)
  mesh.position.set(origin[0], 0, origin[1])
  batch.attach(mesh)
}
