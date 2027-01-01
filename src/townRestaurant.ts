import * as T from 'three'
import type { Batches } from './batch'
import type { Lots, Terrain } from './map'
import type { Flat } from './ground'
import type { Block } from './storefronts'
import { modeledSuites } from './districtLoader'

// The six crowns on the Calaveras verge resolve as fans
// in the April 2020 point cloud. Keep the baked height and trunk collision.
export function restaurantPalm(x: number, z: number) {
  return (
    (x === -1164.7 && z === 297.1) ||
    (x === -1168.7 && z === 301.1) ||
    (x === -1141.6 && z === 294.4) ||
    (x === -1142.6 && z === 288.4) ||
    (x === -1130.6 && z === 287.5) ||
    (x === -1114.5 && z === 282.7)
  )
}

// Six roadside palms share a tapered trunk, dark skirt and sixteen
// folded fronds. Use the existing foliage material and instance scale.
function vergePalms(batch: Batches) {
  if (batch.parts.has('townPalm')) return
  const pts: number[] = [],
    colors: number[] = []
  function tri(a: Point, b: Point, d: Point, paint: string) {
    const col = new T.Color(paint)
    pts.push(...a, ...b, ...d)
    for (let i = 0; i < 3; i++) colors.push(col.r, col.g, col.b)
  }
  function polar(r: number, a: number, h: number): Point {
    return [r * Math.cos(a), h, r * Math.sin(a)]
  }
  const rings = [
    [0, 0.018],
    [0.05, 0.014],
    [0.76, 0.012],
    [0.79, 0.034],
    [0.86, 0.021],
  ]
  for (let i = 1; i < rings.length; i++) {
    const [low, r] = rings[i - 1],
      [high, q] = rings[i]
    for (let j = 0; j < 7; j++) {
      const a = (j * Math.PI * 2) / 7,
        b = ((j + 1) * Math.PI * 2) / 7
      const p = polar(r, a, low),
        t = polar(r, b, low),
        v = polar(q, a, high),
        w = polar(q, b, high)
      const tint = i > 2 ? '#64453c' : j % 2 ? '#a57c6b' : '#9c725f'
      tri(p, v, t, tint)
      tri(t, v, w, tint)
    }
  }
  for (let i = 0; i < 16; i++) {
    const a = 2.4 * i,
      r = [0.223, 0.18, 0.134][i % 3],
      h = [0.765, 0.88, 0.954][i % 3]
    const tint = ['#436055', '#578452', '#92a964'][i % 3]
    const root: Point = [0, 0.855, 0],
      mid = polar(r * 0.44, a, 0.94 + (i % 3) * 0.03)
    for (const side of [-1, 1]) {
      const blade = polar(r * 0.55, a + side * 0.27, mid[1] - 0.024)
      const end = polar(r * 0.91, a + side * 0.17, h + 0.017)
      tri(root, blade, mid, '#496956')
      tri(mid, blade, end, tint)
      tri(mid, end, polar(r, a + 0.055, h), tint)
      tri(mid, polar(r * 0.78, a + side * 0.29, h + 0.044), blade, '#658650')
    }
  }
  const mesh = new T.BufferGeometry()
  mesh.setAttribute('position', new T.Float32BufferAttribute(pts, 3))
  mesh.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  mesh.computeVertexNormals()
  batch.parts.set('townPalm', { geo: mesh, mat: batch.parts.get('palm0')!.mat })
}

const yaw = 0.283,
  cx = -1160.89,
  cz = 269.72
const c = Math.cos(yaw),
  s = Math.sin(yaw)
const plaster = '#ece4d9',
  reveal = '#b3a599',
  shade = '#746459',
  iron = '#302c33',
  wood = '#463432',
  stone = '#ba8970',
  trim = '#fbf3e8'
type Point = [number, number, number]
const xz = (u: number, v: number): [number, number] => [cx + c * u + s * v, cz - s * u + c * v]

