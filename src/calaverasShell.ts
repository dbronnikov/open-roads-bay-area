// 950 E Calaveras Blvd. Game metres, X east and Z south. The canopy
// frame keeps the original fuel start. The measured ridge is 1.22 m east
// of that line. The wash uses the westbound leg of one-way way 929859301.
import * as T from 'three'
import type { Batches } from './batch'
import type { Flat } from './ground'
import type { Terrain } from './map'
import type { Block } from './storefronts'
import { bank, garden, loop, pumps } from './calaverasShellSite'
import { shellArt, ivory, gold, red, dark } from './calaverasShellArt'
import { parkedCar } from './parkingProps'

const pi = Math.PI,
  stone = '#c9bca7',
  white = '#fff9e3',
  steel = '#8a888d',
  teal = '#365064'
type Pair = readonly [number, number]
type Triple = [number, number, number]
type Site = { batch: Batches; map: Terrain; decor: Flat; block: Block }
function frame({ batch, map, block, decor }: Site, x: number, z: number, a: number) {
  const c = Math.cos(a),
    s = Math.sin(a),
    y = map.height(x, z)
  const at = (u: number, v: number): [number, number] => [x + c * u + s * v, z - s * u + c * v]
  const pos = (u: number, h: number, v: number): Triple => {
    const [x, z] = at(u, v)
    return [x, h + y, z]
  }
  const floor = (u: number, v: number) => map.height(...at(u, v)) - y
  const add = batch.frame(x, y, z, a)
  const box = (
    u: number,
    h: number,
    v: number,
    w: number,
    r: number,
    d: number,
    color: string,
    lit = false,
  ) => add('box', u, h, v, w, r, d, color, 0, lit)
  const tube = (u: number, h: number, v: number, w: number, r: number, color: string, lit = false) =>
    add('cylinder', u, h, v, w, r, w, color, 0, lit)
  const panel = (id: 'meter' | 'cash', u: number, h: number, v: number, w: number, r: number, turn = 0) =>
    batch.shape('950-' + id, ...pos(u, h, v), w, r, 1, '#ffffff', a + turn)
  const beam = (p: Triple, q: Triple, d: number, color: string, form = 'box') =>
    batch.beam(pos(...p), pos(...q), d, color, form)
  const solid = (u: number, v: number, w: number, d: number) => block(...at(u, v), w, d, a)
  const light = (u: number, v: number, r: number) => decor.lights.push([...at(u, v), r])
  const post = (u: number, v: number) => {
    const b = floor(u, v)
    tube(u, b + 0.45, v, 0.163, 1.03, gold)
    tube(u, b + 0.84, v, 0.17, 0.085, ivory, true)
    tube(u, b + 0.07, v, 0.24, 0.16, dark)
    solid(u, v, 0.17, 0.17)
  }
  return { at, box, tube, beam, solid, light, floor, panel, post, add, x, y, z, a }
}
type Local = ReturnType<typeof frame>

