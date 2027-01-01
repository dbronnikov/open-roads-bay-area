import * as T from 'three'
import type { Batches } from './batch'
import type { Flat } from './ground'
import type { Lots, Terrain } from './map'
import type { Block } from './storefronts'
import { modeledSuites } from './districtLoader'
import { bankRoof } from './townRoof'

const x0 = -1397,
  z0 = 322,
  yaw = 0.433
const c = Math.cos(yaw),
  s = Math.sin(yaw)
const at = (u: number, v: number): [number, number] => [x0 + c * u + s * v, z0 - s * u + c * v]
const cream = '#f4e8d2',
  plaster = '#e7dac5',
  sill = '#b8a893',
  frame = '#473c42'

// 26 June 2024 Planning Commission, figures 8–9, and the existing low
// cabinet's narrow line of 2020 lidar returns. The approved, taller sign
// was a different proposal. Only the photographed east face is lettered.
function monument(batch: Batches, map: Terrain, decor: Flat, block: Block) {
  const [x, z] = at(5.7, 22.55)
  const a = yaw + Math.PI / 2,
    y = map.height(x, z),
    add = batch.frame(x, y, z, a)
  // The earth bank falls steeply from the walk to the service apron.
  add('box', 0, 0.03, 0, 5.23, 1.66, 0.71, '#b09672')
  add('box', 0, 0.855, 0, 5.31, 0.092, 0.754, '#715344')
  add('box', 0, 1.77, 0, 5.19, 1.76, 0.54, '#3b393e')
  block(x, z, 5.25, 0.71, a)
  const canvas = document.createElement('canvas')
  canvas.width = 768
  canvas.height = 336
  const g = canvas.getContext('2d')!
  g.fillStyle = '#312f33'
  g.fillRect(0, 0, 768, 336)
  // Leave the former grocery's blue panel empty. Its old name is no
  // longer the occupant in this game's directory.
  g.fillStyle = '#27457a'
  g.fillRect(6, 5, 535, 79)
  g.fillStyle = '#eee9d6'
  g.fillRect(6, 89, 535, 81)
  g.fillStyle = '#c4bea1'
  g.fillRect(6, 175, 535, 77)
  g.fillStyle = '#a52c2d'
  g.fillRect(547, 5, 215, 247)
  g.fillStyle = '#bc2031'
  g.beginPath()
  for (const [u, v] of [
    [28, 112],
    [42, 99],
    [59, 99],
    [70, 111],
    [82, 99],
    [99, 99],
    [112, 112],
    [112, 124],
    [70, 160],
    [28, 124],
  ])
    g.lineTo(u, v)
  g.fill()
  g.font = '900 72px Arial'
  g.fillText('CVS', 117, 155, 162)
  g.font = 'bold 56px Arial'
  g.fillText('pharmacy', 284, 148, 245)
  g.strokeStyle = '#f9c046'
  g.lineWidth = 19
  g.beginPath()
  for (const u of [576, 655]) {
    g.moveTo(u, 215)
    g.bezierCurveTo(u + 7, -19, u + 69, -19, u + 79, 215)
  }
  g.stroke()
  g.fillStyle = '#c4ae8b'
  g.fillRect(0, 257, 768, 79)
  g.textAlign = 'center'
  g.fillStyle = '#593528'
  g.font = 'bold 51px Arial'
  g.fillText('BERESFORD  SQUARE', 341, 315, 633)
  g.strokeStyle = '#593528'
  g.lineWidth = 5
  for (const r of [16, 8]) g.strokeRect(689 - r, 295 - r, 2 * r, 2 * r)
  const mapArt = new T.CanvasTexture(canvas)
  mapArt.colorSpace = T.SRGBColorSpace
  mapArt.anisotropy = 4
  const face = new T.Mesh(new T.PlaneGeometry(5.17, 2.27), new T.MeshBasicMaterial({ map: mapArt }))
  face.position.set(x + 0.373 * Math.sin(a), y + 1.486, z + 0.373 * Math.cos(a))
  face.rotation.y = a
  batch.attach(face)
  decor.shadows.push([x, z, 0.88, -a, 2.78])
  decor.lights.push([x, z, 2.4])
}

