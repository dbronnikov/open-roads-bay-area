import * as T from 'three'
import type { Batches } from './batch'
import { bucket, type Terrain } from './map.ts'
import { enclosures, grove, monument } from './levinSite.ts'
import { levinGrove } from './levinGrove.ts'

const junction = bucket(monument[0], monument[1])
const stand = new Set(grove.map(([x, z]) => bucket(x, z)))
const runs = enclosures.map((path) => ({ path, key: bucket(path[0][0], path[0][1]) }))

// Original two-line timber face. The historical cyclist views show the
// shallow bow, lettering, light rim and two squared jambs. No seal, logo,
// smaller directional signs, or current access information is reproduced.
function timberFace() {
  const c = document.createElement('canvas')
  c.width = 768
  c.height = 384
  const g = c.getContext('2d')!
  const wood = g.createLinearGradient(0, 0, 0, 384)
  wood.addColorStop(0, '#bf8c54')
  wood.addColorStop(0.43, '#edbe7d')
  wood.addColorStop(1, '#bd8651')
  g.fillStyle = wood
  g.fillRect(0, 0, 768, 384)
  for (let y = 0; y < 384; y += 2) {
    g.strokeStyle = y % 3 ? '#843e1918' : '#fff3cc26'
    g.lineWidth = y % 5 === 0 ? 2 : 1
    g.beginPath()
    for (let i = 0; i <= 24; i++)
      g.lineTo(i * 32, y + Math.sin(i * 0.5 + y * 0.087) * 2.2 + 2 * Math.cos(i * 0.7 + y))
    g.stroke()
  }
  // The top curve follows the same 22 cm rise as the board.
  g.beginPath()
  g.moveTo(18, 366)
  g.lineTo(18, 82)
  g.quadraticCurveTo(384, -51, 750, 82)
  g.lineTo(750, 366)
  g.closePath()
  g.lineWidth = 15
  g.strokeStyle = '#613e2e'
  g.stroke()
  g.lineWidth = 8
  g.strokeStyle = '#fff1ca'
  g.stroke()
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  for (const [s, y, px] of [
    ['ED R. LEVIN', 161, 115],
    ['COUNTY PARK', 278, 94],
  ] as const) {
    g.font = '900 ' + px + 'px Arial, sans-serif'
    g.fillStyle = '#ffe7b1'
    g.fillText(s, 385, y + 4, 660)
    g.fillStyle = '#311e17'
    g.fillText(s, 384, y, 660)
    g.strokeStyle = '#311e17'
    g.lineWidth = 2.8
    g.strokeText(s, 384, y, 660)
  }
  const texture = new T.CanvasTexture(c)
  texture.colorSpace = T.SRGBColorSpace
  texture.anisotropy = 4
  const mat = new T.MeshLambertMaterial({
    map: texture,
    side: T.DoubleSide,
    emissiveMap: texture,
    emissive: 0x69635a,
  })
  const pos: number[] = [],
    uv: number[] = [],
    idx: number[] = []
  // Extrude with blank end grain on the rear, sides and arched top.
  const quad = (a: number[], b: number[], c: number[], d: number[], label = false) => {
    const n = pos.length / 3
    for (const p of [a, b, c, d]) {
      pos.push(...p)
      if (label) uv.push(0.5 + p[0] / 2.62, (p[1] - 0.22) / 1.25)
      else uv.push(0.004, 0.15 + p[1] * 0.4)
    }
    idx.push(n, n + 1, n + 2, n, n + 2, n + 3)
  }
  const rim = (i: number, d: number, top: boolean) => {
    const t = i / 8 - 1
    return [1.31 * t, top ? 1.47 - 0.22 * t * t : 0.22, d]
  }
  for (let i = 0; i < 16; i++) {
    for (const d of [0.095, -0.095])
      quad(rim(i, d, false), rim(i + 1, d, false), rim(i + 1, d, true), rim(i, d, true), d > 0)
    quad(rim(i, 0.095, true), rim(i + 1, 0.095, true), rim(i + 1, -0.095, true), rim(i, -0.095, true))
  }
  quad(rim(0, 0.095, false), rim(16, 0.095, false), rim(16, -0.095, false), rim(0, -0.095, false))
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  const mesh = new T.Mesh(geo, mat)
  mesh.name = 'Ed R. Levin County Park • Downing Road'
  mesh.userData.release = () => {
    texture.dispose()
    mat.dispose()
    c.width = c.height = 1
  }
  return mesh
}