// Continuous folded roof, with individually varied clay pans and a ridge
// cap. All tiled surfaces share one generated, repeatable material.
function roof(
  { batch }: Site,
  f: Local,
  u: number,
  v: number,
  width: number,
  depth: number,
  eave: number,
  rise: number,
) {
  const key = '950-tile'
  if (!batch.parts.has(key)) {
    const t = document.createElement('canvas')
    t.width = t.height = 512
    const g = t.getContext('2d')!
    for (let x = 0; x < 512; x += 64)
      for (let y = 0; y < 512; y += 64) {
        const grad = g.createLinearGradient(x, 0, x + 64, 0)
        grad.addColorStop(0, '#7d4437')
        grad.addColorStop(0.23, '#d69163')
        grad.addColorStop(0.44, '#c57d58')
        grad.addColorStop(0.88, '#97513d')
        grad.addColorStop(1, '#713c31')
        g.fillStyle = grad
        g.fillRect(x, y, 64, 64)
        g.fillStyle = 'rgba(69,36,47,' + ((x * 11 + y * 7) % 173) / 910 + ')'
        g.fillRect(x, y, 64, 64)
        g.fillStyle = '#60352f'
        g.fillRect(x, y + 61, 64, 3)
      }
    const map = new T.CanvasTexture(t)
    map.colorSpace = T.SRGBColorSpace
    map.wrapS = map.wrapT = T.RepeatWrapping
    map.anisotropy = 4
    batch.parts.set(key, {
      geo: new T.PlaneGeometry(),
      mat: new T.MeshLambertMaterial({ map, side: T.DoubleSide }),
    })
  }
  const [x, z] = f.at(u, v)
  const geom = new T.BufferGeometry(),
    hw = width * 0.5,
    hd = depth * 0.5
  const points: number[] = [],
    uv: number[] = []
  for (const k of [-1, 1]) {
    for (const j of [0, 1, 2, 2, 1, 3]) {
      points.push((j & 1) * hw * k, j & 1 ? 0 : rise, (j < 2 ? -1 : 1) * hd)
      uv.push(j < 2 ? 0 : depth / 2.18, j & 1 ? 0 : hw / 2.86)
    }
    f.box(u + k * (hw - 0.075), eave - 0.105, v, 0.15, 0.235, depth + 0.09, '#8d5543')
    f.box(u + k * hw, eave - 0.19, v, 0.088, 0.089, depth + 0.14, '#dac1a2')
    for (const side of [-1, 1])
      f.beam([u, eave + rise, v + side * hd], [u + k * hw, eave, v + side * hd], 0.149, '#ac6445')
  }
  geom.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  geom.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geom.computeVertexNormals()
  const mesh = new T.Mesh(geom, batch.parts.get(key)!.mat)
  mesh.position.set(x, eave + f.y, z)
  mesh.rotation.y = f.a
  batch.attach(mesh)
  // Gable ends and underside are independent of the roof tile mesh.
  f.add('gable', u, eave - 0.04, v, depth - 0.08, rise, width - 0.16, '#d8bb93', pi / 2)
  f.box(u, eave - 0.13, v, width - 0.15, 0.25, depth - 0.07, stone)
  f.box(u, eave + rise + 0.017, v, 0.2, 0.13, depth + 0.17, '#c78361')
}

function cabinets(f: Local) {
  const { box, beam, tube, solid, panel, post, floor } = f
  for (const [u, v] of pumps) {
    const y = floor(u, v)
    box(u, y + 0.01, v, 1.26, 0.32, 4.03, stone)
    box(u, y + 0.117, v, 1.28, 0.09, 4.04, gold)
    solid(u, v, 1.28, 4.03)
    box(u, y + 0.53, v - 0.24, 0.9, 0.81, 1.39, red)
    box(u, y + 0.61, v - 0.24, 0.915, 0.41, 1.41, gold)
    box(u, y + 1.5, v - 0.24, 0.83, 1.18, 1.44, dark)
    box(u, y + 2.29, v - 0.24, 0.945, 0.41, 1.55, ivory)
    box(u, y + 2.51, v - 0.24, 0.96, 0.1, 1.56, red, true)
    box(u, y + 2.63, v - 0.24, 0.97, 0.16, 1.56, gold, true)
    box(u, (4 + y) / 2, v + 1, 0.39, 4 - y, 0.42, ivory)
    box(u, 3.87, v + 1, 0.65, 0.32, 0.63, '#947c66')
    tube(u, y + 0.54, v + 1.48, 0.48, 0.79, '#393b41')
    tube(u, y + 0.9, v + 1.48, 0.51, 0.13, steel)
    tube(u, y + 0.97, v + 1.48, 0.33, 0.016, dark)
    for (const k of [-1, 1]) {
      post(u, v + 1.84 * k)
      panel('meter', u + k * 0.424, y + 1.5, v - 0.24, 1.02, 1.12, (k * pi) / 2)
      box(u + k * 0.447, y + 0.34, v - 0.24, 0.049, 0.09, 1.33, '#792e33')
      box(u + k * 0.466, y + 1.71, v - 0.89, 0.12, 0.25, 0.11, steel)
      for (let n = 0; n < 3; n++) box(u + k * 0.467, y + 0.38, v + 0.27 + n * 0.096, 0.032, 0.14, 0.049, dark)
      const a = u + k * 0.53,
        b = v - 0.24 + k * 0.626
      box(a, y + 1.59, b, 0.15, 0.38, 0.153, k === 1 ? '#3c4147' : '#387459')
      const path: Triple[] = [
        [a, y + 2.23, b],
        [a + 0.046 * k, y + 1.91, b + 0.28 * k],
        [a + 0.089 * k, y + 1.16, b + 0.38 * k],
        [a + 0.11 * k, y + 0.48, b + 0.32 * k],
        [a + 0.13 * k, y + 0.39, b + 0.09 * k],
        [a + 0.135 * k, y + 0.64, b],
        [a + 0.127 * k, y + 1.48, b],
      ]
      for (let j = 1; j < path.length; j++) beam(path[j - 1], path[j], 0.05, '#26222c', 'cylinder')
    }
  }
}

