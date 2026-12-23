import * as T from 'three'
import type { Batches } from './batch'
import { mallEntries } from './mallEntries'

const [x, z, yaw] = mallEntries[3]
const center = -0.26

// The two signs and recessed entry share one procedural atlas. Plain lettering for the
// documented signs. The backing, trim, hexagons and light wells are solids.
function lettering(batch: Batches, y: number, day: boolean) {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 768
  const ctx = canvas.getContext('2d')!
  const metal = ctx.createLinearGradient(0, 0, 320, 320)
  metal.addColorStop(0, day ? '#d7dbe0' : '#8e909a')
  metal.addColorStop(0.5, day ? '#fffdfa' : '#b6b3ad')
  metal.addColorStop(1, day ? '#eae8e7' : '#898b92')
  ctx.fillStyle = metal
  ctx.fillRect(0, 0, 768, 350)
  ctx.fillStyle = '#202332'
  ctx.shadowColor = day ? '#32365099' : '#f8ffff'
  ctx.shadowBlur = day ? 4 : 13
  ctx.shadowOffsetX = day ? 3 : 0
  ctx.shadowOffsetY = day ? 7 : 0
  function line(text: string, base: number, width: number, size: number, weight: number, gap: number) {
    ctx.save()
    ctx.translate(384, base)
    ctx.font = weight + ' ' + size + 'px Arial, sans-serif'
    const widths = Array.from(text, (ch) => ctx.measureText(ch).width)
    const length = widths.reduce((a, b) => a + b) + gap * (text.length - 1)
    ctx.scale(width / length, 1)
    let left = -length / 2
    for (let i = 0; i < text.length; i++) {
      ctx.fillText(text[i], left, 0)
      left += widths[i] + gap
    }
    ctx.restore()
  }
  // Geometric double diamond on the center plaque, drawn as a single stroke.
  ctx.beginPath()
  ctx.moveTo(382, 65)
  for (const [a, b] of [
    [412, 42],
    [441, 65],
    [412, 88],
    [356, 42],
    [327, 65],
    [356, 88],
    [382, 65],
  ])
    ctx.lineTo(a, b)
  ctx.strokeStyle = '#202332'
  ctx.lineWidth = 8
  for (let i = 0; i < (day ? 1 : 3); i++) {
    ctx.stroke()
    line('GREAT MALL', 198, 616, 88, 500, 1.5)
    line('A SIMON CENTER', 256, 397, 40, 600, 4)
  }
  ctx.shadowBlur = ctx.shadowOffsetX = ctx.shadowOffsetY = 0
  ctx.fillStyle = day ? '#cf1944' : '#730924'
  ctx.fillRect(0, 350, 768, 98)
  ctx.fillStyle = '#fff9f3'
  line('ENTRY 4', 432, 712, 101, 500, 3)

  // Bake a dim perimeter and light falling from the strip fixtures on
  // the concrete. Placing this on the actual floor keeps the parallax.
  const wash = (u: number, v: number, r: number, color: string) => {
    const g = ctx.createRadialGradient(u, v, 0, u, v, r)
    g.addColorStop(0, color)
    g.addColorStop(1, color.slice(0, 7) + '00')
    ctx.fillStyle = g
    ctx.fillRect(u - r, v - r, 2 * r, 2 * r)
  }
  const strip = (values: string[], start: number, end: number) => {
    const grad = ctx.createLinearGradient(0, start, 0, end)
    values.forEach((color, i) => grad.addColorStop(i / (values.length - 1), color))
    ctx.fillStyle = grad
    ctx.fillRect(0, start, 768, end - start)
  }
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, 449, 768, 319)
  ctx.clip()
  strip(
    day ? ['#554f57', '#8c8182', '#a69991', '#d4c0a9'] : ['#694332', '#b37d53', '#936951', '#675352'],
    449,
    616,
  )
  for (const i of [-1, 0, 1])
    for (const j of [478, 521, 564]) wash(377 + 103 * i, j, 74, day ? '#ffdfab18' : '#ffd9966d')
  for (const i of [-1, 1]) wash(377 + 184 * i, 586, 43, '#180c1caf')
  for (let i = -2; i <= 2; i++) wash(367 + 62 * i, 604, 9, '#150913b5')
  for (const i of [535, 586]) wash(i, 600, 13, '#271d16bb')
  for (let i = 0; i < 9; i++) wash(99 + 23 * i, 467, 24, '#1a121886')
  strip(
    day
      ? ['#605c67', '#96919a', '#b5aca3', '#a49b92', '#736b71', '#746e72', '#504853']
      : ['#7c492b', '#bd885a', '#c58e65', '#a97851', '#794e3b', '#734937', '#472e2a'],
    617,
    768,
  )
  for (const i of [190, 380, 575]) wash(i, 696, 117, day ? '#fff9ec22' : '#ffbf6566')
  wash(380, 718, 108, day ? '#908a8055' : '#ffdd8ddf')
  for (const i of [0, 768]) wash(i, 702, 180, '#2a1c2da1')
  ctx.restore()
  // Reflected transom and warm hall behind the two sliding leaves.
  ctx.save()
  ctx.translate(771, 0)
  ctx.beginPath()
  ctx.rect(0, 0, 253, 244)
  ctx.clip()
  strip(
    day
      ? ['#222836', '#383e51', '#847677', '#403847', '#352e3b']
      : ['#b58158', '#f0c389', '#ffe6ae', '#b98361', '#f5cda0'],
    0,
    244,
  )
  for (let j = 0; j < 5; j++) {
    ctx.fillStyle = day ? '#938c83' : '#fff9dc'
    ctx.fillRect(20 + j * 18, 28 + j * 18, 210 - j * 36, 6 - j)
    for (const k of [-1, 1]) {
      const a = 125 + k * (110 - 20 * j)
      ctx.fillStyle = day ? '#343444' : '#936444'
      ctx.fillRect(a, 97 + j * 3, 14 - j * 2, 105 - 10 * j)
      ctx.fillStyle = day ? '#aa917d' : '#ffefd1'
      ctx.fillRect(a, 117 + j * 3, 18 - j * 3, 6)
    }
  }
  for (const a of [22, 158]) {
    ctx.fillStyle = '#e9fbff23'
    ctx.beginPath()
    ctx.moveTo(a, 0)
    ctx.lineTo(a + 34, 0)
    ctx.lineTo(a - 40, 244)
    ctx.lineTo(a - 74, 244)
    ctx.fill()
  }
  ctx.fillStyle = day ? '#c9c5bc' : '#ffeec6'
  ctx.fillRect(1, 185, 251, 3)
  ctx.restore()
  const texture = new T.CanvasTexture(canvas)
  texture.colorSpace = T.SRGBColorSpace
  texture.anisotropy = 4
  const positions: number[] = [],
    uv: number[] = []
  function plane(
    u: number,
    h: number,
    t: number,
    width: number,
    height: number,
    start: number,
    end: number,
    left = 2,
    right = 766,
    floor = false,
  ) {
    for (const [i, j] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 0],
      [1, 1],
      [0, 1],
    ]) {
      const offset = height * (j - 0.5)
      positions.push(u + width * (i - 0.5), floor ? h : h + offset, floor ? t - offset : t)
      uv.push((i ? right : left) / canvas.width, 1 - (j ? start : end) / canvas.height)
    }
  }
  plane(center, 8.82, 1.717, 7.44, 2.96, 16, 324)
  plane(center + 3.57, 5.09, 1.207, 2.05, 0.42, 353, 446)
  plane(0, 0.24, -2.46, 29.14, 8.55, 451, 614, 2, 766, true)
  plane(0, 2.71, -6.365, 29.16, 4.988, 619, 765)
  plane(center, 2.688, -6.315, 5.44, 4.92, 2, 241, 773, 1021)
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  const mesh = new T.Mesh(geo, new T.MeshBasicMaterial({ map: texture, toneMapped: false }))
  mesh.position.set(x, y, z)
  mesh.rotation.y = yaw
  mesh.userData.release = () => {
    texture.dispose()
    mesh.material.dispose()
  }
  batch.attach(mesh)
}

