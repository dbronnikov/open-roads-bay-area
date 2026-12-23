import * as T from 'three'
import { civicXZ, civicYaw } from './civicSite'
import { arc, at, attach, landing, type CivicModel, type Plan, type Vertex } from './civicGeometry'
import { civicStatue, civicFlag } from './civicArt'
import { halo } from './signs'
import type { Flat } from './ground'
import { treePart } from './streetscape/crowns'
import { ashlandTree } from './streetscape/ashlandTree'

const pi = Math.PI
const wall = (x: number) => 29.19 - 0.0138 * x * x
const concrete = '#ffedd2'
const clamp = (t: number) => Math.max(0, Math.min(1, t))
const lerp = (a: number, b: number, t: number) => a + (b - a) * clamp(t)

// April 2020 Santa Clara lidar, tile 15509825. Local u, v, height above
// grade and approximate spread in metres. Use the upper crown centres
// rather than a single highest return (the tallest has an off-axis tip).
// The two groups flank the approach, screening the wings from the road.
const evergreens = [
  [-21.3, 33.2, 15.2, 7.6],
  [-25.7, 26.3, 18.3, 7.3],
  [-33.2, 23.5, 22.2, 8.2],
  [22.6, 32.9, 24.1, 11.5],
  [29.2, 26.7, 18.3, 6.7],
  [38.8, 20.1, 18.4, 5.8],
]
// Lower vegetation returns missed by the citywide class-5 canopy pass.
// The two on Calaveras stand in sidewalk wells (KartaView 348538585,
// 348538607). The North Milpitas pair are on the planted slope.
const streetTrees = [
  [-34.7, 29, 5.5, 3.4],
  [-29, 34.9, 5.5, 3.9],
  [32.9, 31, 5.5, 3.2],
  [37.9, 26.7, 3.3, 2.2],
]