function boulder(batch: Batches) {
  if (batch.parts.has('levinStone')) return
  const geo = new T.DodecahedronGeometry(0.5, 0)
  const pos = geo.attributes.position
  const colors: number[] = []
  for (let i = 0; i < pos.count; i++) {
    const a = pos.getX(i),
      b = pos.getY(i),
      d = pos.getZ(i)
    const k = 0.93 + 0.17 * Math.sin(19 * a - 14 * b + 25 * d)
    pos.setXYZ(i, a * k + b * 0.16, Math.min(b * k, 0.35 + a * 0.09), d * k)
    const v = (0.84 + 0.84 * b) * (0.94 + 0.14 * Math.cos(Math.floor(i / 3) * 27))
    colors.push(v, v * 0.97, v * 0.92)
  }
  geo.computeVertexNormals()
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  batch.parts.set('levinStone', { geo, mat: batch.parts.get('oak0')!.mat })
}

function landmark(batch: Batches, map: Terrain) {
  const [x, z, r] = monument
  const y = map.height(x, z)
  const board = timberFace()
  board.position.set(x, y, z)
  board.rotation.y = r
  batch.attach(board)
  const add = batch.frame(x, y, z, r)
  for (const side of [-1, 1]) {
    add('box', side * 1.39, 0.53, 0, 0.26, 1.62, 0.32, '#a06c43')
    add('box', side * 1.39, 1.35, 0, 0.28, 0.06, 0.34, '#d2aa72')
    add('box', side * 1.39, 0.08, 0, 0.29, 0.31, 0.35, '#675043')
    for (const h of [0.34, 1.09]) add('box', side * 1.39, h, 0.163, 0.052, 0.052, 0.015, '#453a38')
  }
  boulder(batch)
  // Short rock clusters flank the marker. The long low returns continue
  // around the outside shoulder as rough logs, clear of the turning path.
  const rocks = [
    [2364.85, -1171.65, 0.78, 0.64, 0.95],
    [2365.47, -1171.27, 1.28, 1.07, 1.12],
    [2365.93, -1170.83, 0.65, 0.52, 0.63],
    [2364.47, -1172.63, 0.98, 0.73, 0.74],
    [2368.77, -1168.5, 0.62, 0.55, 0.62],
    [2369.28, -1168.9, 1.22, 1.05, 1.03],
    [2369.94, -1168.62, 0.84, 0.59, 0.83],
    [2371.42, -1168.47, 1.01, 0.7, 0.78],
    [2376.75, -1166.1, 0.95, 0.92, 0.75],
    [2380.9, -1165.22, 1.21, 0.89, 0.81],
  ]
  for (const [i, [a, b, w, h, d]] of rocks.entries())
    batch.shape(
      'levinStone',
      a,
      map.height(a, b) + h * 0.17,
      b,
      w,
      h,
      d,
      i % 3 === 1 ? '#dfb478' : '#c9aa88',
      i * 2.4,
    )
  for (const [a, b, u, v, d] of [
    [2365.87, -1170.53, 2368.27, -1168.49, 0.31],
    [2371.85, -1167.92, 2376.25, -1166.17, 0.36],
    [2377.14, -1165.91, 2380.66, -1165.55, 0.32],
  ]) {
    const y0 = map.height(a, b) + d * 0.42,
      y1 = map.height(u, v) + d * 0.42
    batch.beam([a, y0, b], [u, y1, v], d, '#856045')
    batch.beam([a, y0 + d * 0.41, b + 0.035], [u, y1 + d * 0.41, v + 0.035], d * 0.19, '#b08560', 'box')
    for (const t of [0, 1]) {
      const end = (k: number) => [a + (u - a) * k, y0 + (y1 - y0) * k, b + (v - b) * k]
      batch.beam(end(t - 0.003), end(t + 0.003), d * 0.83, '#c5a278')
    }
  }
}