// Point-up hexagonal relief tiles, with a shaded return but no hidden rear.
// Instances at several depths catch the light differently on an oblique pass.
function relief(batch: Batches, y: number, day: boolean) {
  const pitch = 0.401,
    radius = pitch / Math.sqrt(3)
  const positions: number[] = [],
    shades: number[] = []
  function vertex(k: number, t: number, light: number) {
    const a = (k * Math.PI) / 3
    positions.push(Math.sin(a) * radius * 0.984, Math.cos(a) * radius * 0.984, t)
    shades.push(light, light, light)
  }
  for (let i = 1; i < 5; i++) {
    vertex(0, 1, 1)
    vertex(i + 1, 1, 1)
    vertex(i, 1, 1)
  }
  for (let i = 0; i < 6; i++) {
    const l = day ? [0.66, 0.47, 0.31, 0.28, 0.43, 0.73][i] : 1.66
    vertex(i, 0, l)
    vertex(i, 1, l)
    vertex(i + 1, 1, l)
    vertex(i, 0, l)
    vertex(i + 1, 1, l)
    vertex(i + 1, 0, l)
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(shades, 3))
  const mat = new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false })
  const key = 'greatMallRelief'
  batch.parts.set(key, { geo, mat })
  const cold = new T.Color('#d7f3ff'),
    rose = new T.Color('#ffa2a3')
  const palette = day
    ? ['#dedde1', '#edf0f4', '#fafaff', '#e7e8eb', '#faf9f5']
    : ['#7c7e87', '#a6a6ab', '#828694', '#bdb9b6', '#747484']
  const rings = [
    [-6.6, 10.13],
    [-7.06, 7.77],
    [-4.04, 9.02],
    [-3.66, 11.43],
    [1.41, 11.34],
    [3.24, 10.32],
    [3.27, 7.04],
    [4.61, 8.62],
    [5.27, 10.99],
    [6.54, 9.71],
    [6.85, 10.94],
  ]
  for (let row = -8; row <= 8; row++) {
    const h = 8.82 + row * 1.5 * radius
    for (let i = -19; i <= 19; i++) {
      const u = (i + (row & 1) * 0.5) * pitch
      if (Math.abs(u) > 7.66 || (Math.abs(u) < 3.59 && Math.abs(h - 8.82) < 1.3)) continue
      const n = Math.abs(Math.imul(i + row * 41, 139721) ^ Math.imul(i * row + 43, 731))
      if (n % 10 < 2) continue
      const tone = new T.Color(palette[(n >> 4) % 5])
      if (!day) {
        const distance = Math.min(...rings.map(([a, b]) => Math.hypot(u - a, h - b)))
        const border = Math.min(7.77 - Math.abs(u), 2.94 - Math.abs(h - 8.82))
        tone.lerp(cold, 0.54 * Math.exp(-border * 2.7))
        tone.lerp(rose, 0.82 * Math.exp(-Math.abs(distance - 0.42) * 4.6))
      }
      batch.shape(
        key,
        x + Math.cos(yaw) * (u + center) + Math.sin(yaw) * 1.22,
        y + h,
        z - Math.sin(yaw) * (u + center) + Math.cos(yaw) * 1.22,
        1,
        1,
        0.055 + 0.05 * ((n >> 6) % 3),
        '#' + tone.getHexString(),
        yaw,
      )
    }
  }
  // Open channels, each with a red front lip and a recessed luminous liner.
  const ring = new T.Shape(),
    hole = new T.Path()
  for (const [path, r] of [
    [ring, 0.46],
    [hole, 0.373],
  ] as const) {
    for (let j = 0; j <= 6; j++) {
      const a = (j * Math.PI) / 3
      if (j) path.lineTo(r * Math.sin(a), r * Math.cos(a))
      else path.moveTo(0, r)
    }
  }
  ring.holes.push(hole)
  const rim = new T.ExtrudeGeometry(ring, { depth: 1, bevelEnabled: false })
  batch.parts.set('greatMallRim', { geo: rim, mat: new T.MeshBasicMaterial({ toneMapped: false }) })
  for (const [u, h] of rings) {
    for (const front of [true, false]) {
      const t = front ? 1.504 : 1.389
      batch.shape(
        'greatMallRim',
        x + Math.cos(yaw) * (center + u) + Math.sin(yaw) * t,
        y + h,
        z - Math.sin(yaw) * (center + u) + Math.cos(yaw) * t,
        1,
        1,
        front ? 0.045 : 0.115,
        front ? '#ab1e3c' : day ? '#b17577' : '#ffb6bc',
        yaw,
      )
    }
  }
}