// One small vertex-colour mesh for the non-rectangular intrados and
// the different pitched roof returns. Clay courses step at the open edge.
function masonry(batch: Batches, grade: number) {
  const pts: number[] = [],
    colors: number[] = []
  function quad(a: Point, b: Point, p: Point, q: Point, paint: string) {
    const color = new T.Color(paint)
    for (const v of [a, b, p, a, p, q]) {
      pts.push(...v)
      colors.push(color.r, color.g, color.b)
    }
  }
  function arch(
    u: number,
    v: number,
    width: number,
    spring: number,
    rise: number,
    top: number,
    depth: number,
    east = false,
  ) {
    function at(i: number, back: number, flat = false): Point {
      const a = (Math.PI * i) / 12,
        dx = width * 0.5 * Math.cos(a)
      const h = flat ? top : spring + rise * Math.sin(a)
      return east ? [u - back, h, v + dx] : [u + dx, h, v - back]
    }
    for (let i = 0; i < 12; ++i) {
      quad(at(i, 0), at(i + 1, 0), at(i + 1, 0, true), at(i, 0, true), plaster)
      quad(at(i, 0), at(i, depth), at(i + 1, depth), at(i + 1, 0), reveal)
      quad(at(i, depth), at(i, depth, true), at(i + 1, depth, true), at(i + 1, depth), reveal)
    }
  }
  function slope(a: Point, b: Point, p: Point, q: Point, n: number, glass = false) {
    const courses = ['#645e59', '#79736b', '#6f6963', '#807768']
    function lerp(x: Point, y: Point, i: number, lip = 0): Point {
      return [
        x[0] + ((y[0] - x[0]) * i) / n,
        x[1] + ((y[1] - x[1]) * i) / n + lip,
        x[2] + ((y[2] - x[2]) * i) / n,
      ]
    }
    quad(lerp(a, q, 0, -0.1), lerp(b, p, 0, -0.1), lerp(b, p, n, -0.1), lerp(a, q, n, -0.1), shade)
    for (let i = 0; i < n; i++) {
      const lo = lerp(a, q, i, 0.036),
        hi = lerp(b, p, i, 0.036)
      quad(lo, hi, lerp(b, p, i + 1), lerp(a, q, i + 1), glass ? '#554b49' : courses[i % 4])
      quad(lo, hi, lerp(b, p, i, -0.034), lerp(a, q, i, -0.034), iron)
    }
  }
  function finish() {
    const mesh = new T.BufferGeometry()
    mesh.setAttribute('position', new T.Float32BufferAttribute(pts, 3))
    mesh.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    mesh.computeVertexNormals()
    const skin = new T.Mesh(mesh, new T.MeshLambertMaterial({ side: T.DoubleSide, vertexColors: true }))
    skin.position.set(cx, grade, cz)
    skin.rotation.y = yaw
    batch.attach(skin)
  }
  // Flat iron pickets share this double-sided draw with the arches.
  function rail(u: number, v: number, w: number, h: number, r: number, east = false) {
    const at = (dx: number, y: number): Point => (east ? [u, y, v + dx] : [u + dx, y, v])
    function plate(x: number, y: number, a: number, b: number) {
      quad(at(x, y), at(x + a, y), at(x + a, y + b), at(x, y + b), iron)
    }
    for (const level of [h, h + r - 0.055]) plate(-w / 2, level, w, 0.055)
    const n = Math.ceil(w / 0.225)
    for (let i = 0; i <= n; i++) plate(w * (i / n - 0.5) - 0.018, h, 0.036, r)
  }
  return { arch, slope, rail, finish }
}

// B-SG19-0051 finaled 28 Oct 2019. Only the two wall positions and
// entrance mark visible in the Milpitas exterior photograph are modelled.
// Draw fresh simplified channel faces, never the site's photography.
function letters(batch: Batches, grade: number) {
  const canvas = document.createElement('canvas')
  canvas.width = 640
  canvas.height = 128
  const g = canvas.getContext('2d')!
  g.font = '900 90px Arial'
  g.textAlign = 'center'
  g.lineJoin = 'round'
  g.lineWidth = 5
  const mark = new Path2D(
    'M524 76L543 48L562 43L587 53L602 45L602 27L610 41L620 34L615 49L622 73L612 87L600 82L589 91L586 105L577 105L578 86L561 84L552 101L542 101L543 79L532 91L523 91L534 69Z',
  )
  for (let i = 3; i >= 0; i--) {
    g.save()
    g.translate(i * 1.7, i * 1.6)
    g.fillStyle = !i ? '#fffcea' : i === 3 ? '#9e5036' : '#302f36'
    g.strokeStyle = '#28262a'
    if (i === 2) {
      g.strokeText('EL TORITO', 252, 96, 485)
      g.stroke(mark)
    }
    g.fillText('EL TORITO', 252, 96, 485)
    g.fill(mark)
    g.restore()
  }
  const tex = new T.CanvasTexture(canvas)
  tex.colorSpace = T.SRGBColorSpace
  tex.anisotropy = 4
  const pts: number[] = [],
    uv: number[] = []
  function face(u: number, h: number, v: number, w: number, r: number, east = false, bull = false) {
    for (const [i, j] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 0],
      [1, 1],
      [0, 1],
    ]) {
      const dx = (i - 0.5) * w
      pts.push(east ? u : u + dx, h + (j - 0.5) * r, east ? v - dx : v)
      uv.push((bull ? 512 + i * 128 : i * 512) / 640, j)
    }
  }
  face(8.48, 5.14, 10.46, 4.92, 1.28)
  face(15.63, 4.48, 1.25, 5.12, 1.27, true)
  face(2.36, 6.59, 12.37, 1.7, 1.53, false, true)
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(pts, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  const sign = new T.Mesh(geo, new T.MeshBasicMaterial({ map: tex, alphaTest: 0.36 }))
  sign.position.set(cx, grade, cz)
  sign.rotation.y = yaw
  batch.attach(sign)
}