function fillingStation(site: Site) {
  const f = frame(site, -610.95, 212.38, 0.229)
  const { box, solid, light, beam, panel, post } = f
  roof(site, f, 1.22, 0.19, 8.36, 24.86, 4.61, 1.1)
  box(1.22, 4.21, 0.19, 8.12, 0.46, 24.74, '#e6ded3')
  for (let i = -5; i <= 5; i++) box(1.22, 3.977, i * 2.17, 8.07, 0.041, 0.046, '#afa598')
  for (const side of [-1, 1]) {
    const u = 1.22 + side * 4.11,
      v = 0.19 + side * 12.37
    box(u, 4.255, 0.19, 0.16, 0.48, 24.78, ivory)
    box(1.22, 4.24, v, 8.38, 0.5, 0.17, ivory)
    for (const t of [-9.75, -4.8, 0.24, 5.3, 10.24]) {
      const x = 1.22 + side * 1.8
      box(x, 3.95, t, 0.72, 0.09, 1.32, steel)
      box(x, 3.895, t, 0.64, 0.049, 1.2, white, true)
      light(x, t, 3.6)
    }
  }
  cabinets(f)
  // Small staffed kiosk tucked beneath the center of the east eave.
  box(6.38, 1.42, -0.1, 5.53, 3.35, 2.95, '#d1b597')
  box(6.38, 0.45, -0.1, 5.62, 1.03, 3.05, '#90665a')
  box(6.38, 3.24, -0.1, 5.92, 0.36, 3.42, '#765148')
  box(6.38, 3.16, -0.1, 6, 0.11, 3.48, red)
  box(6.38, 3.31, -0.1, 6, 0.15, 3.51, gold)
  solid(6.38, -0.1, 5.7, 3.12)
  for (const k of [-1, 1]) {
    const u = 6.38 + 2.8 * k
    const v = -0.1 + 1.51 * k
    box(6.38, 1.77, v, 5.06, 1.59, 0.14, dark)
    panel('cash', 6.38, 1.79, v + 0.078 * k, 4.85, 1.39, k < 0 ? pi : 0)
    for (const d of [-1.78, -0.46, 1.1, 1.98]) box(6.38 + d, 1.76, v + k * 0.095, 0.07, 1.53, 0.08, dark)
    box(6.38, 1.055, v + 0.14 * k, 5.11, 0.08, 0.36, stone)
    box(u, 1.78, -0.1, 0.14, 1.64, 2.6, dark)
    panel('cash', u + 0.08 * k, 1.79, -0.1, 2.44, 1.47, (k * pi) / 2)
    box(u + 0.09 * k, 1.76, -0.1, 0.1, 1.62, 0.081, dark)
    box(u + 0.18 * k, 1.08, -0.1, 0.48, 0.11, 2.7, stone)
    box(u + 0.12 * k, 2.81, -0.1, 0.5, 0.16, 2.7, '#74483f')
    post(3.13, -0.1 + k * 1.42)
    beam([u, 2.68, -1.22], [u + 0.36 * k, 2.8, -1.22], 0.05, steel)
  }
  // Aluminum service door in the south wall, with a glazed upper panel,
  // two hinges, a kick plate and an illuminated threshold under the eave.
  box(7.85, 1.35, 1.625, 1.14, 2.46, 0.15, '#3b3a42')
  box(7.85, 1.39, 1.711, 0.984, 2.31, 0.037, '#9e9989')
  box(7.85, 1.79, 1.742, 0.83, 1.18, 0.048, teal)
  box(7.85, 0.48, 1.751, 0.92, 0.42, 0.06, steel)
  box(7.5, 1.22, 1.8, 0.093, 0.35, 0.13, dark)
  box(7.61, 1.3, 1.88, 0.27, 0.05, 0.073, ivory)
  for (const h of [0.52, 2.18]) box(8.39, h, 1.734, 0.076, 0.17, 0.084, steel)
  box(7.85, 2.71, 1.71, 1.17, 0.078, 0.19, white, true)
  // Break up the rendered plinth with stone courses. Recess the transaction
  // drawer below the west window, clear of the center driving lane.
  for (const h of [0.21, 0.51, 0.81]) {
    box(3.55, h, -0.1, 0.035, 0.022, 3.02, '#6a4844')
    box(9.21, h, -0.1, 0.035, 0.022, 3.02, '#6a4844')
    box(6.38, h, -1.638, 5.57, 0.02, 0.04, '#6a4844')
  }
  box(3.48, 0.87, -0.12, 0.23, 0.25, 0.85, steel)
  box(3.34, 0.89, -0.12, 0.05, 0.081, 0.68, dark)
  light(3.4, 0, 3)
  // The pole permit does not fix a location or a sign face.
}