// The intensity and height returns distinguish the ramp, reflecting pool,
// raised terrace, hedge, flag bases, and the arc of the retaining wall.
export function civicPlaza(m: CivicModel, decor: Flat) {
  const { batch, solid, add, bay, barrier, beam, label, height } = m
  const surface = (x: number, z: number) => {
    const street = height(x, z) + 0.062
    const fall = clamp((z - wall(x) + 1.9) / 16)
    const ramp = lerp(0, -1.12, fall)
    const nearPool = clamp((9.7 - Math.hypot(x, z - 29.19)) / 3.55)
    const grade = lerp(ramp, -0.56, nearPool * clamp((z - wall(x) + 0.42) * 2.8))
    return Math.max(street, lerp(grade, street, Math.max((z - 41) / 6, (Math.abs(x + 3) - 17) / 8)))
  }
  paving(m, surface)
  fountain(m)
  // Low, sloping walls hold the upper terrace. The breaks line up with
  // the entrance walk and the central spillway down to the second pool.
  for (const [x0, x1] of [
    [-26.1, -10.84],
    [-8.1, -3.06],
    [3.06, 14.1],
  ]) {
    const n = Math.ceil((x1 - x0) / 1.27)
    for (let i = 0; i < n; i++) {
      const a = lerp(x0, x1, i / n),
        b = lerp(x0, x1, (i + 1) / n)
      const p: Plan = [a, wall(a)],
        q: Plan = [b, wall(b)]
      const { point, w, angle } = bay(p, q)
      const start = at(point(0), 0.48),
        end = at(point(1), 0.48)
      solid.quad(at(point(0, 0.46), -0.78), at(point(1, 0.46), -0.78), end, start, '#bc9a87', concrete)
      solid.quad(start, end, at(point(1, -0.43), 0.48), at(point(0, -0.43), 0.48), concrete)
      solid.wall(point(1, -0.43), point(0, -0.43), -0.7, 0.48, '#d4b8a7')
      for (const t of [0, 1])
        solid.quad(
          at(point(t, -0.43), -0.78),
          at(point(t, 0.46), -0.78),
          at(point(t), 0.48),
          at(point(t, -0.43), 0.48),
          concrete,
        )
      beam(start, at(point(0, 0.4), -0.58), 0.019, '#ba9e90')
      beam(at(point(0, 0.17), 0.018), at(point(1, 0.17), 0.018), 0.023, '#ba9e90')
      barrier(...point(0.5), w, 0.79, angle)
    }
  }
  const spire = treePart(batch, 'spire', 0)
  for (const [u, v, h, w] of evergreens) {
    const [x, z] = civicXZ(u, v)
    // Sink the flared roots into the bank without lowering the tip.
    // The shared spire runs from -0.01 to 0.99 in local height.
    const depth = 0.04 * w
    batch.shape(spire, x, landing + surface(u, v) - depth, z, w, (h + depth) / 0.99, w, '#cededb', u * 0.71)
    barrier(u, v, 0.52, 0.52)
    decor.shadows.push([x - h * 0.08, z, w * 0.45])
  }
  const canopy = ashlandTree(batch, true)
  for (const [u, v, h, w] of streetTrees) {
    const [x, z] = civicXZ(u, v)
    const base = landing + surface(u, v)
    // A short clear stem below the fork keeps the smaller crowns at the
    // measured height even where the sidewalk rises along Calaveras.
    const stem = h < 4 ? 1.91 : 1.27
    batch.shape('cylinder', x, base + stem / 2, z, w * 0.055, stem + 0.18, w * 0.055, '#765443')
    batch.shape(canopy, x, base + stem, z, w, h - stem, w, '#ebefcf', 1.3 * v)
    barrier(u, v, 0.21, 0.21)
    decor.shadows.push([x - 0.48, z, w * 0.47])
  }
  function plant(x: number, z: number, h: number, w: number) {
    const [a, b] = civicXZ(x, z)
    const y = Math.max(height(x, z), surface(x, z))
    batch.shape(
      'shrub' + (Math.floor(Math.abs(x * 18 + z)) % 2),
      a,
      landing + y - 0.09,
      b,
      w,
      h,
      w,
      '#deebc2',
      x * 0.71,
    )
  }
  // Flag walk, clipped hedgerow and inset street number.
  for (const [i, kind] of (['state', 'us', 'city'] as const).entries()) {
    const u = 8.96 + 0.34 * i,
      v = 30.82 + 3 * i,
      [x, z] = civicXZ(u, v)
    const y = surface(u, v)
    add('cylinder', u, y - 0.09, v, 0.95, 0.4, 0.95, '#bdb2a9')
    civicFlag(batch, x, landing + y + 0.1, z, civicYaw, kind)
    barrier(u, v, 0.64, 0.64)
  }
  for (let i = 0; i < 17; i++) {
    const u = 10.02 + 0.072 * i,
      v = 29 + 0.694 * i
    plant(u, v, 1.36, 0.91)
    plant(u + 0.37, v, 1.47, 0.84)
  }
  barrier(10.62, 34.7, 1.47, 12.5, 0.106)
  const address = surface(9.83, 40.72)
  add('box', 9.83, address + 0.09, 40.72, 2.67, 0.9, 0.82, '#c3b2a5')
  label(9.83, address + 0.27, 41.16, 0, 1.25, 0.59, ['455'])
  // Memorial on its own plinth, to the left of the approach.
  const [sx, sz] = civicXZ(-13.83, 31.26)
  civicStatue(batch, sx, landing + surface(-13.83, 31.26), sz, civicYaw + 0.087)
  barrier(-13.83, 31.26, 1.35, 1.35, 0.087)

  // Metal path lights and a planted edge tracing the walk and pool.
  for (const [u, v] of [
    [-11.49, 28.2],
    [-11.49, 31.3],
    [-10.75, 34.8],
    [-9, 38.14],
    [-7.1, 42],
    [-6.44, 45],
    [6.75, 40.7],
  ]) {
    const y = surface(u, v),
      [x, z] = civicXZ(u, v)
    add('cylinder', u, y + 0.36, v, 0.089, 0.82, 0.089, '#887b81')
    add('cylinder', u, y + 0.8, v, 0.124, 0.16, 0.124, '#ffecb0', 0, true)
    add('cylinder', u, y + 0.95, v, 0.303, 0.044, 0.303, '#a79d96')
    for (const side of [-1, 1]) beam([u, y + 0.69, v], [u + side * 0.135, y + 0.96, v], 0.024, '#837685')
    halo(batch, x, landing + y + 0.8, z, 1.57, '#ffc271', 0.57)
    barrier(u, v, 0.13, 0.13)
  }
  const bed = (u: number, v: number, i: number) => {
    const y = surface(u, v)
    plant(u, v, 0.32 + 0.093 * Math.sin(i * 2), 0.39)
    for (let j = -1; j <= 1; j++) {
      const x = u + j * 0.177,
        z = v + 0.18 * Math.sin(3 * i + j)
      const point: Vertex = [x, y + 0.34 + 0.06 * Math.sin(j * 12 + i), z]
      const tint = i % 7 === 0 ? '#ea9984' : '#ffd569'
      m.light.quad(
        [x - 0.068, point[1] - 0.076, z],
        [x + 0.064, point[1] - 0.06, z],
        [x + 0.043, point[1] + 0.044, z],
        [x - 0.051, point[1] + 0.063, z],
        tint,
        '#fff3b3',
      )
    }
  }
  for (let i = 0; i < 32; i++) {
    const t = i / 31
    bed(6.78 + 0.92 * t, 30.15 + t * 10.6, i)
    bed(-7.72 + 3.2 * t * t, 29.14 + 7.1 * t, i)
    bed(-11.72 + 5.64 * t * t, 30.6 + 12.5 * t, i)
  }
  for (let i = 0; i < 15; i++) {
    plant(-24 + i * 0.81, wall(-24 + i * 0.81) + 0.96, 0.68, 0.61)
    plant(12.06 + i * 0.49, 28.2 - i * 0.16, 1.04, 0.63)
  }
}

