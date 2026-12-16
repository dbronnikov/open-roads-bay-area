import * as T from 'three'
import type { Batches } from './batch'
import type { Flat } from './ground'
import type { Lot, Terrain } from './map'
import { sign } from './signs'
import { glazing, type Block } from './storefronts'
import { stations, fleetStations, fuelBuildings, type Canopy, type Station } from './stations.ts'

const pi = Math.PI
const colors: Record<Station['brand'], [string, string, string]> = {
  // Fascia, pinstripe, lettering.
  Marathon: ['#154f9b', '#e43440', '#fff8ea'],
  '76': ['#ee5121', '#1f3882', '#fff7e8'],
  Shell: ['#ffce30', '#dc2432', '#b91723'],
  Chevron: ['#125399', '#e13d40', '#ffffee'],
  ARCO: ['#133781', '#d82632', '#f7fbff'],
  Gulf: ['#f0702c', '#205696', '#182b69'],
  'Rotten Robbie': ['#bf2929', '#ffcb33', '#fff8bc'],
  'City Gas': ['#15725e', '#edab3d', '#fffddd'],
  Flyers: ['#1d3963', '#cc3940', '#fff6d3'],
}

type XY = [number, number]
function axes(x: number, z: number, a: number) {
  const c = Math.cos(a),
    s = Math.sin(a)
  return (u: number, v: number): XY => [x + c * u + s * v, z - s * u + c * v]
}