function washHouse(site: Site) {
  const f = frame(site, -576.55, 187.06, pi / 2 + 0.0361)
  const { box, tube, solid, light, beam, post } = f
  // The tunnel occupies the north part of the low roof. Keep a single
  // clear opening on the westbound centerline, with service space south.
  roof(site, f, -2.02, 0, 11.94, 15.5, 3.22, 1.47)
  box(-5.17, 1.26, 0, 4.97, 3.74, 14.92, '#d2b697')
  solid(-5.17, 0, 4.97, 14.92)
  box(3.31, 1.3, 0, 0.51, 3.71, 14.91, '#d9bea4')
  solid(3.31, 0, 0.51, 14.91)
  for (const k of [-1, 1]) {
    const v = k * 7.49
    box(-2, 2.98, v, 11.37, 0.3, 0.43, '#956352')
    box(-2, 3.14, v, 11.83, 0.11, 0.48, stone)
    box(-2, 3.29, v, 6.41, 0.22, 0.33, '#e4ceae')
    for (const u of [-7.27, -2.69, 2.86]) {
      box(u, 1.35, v, 0.61, 3.6, 0.55, '#ead6b7')
      box(u, 0.39, v, 0.66, 1.12, 0.6, '#916056')
      box(u, 2.81, v, 0.74, 0.29, 0.72, ivory)
    }
    box(-5.06, 1.06, v, 2.46, 2.53, 0.17, '#654d47')
    box(-5.06, 1.04, v + 0.11 * k, 2.26, 2.4, 0.095, '#867b70')
    for (let n = 0; n < 12; n++) box(-5.06, 0.12 + n * 0.18, v + 0.169 * k, 2.2, 0.042, 0.038, '#aea095')
    box(-5.06, 2.54, v + k * 0.18, 1.16, 0.106, 0.39, white, true)
    box(0, 2.84, v, 4.96, 0.18, 0.59, steel)
    box(0, 2.737, v, 4.34, 0.041, 0.25, '#f5f5ea', true)
    for (const edge of [-1, 1]) {
      box(edge * 2.43, 1.43, v, 0.17, 2.83, 0.32, steel)
      box(edge * 2.48, 1.42, v + k * 0.181, 0.075, 2.68, 0.045, ivory)
      post(edge * 2.54, v + k * 0.88)
      solid(edge * 2.58, v, 0.48, 0.46)
    }
    light(0, v, 4.2)
  }
  for (const k of [-1, 1]) {
    const u = k * 2.59
    box(u, 1.32, 0, 0.22, 3.37, 14.87, '#669098')
    box(u, 0.11, 0, 0.56, 0.35, 14.89, stone)
    solid(u, 0, 0.58, 14.93)
    box(u, 2.46, 0, 0.27, 0.31, 14.87, teal)
    box(u, 2.54, 0, 0.31, 0.046, 14.87, '#c3edfa', true)
    for (let j = -6; j <= 6; j += 2) {
      box(u, 1.34, j, 0.27, 2.73, 0.071, ivory)
      box(k * 1.98, 0.011, j, 0.13, 0.042, 1.87, steel)
    }
    for (const v of [-5.4, 0.5, 5.4]) {
      // Parked brushes and arch legs remain behind the clear rail envelope.
      box(k * 2.4, 1.28, v, 0.24, 2.62, 0.3, steel)
      for (let j = 0; j < 13; j++)
        tube(k * 2.28, 0.32 + j * 0.161, v, 0.53 + (j % 3) * 0.054, 0.15, j % 4 < 2 ? '#1f5278' : '#467ea0')
      solid(k * 2.28, v, 0.63, 0.63)
      box(k * 2.17, 2.45, v, 0.26, 0.12, 0.27, dark)
    }
  }
  for (const v of [-5.4, 0.5, 5.4]) {
    box(0, 2.786, v, 4.63, 0.22, 0.28, steel)
    box(0, 2.657, v, 3.65, 0.044, 0.18, '#d0edf6', true)
    light(0, v, 3)
    for (const k of [-1, 1]) beam([k * 2.3, 2.16, v], [k * 1.75, 2.86, v], 0.129, steel)
  }
  // Stucco and tiled roof behind the ramp-side landscaping.
  for (let i = -2; i <= 2; i++) {
    box(3.61, 1.29, i * 3, 0.19, 3.32, 0.31, '#a98065')
    box(3.58, 0.51, i * 3, 0.23, 0.11, 3, '#9c6a53')
    box(-7.69, 1.33, i * 3, 0.24, 3.39, 0.34, '#e9cdb2')
    box(-7.69, 1.75, i * 3 + 1.19, 0.11, 0.73, 1.74, teal)
    for (const h of [1.42, 2.08]) box(-7.76, h, i * 3 + 1.19, 0.14, 0.067, 1.92, stone)
  }
}