function fence(batch: Batches, map: Terrain, path: number[][]) {
  let last: number[] | undefined
  for (let j = 1; j < path.length; j++) {
    const [a, b] = path[j - 1],
      dx = path[j][0] - a,
      dz = path[j][1] - b
    const n = Math.ceil(Math.hypot(dx, dz) / 3.45)
    for (let i = j === 1 ? 0 : 1; i <= n; i++) {
      const x = a + (dx * i) / n,
        z = b + (dz * i) / n,
        y = map.height(x, z)
      const end = i === 0 || i === n
      const w = end ? 0.145 : 0.091
      batch.shape(
        'box',
        x,
        y + 0.46,
        z,
        w,
        1.57 + 0.038 * Math.cos(i),
        w,
        end ? '#74513a' : '#927052',
        Math.atan2(-dz, dx),
      )
      if (last) {
        const [u, h, v] = last
        for (const k of [0.37, 0.76, 1.11])
          batch.beam(
            [u, h + k, v],
            [x, y + k, z],
            k > 1 ? 0.038 : 0.021,
            k > 1 ? '#756858' : '#544e47',
            'box',
          )
      }
      last = [x, y, z]
    }
  }
}

export function levin(batch: Batches, map: Terrain, key: number) {
  if (stand.has(key)) levinGrove(batch, map, key)
  if (key === junction) landmark(batch, map)
  for (const run of runs) if (key === run.key) fence(batch, map, run.path)
}

// A compacted sandy fan around the monument, tied to the draped base
// and painted before every paved surface. No terrain or lane edits.
export function paintLevin(g: CanvasRenderingContext2D, x: number, z: number, size: number) {
  // The mown edge at the field is interrupted at two drainage folds.
  // Clip wear, toe shadows and sun-bleached streaks to the outside bank.
  if (x < 2593 && x + size > 2444 && z < -1143 && z + size > -1190) {
    g.save()
    g.beginPath()
    for (const [a, b] of [
      [2445, -1145],
      [2489, -1152],
      [2526, -1159],
      [2559, -1166],
      [2591, -1175],
      [2590, -1189],
      [2531, -1178],
      [2486, -1167],
      [2449, -1156],
    ])
      g.lineTo(a, b)
    g.closePath()
    g.clip()
    g.lineCap = 'round'
    for (let j = 0; j < 110; j++) {
      const a = 2446 + 141 * ((j * 0.618) % 1)
      const b = -1146.7 - 0.171 * (a - 2446) - 0.00002 * Math.max(0, a - 2522) ** 3 - 12 * ((j * 0.243) % 1)
      const w = 2 + 9 * ((j * 0.346) % 1)
      g.lineWidth = 0.22 + 1.16 * ((j * 0.214) % 1)
      g.strokeStyle = j % 3 === 1 ? '#726842ae' : '#eacf8799'
      g.beginPath()
      g.moveTo(a, b)
      g.quadraticCurveTo(a + w, b - w * 0.21 + Math.sin(j), a + w * 1.8, b - w * 0.39)
      g.stroke()
    }
    for (const path of enclosures.slice(1)) {
      g.beginPath()
      for (const [u, v] of path) g.lineTo(u - 0.21, v + 0.06)
      g.strokeStyle = '#553c2fb3'
      g.lineWidth = 0.53
      g.stroke()
    }
    g.restore()
  }
  if (x > 2387 || x + size < 2356 || z > -1154 || z + size < -1177) return
  g.save()
  g.beginPath()
  for (const [u, v] of [
    [2357, -1175],
    [2363, -1175],
    [2366, -1172.8],
    [2370, -1170.1],
    [2373, -1168.6],
    [2378, -1167.3],
    [2382, -1166.8],
    [2386, -1164],
    [2383, -1156],
    [2358, -1156],
  ])
    g.lineTo(u, v)
  g.closePath()
  g.fillStyle = '#b59b79'
  g.fill()
  g.clip()
  for (let i = 0; i < 400; i++) {
    const a = 2369 + 15 * Math.cos(i * 23.54),
      b = -1165 + 10 * Math.sin(i * 4.78)
    g.fillStyle = i % 3 ? '#81522d66' : '#eed59c94'
    g.fillRect(a, b, 0.08 + 0.24 * (i % 4), 0.07 + 0.12 * (i % 3))
  }
  g.strokeStyle = '#43261880'
  g.lineCap = 'round'
  for (const [a, b, u, v, w] of [
    [2364.2, -1172.5, 2370, -1168.3, 1.63],
    [2371, -1168, 2380.9, -1165.5, 0.7],
  ]) {
    g.beginPath()
    g.moveTo(a, b)
    g.lineTo(u, v)
    g.lineWidth = w
    g.stroke()
  }
  g.restore()
}