// Continuous graded mesh. The pattern is drawn in site metres so the joints
// turn the corner and stay aligned across the slope and the two street tiles.
function paving(m: CivicModel, surface: (x: number, z: number) => number) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1024
  const ctx = canvas.getContext('2d')!
  ctx.setTransform(12.8, 0, 0, 16, 499.2, -128)
  ctx.fillStyle = '#537954'
  ctx.fillRect(-39, 8, 80, 64)
  const path = new Path2D(
    'M-34 8H8L7 28L6 34Q5 39 5 44Q5 47 8 48L8 53H-8V48Q-4.9 47 -6.5 42.5L-9.5 38Q-11.6 35 -11.1 29L-11.1 27Q-25 24 -32 16Z',
  )
  ctx.save()
  ctx.clip(path)
  ctx.fillStyle = '#aba1a2'
  ctx.fillRect(-38, 8, 64, 64)
  for (let i = -18; i <= 10; i++)
    for (let j = 4; j < 28; j++) {
      const x = i * 2.01,
        z = j * 1.99
      ctx.fillStyle = 'rgba(255,241,211,' + (0.23 + 0.052 * Math.cos(i * 6.77 + j * 32)) + ')'
      ctx.fillRect(x, z, 1.986, 1.966)
      ctx.strokeStyle = '#82787caa'
      ctx.lineWidth = 0.033
      ctx.strokeRect(x, z, 2.01, 1.99)
    }
  // Finer buff paving on the lobby terrace.
  ctx.fillStyle = '#c1aa91'
  ctx.fillRect(-32, 8, 39, 18.7)
  ctx.fillStyle = '#dfcbb8'
  for (let i = 0; i < 39; i++)
    for (let j = 0; j < 36; j++) ctx.fillRect(-32 + i + 0.005, 8 + j * 0.52, 0.978, 0.501)
  const shade = ctx.createLinearGradient(0, 10, 0, 23)
  shade.addColorStop(0, '#2a203aab')
  shade.addColorStop(0.52, '#44313e70')
  shade.addColorStop(1, '#42334400')
  ctx.fillStyle = shade
  ctx.fillRect(-36, 7, 45, 17)
  ctx.restore()
  function patch(u: number, v: number, r: number, color: string) {
    const gradient = ctx.createRadialGradient(u, v, 0, u, v, r)
    gradient.addColorStop(0, color)
    gradient.addColorStop(1, 'rgba(22,21,46,0)')
    ctx.fillStyle = gradient
    ctx.fillRect(u - r, v - r, 2 * r, 2 * r)
  }
  for (const u of [-24, -17, -8, 1, 8, 16]) patch(u, 18, 9, '#24193087')
  for (const u of [-13, -5, 2]) patch(u, 16, 5, '#ffdc9199')
  for (const [u, v, , w] of evergreens) {
    patch(u, v, w * 0.88, '#162032be')
    patch(u, v, w * 0.29, '#281d1be0')
  }
  patch(-14, 31, 2.4, '#162032be')
  patch(10, 35, 7, '#162032be')
  ctx.strokeStyle = '#614944'
  ctx.lineWidth = 0.85
  ctx.stroke(new Path2D('M-11.85 28C-12.2 36 -7.4 39 -6 44 M-7.65 29 Q-7.5 35 -4 36.5 M6.7 30L7.52 41'))
  // Roll the sidewalk around the corner, tangent to the two boulevards
  // and to the slip lane between them. Distances are to the game curbs.
  const rounded = (a: number, b: number, r: number) =>
    Math.min(a, b) - Math.max(0, r - Math.abs(a - b)) ** 2 / (4 * r)
  const curb = (u: number) =>
    rounded(rounded(71.58 + u, 52.34 + 0.097 * u, 7), rounded(52.45 - 0.241 * u, 59.34 - 0.801 * u, 6), 3.9)
  const walk = new Path2D()
  for (let u = -43; u <= 44; u += 0.25) walk.lineTo(u, curb(u))
  ctx.lineWidth = 6.4
  ctx.strokeStyle = '#9b8f8c'
  ctx.stroke(walk)
  ctx.lineWidth = 6.19
  ctx.strokeStyle = '#c2b6ad'
  ctx.stroke(walk)
  ctx.lineWidth = 6.25
  ctx.setLineDash([0.057, 1.94])
  ctx.strokeStyle = '#897b7a'
  ctx.stroke(walk)
  ctx.setLineDash([])
  ctx.lineWidth = 0.77
  ctx.stroke(walk)
  ctx.lineWidth = 0.59
  ctx.strokeStyle = '#e3d6c1'
  ctx.stroke(walk)
  for (const [u, v, , w] of streetTrees) {
    if (u > 0) {
      ctx.save()
      ctx.translate(u, v)
      ctx.rotate(Math.atan(curb(u + 0.5) - curb(u - 0.5)))
      ctx.fillStyle = '#71655d'
      ctx.fillRect(-0.61, -0.61, 1.22, 1.22)
      ctx.fillStyle = '#62483b'
      ctx.fillRect(-0.54, -0.54, 1.08, 1.08)
      ctx.restore()
    }
    patch(u, v, w * 0.65, '#162032a8')
  }
  const tex = new T.CanvasTexture(canvas)
  tex.colorSpace = T.SRGBColorSpace
  tex.anisotropy = 8
  const geo = new T.PlaneGeometry(78, 43, 130, 84)
  const { position, uv } = geo.attributes
  for (let i = 0; i < position.count; i++) {
    const u = position.getX(i) + 1
    const edge = curb(u)
    const outer = uv.getY(i) === 0
    const v = 8 + (edge - 8) * (1 - uv.getY(i))
    position.setXYZ(i, u, surface(u, v), v)
    uv.setXY(i, (u + 39) / 80, 1 - (v - 8) / 64)
    if (outer && position.getX(i - 1) < u) {
      const a: Plan = [position.getX(i - 1), position.getZ(i - 1)]
      const b: Plan = [u, v]
      const h = position.getY(i - 1),
        y = position.getY(i)
      m.solid.quad(at(a, h - 0.22), at(b, y - 0.22), at(b, y), at(a, h), '#827b83', '#c4bab4')
    }
  }
  geo.computeVertexNormals()
  const material = new T.MeshLambertMaterial({ map: tex })
  attach(m.batch, new T.Mesh(geo, material))
}

