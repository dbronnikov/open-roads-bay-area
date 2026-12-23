import * as T from 'three'
import { libraryXZ, libraryYaw } from '../librarySite'
import { bucket } from '../map'
import type { Props } from './props'
import { palmRow, palms } from './mainPalms'
import { walkway } from './mainWalk'

// The public walk, outside libraryFront, and the two raised islands. One
// owner per section, including ends that extend a few metres over a seam.
const front = bucket(...libraryXZ(0, 19)),
  approach = bucket(...libraryXZ(110, 19))

// Lidar crown centres and heights registered to the city planting inventory.
// Lateral corrections keep trunks inside the v15 curb, back from drive lanes.
const west = [
  [-44.9, 27.29, 5.1, 4.4],
  [-30, 27.82, 5.3, 3.3],
  [-11.9, 27.76, 6.4, 4.1],
  [9.63, 27.72, 5.8, 4.4],
  [62.82, 28.27, 5.4, 4.4],
  [67.21, 28.48, 5.1, 3.1],
]
const lower = [
  [98.16, 29.39, 3.8, 3.1],
  [108.77, 29.62, 3.6, 2.85],
  [135.7, 28.84, 5.65, 4.1],
  [109.52, 10.67, 3.45, 2.39],
  [117.9, 10.98, 4.85, 3.6],
  [127.77, 10.78, 4.8, 3.23],
  [131.25, 10.72, 4.15, 2.85],
]
const metal = '#2a303c'

function frame({ map, batch }: Props, u: number, v: number) {
  const [x, z] = libraryXZ(u, v)
  const y = map.height(x, z) + 0.147
  const point = (du: number, h: number, dv: number) => {
    const [a, b] = libraryXZ(u + du, v + dv)
    return [a, y + h, b]
  }
  return { x, y, z, point, add: batch.frame(x, y, z, libraryYaw) }
}

function opening(p: Props, [u, v, h, d]: number[]) {
  const { add, x, y, z } = frame(p, u, v)
  const { batch, block } = p
  const alt = Math.abs(Math.round(u)) % 2
  batch.shape('oak' + alt, x, y - 0.08, z, d, h, d, alt ? '#fbeacb' : '#d7f0c1', u * 1.91)
  block(x, z, 0.255, 0.255)
  // Square mulch pits with a narrow cast border, trunk hoops and uprights.
  add('box', 0, 0.009, 0, 1.42, 0.047, 1.42, '#58463e')
  for (const side of [-1, 1]) {
    add('box', 0, 0.047, 0.665 * side, 1.42, 0.048, 0.09, metal)
    add('box', 0.665 * side, 0.047, 0, 0.092, 0.048, 1.24, metal)
    for (const q of [-1, 1]) add('box', side * 0.204, 0.477, q * 0.204, 0.035, 0.956, 0.035, metal)
    add('box', 0.204 * side, 0.93, 0, 0.038, 0.054, 0.439, metal)
    add('box', 0, 0.93, 0.204 * side, 0.439, 0.054, 0.038, metal)
  }
}

function seating(p: Props, u: number, v: number) {
  const { x, z, add, point } = frame(p, u, v)
  // Loop arms rise out of the angled front legs. Backs face the street.
  const side = v < 18 ? 1 : -1
  for (let j = 0; j < 6; ++j) add('box', 0, 0.436, side * (0.22 - j * 0.088), 1.84, 0.05, 0.068, metal)
  for (let j = 0; j < 4; ++j)
    add('box', 0, 0.535 + j * 0.119, side * (0.241 + 0.021 * j), 1.84, 0.091, 0.038, metal)
  for (const s of [-0.78, 0.78]) {
    const rail = [
      [0.28, -0.062],
      [0.17, 0.388],
      [0.322, 0.942],
      [0.277, 0.693],
      [-0.15, 0.682],
      [-0.224, 0.619],
      [-0.167, 0.422],
      [-0.135, 0.184],
      [-0.206, -0.062],
    ]
    for (let i = 1; i < rail.length; i++) {
      const [a, b] = rail[i - 1],
        [c, d] = rail[i]
      p.batch.beam(point(s, b, side * a), point(s, d, side * c), 0.051, metal, 'box')
    }
    add('box', s, 0.373, 0, 0.072, 0.07, 0.502, metal)
  }
  p.block(x, z, 1.8, 0.57, libraryYaw)
}

