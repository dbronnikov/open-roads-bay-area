import * as T from 'three'
import { bucket } from '../map'
import { plant, type Props, type Tree } from './props'
import { redwoodWalk } from './curtnerWalk'

// Only the two 192 m cells straddling the Curtner frontage own this scene.
// Local frame in curtnerPlan. Trees are peak heights above nearby ground,
// not absolute NAVD88 elevations. Widths, low branches and leaf form are fits.
const school = bucket(-2540, -510),
  junction = bucket(-2430, -510)
const trees: Tree[] = [
  [-161.2, -43.8, 25.2, 12.9, 'spire'],
  [-148.7, -45.6, 27.2, 12.1, 'spire'],
  [-139.2, -42.2, 35.7, 12.6, 'spire'],
  [-121.7, -39.7, 30.5, 12.5, 'spire'],
  [-124.5, -52.6, 16.9, 7.3, 'spire'],
  [-56.5, -32.3, 18.8, 7.9, 'spire'],
  // City pagoda trees near Coyote, using broadleaf proxies. Shift the
  // easterly one clear of the generated residential apron and LED pole.
  [-89.36, 4.09, 4.1, 3.5, 'round'],
  [-58.95, -0.6, 6.5, 5.9, 'round'],
  [-36.1, 2.7, 6.7, 5, 'round'],
]
const oldRoots = [
  [-161.7, -44.3],
  [-148.7, -46.1],
  [-114.7, -37.7],
  [-124.6, -52.8],
  [-56.8, -32.1],
  [-182.33, -37.05],
  [-12.43, -13.08],
  [-32.36, 1.95],
  [11.31, -3.47],
]
// Tested after random draws, in the existing trunk retirement path. Do
// not change the random stream or displace hardware in either cell.
export function curtnerVerge(x: number, z: number) {
  if (x < -2574 || x > -2377 || z < -531 || z > -470) return false
  return oldRoots.some(([u, v]) => Math.abs(x + 2390 - u) < 0.15 && Math.abs(z + 476 - v) < 0.15)
}

// Ends of v17's generated low walls inside two landings or the service cut.
export function curtnerApron(x: number, z: number) {
  return (
    (Math.abs(x + 2567.28) < 0.2 && Math.abs(z + 496.34) < 0.2) ||
    (Math.abs(x + 2424.91) < 0.2 && Math.abs(z + 477.21) < 0.2) ||
    (Math.abs(x + 2502.77) < 0.2 && Math.abs(z + 506.74) < 0.2)
  )
}

type Line = [number, number, number, number]
const timber: Line[] = [
  [-139.5, -13.35, -94.7, -6.52],
  [-61.3, -2.9, -46.3, 0.22],
  [-9.13, -36.4, 2.52, -73.6],
  [17.76, -10.91, 14.4, 10.1],
]
const schoolIron: Line[] = [
  [-178.8, -58.1, -178.8, -40.15],
  [-178.8, -40.15, -172.4, -40.15],
  [-167.94, -40.15, -157.7, -40.15],
  [-157.7, -40.15, -119.6, -34.85],
  [-119.6, -34.85, -117.55, -41.56],
]

