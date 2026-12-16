import * as T from 'three'
import type { Batches } from './batch'
import type { Flat } from './ground'
import type { Lot, Terrain } from './map'
import { halo, sign } from './signs'
import type { Block } from './storefronts'

// West Milpitas #1041. The two stop signs on Great Mall Drive bracket
// the 27.5 m entrance bay. Local +X runs toward the north loading canopy.
const yaw = Math.atan2(26.93, -5.71)
const x = -1443.615,
  z = 2244.805
const c = Math.cos(yaw),
  s = Math.sin(yaw)
const pos = (u: number, d: number): [number, number] => [x + u * c + d * s, z - u * s + d * c]
const cream = '#ebcfaa',
  tan = '#cfaa84',
  brick = '#935543',
  metal = '#413b48'
const orange = '#ef641e',
  yellow = '#e2a740',
  lit = '#fff0c6'

// Lit orange channel letters with a visible return and a narrow shadow
// on the stucco. Draw once for the front, side and rear wall signs.
function lettering(batch: Batches) {
  if (batch.parts.has('depotLetters')) return
  const canvas = document.createElement('canvas')
  canvas.width = 1536
  canvas.height = 224
  const g = canvas.getContext('2d')!
  g.font = '800 230px "Barlow Condensed", Arial, sans-serif'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.shadowColor = '#4623388c'
  g.shadowBlur = 11
  g.shadowOffsetX = -6
  g.shadowOffsetY = 9
  for (const [dx, dy, color] of [
    [-6, 7, '#743022'],
    [0, -2, '#ffd489'],
    [0, 0, '#fa6211'],
  ] as const) {
    g.fillStyle = color
    g.fillText('THE HOME DEPOT', canvas.width / 2 + dx, 98 + dy, canvas.width - 44)
    g.shadowColor = 'transparent'
  }
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 8
  batch.parts.set('depotLetters', {
    geo: new T.PlaneGeometry(),
    mat: new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false }),
  })
}

// The pole sits beside the garden end of the entrance. Fold a single
// double-sided panel along the fly so the silhouette reads from the road.
function flag(batch: Batches, y: number) {
  const canvas = document.createElement('canvas')
  canvas.width = 380
  canvas.height = 200
  const g = canvas.getContext('2d')!
  g.fillStyle = '#fff7e6'
  g.fillRect(0, 0, 380, 200)
  g.fillStyle = '#c73744'
  const stripe = 200 / 13
  for (let i = 0; i < 13; i += 2) g.fillRect(0, stripe * i, 380, stripe + 0.5)
  g.fillStyle = '#294579'
  g.fillRect(228, 0, 152, stripe * 7)
  g.fillStyle = '#fff7e6'
  for (let row = 0; row < 9; row++)
    for (let j = row % 2; j < 11; j += 2) {
      g.beginPath()
      g.arc(241 + 12.6 * j, 11 + row * 10.7, 3.8, 0, Math.PI * 2)
      g.fill()
    }
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  const panel = new T.PlaneGeometry(3.8, 2, 20)
  const p = panel.getAttribute('position')
  for (let i = 0; i < p.count; i++) {
    const t = 1.9 - p.getX(i)
    p.setZ(i, 0.17 * Math.sin(3.1 * t))
    p.setY(i, p.getY(i) - 0.16 * t - 0.06 * Math.sin(3.1 * t))
  }
  panel.computeVertexNormals()
  const mesh = new T.Mesh(panel, new T.MeshLambertMaterial({ map, side: T.DoubleSide }))
  const [a, b] = pos(-16.86, 0.52)
  mesh.position.set(a, y + 9.31, b)
  mesh.rotation.y = yaw
  batch.attach(mesh)
}

