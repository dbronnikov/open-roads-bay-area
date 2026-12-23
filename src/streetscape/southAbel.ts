import * as T from 'three'
import { bucket } from '../map'
import type { Props } from './props'
import { abelTree } from './abelTrees'

// Local u across Abel (east positive), t south. City of Milpitas tree
// and roadway landscape surveys, fitted to the game. Heights within
// inventory bands and crown diameters are estimates, in metres.
const scale = 1 / Math.hypot(1, 0.201)
const world = (u: number, t: number) => [-2014 + (u + 0.201 * t) * scale, 1300 + (t - 0.201 * u) * scale] as const
const hornbeams = [
  [4.59, 41, 6.4, 3.1],
  [4.5, 47.4, 7.5, 3.5],
  [4.48, 53.5, 6.6, 3],
  [4.41, 66, 7.1, 3.3],
  [4.31, 72.2, 6.3, 3.1],
  [4.23, 77.8, 4.3, 2.4],
  [3.33, 120, 6.8, 3.4],
  [3.37, 133.1, 7.4, 3.5],
  [3.4, 145.8, 6.6, 3.2],
  // 24146, 30658 and 30657 are recorded as stumps.
  [3.47, 175.6, 7, 3.1],
  [3.49, 181.6, 6.2, 2.9],
]
const maples = [
  [-6.76, 15.2, 7.9, 5.1],
  [-6.65, 23, 6.5, 4.6],
  [-6.46, 35.2, 7, 4.9],
  [-6.28, 47.2, 6.3, 4.4],
  [-6.1, 59, 7.6, 5.3],
  [-5.87, 74.8, 6.6, 4.5],
  [-5.5, 127.6, 4.2, 3.1],
  [-5.49, 139.8, 7.1, 4.8],
  [-5.48, 151.7, 6.4, 4.5],
  [-5.47, 163.9, 7.6, 5.2],
  [-5.46, 173.2, 6.6, 4.3],
  [14.58, 25.1, 4.1, 3.1],
  [14.36, 50, 4.4, 3.2],
  [14.15, 73.3, 4.2, 3.2],
  [14.08, 80.5, 3.7, 2.7],
  [15.37, 111.9, 5.5, 3.8],
  [15.41, 139.6, 6.6, 4.5],
  [15.45, 157, 7.1, 4.8], // south of the existing generated driveway
]
const stems = [...hornbeams, ...maples].map(([u, t, h, w], i) => {
  const [x, z] = world(u, t)
  return { u, t, x, z, h, w, maple: i >= hornbeams.length }
})

// Retire only these sampled procedural roots after the random draws.
const previous = [
  [-1987.55, 1345.35],
  [-1964.51, 1460.9],
  [-1995.81, 1438.51],
  [-1992.75, 1454.21],
  [-2013.37, 1353.05],
  [-2010.36, 1368.76],
]
export function abelRoot(x: number, z: number) {
  return (
    x > -2015 &&
    x < -1963 &&
    z > 1344 &&
    z < 1462 &&
    previous.some(([a, b]) => Math.abs(x - a) < 0.02 && Math.abs(z - b) < 0.02)
  )
}

export function southAbel(key: number, p: Props) {
  if (key !== bucket(-2010, 1330) && key !== bucket(-1990, 1400)) return
  const { batch, map, decor, block } = p
  for (const { x, z, t, h, w, maple } of stems) {
    if (bucket(x, z) !== key) continue
    const tint = ['#fff6da', '#e7f4de', '#f3edc7', '#fde3cc'][Math.floor(t) % 4]
    batch.shape(abelTree(batch, maple), x, map.height(x, z) - 0.035, z, w, h, w, tint, t * 1.73)
    block(x, z, 0.21, 0.21)
    decor.shadows.push([x, z, 0.48], [x - 0.13 * h, z + 0.25, 0.45 * w])
  }
  if (key === bucket(-1990, 1400)) sidewalks(p)
}