function wall(
  batch: Batches,
  y: number,
  u: number,
  v: number,
  turn: number,
  w: number,
  h: number,
  panes: number,
  entry = -1,
) {
  const [x, z] = at(u, v),
    a = yaw + turn
  const add = batch.frame(x, y, z, a)
  add('box', 0, 1.17, -0.22, w, 3.86, 0.43, plaster)
  add('box', 0, 0.08, 0.006, w, 0.54, 0.095, sill)
  add('box', 0, h - 0.29, 0.014, w, 0.25, 0.051, '#9f907f')
  for (const k of [-1, 1]) add('box', k * (w / 2 - 0.24), 1.4, 0.07, 0.48, 3.44, 0.33, cream)
  if (!panes) return
  const span = w - 1.73,
    step = span / panes
  add('box', 0, 1.45, 0.039, span + 0.16, 2.71, 0.14, frame)
  for (let i = 0; i < panes; i++) {
    const p = (i - (panes - 1) / 2) * step
    add('box', p, 1.52, 0.122, step - 0.081, 2.23, 0.063, '#384552')
    add('box', p, 2.17, 0.164, step - 0.112, 0.71, 0.038, '#627478')
    add('box', p, 1.23, 0.169, step - 0.112, 1.06, 0.033, '#304258')
    add('box', p, 1.82, 0.19, step - 0.05, 0.064, 0.05, frame)
    add('box', p, 2.55, 0.182, step - 0.18, 0.048, 0.04, i % 3 ? '#d8c399' : '#8faaa9', 0, true)
    if (i === entry) {
      batch.shape(
        'display3',
        x + Math.cos(a) * p + Math.sin(a) * 0.223,
        y + 1.342,
        z - Math.sin(a) * p + Math.cos(a) * 0.223,
        step - 0.07,
        2.64,
        1,
        '#dad6ce',
        a,
      )
      add('box', p, 1.36, 0.265, 0.055, 2.68, 0.061, frame)
      for (const k of [-1, 1]) add('box', p + k * 0.112, 1.09, 0.31, 0.041, 0.45, 0.109, cream)
    } else {
      add('box', p, 0.107, 0.208, step, 0.66, 0.25, plaster)
      add('box', p, 0.476, 0.242, step, 0.087, 0.285, cream)
    }
  }
}