// One instanced clump for all of the low beds, with a handful of
// pointed leaves above a dark convex centre. Keep the silhouette on phones.
function clump() {
  const geo = new T.IcosahedronGeometry(0.46)
  const positions = Array.from(geo.attributes.position.array, Number)
  const tips = document.documentElement.classList.contains('touch-ui') ? 6 : 11
  for (let i = 0; i < tips; i++) {
    const a = i * 2.4,
      x = Math.cos(a),
      z = Math.sin(a),
      r = 0.28 + 0.24 * Math.cos(a * 4)
    positions.push(
      -0.18 * z,
      -0.32,
      0.18 * x,
      0.18 * z,
      -0.32,
      -0.18 * x,
      r * x,
      0.58 + 0.25 * Math.sin(a * 3),
      r * z,
    )
  }
  const tuft = new T.BufferGeometry()
  tuft.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  tuft.computeVertexNormals()
  return tuft
}

function planting(p: Props, u: number, v: number, length: number, raised: boolean) {
  const { batch, block } = p
  const { x, z, y, add } = frame(p, u, v)
  const width = raised ? 1.73 : 1.28
  const h = raised ? 0.643 : 0.081
  add('box', 0, h * 0.5 - 0.045, 0, length, h + 0.09, width, '#a09686')
  add('box', 0, h - 0.058, 0, length + 0.01, 0.049, width + 0.01, '#61574e')
  add('box', 0, h + 0.027, 0, length + 0.06, 0.105, width + 0.06, '#d4c1a1')
  add('box', 0, h + 0.081, 0, length - 0.29, 0.034, width - 0.29, '#684a39')
  if (raised) block(x, z, length, width, libraryYaw)
  // Two low irregular rows around the palm, below the car eye line.
  const form = 'north-main-bed'
  if (!batch.parts.has(form)) batch.parts.set(form, { geo: clump(), mat: batch.parts.get('box')!.mat })
  const count = Math.ceil(length / 0.52)
  for (let i = 0; i < count; i++)
    for (const s of [-1, 1]) {
      const t = (i + 0.5) / count - 0.5,
        a = 13 * u + i * 4.1 + s * 2.84
      const [px, pz] = libraryXZ(u + t * (length - 0.16), v + s * (width * 0.24 + 0.07 * Math.sin(a)))
      batch.shape(
        form,
        px,
        y + h + 0.195,
        pz,
        0.675,
        0.295 + 0.129 * Math.cos(a),
        0.71,
        ['#6f853f', '#4b713a', '#869747', '#426749', '#748137'][i % 5],
        a,
      )
    }
}

export function northMain(key: number, props: Props) {
  if (key !== front && key !== approach) return
  const south = key === approach
  const trees = south ? lower : west
  walkway(props, south, trees)
  for (const tree of trees) opening(props, tree)
  if (south) {
    // Pair on the east walk seen in the 2017 Milpitas Community Profile.
    for (const u of [96.87, 98.99]) seating(props, u, 9.61)
    planting(props, 97.95, 10.95, 4.68, false)
    planting(props, 97.77, 19.03, 5.56, false)
    planting(props, 106.49, 19.12, 4.7, false)
  } else {
    palmRow(props)
    for (const [u, v] of palms) planting(props, u, v, 2.79, true)
    for (const [u, w] of [
      [-29.66, 3.32],
      [-14.75, 4.73],
      [-2.65, 3.18],
      [6.67, 3.17],
      [14.62, 2.42],
    ])
      planting(props, u, 18.94, w, false)
    // Current southbound stop 61397. The older inventory confirms a public
    // bench but disagrees on stationing. No inferred route plate or shelter.
    seating(props, 39.67, 30.82)
  }
}