// Edge t, edge u, back u, optional back t and relative curb height.
// OSM 1217476331/1202989604 and city ramp points 3376–79. Keep each
// flared opening clear to its existing parking edge, including the two
// close pairs at the post office and the separate unnamed loop.
type Cut = [number, number, number, number?, number?]
const west: Cut[][] = [
  [
    [13.1, -5.82, -8.27, 13.1, 0.18],
    [15.1, -5.79, -8.24],
    [79, -4.8, -7.25],
    [83.6, -5.42, -7.83, 83],
    [87.5, -7.13, -9.25, 86.1, 0.24],
    [89.75, -9.2, -10.69, 87.75, 0.2],
    [91.42, -12, -12.76, 89.1, 0.6],
    [92.24, -15.5, -15.5, 89.75],
  ],
  [
    [103.15, -15.5, -15.5, 105.6],
    [103.7, -12, -12.8, 106.1, 0.56],
    [105, -9.32, -10.75, 107, 0.2],
    [107.21, -7.2, -9.21, 108.62, 0.2],
    [111, -5.29, -7.62, 111.82],
    [116, -4.53, -6.98],
    [182, -4.47, -6.92],
    [215, -4.83, -7.28],
    [218, -4.86, -7.31, 218, 0.15],
  ],
]
const east: Cut[][] = [
  [
    [15, 13.48, 17.97, 15, 0.17],
    [18, 13.43, 17.92],
    [26, 13.33, 17.82],
    [27.5, 13.82, 17.75, 28, 0.6],
    [28.4, 15, 17.71, 28.8, 0.15],
  ],
  [
    [39.4, 15, 17.57, 39.57, 0.15],
    [40.2, 13.66, 17.55, 40.3, 0.62],
    [41.4, 13.18, 17.51],
    [54, 13.07, 17.36],
    [55.75, 13.56, 17.29, 55, 0.64],
    [56.84, 14.91, 17.21, 56, 0.14],
  ],
  [
    [68.63, 14.7, 17.25, 67.4, 0.16],
    [69.7, 13.52, 17.21, 68.73, 0.6],
    [71, 12.97, 17.16],
    [84, 12.83, 17.1],
    [86.8, 13.29, 17.12, 85.98, 0.2],
    [88.75, 14.94, 17.18, 87.5, 0.17],
  ],
  [
    [104.8, 15.32, 18.38, 105.7, 0.2],
    [106.7, 14.47, 18.43, 107.12, 0.35],
    [109, 14.31, 18.5],
    [112, 14.34, 18.54],
    [113.02, 15.23, 18.56, 113.76, 0.15],
  ],
  [
    [132.33, 15.5, 18.6, 131.98, 0.15],
    [133.6, 14.47, 18.63],
    [144.4, 14.48, 18.66],
    [146.95, 14.53, 18.7, 146.95, 0.1],
  ],
  [
    [154.12, 14.56, 18.71, 154.12, 0.12],
    [156.8, 14.57, 18.72],
    [180.6, 14.65, 18.78],
    [186.8, 13.14, 17.78],
    [198, 13.26, 17.84],
    [200, 13.34, 17.9, 200, 0.14],
  ],
]
// City landscape polygons 15280 and 15281. Rounded noses clear the
// crossings. The south island widens beyond the game's third lane.
const islands: Cut[][] = [
  [
    [15.1, 3.9, 4.21],
    [15.36, 3.04, 5.06],
    [15.9, 2.42, 5.68],
    [16.7, 2.11, 5.99],
    [18, 1.96, 5.99],
    [64, 2.58, 5.48],
    [81.6, 2.84, 5.26],
    [82.26, 3.08, 5.03],
    [82.7, 3.5, 4.6],
    [82.88, 3.96, 4.14],
  ],
  [
    [108.72, 3.24, 3.39],
    [108.86, 3.08, 3.57],
    [109.15, 2.99, 3.61],
    [182.7, 3.06, 3.89],
    [184.7, 3.05, 4.82],
    [186, 3.03, 5.35],
    [200, 2.88, 5.71],
    [213.5, 2.73, 5.91],
    [214.18, 2.91, 5.73],
    [214.74, 3.45, 5.19],
    [215, 4.2, 4.44],
  ],
]

// Filter slab joints and fine aggregate as they recede from the driver.
// Negative transverse coordinates mark the unscored verge and island bed.
const finish = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide })
finish.customProgramCacheKey = () => 'abel-verge'
finish.onBeforeCompile = (s) => {
  const varying = 'varying vec2 abel;\n'
  s.vertexShader = varying + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nabel=uv;')
  s.fragmentShader =
    varying +
    s.fragmentShader.replace(
      '#include <color_fragment>',
      `
    #include <color_fragment>
    float pixel = max(.002, fwidth(abel.x));
    float joint = abs(fract(abel.x / 1.52 + .5) - .5) * 1.52;
    vec2 g = fract(floor(abel * 48.) * vec2(.1031, .2971));
    float grit = fract(dot(g, g.yx+.41)*29.)-.5;
    diffuseColor.rgb *= 1. + grit*.17*(1.-smoothstep(.01,.14,pixel))
      - step(0.,abel.y)*.54*(1.-smoothstep(.004,.018+pixel*.45,joint))/(1.+9.*pixel);
  `,
    )
}