function texture(width: number, height: number, draw: (g: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  draw(canvas.getContext('2d')!)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  return map
}

// A single reusable detailed face per dispenser. The housings, hoses,
// protective rails and pay terminals all have separate relief.
function panels(batch: Batches) {
  if (batch.parts.has('fuelPanel')) return
  const geo = new T.PlaneGeometry()
  const add = (name: string, map: T.CanvasTexture) =>
    batch.parts.set(name, { geo, mat: new T.MeshBasicMaterial({ map }) })
  add(
    'fuelPanel',
    texture(192, 224, (g) => {
      g.fillStyle = '#20242f'
      g.fillRect(0, 0, 192, 224)
      g.fillStyle = '#595e64'
      g.fillRect(5, 4, 182, 40)
      g.fillStyle = '#babfb4'
      g.fillRect(85, 10, 97, 27)
      g.font = 'bold 12px Arial'
      g.fillStyle = '#edeee7'
      g.fillText('SALE  $', 20, 29)
      g.font = 'bold 20px monospace'
      g.fillStyle = '#242c2f'
      g.fillText('0.00', 128, 31)
      g.fillStyle = '#7ca8bf'
      g.fillRect(8, 55, 109, 78)
      g.fillStyle = '#314663'
      g.fillRect(8, 108, 109, 25)
      g.font = 'bold 11px Arial'
      g.fillStyle = '#fff4d6'
      g.fillText('PAY AT PUMP', 26, 123)
      g.fillStyle = '#979699'
      g.fillRect(128, 56, 54, 14)
      g.fillRect(128, 84, 54, 48)
      g.fillStyle = '#19191e'
      g.fillRect(132, 61, 46, 5)
      for (let k = 0; k < 12; k++) g.fillRect(133 + (k % 3) * 15, 88 + 11 * Math.floor(k / 3), 12, 8)
      for (let n = 0; n < 3; n++) {
        const x = 8 + n * 61
        g.fillStyle = ['#217596', '#ba462e', '#a02841'][n]
        g.fillRect(x, 148, 54, 69)
        g.fillStyle = '#ffd248'
        g.fillRect(x + 5, 165, 44, 44)
        g.fillStyle = '#251f24'
        g.font = 'bold 32px Arial'
        g.fillText(String(87 + 2 * n), x + 9, 200)
      }
    }),
  )
  // Restaurant windows show a warm dining room and pendant lights.
  for (let i = 0; i < 2; i++)
    add(
      'diner' + i,
      texture(256, 192, (g) => {
        const rect = (color: string, x: number, y: number, w: number, h: number) => {
          g.fillStyle = color
          g.fillRect(x, y, w, h)
        }
        const light = g.createLinearGradient(0, 0, 0, 192)
        light.addColorStop(0, '#4c3942')
        light.addColorStop(0.45, '#e3a568')
        light.addColorStop(1, '#5c3e47')
        g.fillStyle = light
        g.fillRect(0, 0, 256, 192)
        for (let n = 0; n < 3; n++) {
          const u = 17 + n * 84
          rect('#653827', u, 62, 61, 46)
          rect(i ? '#c8a589' : '#62434b', u + 4, 66, 53, 38)
          if (i) for (let k = 0; k < 3; k++) rect('#986557', u + 8, 72 + 9 * k, 34 + k * 4, 3)
          rect('#45383a', u + 22, 0, 2, 32)
          rect('#bd6941', u + 11, 30, 25, 12)
          rect('#fffbc9', u + 9, 42, 29, 4)
        }
        rect('#654544', 0, 110, 256, 69)
        for (let j = 0; j < 2; j++) {
          const u = 4 + j * 130 + i * 19
          rect('#af604c', u, 107, 99, 46)
          rect('#f3b474', u, 107, 99, 3)
          rect('#302e3a', u + 47, 135, 6, 57)
          rect('#e8ba8e', u + 3, 135, 92, 6)
          for (const x of [u - 4, u + 76]) {
            rect('#403340', x, 144, 27, 27)
            for (const a of [x + 2, x + 21]) rect('#403340', a, 165, 4, 27)
          }
        }
        rect('#342d512d', 0, 0, 256, 192)
        rect('#38303b', 125, 0, 6, 192)
        rect('#ffffff20', 130, 0, 10, 192)
      }),
    )
  add(
    'marketOpen',
    texture(160, 75, (g) => {
      g.fillStyle = '#1d2636'
      g.fillRect(0, 0, 160, 75)
      g.beginPath()
      g.ellipse(80, 37, 74, 33, 0, 0, 2 * pi)
      g.strokeStyle = '#98d6f6'
      g.lineWidth = 3
      g.stroke()
      g.fillStyle = '#ffa683'
      g.font = 'bold 39px Arial'
      g.textAlign = 'center'
      g.fillText('OPEN', 80, 51)
    }),
  )
  for (let i = 1; i <= 6; i++)
    add(
      'island' + i,
      texture(96, 96, (g) => {
        g.fillStyle = '#233246'
        g.fillRect(0, 0, 96, 96)
        g.fillStyle = '#fff5d9'
        g.textAlign = 'center'
        g.font = 'bold 76px Arial'
        g.fillText(String(i), 48, 75)
      }),
    )
}

// Poured concrete follows the local height field. Score lines and tire
// tracks are drawn on the apron itself, independently of distant LOD paint.
function concrete(batch: Batches, map: Terrain, c: Canopy) {
  const at = axes(c.x, c.z, c.angle),
    w = c.width,
    d = c.depth,
    y = map.height(c.x, c.z)
  const geo = new T.PlaneGeometry(w, d, Math.ceil(w / 1.8), Math.ceil(d / 1.8)).rotateX(-pi / 2)
  const p = geo.getAttribute('position')
  for (let i = 0; i < p.count; i++) p.setY(i, map.height(...at(p.getX(i), p.getZ(i))) - y + 0.025)
  const tile = texture(Math.ceil(w * 18), Math.ceil(d * 18), (g) => {
    g.scale(18, 18)
    g.translate(w / 2, d / 2)
    const light = g.createLinearGradient(0, -d / 2, 0, d / 2)
    light.addColorStop(0, '#797782')
    light.addColorStop(0.5, '#aea39a')
    light.addColorStop(1, '#777681')
    g.fillStyle = light
    g.fillRect(-w / 2, -d / 2, w, d)
    g.fillStyle = '#50485485'
    for (let i = Math.ceil(-w / 10); i < w / 10; i++) g.fillRect(i * 5, -d / 2, 0.05, d)
    for (let i = Math.ceil(-d / 10); i < d / 10; i++) g.fillRect(-w / 2, i * 5, w, 0.05)
    for (const offset of c.rows) {
      const z = Math.sign(offset) * (c.stagger ?? 0),
        half = d > 13 ? 4.8 : 2.3
      const stain = g.createRadialGradient(offset, z, 0.4, offset, z, 3.95)
      stain.addColorStop(0, '#252631b8')
      stain.addColorStop(1, '#2d2b3300')
      g.fillStyle = stain
      g.fillRect(offset - 4, z - 4, 8, 8)
      g.lineWidth = 0.105
      g.strokeStyle = '#f4c465'
      g.strokeRect(offset - 0.8, z - half, 1.6, 2 * half)
      for (let v = -half + 0.1; v < half - 0.5; v += 0.64) {
        g.beginPath()
        g.moveTo(offset - 0.8, z + v)
        g.lineTo(offset + 0.8, z + v + 0.44)
        g.stroke()
      }
      g.fillStyle = '#39314022'
      for (const side of [-1, 1])
        for (const delta of [2, 3.6]) g.fillRect(offset + side * delta - 0.1, -d / 2, 0.23, d)
    }
  })
  const mesh = new T.Mesh(
    geo,
    new T.MeshLambertMaterial({
      map: tile,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  )
  mesh.position.set(c.x, y, c.z)
  mesh.rotation.y = c.angle
  batch.attach(mesh)
}

// Use the whole shop footprint, including the offsets for wash bays and
// shared tenants. No generic residential upper storeys on these buildings.
function marketShell(batch: Batches, map: Terrain, lot: Lot, block: Block, paint: string) {
  const { ring } = lot,
    [x, z] = ring[0],
    y = map.height(x, z)
  const shape = new T.Shape(ring.map(([u, v]) => new T.Vector2(u - x, z - v)))
  const shell = new T.Mesh(new T.ExtrudeGeometry(shape, { depth: 5.6, bevelEnabled: false }), [
    new T.MeshLambertMaterial({ color: lot.rgb ?? 0x968985 }),
    new T.MeshLambertMaterial({ color: lot.osmId % 2 ? '#c79877' : '#baa992' }),
  ])
  shell.rotation.x = -pi / 2
  shell.position.set(x, y - 1.18, z)
  batch.attach(shell)
  const cx = ring.reduce((a, b) => a + b[0] / ring.length, 0)
  const cz = ring.reduce((a, b) => a + b[1] / ring.length, 0)
  const vent = batch.frame(cx, y, cz, Math.atan2(z - ring[1][1], ring[1][0] - x))
  vent('box', 0, 4.72, 0, 2.15, 0.66, 1.48, '#959196')
  for (const u of [-0.5, 0.5]) vent('cylinder', u, 5.07, 0, 0.71, 0.09, 0.71, '#514f5a')
  ring.forEach(([u, v], i) => {
    const [r, t] = ring[(i + 1) % ring.length],
      w = Math.hypot(r - u, t - v)
    if (w < 0.01) return
    const mx = (u + r) / 2,
      mz = (v + t) / 2,
      a = Math.atan2(v - t, r - u)
    block(mx, mz, w, 0.14, a)
    const add = batch.frame(mx, y, mz, a)
    add('box', 0, 4.48, 0, w + 0.09, 0.29, 0.19, '#5c5460')
    add('box', 0, 4.67, 0, w + 0.17, 0.095, 0.25, '#edd9bf')
    add('box', 0, 0.21, 0, w, 0.63, 0.13, '#795b55')
    if (w < 6) return
    add('box', 0, 4.09, 0, w, 0.39, 0.135, paint)
    if (lot.osmId !== 158256868 || w < 24) return
    // Both long sides of the Great Mall Drive building serve the restaurant.
    const facing = a + ((mx - cx) * Math.sin(a) + (mz - cz) * Math.cos(a) < 0 ? pi : 0)
    const at = axes(mx, mz, facing)
    const front = batch.frame(mx, y, mz, facing)
    front('box', 0, 3.75, 0.27, w - 0.2, 1.55, 0.84, '#5e332d')
    front('box', 0, 2.92, 0.55, w, 0.16, 1.2, '#f0b141')
    const [sx, sz] = at(0, 0.71)
    sign(batch, sx, y + 3.75, sz, facing, 9.1, 1.26, "McDonald's", '#a22423', '#fff6dd', 'bold', false)
    // A small service window and framed piers interrupt the long glass wall.
    for (const side of [-1, 1]) {
      front('box', side * 10.87, 2, 0.08, 0.68, 5, 0.32, '#814731')
      front('box', side * 10.87, 4.52, 0.08, 0.88, 0.08, 0.42, '#edcc96')
    }
    for (let n = -3; n <= 3; n++) {
      const [x, z] = at(n * 3, 0.13),
        door = n === 1
      batch.shape(
        door ? 'display3' : 'diner' + Math.abs(n % 2),
        x,
        y + (door ? 1.41 : 1.7),
        z,
        2.84,
        door ? 2.81 : 2.18,
        1,
        '#ffeedd',
        facing,
      )
    }
  })
}

// The westbound straight of drive-through 929859301 is the wash tunnel.
// Keep both sets of rollers behind the lane edges. No overhead collision.
function carWash(batch: Batches, map: Terrain, block: Block) {
  const x = -576,
    z = 187.04,
    a = pi / 2 + 0.0361
  const at = axes(x, z, a),
    y = map.height(x, z),
    add = batch.frame(x, y, z, a)
  add('box', 0, 6.32, 0, 9.36, 0.74, 19.5, '#dfd4bc')
  add('box', 0, 6.74, 0, 9.55, 0.18, 19.7, '#bf4c36')
  for (const side of [-1, 1]) {
    block(...at(4.26 * side, 0), 1.27, 19.4, a)
    add('box', 4.56 * side, 2.52, 0, 0.29, 6.98, 19.4, '#b58e6f')
    add('box', 4.32 * side, 1.2, 0, 0.22, 3.3, 19.4, '#597a87')
    add('box', 4.09 * side, -0.21, 0, 1.03, 0.65, 19.4, '#9599a1')
    add('box', 4.32 * side, 4.74, 0, 0.19, 0.11, 19.4, '#a2ecff', 0, true)
    for (const v of [-9.37, 9.37, -3.1, 3.1]) {
      add('box', side * 4.15, 2.78, v, 0.7, 6.6, 0.62, '#f3dabc')
      add('box', side * 3.76, 2.48, v, 0.08, 4.9, 0.14, '#9cecff', 0, true)
    }
    for (const v of [-6.4, 0, 6.4])
      for (let j = 0; j < 8; j++) {
        add('cylinder', 4 * side, 0.48 * j + 0.3, v, 0.81, 0.47, 0.81, j % 2 ? '#346cb2' : '#86d9e8')
      }
    const [sx, sz] = at(0, 9.99 * side)
    add('box', 0, 6.42, side * 9.73, 8.91, 1.43, 0.4, '#216486')
    sign(
      batch,
      sx,
      y + 6.42,
      sz,
      a + (side < 0 ? pi : 0),
      8.72,
      1.3,
      'EXPRESS CAR WASH',
      '#216486',
      '#eafff9',
      'bold',
      false,
    )
    add('box', 0, 5.85, side * 9.68, 7.51, 0.18, 0.27, '#ade9ff', 0, true)
  }
}

export function fuel(batch: Batches, map: Terrain, buildings: Lot[], decor: Flat, block: Block) {
  glazing(batch)
  panels(batch)
  carWash(batch, map, block)
  const shops = new Map(buildings.filter((b) => fuelBuildings.has(b.osmId)).map((b) => [b.osmId, b]))
  for (const s of [...stations, ...fleetStations]) {
    const [paint, stripe, ink] = colors[s.brand]
    const fleet = s.brand === 'Flyers'
    const mark = s.brand === 'ARCO' ? 'ARCO ◆' : s.brand
    const badge = (x: number, y: number, z: number, a: number, w: number, h: number) =>
      sign(batch, x, y, z, a, w, h, mark, paint, ink, 'bold', false)
    const [px, pz, angle] = s.pylon
    const y = map.height(px, pz),
      pylon = batch.frame(px, y, pz, angle)
    block(px, pz, 2.28, 0.78, angle)
    pylon('box', 0, 0.23, 0, 2.28, 0.81, 0.78, '#837573')
    for (const k of [-1, 1]) pylon('box', k * 0.92, 2.36, 0, 0.25, 4.4, 0.3, '#686472')
    pylon('box', 0, 4.06, 0, 3.3, 3.03, 0.44, '#252232')
    pylon('box', 0, 6.4, 0, 3.62, 1.7, 0.57, paint)
    pylon('box', 0, 5.59, 0, 3.65, 0.1, 0.6, stripe, 0, true)
    pylon('box', 0, 7.26, 0, 3.5, 0.09, 0.53, '#d2c3b4')
    for (const a of [angle, angle + pi]) {
      const [u, v] = axes(px, pz, a)(0, 0.3)
      badge(u, y + 6.45, v, a, 3.58, 1.49)
      if (fleet) sign(batch, u, y + 4, v, a, 3.12, 2.6, 'CARDLOCK|FLEET|DIESEL', '#252232', '#ffe1a6')
      else {
        const cents = 489 + (s.address.charCodeAt(0) % 5) * 10
        for (let i = 0; i < 3; i++) {
          const price = ((cents + i * 20) / 100).toFixed(2)
          sign(
            batch,
            u,
            y + 4.98 - i * 0.94,
            v,
            a,
            3.12,
            0.81,
            ['REG   ', 'PLUS  ', 'PREM  '][i] + price + '⁹',
            '#211c29',
            i === 2 ? '#baffae' : '#ff876e',
            'bold',
            false,
          )
        }
      }
    }
    decor.lights.push([px, pz, 4])
    if (s.shop) {
      const lot = shops.get(s.shop.id)
      if (lot) marketShell(batch, map, lot, block, paint)
      const [x1, z1, x2, z2] = s.shop.front
      const x = (x1 + x2) / 2,
        z = (z1 + z2) / 2,
        w = Math.hypot(x2 - x1, z2 - z1) - 0.5
      let a = Math.atan2(z1 - z2, x2 - x1)
      if ((s.x - x) * Math.sin(a) + (s.z - z) * Math.cos(a) < 0) a += pi
      const at = axes(x, z, a),
        h = map.height(x, z),
        shop = batch.frame(x, h, z, a)
      // Three drive-through aisles are tight against the wall. Recess the
      // storefront trim here and keep protective posts off the driving line.
      const snug = [878822402, 345175232, 426526484].includes(s.shop.id)
      const walk = snug ? 0.09 : 0.75
      block(...at(0, walk / 2), w, walk, a)
      shop('box', 0, 1.54, snug ? -0.12 : 0.055, w, 4.15, 0.36, '#4e3b3f')
      shop('box', 0, 3.78, 0.23, w + 0.26, 1.2, 0.76, paint)
      shop('box', 0, 3.15, 0.5, w + 0.4, 0.19, 1.61, stripe)
      shop('box', 0, 3.045, 1.21, w, 0.057, 0.12, '#ffdb94', 0, true)
      shop('box', 0, 4.46, 0.3, w + 0.32, 0.18, 0.95, '#edddc1')
      const cafe = s.shop.id === 878820182
      const [sx, sz] = at(cafe ? -w * 0.22 : 0, 0.625)
      sign(
        batch,
        sx,
        h + 3.78,
        sz,
        a,
        Math.min(w - 0.4, s.shop.label.length * 0.72 + 1),
        1.11,
        s.shop.label,
        paint,
        ink,
        'bold',
        false,
      )
      if (cafe) {
        const [x, z] = at(w * 0.264, 0.65)
        sign(
          batch,
          x,
          h + 3.78,
          z,
          a,
          w * 0.45,
          1.11,
          'Brew & Banh Mi Cafe',
          '#384b3c',
          '#fff2bc',
          'bold',
          false,
        )
      }
      const count = Math.max(3, Math.round(w / 3.1)),
        pitch = w / count
      for (let i = 0; i < count; i++) {
        const u = pitch * (i + 0.5) - w / 2,
          door = cafe ? i === 1 || i === count - 2 : i === Math.floor(count / 2)
        const [fx, fz] = at(u, snug ? 0.081 : 0.27),
          lower = map.height(fx, fz) - h + (door ? 0.05 : 0.49)
        const pane = door ? 'display3' : cafe && i > count / 2 ? 'diner' + (i % 2) : 'display' + (i % 3)
        batch.shape(pane, fx, h + (2.96 + lower) / 2, fz, pitch - 0.12, 2.96 - lower, 1, '#fff8ef', a)
        if (i === 0) {
          const [x, z] = at(u, snug ? 0.087 : 0.29)
          batch.shape('marketOpen', x, h + 2.32, z, 1.03, 0.48, 1, '#fffeff', a)
        }
        if (door && !snug)
          for (const side of [-1, 1]) {
            const k = u + side * (pitch / 2 + 0.09)
            shop('cylinder', k, 0.44, 0.61, 0.14, 1.16, 0.14, '#e4ae43')
            shop('cylinder', k, 0.87, 0.61, 0.144, 0.08, 0.144, '#fff3c1', 0, true)
          }
      }
      decor.lights.push([...at(0, 1.2), 6])
    }
    let number = 0
    for (const c of s.canopies) {
      const at = axes(c.x, c.z, c.angle)
      const w = c.width,
        d = c.depth
      const level =
        Math.max(...[-0.5, 0.5].flatMap((i) => [-0.5, 0.5].map((j) => map.height(...at(w * i, d * j))))) + 5.9
      concrete(batch, map, c)
      // The South Main Shell has two offset roof rectangles.
      const wings = c.stagger ? [-1, 1] : [0]
      if (!fleet)
        for (const offset of wings) {
          const u = (offset * w) / 4,
            v = offset * (c.stagger ?? 0),
            span = w / wings.length
          const [x, z] = at(u, v)
          const roof = batch.frame(x, level, z, c.angle)
          roof('box', 0, 0.39, 0, span, 0.78, d, '#e1dacb')
          roof('box', 0, 0.65, 0, span + 0.04, 0.84, d + 0.04, paint)
          roof('box', 0, 0.3, 0, span + 0.08, 0.135, d + 0.08, stripe, 0, true)
          roof('box', 0, 0.18, 0, span + 0.085, 0.07, d + 0.085, '#fff1ce', 0, true)
          roof('box', 0, 1.085, 0, span + 0.14, 0.077, d + 0.14, '#e6d6c8')
          for (let j = 1; j < d / 3; j++)
            roof('box', 0, -0.014, -d / 2 + j * 3, span, 0.051, 0.085, '#a8a9b1')
          for (const side of [-1, 1]) {
            const a = c.angle + (side === 1 ? 0 : pi)
            const [fx, fz] = at(u + side * (span * 0.5 - 3.15), v + side * (d / 2 + 0.04))
            badge(fx, level + 0.705, fz, a, Math.min(5, span * 0.64), 0.66)
            if (!offset || offset === side) {
              const [bx, bz] = at(u + side * (span / 2 + 0.04), v - side * (d / 2 - 2.95))
              badge(bx, level + 0.705, bz, c.angle + (side * pi) / 2, Math.min(4.8, d * 0.61), 0.66)
            }
          }
        }
      for (const r of c.rows) {
        number++
        const origin = Math.sign(r) * (c.stagger ?? 0)
        const [x, z] = at(r, origin),
          h = map.height(x, z),
          island = batch.frame(x, h, z, c.angle)
        const double = d > 13 && !fleet
        const length = double ? 9.2 : 4.2
        block(x, z, 1.17, length, c.angle)
        island('box', 0, -0.1, 0, 1.17, 0.49, length, '#b6aa96')
        island('box', 0, 0.07, 0, 1.18, 0.11, length + 0.01, '#e5b256')
        if (!fleet) {
          const tall = level - h
          island('box', 0, tall / 2, 0, 0.45, tall + 0.05, 0.48, '#ddd1bb')
          island('box', 0, tall - 0.32, 0, 0.58, 0.63, 0.58, paint)
          island('box', 0, 3.32, 0, 0.72, 0.75, 0.53, paint)
          for (const side of [-1, 1]) {
            const [a, b] = at(r, origin + 0.277 * side)
            batch.shape(
              'island' + number,
              a,
              h + 3.32,
              b,
              0.68,
              0.68,
              1,
              '#ffffff',
              c.angle + (side < 0 ? pi : 0),
            )
            const [lx, lz] = at(r + side * 1.72, origin)
            decor.lights.push([lx, lz, 5])
            for (const v of [-d * 0.28, d * 0.28]) {
              island('box', side * 1.72, tall - 0.015, v, 1.02, 0.091, 0.85, '#655e65')
              island('box', side * 1.72, tall - 0.074, v, 0.85, 0.045, 0.65, '#fff6dc', 0, true)
            }
          }
        }
        for (const side of [-1, 1]) {
          const end = side * (length / 2 - 0.23)
          island('cylinder', 0, 0.6, end, 0.15, 1.01, 0.15, '#f3b231')
          island('cylinder', 0, 0.95, end, 0.154, 0.12, 0.154, '#ffe8aa', 0, true)
        }
        for (const v of double ? [-2.7, 2.7] : [fleet ? 0 : 0.4]) {
          island('box', 0, 0.53, v, 0.73, 0.92, 1.18, paint)
          island('box', 0, 1.39, v, 0.71, 0.99, 1.14, '#393747')
          island('box', 0, 1.93, v, 0.74, 0.17, 1.19, '#f5ead3')
          island('box', 0, 2.13, v, 0.76, 0.26, 1.21, stripe)
          for (const side of [-1, 1]) {
            const [a, b] = at(r + side * 0.365, origin + v)
            batch.shape('fuelPanel', a, h + 1.39, b, 0.8, 0.95, 1, '#fff5ea', c.angle + (side * pi) / 2)
            const path = [
              [0.38, 2.02, 0.55],
              [0.46, 1.64, 0.8],
              [0.5, 0.52, 0.87],
              [0.48, 0.4, 0.66],
              [0.42, 1.26, 0.5],
            ]
            const points = path.map(([u, y, t]) => {
              const [x, z] = at(r + side * u, origin + v + side * t)
              return [x, h + y, z]
            })
            for (let i = 1; i < points.length; i++) batch.beam(points[i - 1], points[i], 0.043, '#211f2a')
            island(
              'box',
              side * 0.425,
              1.33,
              v + side * 0.5,
              0.135,
              0.32,
              0.11,
              side === 1 ? '#393445' : '#268759',
            )
          }
        }
      }
    }
  }
}
