import * as T from 'three'
import type { Batches } from './batch'
import type { Flat } from './ground'
import type { Terrain } from './map'
import type { Block } from './storefronts'
import { bearing, point, parkLights as lit } from './cardozaSite'
import { treePart } from './streetscape/crowns'
import { halo } from './signs'

const pi = Math.PI
const steel = '#898d91',
  silver = '#c1c4bb',
  pine = '#235343',
  umber = '#634537'

// Peak candidates within the void left by the building-based canopy survey.
// April 2020 3DEP, normalized locally to the lowest ground returns per 4 m.
// Trunks are estimates. Thin overlapping crowns and keep the walks open.
// prettier-ignore
const grove = [
  [34,32.8,8.4],[50.5,32.8,9.5],[60.9,19.6,10.1],[62.8,27.2,13.3],
  [30.1,43.9,12.4],[32.9,53.7,10.9],[42.2,59.2,12.2],[53.5,43.7,16],
  [60.5,46.6,19.6],[69.7,49.9,18.1],[55.2,52,15.8],[66,57.8,16.7],
  [50.1,63.9,13.4],[57.9,61,12.6],[24.2,73.6,11.5],[36.3,116.7,11],
  [57.3,95.9,15.1],[45.2,115.9,13.6],[39.1,109.6,13.6],[27.9,98.2,7.2],
  [60.1,110.8,8],[44,145,8.4],[64.5,145,7.9],[22.2,145,7.2],
  [30,145,6],[55,145,6.6],[112,19.7,22.5],[114.6,28.3,16.2],
  [128.5,12,4],[133.1,19.1,5.9],[139.3,14.3,14.2],[146.7,21.1,15.1],
  [156.2,21.3,14.7],[173.1,20.7,10.7],[161.5,36.8,10.3],[178.5,38,10.7],
  [191.9,33.6,11.4],[190.5,45.1,11.1],[163.6,54,12.1],[177.6,68.9,15.6],
  [170.9,82.4,14],[172,99.6,14.6],[171.8,119,14.4],[192,65.1,11],
  [193,95.1,9.1],[198.3,113.6,12.6],[199.4,134.7,16.4],[191.6,130.6,13.6],
  [204.8,129.5,20],[193.9,119.9,10.3],[185.4,134.8,11],
]