export function townRestaurant(batch: Batches, map: Terrain, lots: Lots, decor: Flat, block: Block) {
  vergePalms(batch)
  const lot = lots.buildings.find((b) => b.osmId === 157811562)
  const tenant = lots.directory?.businesses.find((m) => m.id === 'w157811562' && m.building === lot?.osmId)
  if (!lot || !tenant || lot.omitted) return
  // Use the normal mapped perimeter collider. Skip the generated shell
  // and the generic shop inferred on the opposite side of the building.
  lot.custom = true
  modeledSuites.add(tenant)
  const grade = lot.base ?? map.height(cx, cz)
  const add = batch.frame(cx, grade, cz, yaw)
  const { arch, slope, rail, finish } = masonry(batch, grade)
  const box = (u: number, h: number, v: number, w: number, r: number, d: number, tint: string, lit = false) =>
    add('box', u, h, v, w, r, d, tint, 0, lit)
  function windowBay(u: number, v: number, w: number, r: number, east = false) {
    const [x, z] = xz(u, v)
    batch.shape('display8', x, grade + 0.67 + r / 2, z, w, r, 1, '#b79073', yaw + (east ? Math.PI / 2 : 0))
    for (const h of [0.64, 0.7 + r]) box(u, h, v, east ? 0.18 : w + 0.15, 0.11, east ? w + 0.15 : 0.18, wood)
    for (const j of [-1, 1])
      box(east ? u : u + (j * w) / 2, 0.67 + r / 2, east ? v + (j * w) / 2 : v, 0.12, r, 0.13, iron)
  }
  function lantern(u: number, h: number, v: number) {
    box(u, h, v, 0.18, 0.32, 0.21, '#ffe0a5', true)
    for (const k of [-1, 1]) {
      box(u, h + k * 0.19, v, 0.25, 0.075, 0.25, iron)
      box(u + 0.099 * k, h, v + 0.105, 0.029, 0.36, 0.036, iron)
    }
  }

  // Ground and upper roof levels measured in the 2020 cloud, relative
  // to the 7.39 m baked datum. The flat portion steps behind the portal.
  box(0.06, 1.88, -2.57, 30.8, 5.31, 22.12, plaster)
  box(0.06, 4.54, -2.57, 30.83, 0.12, 22.2, '#b9b6ae')
  box(-3.18, 5.45, -0.52, 15.82, 1.8, 9.12, plaster)
  box(-3.18, 6.36, -0.52, 16, 0.14, 9.28, '#cfcbc1')
  add('gable', -3.32, 6.43, -0.75, 7.71, 1.1, 2.71, '#535759')
  for (const u of [-8.76, 7.52]) {
    box(u, 5.37, -6.81, 1.71, 1.67, 2.16, '#8b857d')
    box(u, 6.24, -6.81, 1.87, 0.15, 2.23, '#bcb4a7')
  }
  box(0.06, 4.04, -13.53, 30.94, 0.35, 0.43, trim)
  box(0.06, 2.02, -13.69, 30.93, 0.08, 0.15, reveal)
  box(-15.25, 4.39, -2.57, 0.34, 0.46, 22.13, trim)
  for (const u of [-8.9, -2.5, 4.1, 10.67]) {
    box(u, 1.35, -13.67, 1.68, 2.97, 0.14, shade)
    box(u, 1.3, -13.78, 1.45, 2.61, 0.12, '#6b6259')
    box(u, 2.9, -13.96, 2.01, 0.14, 0.76, wood)
  }
  // Street-facing western dining room and sloped glazed enclosure.
  box(-12.96, 1.84, 10.28, 4.66, 5.16, 3.79, plaster)
  box(-12.96, 4.39, 10.28, 4.85, 0.2, 3.93, trim)
  box(-5.78, 1.24, 10.04, 9.77, 3.78, 3.16, shade)
  for (let j = 0; j < 4; j++) windowBay(-9.4 + j * 2.35, 11.67, 2.24, 2.29)
  box(-5.77, 3.08, 11.66, 9.67, 0.14, 0.31, wood)
  slope([-10.69, 3.12, 11.79], [-0.9, 3.12, 11.79], [-0.9, 4.59, 8.38], [-10.69, 4.59, 8.38], 1, true)
  for (let i = 0; i <= 16; i++) {
    const u = -10.69 + i * 0.612
    const [x, z] = xz(u, 11.81),
      [X, Z] = xz(u, 8.37)
    batch.beam([x, grade + 3.16, z], [X, grade + 4.67, Z], 0.071, wood, 'box')
  }
  box(-0.49, 1.99, 10.24, 0.99, 5.09, 3.79, plaster)
  box(-13.94, 1.84, 12.19, 1.04, 2.19, 0.11, wood)
  // East wall and the projecting sign parapet above the patio.
  box(15.39, 2.16, 1.29, 0.32, 5.82, 12.08, plaster)
  box(15.42, 5.1, 1.29, 0.53, 0.16, 12.21, trim)
  box(15.46, 4.91, 1.29, 0.41, 0.081, 12.12, reveal)
  for (const v of [-2.94, 0.63, 4.25]) windowBay(15.61, v, 2.05, 2.03, true)
  box(8.34, 2.56, 9.28, 7.63, 6.47, 2.1, plaster)
  box(8.34, 5.83, 9.28, 7.81, 0.17, 2.25, trim)
  box(8.34, 5.65, 10.33, 7.73, 0.08, 0.12, reveal)
  for (const u of [5.82, 8.34, 10.86]) windowBay(u, 10.38, 2.17, 1.89)
  box(13.81, 1.49, 7.84, 3.31, 4.54, 1.3, plaster)
  windowBay(13.89, 8.56, 2.41, 2.03)

  // Square gable, deep recessed entry and the iron-railed balcony.
  box(2.36, 3.03, 8.13, 4.66, 7.49, 8.34, plaster)
  add('gable', 2.36, 6.74, 8.13, 8.33, 0.97, 4.68, plaster, Math.PI / 2)
  for (const u of [-0.17, 4.89]) {
    slope([u, 6.79, 12.84], [u, 6.79, 3.46], [2.36, 7.74, 3.46], [2.36, 7.74, 12.84], 9)
    const [x, z] = xz(u, 12.72),
      [X, Z] = xz(2.36, 12.72)
    batch.beam([x, grade + 6.69, z], [X, grade + 7.64, Z], 0.164, trim, 'box')
    box(u, 6.74, 8.15, 0.18, 0.14, 9.41, shade)
  }
  box(2.36, 7.75, 8.15, 0.13, 0.13, 9.46, '#615d5a')
  box(2.36, 1.49, 12.32, 3.33, 3.33, 0.15, wood)
  box(2.36, 4.97, 12.31, 2.07, 1.91, 0.081, reveal)
  for (const k of [-1, 1]) {
    box(2.36 + 0.61 * k, 1.37, 12.44, 1.17, 2.67, 0.16, '#57392c')
    box(2.36 + 0.13 * k, 1.22, 12.55, 0.043, 0.55, 0.13, '#d29e59')
    box(2.36 + 0.44 * k, 4.96, 12.38, 0.85, 1.61, 0.13, wood)
    box(2.36 + 2.04 * k, 5.25, 10.39, 0.62, 1.59, 1.35, wood)
    box(2.36 + 1.79 * k, 1.77, 14.57, 1.04, 4.38, 0.81, plaster)
    box(2.36 + 1.79 * k, 4.01, 14.57, 1.13, 0.15, 0.91, trim)
    box(2.36 + 2.02 * k, 3.22, 13.36, 0.52, 0.89, 2.12, plaster)
    rail(2.36 + 2.02 * k, 13.23, 1.94, 3.69, 0.61, true)
    lantern(2.36 + 1.74 * k, 2.43, 15.12)
    lantern(2.36 + 1.28 * k, 5.23, 12.49)
  }
  box(2.36, 3.34, 13.63, 4.61, 0.53, 2.67, plaster)
  arch(2.36, 15, 2.55, 2.49, 0.58, 3.59, 0.83)
  rail(2.36, 14.76, 2.57, 3.59, 0.74)

  // Four arches on the patio and two on the return. Keep the openings
  // clear all the way to the recessed windows behind the arcade.
  box(10.27, 0.02, 11.89, 11.28, 0.59, 5.88, stone)
  for (let j = 0; j <= 4; j++) {
    const u = 4.82 + j * 2.62
    box(u, 1.33, 12.75, 0.39, 2.47, 0.48, plaster)
    box(u, 2.11, 12.75, 0.51, 0.16, 0.58, trim)
    if (j < 4) arch(u + 1.31, 13, 2.24, 2.06, 0.47, 2.82, 0.48)
  }
  for (const v of [8.53, 10.64]) {
    box(15.3, 1.33, v, 0.45, 2.47, 0.39, plaster)
    arch(15.55, v + 1.055, 1.74, 2.06, 0.47, 2.82, 0.44, true)
  }
  box(10.06, 2.82, 12.8, 10.99, 0.15, 0.83, trim)
  box(15.3, 2.82, 10.43, 0.65, 0.15, 5.51, trim)
  slope([4.65, 2.91, 13.24], [15.76, 2.91, 13.24], [12.2, 4.03, 10.22], [4.65, 4.03, 10.22], 10)
  slope([15.76, 2.91, 13.24], [15.76, 2.91, 7.15], [12.2, 4.03, 7.15], [12.2, 4.03, 10.22], 10)
  box(10.25, 0.31, 14.73, 11.18, 0.91, 0.32, plaster)
  box(15.83, 0.31, 10.96, 0.33, 0.91, 7.86, plaster)
  rail(10.26, 14.73, 11.15, 0.77, 0.91)
  rail(15.83, 10.95, 7.85, 0.77, 0.91, true)
  for (const u of [6.11, 8.67, 11.24, 13.82]) {
    add('cylinder', u, 1.46, 13.76, 0.05, 2.32, 0.05, wood)
    add('cylinder', u, 1.93, 13.76, 0.28, 1.05, 0.28, '#057b91')
    add('hip', u, 2.45, 13.76, 0.33, 0.29, 0.33, '#178295')
    box(u, 0.96, 13.76, 1.01, 0.093, 0.78, iron)
  }
  for (let j = 0; j < 18; j++) {
    const u = 4.98 + j * 0.61
    box(u, 2.58 + 0.13 * Math.cos(j * 1.52), 13.32, 0.067, 0.081, 0.068, '#ffe1a3', true)
  }
  finish()
  letters(batch, grade)

  // The brick walk joins the entrance to the public path in the aerial.
  function ground(u: number, v: number, w: number, d: number, color: string) {
    const [x, z] = xz(u, v)
    decor.paving.push({ x, z, w, d, color, yaw: -yaw })
  }
  ground(0, 18.75, 39, 15.5, '#58674b')
  ground(0, 22.14, 39, 1.79, '#afa99c')
  ground(2.36, 17.73, 3.09, 9.17, '#a8745a')
  ground(11.06, 18.9, 15.22, 1.39, '#ada599')
  ground(18.04, 2.42, 1.58, 34.25, '#ada599')
  ground(0, -14.61, 31.74, 2.21, '#a69b91')
  // A low, clipped hedge reads as a continuous strip from the road.
  const hedge = new T.IcosahedronGeometry(1, 0)
  hedge.computeVertexNormals()
  batch.parts.set('townHedge', { geo: hedge, mat: batch.parts.get('box')!.mat })
  for (const [a, b, v, h] of [
    [-13, -2, 15.35, 0.85],
    [5, 15, 15.68, 0.52],
    [5, 15, 20.16, 0.55],
  ]) {
    for (let u = a; u <= b; u += 1.16) {
      const [x, z] = xz(u, v + 0.13 * Math.sin(2 * u))
      batch.shape(
        'townHedge',
        x,
        map.height(x, z) + 0.13,
        z,
        1.21,
        h + 0.14 * Math.sin(u * 2),
        0.76,
        u % 2 < 1 ? '#647533' : '#576d39',
        yaw + 0.28 * Math.sin(u),
      )
    }
  }
  decor.shadows.push([...xz(0.17, 0), 13.58, -yaw, 15.77], [...xz(7.72, 13.64), 1.76, -yaw, 8.1])
  decor.lights.push([...xz(2.36, 15.11), 4.4], [...xz(10.1, 13.87), 3.63])
  block(...xz(2.36, 14.19), 4.64, 1.57, yaw)
  block(...xz(10.27, 13.89), 11.31, 2.05, yaw)
  block(...xz(15.66, 10.29), 0.73, 6.42, yaw)
}