export function homeDepot(batch: Batches, map: Terrain, lot: Lot, decor: Flat, block: Block) {
  // Core scenery is assembled before the streamed district. Suppress the
  // generic warehouse that otherwise fills the drive-through canopy.
  lot.custom = true
  const y = map.height(x, z)
  const height = (lot.base ?? y) + (lot.survey ?? 10) - y
  const add = batch.frame(x, y, z, yaw)
  const ground = (u: number, d: number) => map.height(...pos(u, d)) - y
  const solid = (u: number, d: number, w: number, b: number) => block(...pos(u, d), w, b, yaw)
  const light = (u: number, d: number, r: number) => decor.lights.push([...pos(u, d), r])
  function panel(
    u: number,
    h: number,
    d: number,
    w: number,
    rise: number,
    title: string,
    bg = metal,
    turn = 0,
  ) {
    const [a, b] = pos(u, d)
    sign(batch, a, y + h, b, yaw + turn, w, rise, title, bg, lit, 'bold', false)
  }
  lettering(batch)
  function name(u: number, h: number, d: number, w: number, turn = 0) {
    const [a, b] = pos(u, d)
    batch.shape('depotLetters', a, y + h, b, w, w * 0.151, 1, '#fff', yaw + turn)
  }
  function door(u: number, d: number, wide: number, title: string) {
    const [a, b] = pos(u, d)
    const floor = ground(u, d) + 0.08
    add('box', u, 1.83, d - 0.14, wide + 0.25, 4.25, 0.25, metal)
    batch.shape('display3', a, y + (3.43 + floor) / 2, b, wide, 3.43 - floor, 1, '#fff', yaw)
    add('box', u, 3.85, d, wide + 0.16, 0.87, 0.21, metal)
    panel(u, 3.85, d + 0.13, wide - 0.04, 0.78, title)
    add('box', u, 3.4, d + 0.07, wide, 0.06, 0.27, lit, 0, true)
    light(u, d + 1.5, 5.5)
  }
  function bollard(u: number, d: number) {
    const base = ground(u, d)
    add('cylinder', u, base + 0.43, d, 0.19, 1.05, 0.19, yellow)
    add('cylinder', u, base + 0.77, d, 0.2, 0.085, 0.2, lit)
    solid(u, d, 0.2, 0.2)
  }

  // Warehouse walls follow OSM 157809680. Corners 7 and 8 describe the
  // projecting roof over the Pro loading area, with no wall underneath.
  // Select by local depth so a change in the ring's winding is harmless.
  const shell = lot.ring.filter(([a, b]) => (a - x) * s + (b - z) * c < 4)
  const shape = new T.Shape(shell.map(([a, b]) => new T.Vector2(a - x, z - b)))
  const roof = new T.Mesh(new T.ShapeGeometry(shape), new T.MeshLambertMaterial({ color: lot.rgb ?? 0xceced6 }))
  roof.rotation.x = -Math.PI / 2
  roof.position.set(x, y + height, z)
  batch.attach(roof)
  for (let i = 0; i < shell.length; i++) {
    const [a, b] = shell[i],
      [p, q] = shell[(i + 1) % shell.length]
    const w = Math.hypot(p - a, q - b),
      rot = Math.atan2(b - q, p - a)
    const wall = batch.frame((a + p) / 2, y, (b + q) / 2, rot)
    block((a + p) / 2, (b + q) / 2, w, 0.2, rot)
    wall('box', 0, (height - 1.1) / 2, 0, w + 0.07, height + 1.1, 0.16, tan)
    wall('box', 0, 0.46, 0, w + 0.12, 2.38, 0.24, brick)
    wall('box', 0, height - 0.61, 0, w + 0.14, 0.38, 0.29, cream)
    wall('box', 0, height + 0.05, 0, w + 0.2, 0.16, 0.34, metal)
    if (w < 19) continue
    const n = Math.round(w / 7.5)
    for (let j = 0; j <= n; j++) {
      const t = w * (j / n - 0.5)
      wall('box', t, height / 2, 0, 0.18, height, 0.21, '#ac856e')
      wall('box', t + 0.17, height / 2, 0, 0.15, height, 0.21, '#e0be97')
    }
  }
  // Roof vents, skylights and service screens, visible on the approach
  // from the elevated roadway. Keep the rear fire lane clear.
  for (let i = 0; i < 12; i++)
    for (let k = 0; k < 6; k++) {
      const u = -12 + 10 * i,
        d = -16 - 11 * k
      if (i % 4 === 0 && k % 2 === 0) {
        add('box', u, height + 0.55, d, 3.8, 1.15, 2.45, '#88838c')
        add('box', u, height + 1.16, d, 3.92, 0.12, 2.51, '#bdb9b4')
        for (const j of [-1, 1]) add('cylinder', u + j * 0.88, height + 1.24, d, 1.4, 0.09, 1.4, metal)
      } else add('box', u, height + 0.13, d, 1.94, 0.27, 1.39, '#a1a9bf')
    }
  name(44, 6.75, -81.5, 26, Math.PI)
  name(111.1, 6.75, -36, 25, Math.PI / 2)
  for (const u of [12, 19, 26, 80, 87]) {
    add('box', u, 2.18, -81.3, 4.6, 4.98, 0.36, metal)
    for (let j = 0; j < 11; j++) add('box', u, 0.21 + j * 0.39, -81.5, 4.07, 0.37, 0.11, '#958c8f')
    add('box', u, 4.87, -81.4, 1.7, 0.16, 0.4, lit, 0, true)
  }

  // Main portal, with raised parapet, stone piers and two sliding entries.
  add('box', 0, 7.83, -1.08, 27.66, 6.73, 3.01, cream)
  add('box', 0, 11.26, -1, 28.12, 0.34, 3.32, '#a76b4d')
  add('box', 0, 11.51, -1, 28.42, 0.18, 3.62, cream)
  add('box', 0, 5.6, 0.47, 27.61, 0.21, 0.28, '#916849')
  add('box', 0, 5.37, 0.43, 27.61, 0.15, 0.34, orange)
  name(0, 8.34, 0.5, 25.33)
  add('cylinder', -14.96, 5, 0.52, 0.13, 11.29, 0.13, '#a7a6a7')
  add('cylinder', -14.96, 10.66, 0.52, 0.21, 0.2, 0.21, yellow)
  solid(-14.96, 0.52, 0.16, 0.16)
  flag(batch, y)
  for (const u of [-13.3, -7.33, 7.33, 13.3]) {
    const h = Math.abs(u) > 12 ? 11.43 : 4.73
    add('box', u, (h - 1) / 2, 0.31, 1.09, h + 1, 1.08, '#e2bf97')
    add('box', u, 0.56, 0.33, 1.29, 2.22, 1.23, brick)
    add('box', u, 1.73, 0.33, 1.34, 0.18, 1.31, cream)
    add('box', u, h, 0.32, 1.4, 0.28, 1.29, '#c2936f')
  }
  add('box', 0, 4.71, 1.04, 26.2, 0.56, 2.58, metal)
  add('box', 0, 4.83, 2.36, 26.4, 0.32, 0.14, orange)
  add('box', 0, 4.54, 2.37, 26.11, 0.065, 0.09, lit, 0, true)
  for (let i = -6; i <= 6; i++) add('box', i * 2, 4.41, 1.25, 0.1, 0.2, 2.04, metal)
  add('box', 0, 0.01, 0.69, 28, 0.31, 2.35, '#c0aca0')
  add('box', 0, 0.015, 1.86, 28, 0.2, 0.11, '#b64031')
  solid(0, 0.93, 28, 1.86)
  door(-3.42, 0.32, 6.32, 'ENTER')
  door(3.42, 0.32, 6.32, 'RETURNS')
  for (const u of [-6.4, -0.09, 6.4]) bollard(u, 1.48)
  for (const side of [-1, 1]) {
    const u = side * 10.3
    add('box', u, 2.11, 0.21, 4.96, 4.65, 0.19, '#a67b67')
    add('box', u, 2.11, 0.35, 4.44, 4.47, 0.12, '#d5b089')
    add('box', u, 3.74, 0.48, 1.33, 0.29, 0.64, metal)
    add('box', u, 3.61, 0.59, 1.26, 0.1, 0.47, lit, 0, true)
    const [a, b] = pos(u, 1.51)
    halo(batch, a, y + 3.58, b, 3.4, '#ffb461', 0.25)
  }

  // Nursery benches, garden pavers and seasonal stock. Use the same
  // instanced foliage as the street trees, scaled to individual pots.
  function nursery(u: number, d: number) {
    const base = ground(u, d) + 0.15
    for (const t of [-1.91, 1.91]) add('box', u + t, base + 0.8, d, 0.067, 1.82, 0.71, metal)
    for (let j = 0; j < 3; j++) {
      const h = base + 0.14 + j * 0.58
      add('box', u, h, d, 3.81, 0.078, 0.73, '#948b8b')
      for (let i = 0; i < 8; i++) {
        const k = u + i * 0.469 - 1.64
        const [a, b] = pos(k, d)
        add('cylinder', k, h + 0.146, d, 0.31, 0.23, 0.31, j % 2 ? '#944c3e' : '#4e494a')
        batch.shape('shrub' + (i % 2), a, y + h + 0.23, b, 0.51, 0.31, 0.46, '#b8dd95', i * 0.48)
        add(
          'cylinder',
          k,
          h + 0.535,
          d + 0.12,
          0.16,
          0.12,
          0.16,
          ['#df5046', '#ffd55c', '#ef9a93'][(i + j) % 3],
        )
      }
    }
  }
  nursery(-10.3, 1.14)
  nursery(10.3, 1.14)
  // Exit doors and tool rental face the setback between the two portals.
  add('box', 40.1, 2, -5.59, 52.4, 5.35, 1.45, tan)
  add('box', 40.1, 4.8, -3.84, 52.5, 0.37, 2.68, metal)
  add('box', 40.1, 4.92, -2.41, 52.52, 0.34, 0.21, orange)
  add('box', 40.1, -0.09, -1.94, 52.5, 0.45, 6.96, '#bfa69a')
  solid(40.1, -1.94, 52.5, 6.96)
  door(23.8, -4.69, 6.47, 'EXIT')
  door(54.7, -4.69, 6.45, 'TOOL RENTAL')
  for (const u of [23.8, 54.7]) add('box', u, 6.83, -5.53, 15.96, 2.63, 1.84, metal)
  panel(23.8, 6.83, -4.58, 15.7, 2.44, 'ORDER PICKUP', orange)
  panel(54.7, 6.83, -4.58, 15.7, 2.44, 'RENTAL CENTER', orange)
  for (let i = 0; i < 5; i++) {
    const u = 31.3 + i * 4.02
    add('box', u, 1.27, -1.67, 3.74, 2.38, 2.95, ['#adb1b5', '#ae5842', '#748096'][i % 3])
    add('gable', u, 2.45, -1.67, 3.36, 0.83, 4.02, metal, Math.PI / 2)
    for (const side of [-1, 1]) {
      add('box', u + side * 0.54, 1.16, -0.14, 1.02, 2.03, 0.09, cream)
      add('box', u + side * 0.54, 1.6, -0.08, 0.72, 0.59, 0.05, '#505367')
      add('box', u + side * 0.165, 1.02, -0.06, 0.07, 0.26, 0.07, metal)
    }
  }

  // Pro pickup portico. Tall beams leave the loading lane open between
  // the columns and the roll-up doors, including at the two short ends.
  add('box', 77.95, 7.01, 1.46, 23.35, 0.51, 15.3, '#aa998a')
  add('box', 77.95, 6.83, 8.93, 23.52, 1.47, 0.47, metal)
  panel(77.95, 6.84, 9.19, 22.85, 1.46, 'PRO   •   LUMBER PICKUP', orange)
  for (const u of [67.2, 77.95, 88.7]) {
    add('box', u, 2.9, 8, 0.49, 7.49, 0.49, metal)
    add('box', u, 0.32, 8, 0.79, 2.19, 0.79, yellow)
    add('box', u, 6.5, 1.46, 0.32, 0.52, 15.09, metal)
    solid(u, 8, 0.8, 0.8)
  }
  for (const u of [72.8, 83.13]) {
    add('box', u, 2.4, -5.03, 6.32, 5.27, 1.83, metal)
    for (let j = 0; j < 11; j++) add('box', u, 0.27 + j * 0.412, -4.09, 5.58, 0.38, 0.1, '#b6afb0')
    for (const k of [-1, 1]) bollard(u + 3.36 * k, -3.45)
    for (const d of [-0.2, 5.5]) {
      add('box', u, 6.62, d, 4.49, 0.28, 0.47, lit, 0, true)
      light(u, d, 8)
    }
  }
  const [px, pz] = pos(77.9, 3.9)
  decor.paving.push({ x: px, z: pz, yaw: -yaw, w: 27, d: 18, color: '#5a5661' })
  solid(77.9, -5, 22, 1.94)

  // OSM 1343750729 is the garden center. The two connected shade roofs
  // (1343750730/31) form an L around the open racks on the south end.
  const [gx, gz] = pos(-41.3, -30.8)
  decor.paving.push({ x: gx, z: gz, yaw: -yaw, w: 41.2, d: 61.8, color: '#8e827e' })
  for (let j = 0; j < 12; j++) {
    const u = -59.5 + j * 3.95
    add('box', u, ground(u, -3.5) - 0.15, -2.52, 3.93, 0.56, 5.47, '#bead9c')
  }
  add('box', -41.3, -0.42, -33.3, 40.4, 0.77, 56.2, '#9c9391')
  solid(-41.3, -33.3, 40.4, 56.2)
  add('box', -26.48, 6.14, -33.3, 10.18, 0.34, 56.38, '#c6bfa7')
  add('box', -40.4, 6.14, -9.34, 17.71, 0.34, 8.39, '#b1bac1')
  for (let i = 0; i <= 10; i++) {
    const u = -21.51 - i * 3.98
    add('box', u, 3, -5.12, 0.21, 6.39, 0.23, '#958d83')
    add('box', u, 3, -61.28, 0.21, 6.39, 0.23, '#958d83')
    if (i === 10) continue
    for (let k = 0; k < 11; k++) add('box', u - k * 0.362, 2.77, -5.27, 0.042, 5.67, 0.05, metal)
    if (i < 7) add('box', u, 6.03, -9.31, 0.18, 0.38, 8.38, metal)
  }
  for (const h of [1.36, 3.86, 5.52, 6.09]) {
    add('box', -41.43, h, -5.08, 40.2, 0.13, 0.16, metal)
    add('box', -41.43, h, -61.28, 40.2, 0.13, 0.16, metal)
    add('box', -61.3, h, -33.26, 0.16, 0.13, 56.34, metal)
  }
  for (let i = 0; i <= 12; i++) {
    const d = -5.1 - i * 4.68
    add('box', -61.3, 3, d, 0.17, 6.4, 0.17, metal)
    add('box', -31.45, 3, d, 0.17, 6.4, 0.17, metal)
    if (i < 12) for (let k = 0; k < 13; k++) add('box', -61.31, 2.75, d - k * 0.36, 0.05, 5.67, 0.04, metal)
  }
  for (const u of [-54.4, -46.2, -38.1]) {
    for (let i = 0; i < 8; i++) {
      const [a, b] = pos(u, -10 - i * 6.2)
      add('box', u, 0.36, -10 - i * 6.2, 4.44, 1.18, 4.25, '#715c4d')
      batch.shape('shrub' + (i % 2), a, y + 0.9, b, 4.2, 1.65 + (i % 3), 4.18, '#dbd096', i * 0.64)
    }
  }
  add('box', -35.45, 5.64, -4.94, 25.97, 1.83, 0.74, metal)
  panel(-35.45, 5.67, -4.53, 25.03, 1.74, 'GARDEN CENTER', orange)
  door(-35.45, -4.79, 6.49, 'ENTER')
  for (const u of [-25.1, -29.3, -41.6, -45.8, -50, -54.2]) {
    nursery(u, -3.48)
    solid(u, -3.48, 4, 0.85)
  }
  // Two-sided roadside blades sit on the store side of Great Mall Drive.
  // One faces each direction of travel, clear of the opposite parking rows.
  for (const [u, d] of [
    [48.65, 0.58],
    [-64.7, -3.32],
  ]) {
    const base = ground(u, d)
    add('box', u, base + 3.5, d, 0.69, 7.51, 0.69, metal)
    add('box', u, base + 0.3, d, 1.17, 1.41, 1.17, brick)
    add('box', u, base + 7.69, d, 0.66, 5.81, 5.42, metal)
    for (const side of [-1, 1]) {
      panel(u + side * 0.35, base + 7.84, d, 5.09, 5.08, 'THE|HOME|DEPOT', orange, (side * Math.PI) / 2)
    }
    solid(u, d, 1.17, 1.17)
    light(u, d, 5)
  }
}