function bank(batch: Batches, y: number) {
  const add = batch.frame(x0, y, z0, yaw)
  const box = (u: number, h: number, v: number, w: number, r: number, d: number, col: string) =>
    add('box', u, h, v, w, r, d, col)
  // Keep the low square east return and separate west arm below their
  // overhanging tile, with a flat equipment well between the slopes.
  box(-5.55, 1.025, -1.96, 17.57, 3.37, 27.72, plaster)
  box(9.26, 1.05, -8.22, 12.22, 3.43, 9.72, cream)
  box(-6.27, 3.82, -2.87, 12.98, 2.25, 20.97, '#d9cfbd')
  box(6.99, 3.83, -8.45, 13.32, 2.24, 9.42, '#c4b8a9')
  box(-5.42, 4.96, -2.81, 11.97, 0.15, 20.48, '#d2cbc5')
  box(6.86, 4.99, -8.51, 13.16, 0.14, 9.08, '#d2cbc5')
  for (const [u, v] of [
    [-10.37, -3.21],
    [-7.45, 4.39],
    [-3.63, 4.13],
    [10.51, -9.98],
    [-10.54, -11.02],
  ]) {
    box(u, 5.39, v, 1.93, 0.82, 1.99, '#897e75')
    box(u, 5.83, v, 2.02, 0.084, 2.11, '#d1cbc0')
    add('cylinder', u, 5.89, v, 1.08, 0.081, 1.08, '#4c4850')
  }
  bankRoof(batch, x0, y, z0, yaw)
  wall(batch, y, -5.62, 11.98, 0, 17.67, 2.82, 0)
  wall(batch, y, 3.29, 1.97, Math.PI / 2, 11.27, 3.36, 4)
  wall(batch, y, 9.33, -3.46, 0, 12.13, 4.14, 0)
  wall(batch, y, 15.41, -8.24, Math.PI / 2, 9.72, 2.92, 3)
  wall(batch, y, 9.32, -13.11, Math.PI, 12.33, 3.62, 0)
  wall(batch, y, -5.53, -15.87, Math.PI, 17.58, 2.74, 0)
  wall(batch, y, -14.35, -1.97, -Math.PI / 2, 27.77, 3.45, 10, 4)
  // Cool graduated fascia at the drive-through, and the stepped middle
  // section that stands proud of the southern row of tiles.
  for (const [u, v, turn, w, h] of [
    [-5.62, 12.16, 0, 18.38, 2.7],
    [3.72, 1.93, Math.PI / 2, 11.39, 3.28],
    [18.21, -8.24, Math.PI / 2, 10.26, 2.84],
    [-16.13, -0.78, -Math.PI / 2, 25.81, 3.39],
  ]) {
    const [x, z] = at(u, v)
    const beam = batch.frame(x, y, z, turn + yaw)
    for (const [i, tint] of ['#376498', '#608ac0', '#95bbe3', '#d1e6f0'].entries())
      beam('box', 0, h + 0.061 * i, 0.044, w, 0.065, 0.127, tint, 0, true)
  }
  for (const u of [-10.88, -0.46]) {
    const a = at(u, 12.12),
      b = at(u, 7.6)
    batch.beam([a[0], y + 3.05, a[1]], [b[0], y + 6.58, b[1]], 0.145, cream, 'box')
  }
  // Reveal lines and under-eave shadow on the unlettered return.
  for (const u of [4.52, 9.08, 13.62]) {
    box(u, 2.78, -3.32, 0.104, 5.9, 0.095, sill)
    box(u + 0.073, 2.78, -3.31, 0.038, 5.9, 0.097, cream)
    box(u, 1.05, -3.17, 0.33, 2.23, 0.24, plaster)
  }
  box(9.08, 4.51, -3.35, 9.55, 0.16, 0.53, '#d0bea8')
  box(9.08, 3.07, -3.23, 9.71, 0.12, 0.29, cream)
  box(9.08, 0.4, -3.24, 9.58, 0.11, 0.28, sill)
  box(9.08, 6.21, -3.35, 9.53, 0.085, 0.47, cream)
  for (const u of [-13.88, -6.17, 2.77]) box(u, 1.41, 12.07, 0.62, 3.18, 0.51, cream)
  for (const u of [-11.85, -9.42]) {
    box(u, 1.46, 12.09, 1.32, 1.71, 0.23, frame)
    box(u, 1.74, 12.24, 0.93, 0.63, 0.088, '#344650')
    box(u, 1.28, 12.33, 0.96, 0.098, 0.304, sill)
  }
  for (const v of [-12.09, -4.23]) box(17.04, 1.3, v, 0.52, 3.04, 0.51, cream)
  for (const v of [-9.87, -6.69]) add('box', 16.69, 2.81, v, 0.61, 0.065, 0.43, '#ffdd9b', 0, true)
}

export function townBank(batch: Batches, map: Terrain, lots: Lots, decor: Flat, block: Block) {
  const lot = lots.buildings.find((b) => b.osmId === 157811552)
  const tenant = lots.directory?.businesses.find((m) => m.id === 'w157811552' && m.building === lot?.osmId)
  if (!lot || lot.omitted || !tenant) return
  lot.custom = true
  modeledSuites.add(tenant)
  bank(batch, lot.base ?? map.height(x0, z0))
  for (const v of [-12.09, -4.23]) block(...at(17.04, v), 0.52, 0.51, yaw)
  block(...at(-5.53, -14.03), 17.63, 3.78, yaw)
  monument(batch, map, decor, block)
  corner(batch, map, decor, block)
}