// Two different radii meet at the spillway. Both surfaces carry the dusk
// colours of the windows and sky, with narrow, broken highlights at the jets.
function fountain(m: CivicModel) {
  const { solid, light, beam, barrier, bay } = m
  const edge = 29.16
  const top = 0.058,
    bottom = -0.446
  const pool = arc(0, edge, 5.76, 6.33, -pi / 2, pi / 2, 40)
  const apron = arc(0, edge, 6.62, 6.48, pi / 2, pi * 1.5, 42)
  for (const q of apron) q[1] = Math.min(q[1], wall(q[0]) - 0.17)
  solid.floor(apron, 0.018, '#857567')
  const shine = (x: number) => 0.5 + 0.5 * Math.cos(x * 7.67)
  for (const [curve, y] of [
    [pool, bottom],
    [apron, top],
  ] as const) {
    for (let i = 1; i < curve.length; i++) {
      const a = curve[i - 1],
        b = curve[i],
        p = at(a, y),
        q = at(b, y)
      const { bar, w, angle, point } = bay(a, b)
      m.water.quad(
        [0, y, edge],
        [0, y, edge],
        q,
        p,
        y > 0 ? '#b59c89' : '#3b4b60',
        y > 0 ? '#867475' : '#7a7791',
      )
      bar(0.5, y + 0.021, 0, w + 0.036, 0.095, 0.236, '#d8bd9d')
      if (y < 0) {
        bar(0.5, y - 0.091, 0, w + 0.058, 0.174, 0.17, '#766566')
        if (i % 3 === 0) barrier(...point(0.5), w * 3, 0.29, angle)
      }
    }
  }
  // Two courses of wet stone slope into the lower basin. Recess the
  // mortar joints and catch light at the lip and toe of the spillway.
  const onWeir = (x: number, t: number): Vertex => [x, lerp(bottom, top, t), edge + 0.24 - 0.27 * t]
  solid.quad(onWeir(-3.08, 0), onWeir(3.08, 0), onWeir(3.08, 1), onWeir(-3.08, 1), '#5e524f')
  for (let i = 0; i < 22; i++) {
    const a = -3.08 + i * 0.28,
      b = a + 0.274
    const tile = (x: number, t: number): Vertex => {
      const [u, y, v] = onWeir(x, t)
      return [u, y, v + 0.014]
    }
    for (const t of [0, 0.5])
      solid.quad(
        tile(a, t),
        tile(b, t),
        tile(b, t + 0.48),
        tile(a, t + 0.48),
        i % 3 ? '#9e8264' : '#a58c6f',
        '#d2b785',
      )
    beam(tile(a, 1), tile(b, 1), 0.025, '#e3c899')
    beam(tile(a, 0), tile(b, 0), 0.022, '#b5c1c9')
  }
  barrier(0, edge, 13.3, 0.45)
  const patch = (x: number, y: number, z: number, w: number, h: number, col: string) => {
    light.quad([x - w, y, z - h], [x + w, y, z - h], [x + w, y, z + h], [x - w, y, z + h], col)
  }
  for (let i = -3; i <= 3; i++) {
    const x = 1.59 * i,
      z = 26.78 - 0.068 * i * i,
      h = 1.1 + 0.46 * shine(i * 7.17)
    for (let j = 0; j < 3; j++) {
      const r = 0.15 + j * 0.107
      const ripple = arc(x, z, r, r * 0.96, 0, 2 * pi, 20)
      for (let k = 1; k < ripple.length; k++) {
        if ((k + i + j) % 4 === 0) continue
        const a = ripple[k - 1],
          b = ripple[k]
        light.quad(
          at(a, top + 0.016),
          at(b, top + 0.016),
          [b[0], top + 0.016, b[1] + 0.036],
          [a[0], top + 0.016, a[1] + 0.036],
          '#fff4d3',
        )
      }
    }
    for (let k = 0; k < 10; k++) {
      const a = pi * k * 0.2,
        b = pi * (k + 1) * 0.2
      const jet = (t: number, r: number, dy: number): Vertex => [
        x + r * Math.cos(t),
        top + dy,
        z + r * Math.sin(t),
      ]
      const mid = jet(a, 0.084, h * 0.68),
        next = jet(b, 0.084, h * 0.68)
      light.quad(jet(a, 0.069, 0), jet(b, 0.069, 0), next, mid, k % 3 ? '#eef9ff' : '#add0d7', '#dde7e4')
      light.quad(mid, next, jet(b, 0.047, h * 0.94), jet(a, 0.047, h * 0.94), '#d1e3ea', '#fffad6')
      const drop = jet(a, 0.183 * shine(k), h * (0.84 + 0.24 * shine(k + 2)))
      const hit = jet(a, 0.18 + 0.1 * shine(k), 0.03)
      const q = jet(a, 0.13 + 0.064 * shine(k), h * 0.66)
      const shift = ([x, y, z]: Vertex, d: number): Vertex => [x + d, y, z]
      light.quad(shift(hit, -0.011), hit, q, shift(q, -0.009), '#bfb9ac', '#eee6cc')
      light.quad(shift(q, -0.017), q, drop, shift(drop, -0.021), '#d4cfd3', '#fffbd7')
      patch(
        x + 0.044 * Math.sin(k * 4),
        top + 0.017,
        z + 0.19 * k + 0.19,
        0.055 + shine(i + k) * 0.082,
        0.022,
        '#ffe7ba',
      )
    }
    const [u, v] = civicXZ(x, z)
    halo(m.batch, u, landing + top + 0.25, v, 1.18, '#ffe19a', 0.73)
  }
}