function shade(
  site: Site,
  x: number,
  z: number,
  w: number,
  d: number,
  a: number,
  h: number,
  color: string,
) {
  const f = frame(site, x, z, a)
  f.add('hip', 0, h - 0.015, 0, w, 1.31, d, color)
  f.box(0, h, 0, w, 0.102, d, color)
  for (const k of [-1, 1]) {
    f.box(0, h - 0.09, d * 0.5 * k, w, 0.16, 0.108, color)
    f.box(w * 0.5 * k, h - 0.09, 0, 0.108, 0.16, d, color)
    for (const j of [-1, 1]) {
      const u = k * (w / 2 - 0.18),
        v = j * (d / 2 - 0.18),
        b = f.floor(u, v)
      f.tube(u, (b + h) / 2 - 0.05, v, 0.146, h - b + 0.16, '#d2ccc2')
      f.tube(u, b + 0.27, v, 0.24, 0.61, steel)
      f.solid(u, v, 0.24, 0.24)
      f.beam([u, h - 0.65, v], [u - k * 0.64, h, v], 0.072, ivory)
      f.beam([u, h - 0.65, v], [u, h, v - j * 0.64], 0.072, ivory)
      f.beam([u, h + 0.03, v], [0, h + 1.33, 0], 0.062, '#d8cdb8')
    }
    f.box(k * 1.65, h - 0.064, 0, 0.14, 0.052, 1.58, ivory, true)
  }
  site.decor.shadows.push([x, z, d * 0.48, -a, w * 0.47])
  f.light(0, 0, 3)
}