// Plain original artwork. The lower plate and round boss deliberately omit
// the hours, city seal and any small print. No photograph is loaded.
function entry(batch: Batches, map: Terrain, block: Block, decor: Flat) {
  const [x, z] = point(43.07, 21.08),
    y = map.height(x, z)
  const yaw = bearing + 0.765 + pi
  const add = batch.frame(x, y, z, yaw)
  for (const side of [-1, 1]) {
    add('box', side * 1.04, 0.92, 0, 0.17, 2.18, 0.23, umber)
    add('box', side * 1.04, 2.02, 0, 0.18, 0.045, 0.24, '#a38863')
  }
  add('box', 0, 0.65, 0, 1.96, 0.21, 0.12, '#ded19e')
  add('box', 0, 1.37, 0, 1.96, 1.12, 0.15, '#ede3b9')
  for (const side of [-1, 1]) {
    add('box', side * 1.04, 1.28, 0.118, 0.032, 1.41, 0.012, '#866342')
    for (const h of [0.97, 1.8]) add('box', side * 1.04, h, 0.133, 0.055, 0.055, 0.017, steel)
  }
  block(x, z, 2.27, 0.24, yaw)
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 384
  const g = canvas.getContext('2d')!
  g.beginPath()
  g.moveTo(0, 384)
  g.lineTo(0, 89)
  g.lineTo(99, 89)
  g.bezierCurveTo(160, -29, 352, -29, 413, 89)
  g.lineTo(512, 89)
  g.lineTo(512, 384)
  g.closePath()
  g.fillStyle = '#ffefbb'
  g.fill()
  g.clip()
  g.lineWidth = 16
  g.strokeStyle = '#4b6746'
  g.stroke()
  g.fillStyle = '#14452f'
  for (const left of [53, 319]) {
    g.fillRect(left, 114, 140, 5)
    g.fillRect(left, 124, 140, 3)
  }
  g.beginPath()
  g.arc(256, 98, 51, 0, 2 * pi)
  g.lineWidth = 6
  g.stroke()
  g.fillStyle = '#cdaa5c'
  g.fill()
  g.fillStyle = '#113b2b'
  g.font = 'bold 122px Georgia, serif'
  g.textAlign = 'center'
  g.fillText('Cardoza', 256, 249, 460)
  g.fillText('Park', 256, 357)
  const texture = new T.CanvasTexture(canvas)
  texture.colorSpace = T.SRGBColorSpace
  texture.anisotropy = 4
  const plaque = new T.Mesh(
    new T.PlaneGeometry(1.98, 1.485),
    new T.MeshLambertMaterial({ map: texture, alphaTest: 0.4, emissive: 0x514731, emissiveMap: texture }),
  )
  plaque.position.set(x + 0.083 * Math.sin(yaw), y + 1.55, z + 0.083 * Math.cos(yaw))
  plaque.rotation.y = yaw
  batch.attach(plaque)
  // Blank curved backing behind the arch, so the legend never reverses
  // for a driver looking back across the outfield.
  const arch = new T.Shape()
  arch.moveTo(-0.6, 0)
  arch.bezierCurveTo(-0.37, 0.46, 0.37, 0.46, 0.6, 0)
  arch.closePath()
  const cap = new T.Mesh(
    new T.ExtrudeGeometry(arch, { depth: 0.14, bevelEnabled: false, curveSegments: 12 }),
    new T.MeshLambertMaterial({ color: '#d9c799' }),
  )
  cap.rotation.y = yaw
  cap.position.set(x - 0.07 * Math.sin(yaw), y + 1.93, z - 0.07 * Math.cos(yaw))
  batch.attach(cap)
  const stone = new T.Mesh(
    new T.DodecahedronGeometry(0.64),
    new T.MeshLambertMaterial({ color: '#71665a', flatShading: true }),
  )
  stone.position.set(
    x + 1.05 * Math.sin(yaw) - 0.54 * Math.cos(yaw),
    y + 0.22,
    z + 1.05 * Math.cos(yaw) + 0.54 * Math.sin(yaw),
  )
  stone.scale.set(1, 0.73, 0.76)
  stone.rotation.set(0.2, yaw, 0.12)
  batch.attach(stone)
  for (const side of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      const offset = side * (1.38 + i * 0.46)
      const px = x + Math.cos(yaw) * offset + 0.48 * Math.sin(i),
        pz = z - Math.sin(yaw) * offset
      const h = 0.95 + 0.32 * Math.sin(i * 1.41 + side)
      batch.shape('shrub0', px, map.height(px, pz) - 0.07, pz, 1.05, h, 1.36, '#f5ed94', yaw + i)
      decor.shadows.push([px, pz, 1.18])
    }
  }
}

// Mesh infill is a single double-sided skin. Mipmapped wire coverage avoids
// a screenful of subpixel diagonals when looking through several fences.
function netting(batch: Batches, map: Terrain, block: Block) {
  const verts: number[] = [],
    uvs: number[] = []
  const [ox, oz] = point(120, 86)
  const oy = map.height(ox, oz)
  function span(
    u: number,
    v: number,
    endU: number,
    endV: number,
    height: number,
    overhang = false,
    last = false,
  ) {
    const length = Math.hypot(endU - u, endV - v)
    const count = Math.ceil(length / (overhang ? 3.1 : 4.2))
    const yaw = bearing + Math.atan2(v - endV, endU - u)
    block(...point((u + endU) / 2, (v + endV) / 2), length, 0.11, yaw)
    function post(i: number) {
      const [x, z] = point(u + ((endU - u) * i) / count, v + ((endV - v) * i) / count)
      const y = map.height(x, z)
      if (i < count || last)
        batch.shape('cylinder', x, y + height / 2 - 0.1, z, 0.094, height + 0.26, 0.094, steel)
      return [x, y, z]
    }
    let a = post(0)
    for (let i = 1; i <= count; i++) {
      const b = post(i)
      const top = ([x, y, z]: number[], e: number) => [
        x + e * Math.sin(yaw),
        y + height - e * 0.66,
        z + e * Math.cos(yaw),
      ]
      const p = top(a, 0),
        q = top(b, 0)
      batch.beam(p, q, overhang ? 0.12 : 0.096, overhang ? steel : '#d5b15c', 'box')
      function quad(l: number[], r: number[], tl: number[], tr: number[], h: number) {
        for (const k of [0, 1, 2, 2, 1, 3]) {
          const [x, y, z] = [l, r, tl, tr][k]
          verts.push(x - ox, y - oy, z - oz)
          uvs.push(((k % 2) * length) / count, k < 2 ? 0 : h)
        }
      }
      quad(a, b, p, q, height)
      if (overhang) {
        const s = top(a, -1.43),
          t = top(b, -1.43)
        batch.beam(p, s, 0.08, steel)
        batch.beam(s, t, 0.09, steel)
        quad(p, q, s, t, 1.74)
      }
      a = b
    }
  }
  // Hinged wings and a high clipped corner behind home plate.
  span(74.6, 39, 74.6, 113, 1.78)
  span(74.6, 113, 74.6, 126, 5.2, true)
  span(74.6, 126, 81, 132.6, 5.2, true)
  span(81, 132.6, 95, 132.6, 5.2, true, true)
  span(95.15, 132.6, 168, 132.6, 1.78, false, true)
  for (let i = 0; i < 28; i++) {
    const edge = (k: number): [number, number] => [
      79 + 89 * Math.sin((k * pi) / 56),
      126 - 89 * Math.cos((k * pi) / 56),
    ]
    span(...edge(i), ...edge(i + 1), 1.6, false, i === 27)
  }
  const mesh = new T.BufferGeometry()
  mesh.setAttribute('position', new T.Float32BufferAttribute(verts, 3))
  mesh.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2))
  const wire = document.createElement('canvas')
  wire.width = wire.height = 128
  const g = wire.getContext('2d')!
  g.strokeStyle = '#50646a'
  g.lineWidth = 1.18
  for (let i = -128; i <= 128; i += 16) {
    g.beginPath()
    g.moveTo(i, 0)
    g.lineTo(i + 128, 128)
    g.moveTo(i, 128)
    g.lineTo(i + 128, 0)
    g.stroke()
  }
  const mapWire = new T.CanvasTexture(wire)
  mapWire.colorSpace = T.SRGBColorSpace
  mapWire.wrapS = mapWire.wrapT = T.RepeatWrapping
  const screen = new T.Mesh(
    mesh,
    new T.MeshBasicMaterial({
      map: mapWire,
      side: T.DoubleSide,
      transparent: true,
      depthWrite: false,
      forceSinglePass: true,
    }),
  )
  screen.position.set(ox, oy, oz)
  batch.attach(screen)
}