function sidewalks({ map, batch }: Props) {
  const xyz: number[] = [],
    uv: number[] = [],
    rgb: number[] = [],
    index: number[] = []
  const hue = new T.Color()
  type Profile = [number, number, number, boolean?][]
  function run(path: Cut[], kind: 'west' | 'east' | 'median') {
    const start = xyz.length / 3
    let stride = 0
    let length = 0,
      first = true
    function section(t: number, u: number, v: number, end: number, rise: number) {
      const width = Math.hypot(v - u, end - t)
      const h = 0.023 + 0.133 * rise,
        rim = 0xd9cbbd,
        face = 0x91867f
      const r = Math.min(width * 0.32, 0.21)
      const island = kind === 'median'
      const edge = Math.min(1.65, width - 1.32)
      const lawn = kind === 'east'
      const well = kind === 'west' && maples.some(([a, b]) => a < 0 && Math.abs(b - t) < 1)
      const bed = lawn ? 0x6a7344 : well ? 0x695346 : 0xb4ada4
      const s: Profile = island
        ? [
            [0, -0.055, face],
            [r * 0.13, 0.115, face],
            [r * 0.33, 0.161, rim],
            [r, 0.161, 0xb0a599],
            [r, 0.119, 0x514734, true],
            [width * 0.5, 0.141, 0x737844, true],
            [width - r, 0.119, 0x514734, true],
            [width - r, 0.161, 0xb0a599],
            [width - r * 0.33, 0.161, rim],
            [width - r * 0.13, 0.115, face],
            [width, -0.055, face],
          ]
        : [
            [0, -0.045, 0x443d41],
            [0.03, 0.031, 0x9e958c],
            [0.3, 0.022, 0x766e69],
            [0.33, h - 0.019, face],
            [0.371, h, rim],
            [0.55, h, 0xaea399],
            [0.57, h, bed, lawn],
            [edge, h + 0.006, bed, lawn],
            [edge + 0.032, h + 0.014, 0x918883],
            [width - 0.035, h + 0.025, lawn ? 0x73717d : 0xafa69f],
            [width, h + 0.004, face],
            [width, -0.06, 0x574d48],
          ]
      // Split normals at each profile break. Sample both lips against
      // the actual terrain, including where its slope changes at a return.
      stride = (s.length - 1) * 2
      for (let i = 1; i < s.length; i++) {
        const base = xyz.length / 3
        for (const [d, y, tint] of [s[i - 1], s[i]]) {
          const a = u + ((v - u) * d) / width,
            b = t + ((end - t) * d) / width
          const [x, z] = world(a, b)
          xyz.push(x + 1990, map.height(x, z) + y, z - 1400)
          uv.push(length, s[i][3] ? -d : d)
          let shade = 1
          for (const tree of stems) {
            const d2 = (a - tree.u) ** 2 + (b - tree.t) ** 2
            if (d2 < 8) shade = Math.min(shade, 0.47 + 0.07 * d2)
          }
          hue.setHex(tint).multiplyScalar(shade)
          rgb.push(hue.r, hue.g, hue.b)
        }
        if (!first) index.push(base - stride, base - stride + 1, base + 1, base - stride, base + 1, base)
      }
      first = false
    }
    let [t, u, v, b = t, h = 1] = path[0]
    section(t, u, v, b, h)
    for (const [T, U, V, B = T, H = 1] of path.slice(1)) {
      const d = Math.max(Math.hypot(T - t, U - u), Math.hypot(B - b, V - v))
      const count = Math.ceil(d / 1.12)
      for (let i = 1; i <= count; i++) {
        const f = i / count
        length += d / count
        section(t + (T - t) * f, u + (U - u) * f, v + (V - v) * f, b + (B - b) * f, h + (H - h) * f)
      }
      t = T
      u = U
      v = V
      b = B
      h = H
    }
    // Close the short faces across the ends of the scored strips.
    for (const row of [start, xyz.length / 3 - stride])
      for (let i = row; i < row + stride; i += 2) {
        const j = xyz.length / 3
        for (const k of [i, i + 1]) {
          const [x, y, z] = xyz.slice(k * 3, k * 3 + 3)
          xyz.push(x, y, z, x, y - 0.29, z)
          uv.push(length, 0, length, 0)
          rgb.push(0.23, 0.19, 0.16, 0.07, 0.06, 0.05)
        }
        index.push(j, j + 1, j + 2, j + 2, j + 1, j + 3)
      }
  }
  for (const path of west) run(path, 'west')
  for (const path of east) run(path, 'east')
  for (const path of islands) run(path, 'median')
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(rgb, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geo.setIndex(index)
  geo.computeVertexNormals()
  const mesh = new T.Mesh(geo, finish)
  mesh.name = 'South Abel walks and medians'
  mesh.position.set(-1990, 0, 1400)
  batch.attach(mesh)
}
