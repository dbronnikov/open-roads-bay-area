import * as T from 'three'
import { Batches } from './batch'
import type { Lot, Terrain } from './map'
import { halo, sign } from './signs'
import type { Flat } from './ground'
import { glazing, type Block } from './storefronts'
const pi = Math.PI
export function corners(batch: Batches, map: Terrain, lots: Lot[], decor: Flat, block: Block) {
  const height = (x: number, z: number) => map.height(x, z)
  const wall = new T.MeshLambertMaterial({ color: '#e1b490' }),
    trim = new T.MeshLambertMaterial({ color: '#6a5161' })
  function shell(lot: Lot, h: number) {
    const [x, z] = lot.ring[0],
      y = height(x, z)
    const shape = new T.Shape(lot.ring.map(([u, v]) => new T.Vector2(u - x, z - v)))
    for (const [base, amount, mat] of [
      [-1.8, h + 1.8, wall],
      [h, 0.28, lot.rgb === undefined ? trim : new T.MeshLambertMaterial({ color: lot.rgb })],
    ] as const) {
      const mesh = new T.Mesh(new T.ExtrudeGeometry(shape, { depth: amount, bevelEnabled: false }), mat)
      mesh.rotation.x = -pi / 2
      mesh.position.set(x, y + base, z)
      batch.attach(mesh)
    }
  }
  for (const lot of lots) {
    if (lot.name === 'Victorian Square' || lot.osmId === 39041819) shell(lot, 5.6)
    if (lot.name === 'Ocean Supermarket') shell(lot, 7)
    if (lot.name === 'Calaveras Dempsey Retail') shell(lot, 5.3)
    if (lot.name === 'Milpitas Sports Center') shell(lot, 7.8)
  }
  glazing(batch)
  // The first value is the end of each storefront in metres from the center
  // of its wall. The neighboring tenant signs follow their mapped order.
  type Shop = [end: number, sign: string, color: string, display: number]
  function facade(x: number, z: number, yaw: number, w: number, shops: Shop[], tone: string, h = 5.6) {
    const y = height(x, z),
      add = batch.frame(x, y, z, yaw),
      r = Math.sin(yaw),
      c = Math.cos(yaw)
    block(x + r * 0.72, z + c * 0.72, w, 1.52, yaw)
    add('box', 0, 1.9, 0, w, 5.8, 1.45, '#b7897e')
    add('box', 0, 2, 1, w, 3.5, 0.2, '#43384c')
    add('box', 0, h - 0.64, 1, w, 1.64, 3, tone)
    add('box', 0, h - 1.48, 1.4, w + 0.35, 0.24, 3.1, '#45364d')
    add('box', 0, h - 1.39, 2.98, w, 0.068, 0.09, '#ffbd86', 0, true)
    add('box', 0, h + 0.14, 1.32, w + 0.27, 0.12, 2.66, '#dda285')
    const pos = (u: number, d: number): [number, number] => [x + c * u + r * d, z - r * u + c * d]
    const n = Math.round(w / 2.6)
    for (let i = 0; i < n; i += 2) {
      const offset = (i / n - 0.5) * w
      add('box', offset, 1.94, 2.46, 0.37, 5.15, 0.38, '#ddae8e')
      add('box', offset, 0.19, 2.46, 0.49, 1.32, 0.48, '#935451')
      add('box', offset, 0.89, 2.46, 0.52, 0.15, 0.51, '#efc597')
      block(...pos(offset, 2.46), 0.48, 0.48, yaw)
    }
    decor.paving.push({ x: x + r * 1.6, z: z + c * 1.6, w, d: 3.8, yaw: -yaw, color: '#93817e' })
    let start = -w * 0.5
    shops.forEach(([end, s, bg, display], i) => {
      const u = (start + end) / 2,
        width = end - start
      const count = Math.max(1, Math.round(width / 4.2))
      const pitch = width / count
      for (let j = 0; j < count; j++) {
        const v = start + (j + 0.5) * pitch
        const door = j === Math.floor(count / 2)
        const [a, b] = pos(v, 1.16)
        const low = door ? height(a, b) + 0.025 : y + 0.43
        const top = y + 3.22
        batch.shape(
          'display' + (door ? 3 : display),
          a,
          (low + top) / 2,
          b,
          pitch - 0.092,
          top - low,
          1,
          '#fff',
          yaw,
        )
        if (!door) add('box', v, 0.07, 1.14, pitch - 0.02, 0.76, 0.24, '#995d54')
      }
      add('box', start, 1.74, 1.23, 0.19, 4.29, 0.28, '#e1be93')
      add('box', u, 3.4, 1.19, width - 0.15, 0.21, 0.17, i % 2 ? '#ffe0ad' : '#ffc090', 0, true)
      add('box', u, 3.87, 2.18, Math.min(2.1, width / 3), 0.11, 0.56, '#ffdfb2', 0, true)
      start = end
      sign(
        batch,
        x + c * u + r * 2.54,
        y + h - 0.57,
        z - r * u + c * 2.54,
        yaw,
        Math.min(width - 0.41, s.length * 0.79 + 1.05),
        1.27,
        s,
        bg,
        i % 3 === 1 ? '#ffdb7e' : '#fff4d7',
        'bold',
        false,
      )
      halo(batch, x + c * u + r * 3, y + 3.56, z - r * u + c * 3, 4, '#ffa882', 0.24)
      decor.lights.push([...pos(u, 3.26), 4.25])
    })
  }
  // Projected from the tenant positions in generated/businesses.json.
  // The county food permit data updates 1251 and 1271 E Calaveras.
  facade(
    -142.7,
    -47.96,
    0.25,
    76,
    [
      [-21.5, 'I LEARN', '#354883', 6],
      [-4.5, 'FOOT LAX', '#743f57', 7],
      [6.8, 'KZ CUTZ', '#322e40', 6],
      [23.7, 'CHEUNG HING', '#a12b39', 1],
      [30.6, 'SUBWAY', '#116348', 1],
      [38, 'MASALA DOSA', '#9e4827', 2],
    ],
    '#9a4a49',
  )
  // Follow the two projecting sections in the mapped pizza shop facade.
  facade(-95.67, -56.98, 0.253, 16.5, [[8.25, 'COCONUT HILL', '#20634e', 0]], '#9a4a49')
  facade(
    -71.65,
    -59.98,
    0.253,
    31.4,
    [
      [1.1, 'TANDOORI PIZZA', '#a52637', 1],
      [15.7, 'BE MY NAILS', '#77425e', 7],
    ],
    '#9a4a49',
  )
  facade(-53.52, -67.76, 0.253, 7.14, [[3.57, "CHRISTY'S|DONUTS", '#84413a', 1]], '#9a4a49')
  facade(-36.26, -18.1, 0.244, 30.6, [[15.3, 'PURE KARAOKE', '#6c2755', 7]], '#ad394a')
  facade(
    -71.75,
    35.59,
    Math.PI + 0.282,
    68,
    [
      [-20.2, 'HYDERABAD DUM BIRYANI', '#802936', 1],
      [-13.5, 'SIFU MENGS|KUNG FU', '#343347', 7],
      [-9.4, 'HEENA|BEAUTY', '#794076', 7],
      [-3.95, "CALI'S|PERFECT CUTS", '#2f5a69', 6],
      [3.1, "RACHEL'S|DOG GROOMING", '#593960', 6],
      [12.4, 'CALAVERAS|FAMILY DENTISTRY', '#246b7a', 7],
      [22.8, 'A PLUS TAX SERVICE', '#3e4161', 7],
      [34, '9ROUND', '#9f233c', 6],
    ],
    '#a25354',
  )
  facade(48, -252, -1.84, 33, [[16.5, 'MILPITAS SPORTS CENTER', '#274371', 6]], '#386686', 7.8)
  const pylon = (x: number, z: number, yaw: number, name: string, second: string, col: string) => {
    if (map.closest(x, z).margin < 3.2) return
    block(x, z, 5.62, 0.88, yaw)
    const y = height(x, z),
      add = batch.frame(x, y, z, yaw)
    for (const k of [-1, 1]) add('box', k * 2.28, 2.61, 0, 0.43, 5.85, 0.45, '#b8968e')
    add('box', 0, 0.37, 0, 5.6, 1.47, 0.85, '#754555')
    add('box', 0, 4.97, 0, 5.84, 2.19, 0.54, '#382641')
    add('box', 0, 6.11, 0, 6.14, 0.18, 0.76, '#f09b75')
    add('box', 0, 3.16, 0, 4.55, 1.24, 0.41, '#292037')
    for (const k of [yaw, yaw + Math.PI]) {
      sign(batch, x + Math.sin(k) * 0.28, y + 4.97, z + Math.cos(k) * 0.28, k, 5.78, 2.12, name, col, '#fff0c3')
      sign(
        batch,
        x + Math.sin(k) * 0.22,
        y + 3.16,
        z + Math.cos(k) * 0.22,
        k,
        4.51,
        1.2,
        second,
        '#ffdfa4',
        '#612441',
        'bold',
        false,
      )
    }
  }
  pylon(-48, -12, 0.29, 'VICTORIAN|SQUARE', 'COCONUT HILL', '#883452')
  pylon(42, 0, -1.3, 'OCEAN|SUPERMARKET', 'PARK VICTORIA PLAZA', '#1d4778')
  pylon(-40, -104, -1.33, 'VICTORIAN|SQUARE', 'SHOPS   →', '#983754')
  // A sun-catching roofline and the rear wall along Ayer Street.
  const rear = batch.frame(-101, height(-101, -78), -78, 0.248)
  rear('box', 0, 2.1, -0.71, 94, 6.8, 0.8, '#b58986')
  rear('box', 0, 5.33, -0.9, 94, 0.69, 1.25, '#724350')
  rear('box', 0, 5.02, -1.56, 94, 0.084, 0.12, '#ffbe84', 0, true)
  for (let i = -43; i < 46; i += 7) {
    rear('box', i, 2, -1.35, 0.39, 6, 0.46, '#e1bca4')
    rear('box', i + 2, 4.1, -1.44, 1.5, 0.71, 0.13, '#715770')
    if (i % 2) rear('box', i, 5.86, 1, 3, 1.75, 3, '#786f80')
  }
  // Illuminated east-facing tenant panel at the Calaveras intersection.
  const karaoke = batch.frame(-25, height(-25, -37), -37, 1.84)
  karaoke('box', 0, 2, 0, 25, 5.55, 1.8, '#914958')
  karaoke('box', 0, 4.72, 0, 26, 0.68, 2.1, '#643549')
  karaoke('box', 0, 4.28, 1, 25, 0.077, 0.24, '#ff926e', 0, true)
  for (let i = -10; i <= 10; i += 4) karaoke('box', i, 1.84, 1, 3.33, 2.86, 0.25, '#443552')
  for (const [u, title, bg] of [
    [-6, 'PURE KARAOKE', '#7e2e55'],
    [6, 'MILPITAS OPTOMETRIC', '#284e72'],
  ] as const) {
    sign(
      batch,
      -23.78 + u * Math.cos(1.84),
      height(-25, -37) + 3.59,
      -37.4 - u * Math.sin(1.84),
      1.84,
      11.48,
      1.55,
      title,
      bg,
      '#ffe0a0',
    )
  }
  // Floodlight standards outside Cardoza Park's athletic fields.
  for (const [x, z] of [
    [-26, -425],
    [-58, -567],
    [19, -622],
    [112, -515],
    [139, -593],
  ]) {
    const y = height(x, z),
      add = batch.frame(x, y, z, 0.27)
    add('cylinder', 0, 10, 0, 0.31, 21, 0.31, '#868298')
    add('box', 0, 20, 0, 5, 1.7, 0.26, '#49354e')
    for (let i = -2; i <= 2; i++)
      for (const h of [19.58, 20.42]) {
        add('box', i * 0.94, h, 0.2, 0.78, 0.56, 0.28, '#ffedcb', 0, true)
      }
    halo(batch, x, y + 20, z + 1, 9, '#ffeddb')
  }
}