function landscaping(site: Site) {
  const { batch, map, block, decor } = site
  function curb(p: Pair, q: Pair, h: number, d: number, color: string, wall = false) {
    const span = Math.hypot(q[0] - p[0], q[1] - p[1]),
      n = Math.ceil(span / (wall ? 2.7 : 1.45)),
      a = Math.atan2(p[1] - q[1], q[0] - p[0])
    for (let j = 0; j < n; j++) {
      const t = (j + 0.5) / n,
        x = p[0] + t * (q[0] - p[0]),
        z = p[1] + t * (q[1] - p[1]),
        y = map.height(x, z)
      batch.shape('box', x, y + h / 2 - 0.18, z, span / n + 0.024, h + 0.36, d, color, a)
      if (wall) {
        batch.shape('box', x, y + h, z, span / n + 0.04, 0.102, d + 0.1, stone, a)
        if (!(j % 2)) batch.shape('box', x, y + h / 2, z, 0.34, h + 0.28, d + 0.19, '#ceb99f', a)
      }
    }
    block((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, span, d, a)
  }
  for (const poly of [bank, loop, garden]) {
    for (let i = 1; i <= poly.length; i++) curb(poly[i - 1], poly[i % poly.length], 0.13, 0.22, stone)
  }
  // Low boundary and screen between the wash and the first row of homes.
  curb([-627.9, 232.5], [-544, 212.3], 1.87, 0.24, '#b4a391', true)
  curb([-544, 212.3], [-537.9, 204.4], 1.86, 0.25, '#ac9481', true)
  // Raised edge inside the planted verge. Leave surveyed meter posts and
  // the driveway mouths clear. The outer S6 pavement belongs to the ramps.
  const edge: Pair[] = [
    [-600.7, 177.1],
    [-592.4, 175.9],
    [-572, 175.4],
    [-556.6, 177.9],
    [-547.9, 181.2],
    [-535, 189.8],
  ]
  for (let j = 1; j < edge.length; j++) curb(edge[j - 1], edge[j], 0.39, 0.27, '#995f4e', true)
  curb([-557.2, 191.6], [-550.9, 194.6], 0.16, 0.29, '#dcad4c')
  for (const [x, z, h] of [
    [-581.7, 181.2, 19.5],
    [-576, 181, 22.2],
    [-570, 182, 22.5],
    [-555.8, 192, 20],
    [-559.4, 204.2, 18.7],
    [-581.7, 199.2, 15.2],
    [-576.3, 201.1, 11],
    [-591.6, 222.8, 12.5],
    [-604.6, 227.1, 13.8],
    [-610.6, 228.3, 14.1],
    [-620.7, 229.3, 10.6],
  ]) {
    batch.shape('palm' + (Math.round(-x) % 2), x, map.height(x, z) - 0.13, z, 15, h, 15, '#f2dac0', x)
    block(x, z, 0.42, 0.42)
    decor.shadows.push([x, z, 3.3])
  }
  for (const [x, z, h] of [
    [-565.6, 179.3, 12.8],
    [-562.9, 180, 10.8],
    [-560.8, 180.8, 11.9],
    [-558.7, 181, 9.6],
    [-556.3, 180.8, 10.6],
    [-553.7, 181, 11.9],
    [-551.9, 181, 10.4],
    [-548.5, 183.1, 8.1],
  ]) {
    batch.shape('cypress' + (Math.round(z) % 2), x, map.height(x, z) - 0.15, z, 9.4, h, 9.4, '#c5cb9a', x)
    block(x, z, 0.29, 0.29)
  }
  for (const [x, z, h] of [
    [-632, 187, 12.8],
    [-614.9, 185.3, 11.2],
    [-538.9, 196.7, 8.3],
    [-546.2, 185.9, 6.7],
    [-652, 205, 10.4],
  ]) {
    batch.shape('oak0', x, map.height(x, z) - 0.1, z, h * 0.69, h, h * 0.65, '#debfa7', x)
    block(x, z, 0.44, 0.44)
    decor.shadows.push([x, z, h * 0.48])
  }
  for (const [x, z, dx, dz, n] of [
    [-599, 179.6, 1.45, -0.035, 21],
    [-567, 179.2, 1.22, 0.28, 18],
    [-581.8, 203.1, 1.4, 0.09, 5],
    [-559, 202.7, 1.1, -0.46, 7],
    [-615, 228, 1.7, -0.406, 38],
    [-636.6, 190.1, 1.05, 0.55, 9],
    [-539.3, 201.5, 0.12, -1, 10],
  ]) {
    for (let j = 0; j < n; j++) {
      const a = x + j * dx,
        b = z + j * dz
      batch.shape(
        'shrub' + (j % 2),
        a,
        map.height(a, b) - 0.1,
        b,
        1.84,
        0.63 + (j % 4) * 0.177,
        1.52,
        ['#aabd8b', '#fcdb9a', '#fdceba'][j % 3],
        j,
      )
    }
  }
  // Align both the visible bodies and their colliders with the western stalls.
  for (const [x, z, a] of [
    [-658.595, 211.744, -0.24],
    [-663.802, 213.019, -0.24],
    [-666.405, 213.656, -0.24],
  ]) {
    parkedCar(batch, map, decor, x, z, a, Math.round(-x * 7))
    block(x, z, 1.86, 4.56, -a)
  }
}

function neighbors(site: Site) {
  // The first few roof masses south of the wall are missing from the baked
  // building layer. Keep them quiet and well back from the public paths.
  for (const [x, z, w, d, h] of [
    [-614.8, 246.7, 11.4, 8.75, 9.24],
    [-593.8, 234.08, 11.6, 8.6, 9.17],
    [-579.3, 230.8, 11.4, 8.8, 9.33],
    [-560.2, 226.25, 10.2, 8.35, 9.24],
    [-547.8, 223.12, 10.5, 8.12, 8.97],
  ]) {
    const f = frame(site, x, z, 0.228)
    f.box(0, h / 2 - 0.71, 0, w, h + 1.42, d, '#d6b593')
    f.solid(0, 0, w, d)
    f.add('hip', 0, h - 0.04, 0, w + 0.72, 1.62, d + 0.8, '#a7654c')
    f.box(0, h - 0.1, 0, w + 0.52, 0.21, d + 0.49, '#f4d8b7')
    for (const k of [-1, 1]) {
      f.box(k * w * 0.5, 4.42, 0, 0.21, 0.17, d + 0.13, '#e2ccad')
      for (const v of [-2.33, 1.95])
        for (const y of [1.68, 5.07, 7.92]) {
          f.box(k * (w / 2 + 0.075), y, v, 0.21, 1.58, 1.82, stone)
          f.box(k * (w / 2 + 0.187), y, v, 0.062, 1.42, 1.63, '#555a65')
          f.box(k * (w / 2 + 0.226), y, v, 0.054, 1.44, 0.085, ivory)
        }
    }
    for (let i = 0; i < 3; i++) {
      const u = (i - 1) * w * 0.307
      f.box(u, h / 2, -d * 0.5, 0.36, h, 0.64, '#bea183')
      for (let j = 0; j < 3; j++) {
        const y = 1.55 + j * 3
        f.box(u + 0.04, y, -d * 0.5 - 0.33, 1.81, 1.63, 0.24, ivory)
        f.box(
          u + 0.04,
          y,
          -d * 0.5 - 0.47,
          1.58,
          1.43,
          0.053,
          (j + i) % 3 ? '#4b5362' : '#e1ad7f',
          (j + i) % 3 === 0,
        )
        f.box(u + 0.04, y, -d * 0.5 - 0.51, 0.062, 1.47, 0.055, stone)
        f.box(u + 0.04, y + 0.24, -d * 0.5 - 0.51, 1.65, 0.065, 0.058, stone)
      }
    }
  }
}
export function calaverasShell(batch: Batches, map: Terrain, decor: Flat, block: Block) {
  const site = { batch, map, decor, block }
  shellArt(batch)
  fillingStation(site)
  washHouse(site)
  shade(site, -564.35, 186.63, 6.17, 6.05, pi / 2 + 0.036, 3.06, '#d4c6a5')
  shade(site, -590.7, 198.2, 7.62, 6.82, 0.03, 3.02, '#ecdfcf')
  shade(site, -567.6, 199.2, 6.15, 6.2, 0.02, 3.14, '#628099')
  shade(site, -563.8, 209.66, 7, 5.94, pi / 2 + 0.068, 3.25, '#44546a')
  landscaping(site)
  neighbors(site)
}