export function cardoza(batch: Batches, map: Terrain, decor: Flat, block: Block) {
  const frame = (u: number, v: number, w: number, d: number, rotation = 0) => {
    const [x, z] = point(u, v),
      yaw = bearing + rotation
    block(x, z, w, d, yaw)
    decor.shadows.push([x - 0.2, z, d / 2 + 0.23, -yaw, w / 2])
    return batch.frame(x, map.height(x, z), z, yaw)
  }
  entry(batch, map, block, decor)
  for (let i = 0; i < grove.length; i++) {
    const [u, v, h] = grove[i],
      [x, z] = point(u, v)
    const w = Math.min(14, h * (0.75 + 0.15 * Math.sin(i * 1.79)))
    const part = u === 112 ? 'cypress0' : i < 3 ? treePart(batch, 'round', 0) : 'oak0'
    batch.shape(
      part,
      x,
      map.height(x, z) - 0.14,
      z,
      w,
      h,
      w,
      ['#ebefa5', '#d3e4ca', '#eae7b7'][i % 3],
      2.4 * i,
    )
    block(x, z, 0.38, 0.38)
    decor.shadows.push([x - w * 0.24, z + 0.5, w * 0.58])
  }
  netting(batch, map, block)

  // City project 3487. Six racks, 32 sports lamps. Approximate the new
  // aiming layout instead of retaining a tower in the middle of fair turf.
  for (const [u, v, h, n] of [
    [70, 118, 18.29, 6],
    [85, 142.4, 18.29, 6],
    [70, 81, 18.29, 5],
    [127, 139, 18.29, 5],
    [111, 38, 21.34, 5],
    [166, 97, 21.34, 5],
  ]) {
    const [x, z] = point(u, v),
      y = map.height(x, z)
    const add = frame(u, v, 0.55, 0.55, Math.atan2(109 - u, 95 - v))
    add('cylinder', 0, h / 2, 0, 0.27, h, 0.27, silver)
    add('cylinder', 0, 1.1, 0, 0.42, 2.4, 0.42, steel)
    add('box', 0, 1.5, -0.29, 0.48, 0.93, 0.24, '#a8a390')
    for (const row of [0, 1]) {
      const count = row === 0 ? 3 : n - 3
      const level = h - 0.27 - row * 0.79
      add('box', 0, level, 0, count * 0.94, 0.145, 0.2, steel)
      for (let k = 0; k < count; k++) {
        const dx = (k - (count - 1) / 2) * 0.94
        add('box', dx, level, 0.1, 0.75, 0.56, 0.48, '#4e5562')
        add('box', dx, level - 0.08, 0.35, 0.65, 0.43, 0.05, '#fff5d9', 0, lit)
        add('box', dx, level + 0.23, 0.41, 0.78, 0.05, 0.24, silver)
      }
    }
    if (lit) halo(batch, x, y + h - 0.64, z, 6.2, '#fff6da', 0.57)
  }
  // Two seating banks and the low fenced team benches along the baselines.
  for (const [u, v, a] of [
    [68, 114, pi / 2],
    [90, 139.6, pi],
  ]) {
    const add = frame(u, v, 8.6, 2.4, a)
    for (let i = 0; i < 5; i++) {
      add('box', 0, 0.41 + i * 0.29, 1.07 - i * 0.53, 8.6, 0.1, 0.34, silver)
      add('box', 0, 0.12 + i * 0.29, 0.85 - i * 0.53, 8.6, 0.07, 0.25, steel)
      for (const p of [-3.5, 0, 3.5])
        add('box', p, 0.19 + i * 0.145, 1.07 - i * 0.53, 0.1, 0.47 + i * 0.29, 0.14, steel)
    }
    add('box', 0, 2.3, -1.32, 8.6, 0.07, 0.07, silver)
    for (const p of [-4.25, 0, 4.25]) add('box', p, 1.1, -1.32, 0.07, 2.4, 0.07, steel)
  }
  for (const [u, v, a] of [
    [73.35, 107.7, pi / 2],
    [100, 134, pi],
  ]) {
    const add = frame(u, v, 9.4, 2.1, a)
    add('box', 0, 2.36, 0, 9.5, 0.16, 2.26, pine)
    add('box', 0, 0.49, -0.36, 8.5, 0.13, 0.5, umber)
    for (const dx of [-4.4, 0, 4.4]) add('box', dx, 1, -0.72, 0.12, 2.8, 0.13, steel)
  }

  // Flat-roofed amenities block behind the small lot. The roof and blue
  // four-sided shelter are visible in both the lidar and the aerial.
  const wall = frame(17.1, 76.6, 5.85, 8.25)
  wall('box', 0, 1.17, 0, 5.85, 3.18, 8.25, '#b99a76')
  wall('box', 0, 2.54, 0, 5.94, 0.26, 8.32, '#534538')
  wall('box', 0, 2.84, 0, 6.32, 0.32, 8.83, '#6c736c')
  wall('box', 0, 3.02, 0, 6.4, 0.1, 8.9, '#c5c2a3')
  wall('box', 0, 0.17, 0, 5.97, 0.68, 8.32, '#876753')
  for (const dx of [-2.53, -1.75, -1, 1, 1.75, 2.53]) {
    wall('box', dx, 2.14, -4.14, 0.49, 0.33, 0.08, '#4d524c')
    wall('box', dx, 2.07, -4.2, 0.49, 0.03, 0.09, '#a09678')
  }
  wall('box', 0, 0.96, -4.2, 1.33, 2.73, 0.18, '#354f4a')
  wall('box', 0, 1, -4.29, 1.16, 2.35, 0.04, '#41615c')
  wall('box', -0.42, 1.1, -4.35, 0.08, 0.27, 0.07, silver)
  for (const side of [-1, 1]) wall('box', side * 2.7, 1.05, -4.25, 0.31, 3.24, 0.33, '#af885f')
  wall('box', 0, 2.43, -4.45, 2.33, 0.13, 0.85, steel)
  wall('box', 0, 2.35, -4.62, 0.53, 0.05, 0.09, '#ffdf95', 0, lit)
  const shade = frame(51, 76, 7.7, 7.7, 0.47)
  shade('box', 0, 3.2, 0, 8.24, 0.24, 8.24, '#54829a')
  shade('hip', 0, 3.3, 0, 8.33, 1.23, 8.33, '#85a5b4')
  for (const dx of [-3.55, 3.55])
    for (const dz of [-3.55, 3.55]) {
      shade('box', dx, 1.38, dz, 0.23, 3.63, 0.23, '#426469')
      shade('box', dx, 0.23, dz, 0.47, 0.72, 0.47, '#c2b49c')
    }
  // Picnic clusters on both sides of the outfield. Short slatted planks
  // share the box batches with the bleacher seats and playground decks.
  for (const [u, v, a] of [
    [32, 72, 0.2],
    [36, 74, 0.2],
    [34, 82, 0.2],
    [42, 79, 0.2],
    [51, 76, 0.47],
    [52, 81, 0.47],
    [30, 101, 0.3],
    [44, 105, 0.2],
    [166, 16, 0.25],
    [161, 22, 0.25],
    [169, 24, 0.25],
    [206, 119, -0.3],
    [209, 124, -0.3],
    [201, 125, -0.3],
    [229, 127, 0.4],
    [234, 135, 0.4],
  ]) {
    const add = frame(u, v, 2.35, 1.76, a)
    add('box', 0, 0.79, 0, 2.35, 0.105, 0.8, '#b27e56')
    for (const side of [-1, 1]) {
      add('box', 0, 0.48, 0.73 * side, 2.35, 0.1, 0.34, '#b8855c')
      add('box', 0.8 * side, 0.27, 0, 0.12, 0.98, 0.22, pine)
      add('box', 0.8 * side, 0.38, 0, 0.13, 0.13, 1.69, pine)
    }
  }
  for (const u of [10, 14, 18]) {
    const pit = frame(u, 99, 2.52, 14)
    for (const side of [-1, 1]) {
      pit('box', side * 1.24, 0.05, 0, 0.11, 0.29, 14, umber)
      pit('box', 0, 0.27, side * 7, 2.52, 0.73, 0.15, umber)
      pit('cylinder', 0, 0.13, side * 5.7, 0.07, 0.54, 0.07, steel)
    }
  }
  // Child-sized silhouettes on the blue and sand play pads.
  for (const [u, v, h] of [
    [13, 128, 1.45],
    [29, 131, 1.9],
    [34, 131, 1.25],
  ]) {
    const deck = frame(u, v, 2.3, 2.3)
    for (const a of [-1, 1])
      for (const b of [-1, 1]) deck('cylinder', a, h / 2 + 0.8, b, 0.14, h + 2.4, 0.14, '#267289')
    deck('box', 0, h, 0, 2.25, 0.18, 2.23, '#404e65')
    deck('hip', 0, h + 1.93, 0, 2.78, 0.83, 2.78, '#bf5c3c')
    for (let i = 0; i <= 8; i++) deck('box', -1 + i * 0.25, h + 0.46, 1, 0.075, 0.93, 0.08, '#dba449')
    deck('box', 0, h + 0.96, 1, 2.12, 0.11, 0.12, '#dba449')
    const [x, z] = point(u, v - 1),
      [tx, tz] = point(u, v - 4.7)
    for (const side of [-0.31, 0, 0.31])
      batch.beam(
        [x + side, map.height(x, z) + h, z],
        [tx + side, map.height(tx, tz) + 0.23, tz],
        0.33,
        '#dea937',
        'box',
      )
  }
  // Low curbs and pedestrian gaps on the park side of the mapped pavement.
  // None of the decorative paths register with driveways or parking.
  for (const [u, v, du, dv, n] of [
    [21, 3, -0.01, 1, 12],
    [198.6, 18, 0.014, 1, 19],
  ]) {
    for (let i = 0; i < n; i++) {
      if (i === 9 || (n === 19 && i === 10)) continue
      const end = (k: number) => {
        const [x, z] = point(u + du * k * 4, v + dv * k * 4)
        return [x, map.height(x, z) + 0.026, z]
      }
      batch.beam(end(i), end(i + 1), 0.23, '#c5b69c', 'box')
    }
  }
  for (const [u, v, a] of [
    [65, 3, 0],
    [185, 3, 0],
    [196, 3, 0],
    [22.6, 39, pi / 2],
    [198, 60, pi / 2],
    [10, 58, 0],
    [216, 115, 0],
  ]) {
    for (const dx of [-1.38, 0, 1.38]) {
      const add = frame(u + dx * Math.cos(a), v - dx * Math.sin(a), 0.15, 0.15)
      add('cylinder', 0, 0.37, 0, 0.15, 1.07, 0.15, pine)
      add('cylinder', 0, 0.78, 0, 0.158, 0.071, 0.158, '#ead9ab')
    }
  }
  for (const [u, v] of [
    [24, 11],
    [24, 31],
    [28, 80],
    [33, 111],
    [63, 54],
    [118, 34],
    [188, 58],
    [183, 91],
    [183, 112],
    [160, 141],
    [202, 139],
  ]) {
    const add = frame(u, v, 0.28, 0.28)
    add('cylinder', 0, 2.4, 0, 0.105, 5.25, 0.105, pine)
    add('cylinder', 0, 0.27, 0, 0.27, 0.74, 0.27, pine)
    add('cylinder', 0, 4.95, 0, 0.51, 0.18, 0.51, '#ffdf9c', 0, lit)
    add('cylinder', 0, 5.12, 0, 0.71, 0.16, 0.71, pine)
    if (lit) decor.lights.push([...point(u, v), 7])
  }
}