// Reuse a whole infill panel per bay. Crossed strips keep steel pickets
// readable along the drive. The timber boards only need front/back faces.
function infill({ batch }: Props, metal: boolean) {
  const key = metal ? 'curtnerIron' : 'curtnerWood'
  if (batch.parts.has(key)) return key
  const touch = document.documentElement.classList.contains('touch-ui')
  const n = metal ? (touch ? 12 : 18) : touch ? 8 : 13
  const xyz: number[] = [],
    rgb: number[] = []
  const shades = ['#ac8065', '#946750', '#9e7059', '#ae7d5e', '#956752']
  function face(x: number, z: number, dx: number, dz: number, colour: string) {
    const c = new T.Color(colour)
    for (const [t, h] of [
      [-1, 0],
      [1, 0],
      [1, 1],
      [-1, 0],
      [1, 1],
      [-1, 1],
    ]) {
      xyz.push(x + t * dx, h, z + t * dz)
      const k = h ? 1 : 0.63
      rgb.push(c.r * k, c.g * k, c.b * k)
    }
  }
  for (let i = 0; i < n; i++) {
    const x = (i + 0.5) / n - 0.5
    if (metal) {
      face(x, 0, touch ? 0.009 : 0.0068, 0, '#383747')
      face(x, 0, 0, 0.0185, '#272833')
    } else {
      for (const side of [-1, 1]) face(x, side * 0.044, 0.5 / n - 0.0027, 0, shades[(i * 3) % 5])
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(rgb, 3))
  geo.computeVertexNormals()
  batch.parts.set(key, { geo, mat: batch.parts.get('oak0')!.mat })
  return key
}

// MUSD Curtner bid set, black three-rail panels. The alignment and portal
// breaks are illustrative. Frames and caps reuse v17's solid box batch.
function screen(props: Props, [u, v, a, b]: Line, metal: boolean, gate = false) {
  const { batch, map, decor, block } = props,
    panel = infill(props, metal)
  const dx = a - u,
    dz = b - v,
    length = Math.hypot(dx, dz),
    yaw = Math.atan2(-dz, dx)
  const bays = gate ? 2 : Math.round(length / 2.42),
    pitch = length / bays
  const h = metal ? 2.09 : 1.92,
    post = metal ? '#262433' : '#775046'
  const at = (t: number) => [u - 2390 + (dx * t) / bays, v - 476 + (dz * t) / bays] as const
  for (let i = 0; i <= bays; i++) {
    const [x, z] = at(i),
      base = map.height(x, z)
    const end = batch.frame(x, base, z, yaw)
    if (!gate || (i > 0 && i < bays)) {
      end('box', 0, h * 0.47, 0, 0.122, h + 0.31, 0.126, post)
      end('box', 0, h + 0.098, 0, 0.149, 0.056, 0.15, metal ? '#595763' : '#d19d74')
    }
    if (i === bays) break
    const [cx, cz] = at(i + 0.5),
      y = map.height(cx, cz)
    const add = batch.frame(cx, y, cz, yaw)
    block(cx, cz, pitch, 0.135, yaw)
    decor.shadows.push([cx, cz, pitch * 0.5 + 0.21, Math.PI / 2 - yaw, 0.22])
    if (metal) {
      for (const r of [0.16, h - 0.26, h]) add('box', 0, r, 0, pitch, 0.066, 0.078, post)
      batch.shape(panel, cx, y + 0.06, cz, pitch, h - 0.06, 1, '#ffffff', yaw)
      if (gate) {
        for (const side of [-1, 1])
          add('box', side * (pitch / 2 - 0.094), h / 2 + 0.04, 0, 0.082, h - 0.05, 0.1, post)
        add('box', 0, 1.08, 0, pitch, 0.16, 0.089, post)
        add('box', 0, 1.1, 0.062, pitch * 0.77, 0.053, 0.067, '#a49e90')
      }
    } else {
      add('box', 0, h * 0.46, 0, pitch, h + 0.18, 0.065, '#65443e')
      batch.shape(panel, cx, y - 0.135, cz, pitch, h + 0.135, 1, i % 2 ? '#fff7ed' : '#ffffff', yaw)
      add('box', 0, h - 0.16, 0, pitch, 0.109, 0.127, '#795042')
      add('box', 0, h, 0, pitch, 0.083, 0.16, '#c39271')
      add('box', 0, 0.14, 0, pitch, 0.17, 0.117, '#664848')
    }
  }
}

function frontage(p: Props) {
  const { batch, decor } = p
  for (const line of schoolIron) screen(p, line, true)
  screen(p, [-172.4, -40.15, -167.94, -40.15], true, true)
  // The light forecourt, bounded turf strip and low classroom eaves sit
  // behind the walk. Keep the service cut and public parking aisle clear.
  function plot(u: number, v: number, w: number, d: number, yaw: number, color: string) {
    decor.paving.push({ x: u - 2390, z: v - 476, w, d, yaw, color })
  }
  plot(-170.12, -48.48, 16.3, 26.72, 0.016, '#a6a09c')
  plot(-141.63, -44.88, 39.18, 17.41, 0.143, '#547152')
  plot(-115.31, -37.7, 5.42, 17.46, 0.246, '#72727d')
  plot(-117.24, -29.46, 6.86, 5.66, 0.153, '#989497')
  plot(-153.08, -55.02, 12.43, 3.3, 0.026, '#a5a09a')
  // Existing footprint 923035829/30, 28.7 m of wall with a 3.6–3.8 m
  // measured eave. Fit the trim to its game plinth, not road elevation.
  const add = batch.frame(-2523.06, 4.3, -532.72, -0.027)
  add('box', 0, 3.52, 0.7, 28.84, 0.19, 1.78, '#d9cab1')
  add('box', 0, 3.54, 1.56, 28.9, 0.24, 0.13, '#3c5660')
  add('box', 0, 3.68, 1.56, 28.97, 0.054, 0.186, '#b3c0b5')
  for (let i = 0; i < 7; i++) {
    const x = -12.3 + i * 4.1
    add('box', x, 3.37, 0.97, 0.147, 0.19, 1.22, '#8d8074')
    add('box', x, 3.39, 0.63, 1.22, 0.085, 0.31, '#ffe0a6', 0, true)
    decor.lights.push([x - 2523.06, -531.25 + x * 0.027, 3.9])
  }
}

export function curtner(key: number, props: Props) {
  if (key !== school && key !== junction) return
  redwoodWalk(props, key === school)
  if (key === school) frontage(props)
  else {
    // The bushy northwest return and low plantings along the board fence.
    const { batch, map, decor } = props
    for (const [u, v, w, h] of [
      [-21.4, -16.81, 2.25, 1.12],
      [-19.65, -16.52, 2.18, 1.4],
      [-18, -16.68, 2.3, 1.24],
      [-16.23, -16.42, 2.22, 0.92],
      [-14.61, -17.13, 2.4, 1.54],
      [-13.43, -18.77, 2, 1.24],
      [-12.89, -20.22, 1.94, 0.75],
      [15.8, -8.19, 2, 0.85],
      [15.2, -6.48, 2.38, 1.2],
      [14.94, -4.25, 2.68, 1.53],
      [14.65, -1.9, 2.85, 1.46],
      [14.33, 0.28, 2.38, 1.07],
      [14.21, 2.03, 2.1, 0.84],
    ]) {
      const x = u - 2390,
        z = v - 476
      batch.shape('shrub0', x, map.height(x, z) - 0.095, z, w, h, w * 0.86, '#e8dcae', u)
      decor.shadows.push([x, z, w * 0.48])
    }
  }
  for (const line of timber) if (bucket(line[0] - 2390, line[1] - 476) === key) screen(props, line, false)
  const compact = document.documentElement.classList.contains('touch-ui')
  for (const [u, v, h, w, form] of trees)
    if (bucket(u - 2390, v - 476) === key) plant(props, [u - 2390, v - 476, h, w, form], compact)
}