export function greatMallPortal(batch: Batches, y: number, day: boolean) {
  const add = batch.frame(x, y, z, yaw)
  const ice = day ? '#dde1e6' : '#bdc0c8'
  add('box', center, 8.83, 0.61, 16.65, 6.82, 1.13, '#7d8290')
  add('box', center, 8.83, 1.16, 16.15, 6.32, 0.123, day ? '#bec1cc' : '#fbffff', 0, true)
  for (const k of [-1, 1]) {
    add('box', center + 8.04 * k, 8.83, 1.22, 0.45, 6.73, 0.52, ice)
    add('box', center, 8.83 + 3.16 * k, 1.22, 15.66, 0.395, 0.52, ice)
    add('box', center + 7.81 * k, 8.83, 1.305, 0.041, 5.94, 0.244, '#f0fcff', 0, true)
    add('box', center, 8.83 + 2.97 * k, 1.305, 15.63, 0.048, 0.245, '#f0fcff', 0, true)
  }
  relief(batch, y, day)
  add('box', center, 8.82, 1.516, 7.56, 3.04, 0.35, day ? '#a7a7ae' : '#effaff', 0, true)
  add('box', center, 8.82, 1.675, 7.48, 3, 0.058, '#d4d2d1')
  add('box', center, 5.128, 0.73, 13.87, 0.553, 0.922, day ? '#cf1944' : '#980c32', 0, true)
  add('box', center, 5.399, 1.23, 14.34, 0.045, 0.27, day ? '#ae143d' : '#ff9cb1', 0, true)
  lettering(batch, y, day)
}