// Inner curb (u,v) and outer walk (u,v). The bank's existing service
// loop turns behind the sign. Fit the strip to the game's road edges,
// preserving both the apron at the north end and the painted sidewalk.
const sections = [
  [19.3, -21.5, 24.45, -21.1],
  [18.94, -13.51, 23.15, -12.88],
  [18.22, -3.71, 21.74, -3.14],
  [16.95, 4.96, 20.32, 5.65],
  [16.23, 10.6, 19.47, 11.22],
  [15.24, 13.83, 18.62, 15.66],
  [13.62, 16.12, 16.93, 19.65],
  [11.25, 18.08, 14.85, 22.73],
  [8.74, 19.26, 11.42, 26.14],
  [5.9, 19.83, 7.46, 28.41],
  [0.1, 19.88, 1.75, 29.71],
  [-6.65, 19.38, -5.41, 27.58],
  [-12.21, 18.08, -11.05, 25.82],
  [-16.53, 16.77, -15.75, 24.45],
  [-21.71, 13.64, -21.95, 22.64],
]

function corner(batch: Batches, map: Terrain, decor: Flat, block: Block) {
  const paving = (u: number, v: number, w: number, d: number, color: string, turn = 0) => {
    const [x, z] = at(u, v)
    decor.paving.push({ x, z, w, d, yaw: -yaw - turn, color })
  }
  // Finish only the aprons inside the site. Traffic and parking geometry
  // are taken intact from the baked map.
  paving(-2, -3, 36, 43, '#696568')
  paving(-5.15, -21.02, 28, 7.75, '#696568')
  paving(14.22, -8.88, 10.32, 21.03, '#696568')
  paving(10.66, -18.63, 19.08, 11.57, '#696568')
  paving(-2.75, 12.92, 38.15, 5.57, '#696568')
  paving(-2.63, 15.03, 26.15, 10.7, '#696568')
  paving(-12.5, 14.5, 14, 8.36, '#696568', -0.35)
  paving(12.77, 6.15, 11.93, 18.71, '#696568', -0.17)
  paving(-16.27, -4.31, 3.29, 27.34, '#aca39c')
  paving(-5.86, -18.27, 20.3, 3.52, '#9a958f')
  paving(-5.61, 12.69, 18.96, 1.07, '#8a827c')
  paving(6.68, 10.87, 5.51, 1.27, '#beb29d')
  paving(6.68, 10.87, 5.05, 0.93, '#594e3c')
  paving(6.32, 2.67, 5.61, 12.12, '#857866')
  for (let i = 0; i < 6; i++) paving(6.31, -2.15 + 2 * i, 6.27, 0.127, '#dbb96f', 0.49)
  decor.shadows.push([...at(-5.76, -1.52), 14.29, -yaw, 9.82], [...at(10, -8.44), 5.57, -yaw, 7.59])

  // A single low mesh drapes both curb faces and the mulched berm over
  // the live height field. Keep the corner below the monument lettering.
  const plant = new T.IcosahedronGeometry(0.56, 1)
  const verts = plant.attributes.position
  const leaf = new T.Color()
  const tints = []
  for (let i = 0; i < verts.count; i++) {
    const y = verts.getY(i)
    leaf.setHex(0x455533).lerp(new T.Color(0xa0ad67), Math.max(0, y * 1.74))
    tints.push(leaf.r, leaf.g, leaf.b)
    verts.setY(i, 0.24 + Math.max(-0.28, y * 0.79))
  }
  plant.setAttribute('color', new T.Float32BufferAttribute(tints, 3))
  batch.parts.set('townShrub', { geo: plant, mat: batch.parts.get('shrub0')!.mat })
  const pos: number[] = [],
    colors: number[] = [],
    idx: number[] = []
  let first = true
  function slice(u: number, v: number, m: number, n: number) {
    const width = Math.hypot(m - u, n - v)
    const rise = 0.14 + 0.18 * T.MathUtils.smoothstep(v, 12, 20)
    const edge = width - Math.min(2.09, width * 0.25)
    // Fill to the existing back of walk even across the cut corner.
    const margin = map.closest(...at(m, n), 0).margin
    const outer = width + Math.max(0, margin - 1.74)
    const start = pos.length / 3
    const profile: [number, number, string][] = [
      [0, -0.14, '#584b48'],
      [0, 0.14, '#b8b2a5'],
      [0.17, 0.15, '#d6ceba'],
      [0.21, 0.09, '#57402e'],
      [edge * 0.48, rise, '#66543a'],
      [edge - 0.14, 0.12, '#584733'],
      [edge, 0.147, '#bab4a6'],
      [outer, 0.046, '#949197'],
      [outer, -0.15, '#766d66'],
    ]
    for (const [d, h, tint] of profile) {
      const [x, z] = at(u + ((m - u) * d) / width, v + ((n - v) * d) / width)
      pos.push(x - x0, map.height(x, z) + h, z - z0)
      const color = new T.Color(tint)
      colors.push(color.r, color.g, color.b)
    }
    if (!first)
      for (let i = 1; i < profile.length; i++) {
        const p = start + i,
          q = p - profile.length
        idx.push(q - 1, p - 1, p, q - 1, p, q)
      }
    first = false
  }
  let station = 1.1
  for (let i = 1; i < sections.length; i++) {
    const [u, v, m, n] = sections[i - 1],
      [U, V, M, N] = sections[i]
    const d = Math.hypot(U - u, V - v),
      steps = Math.ceil(Math.max(d, Math.hypot(M - m, N - n)) / 0.87)
    for (let j = i === 1 ? 0 : 1; j <= steps; j++) {
      const t = j / steps
      slice(u + (U - u) * t, v + (V - v) * t, m + (M - m) * t, n + (N - n) * t)
    }
    // Small recent plants replace the older tall hedge in the 2020 scan.
    while (station < d) {
      const t = station / d,
        f = 0.43 + 0.07 * Math.sin(i * 4 + t * 2)
      const a = (u + (U - u) * t) * (1 - f) + (m + (M - m) * t) * f
      const b = (v + (V - v) * t) * (1 - f) + (n + (N - n) * t) * f
      if (Math.abs(a - 5.7) > 3.35 || b < 17) {
        const [x, z] = at(a, b),
          r = 0.83 + 0.22 * Math.sin(a + b * 2)
        batch.shape(
          'townShrub',
          x,
          map.height(x, z) + (b > 15 ? 0.24 : 0.094),
          z,
          r,
          0.59 + 0.15 * Math.cos(a),
          r,
          i % 3 === 2 ? '#c3d3a7' : '#f4efda',
          i + t,
        )
      }
      station += 1.79
    }
    station -= d
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  const curb = new T.Mesh(geo, new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }))
  curb.position.set(x0, 0, z0)
  batch.attach(curb)

  // The separate lot light immediately west of the cabinet has a narrow
  // 9.8 m return, independent of the game's municipal street light set.
  const [x, z] = at(-7.03, 20.02),
    y = map.height(x, z)
  const pole = batch.frame(x, y, z, yaw)
  pole('box', 0, 0.32, 0, 0.42, 1.07, 0.42, '#8f867b')
  pole('box', 0, 5.07, 0, 0.144, 9.33, 0.144, '#37383c')
  pole('box', 0.42, 9.55, 0, 0.88, 0.09, 0.12, '#35363b')
  pole('box', 0.68, 9.44, 0, 0.69, 0.21, 0.43, '#47464a')
  pole('box', 0.69, 9.31, 0, 0.61, 0.062, 0.38, '#ffdf9e', 0, true)
  block(x, z, 0.42, 0.42, yaw)
  decor.lights.push([x, z, 8.5])
  const [tx, tz] = at(6.91, 10.84)
  batch.shape('oak0', tx, map.height(tx, tz) - 0.13, tz, 4.12, 5.81, 3.21, '#f0e2be', 1.12)
  block(tx, tz, 0.24, 0.24, yaw)
  decor.shadows.push([tx, tz, 2.19])
}
