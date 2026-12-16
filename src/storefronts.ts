import * as T from 'three'
import type { Batches } from './batch'
import type { Terrain } from './map'
import type { Flat } from './ground'
import { mallEntries } from './mallEntries'
import { halo, sign } from './signs'

const trim = '#f1d9b6',
  ink = '#353045',
  brass = '#edb768',
  warm = '#ffdfa0'
const tile = '#974e42',
  plaster = '#e7b889'
const red = '#b4243e',
  aqua = '#196d79',
  blue = '#1d4778'

// Window bays share a few instanced materials. Keep the recessed shelves,
// ceiling lights and reflections on the glass so distant displays cost one quad.
export function glazing(batch: Batches) {
  if (batch.parts.has('display0')) return
  const geo = new T.PlaneGeometry()
  for (let n = 0; n < 11; n++) {
    const c = document.createElement('canvas')
    c.width = 512
    c.height = 256
    const g = c.getContext('2d')!
    const paint = (color: string | CanvasGradient, x: number, y: number, w: number, h: number) => {
      g.fillStyle = color
      g.fillRect(x, y, w, h)
    }
    const door = n === 3
    const sky = g.createLinearGradient(0, 0, 0, 256)
    sky.addColorStop(0, '#3c3e5b')
    sky.addColorStop(0.36, n === 2 ? '#9a8996' : '#ffd79e')
    sky.addColorStop(0.65, '#584564')
    sky.addColorStop(1, '#887885')
    paint(sky, 0, 0, 512, 256)
    for (let j = 0; j < 4; j++) {
      const w = 90 - 17 * j
      for (let k = -4; k <= 4; k++) {
        paint('#fff6cd', 256 + k * w * 1.45 - w / 2, 19 + j * (29 - j * 3), w, 6 - j)
      }
    }
    const products = ['#cf7153', '#776290', '#e7ac4b', '#d78c89', '#cbd69a', '#8baaac', '#ffe3ba']
    // Aisle, checkout and display bays use different focal distances. The
    // sliding doors look into an unobstructed, softly lit central passage.
    for (let i = 0; i < 5 && n < 3; i++) {
      if (n === 1 && i > 1 && i < 4) continue
      const x = 112 * i - 20 + n * 7,
        y = 102 + (i % 2) * 19
      paint('#342f47', x, y, 92, 202 - y)
      for (let j = 0; j < 4; j++) {
        for (let k = 0; k < 11; k++) {
          const h = 6 + ((i * k + n + j) % 8)
          paint(
            products[(n * i + j * 3 + (k >> 1)) % products.length],
            x + 4 + k * 8,
            y + 16 + j * 18 - h,
            7,
            h,
          )
        }
        paint('#d29878', x, y + 17 + j * 18, 92, 2)
      }
    }
    if (n === 1 || n === 2) {
      // Hanging promotions and a low counter under the windows.
      const x = n === 1 ? 275 : 71
      paint('#342f47', x - 1, 0, 2, 47)
      paint(n === 1 ? '#dd5536' : '#32786c', x - 35, 47, 70, 84)
      paint('#ffc766', x - 30, 57, 60, 6)
      paint('#ffefc9', x - 22, 71, 44, 12)
      paint('#ffefc9', x - 22, 88, 43, 4)
      paint('#ffefc9', x - 18, 98, 36, 4)
      paint('#8d584b', 155, 178, 225, 78)
      paint('#e5af84', 151, 172, 233, 8)
    } else if (n === 4 || n === 5) {
      // Garment rails and pendant shades in the outlet windows.
      paint('#382b41', 0, 70, 512, 186)
      for (let i = 0; i < 4; i++) {
        const x = i * 128
        paint(n === 4 ? '#64556a' : '#ab7852', x + 6, 78, 116, 157)
        paint('#63454d', x + 6, 155, 116, 80)
        paint('#29273b', x + 12, 127, 104, 4)
        for (let j = 0; j < 7; j++) {
          paint(products[(i + Math.floor(j / 3) + n) % 7], x + 17 + j * 13, 133, 12, 43 + (j % 3) * 4)
        }
        paint('#34283a', x + 61, 0, 4, 92)
        paint('#f0a959', x + 50, 80, 26, 13)
        paint('#fff2c9', x + 47, 90, 32, 6)
      }
    } else if (n >= 8) {
      // Cafe windows. Alternating booths, pendant lights, menu boards
      // and pastry cases behind the same tinted storefront glass.
      paint(n === 8 ? '#88523b' : '#52404b', 0, 62, 512, 198)
      for (let j = 0; j < 14; j++) paint('#ffd4ad22', j * 38, 63, 3, 120)
      for (let j = 0; j < 3; j++) {
        const x = 16 + j * 165
        paint('#422c38', x, 72, 144, 71)
        paint(n === 10 ? '#204942' : '#282e3b', x + 3, 75, 138, 65)
        paint('#ffb769', x + 13, 81, 64, 5)
        for (let i = 0; i < 5; i++) {
          paint('#ebcf9d', x + 13, 92 + 9 * i, 54 + ((i * j * 41) % 45), 3)
          paint('#ffb679', x + 115, 92 + 9 * i, 15, 3)
        }
        const u = x + (n === 9 ? 33 : 104)
        paint('#272033', u, 0, 3, 68)
        const halo = g.createRadialGradient(u, 67, 2, u, 67, 61)
        halo.addColorStop(0, '#ffc669e6')
        halo.addColorStop(1, '#ffa34600')
        g.fillStyle = halo
        g.fillRect(u - 61, 7, 122, 122)
        paint('#a6422e', u - 14, 49, 31, 20)
        paint('#ffeaad', u - 14, 65, 31, 8)
      }
      if (n === 9) {
        paint('#ac764c', 0, 151, 512, 108)
        paint('#3e3947', 16, 156, 480, 93)
        for (let j = 0; j < 3; j++) {
          paint('#ffdfa1', 18, 157 + j * 30, 476, 4)
          for (let i = 0; i < 21; i++) paint(products[(i + j * 4) % 7], 26 + i * 22, 170 + 30 * j, 19, 12)
        }
      } else
        for (let j = 0; j < 3; j++) {
          const x = 9 + j * 167
          paint('#402537', x + 47, 194, 55, 62)
          paint('#df9961', x + 3, 184, 151, 11)
          paint('#fff3cc', x + 50, 163, 12, 21)
          paint('#be4938', x + 67, 170, 8, 14)
          for (const u of [x, x + 124]) {
            paint('#3c2837', u, 162, 30, 94)
            paint(n === 8 ? '#b04136' : '#347376', u + 4, 168, 22, 88)
          }
        }
    } else if (door || n === 6 || n === 7) {
      // Receding mall concourse and alternating lit shop windows beyond.
      paint('#473c55', 0, 83, 512, 96)
      for (let k = -3; k <= 3; k++) {
        paint(k % 2 ? '#916959' : '#d39566', 227 + k * 80, 99, 58, 72)
        paint('#ffe7ab', 228 + k * 80, 107, 56, 6)
        paint('#534159', 230 + k * 80, 124, 52, 47)
        paint('#513c52', 255 + k * 80, 171, 3, 42)
      }
      for (const x of n === 6 ? [115, 398] : [42, 461]) {
        paint('#87595a', x - 17, 0, 34, 204)
        paint('#ecbd88', x - 17, 0, 14, 204)
        paint('#ebaf72', x - 28, 77, 56, 8)
      }
      paint('#544c62', 0, 216, 512, 3)
      paint('#544c62', 0, 239, 512, 5)
    }
    paint(n === 2 || n === 7 ? '#27334da6' : '#513e665e', 0, 0, 512, 256)
    g.fillStyle = '#f7d6da21'
    for (const x of [120, 192, 420]) {
      g.beginPath()
      g.moveTo(x, 0)
      g.lineTo(x + 44, 0)
      g.lineTo(x - 85, 256)
      g.lineTo(x - 129, 256)
      g.fill()
    }
    if (door) {
      paint('#29283d', 0, 44, 512, 11)
      paint('#fad077', 0, 167, 512, 4)
      for (const x of [208, 296]) {
        paint('#fff1bf', x - 9, 110, 26, 22)
        paint('#b52949', x - 6, 115, 20, 11)
        paint('#3b2e47', x + 3, 146, 4, 44)
      }
    }
    for (let i = 0; i <= 4; i++) {
      paint('#323147', i * 128 - 3, 0, 6, 256)
      paint('#a09696', i * 128, 0, 1, 256)
    }
    paint('#29263a', 0, 0, 512, 7)
    paint('#29263a', 0, 248, 512, 8)
    const map = new T.CanvasTexture(c)
    map.colorSpace = T.SRGBColorSpace
    map.anisotropy = 4
    batch.parts.set('display' + n, { geo, mat: new T.MeshBasicMaterial({ map }) })
  }
}

// All frontages use the exterior wall as their datum, with positive local Z
// pointing out to the drop-off lane. Coordinates are on the mapped footprints.
export type Block = (x: number, z: number, w: number, d: number, yaw?: number) => void
export function storefronts(batch: Batches, map: Terrain, decor: Flat, block: Block) {
  glazing(batch)
  function front(x: number, z: number, yaw: number, sidewalk = 1.86) {
    const y = map.height(x, z)
    const c = Math.cos(yaw),
      s = Math.sin(yaw)
    const pos = (u: number, d: number): [number, number] => [x + u * c + d * s, z - u * s + d * c]
    const add = batch.frame(x, y, z, yaw)
    function face(
      u: number,
      h: number,
      d: number,
      w: number,
      rise: number,
      text: string,
      bg: string,
      fg = '#fff2ce',
    ) {
      const [a, b] = pos(u, d)
      sign(batch, a, y + h, b, yaw, w, rise, text, bg, fg, 'bold', false)
    }
    function light(u: number, h: number, d: number, size = 5) {
      const [a, b] = pos(u, d)
      halo(batch, a, y + h, b, size, '#ffbc78', 0.31)
      decor.lights.push([...pos(u, d + 0.6), size + 1.2])
    }
    function windows(
      w: number,
      count: number,
      doors: number[] = [Math.floor(count / 2)],
      bays = [6, 4, 7, 5],
    ) {
      block(...pos(0, sidewalk / 2), w, sidewalk, yaw)
      // Step the footway with the terrain. Keep the red fire lane edge out of
      // the through-aisle even where Town Center's frontage narrows.
      const slabs = Math.ceil(w / 3.5)
      for (let i = 0; i < slabs; i++) {
        const u = w * ((i + 0.5) / slabs - 0.5)
        const level = map.height(...pos(u, sidewalk)) - y
        add('box', u, level - 0.17, sidewalk / 2, w / slabs - 0.02, 0.55, sidewalk, '#bcaea0')
        add('box', u, level + 0.025, sidewalk, w / slabs - 0.01, 0.16, 0.12, '#b0433e')
      }
      const pitch = w / count
      add('box', 0, 1.4, 0.08, w, 4.64, 0.3, ink)
      for (let i = 0; i < count; i++) {
        const u = (i + 0.5) * pitch - w / 2
        const door = doors.includes(i)
        const [a, b] = pos(u, 0.28)
        const base = map.height(a, b) - y + (door ? 0.08 : 0.48)
        batch.shape(
          'display' + (door ? 3 : bays[i % bays.length]),
          a,
          y + (3.62 + base) / 2,
          b,
          pitch - 0.06,
          3.62 - base,
          1,
          '#fff',
          yaw,
        )
        if (!door) add('box', u, base - 0.48, 0.23, pitch, 0.96, 0.21, '#977769')
        else {
          add('box', u, 3.66, 0.55, pitch, 0.15, 0.83, warm, 0, true)
          light(u, 3.4, 1.4)
          for (const k of [-1, 1]) {
            add('cylinder', u + k * pitch * 0.47, base + 0.32, sidewalk - 0.3, 0.18, 0.94, 0.18, '#b54b3c')
            add('cylinder', u + k * pitch * 0.47, base + 0.69, sidewalk - 0.3, 0.19, 0.08, 0.19, '#fff0b1')
          }
        }
      }
      add('box', 0, 3.79, 1.01, w + 0.15, 0.27, 2.33, ink)
      add('box', 0, 3.74, 2.2, w + 0.15, 0.075, 0.09, '#f5bc79', 0, true)
    }
    function pillar(u: number, h: number, d = 1.5, w = 0.48, color = trim) {
      block(...pos(u, d), w + 0.15, w + 0.15, yaw)
      add('box', u, (h - 1.4) / 2, d, w, h + 1.4, w, color)
      add('box', u, -0.1, d, w + 0.18, 2.1, w + 0.18, '#aa7865')
      add('box', u, 0.98, d, w + 0.24, 0.11, w + 0.24, trim)
      add('box', u, h - 0.22, d, w + 0.24, 0.28, w + 0.24, color)
    }
    function highSign(text: string, w: number, rise: number, h: number, bg: string, fg = '#ffedd0', u = 0) {
      add('box', u, h, 0.57, w + 0.42, rise + 0.34, 1.4, ink)
      face(u, h, 1.29, w, rise, text, bg, fg)
    }
    function arcade(w: number, labels: string[], tone = tile) {
      const pitch = w / labels.length
      const bays = Math.max(1, Math.round(pitch / 7))
      windows(
        w,
        bays * labels.length,
        labels.map((_, i) => i * bays + Math.floor(bays / 2)),
      )
      add('box', 0, 4.96, 1.04, w, 2.12, 2.28, tone)
      add('box', 0, 6.02, 1.05, w + 0.17, 0.18, 2.56, trim)
      for (let i = 0; i <= labels.length; i++) {
        const u = -w / 2 + i * pitch
        pillar(u, 3.8)
        if (i < labels.length) face(u + pitch / 2, 4.93, 2.21, pitch - 0.42, 1.64, labels[i], tone)
      }
    }
    // Extrude the actual arch profile, with separate head and underside edges.
    function arch(u: number, h: number, d: number, w: number, rise: number, band: number, color: string) {
      const shape = new T.Shape()
      shape.moveTo(-w / 2, 0)
      shape.quadraticCurveTo(0, rise * 2, w / 2, 0)
      shape.lineTo(w / 2, band)
      shape.quadraticCurveTo(0, rise * 2 + band, -w / 2, band)
      shape.closePath()
      const [a, b] = pos(u, d)
      const mesh = new T.Mesh(
        new T.ExtrudeGeometry(shape, { depth: 0.32, bevelEnabled: false, curveSegments: 24 }),
        new T.MeshLambertMaterial({ color }),
      )
      mesh.position.set(a, y + h, b)
      mesh.rotation.y = yaw
      batch.attach(mesh)
    }
    function carts(u: number, color: string) {
      // Tapered stack of carts nested under the eave.
      const center = sidewalk * 0.5 + 0.13
      const ground = map.height(...pos(u, center)) - y + 0.1
      for (let i = 0; i < 7; i++) {
        const v = u + i * 0.28
        for (const side of [-1, 1]) {
          const d = center + side * 0.29
          add('box', v, ground + 0.56, d, 0.04, 0.77, 0.04, '#b9b9bf')
          add('box', v, ground + 0.1, d, 0.13, 0.19, 0.09, ink)
        }
        add('box', v, ground + 0.97, center, 0.06, 0.07, 0.68, color)
      }
      for (const h of [0.21, 0.5, 0.8]) {
        add('box', u + 1.22, ground + h, center, 2.53, 0.044, 0.65, '#a9aab6')
      }
    }
    function wing(side: number, width: number, accent: string, foodCourt: boolean) {
      const u = side * (16 + width / 2)
      // Score the precast backing and run the canopy back to the portal.
      add('box', u, 4.32, 0.01, width, 9.87, 0.23, '#c6a892')
      add('box', u, 8.27, 0.22, width, 0.18, 0.3, trim)
      add('box', u, 4.12, 0.68, width, 0.22, 1.66, ink)
      add('box', u, 3.97, 1.02, width, 0.08, 1.12, warm, 0, true)
      add('box', u, 0.22, 0.14, width, 1.42, 0.35, '#996858')
      const panels = Math.round(width / 7.4)
      const pitch = width / panels
      for (let j = 0; j < panels; j++) {
        const a = side * (16 + pitch * (j + 0.5))
        add('box', a, 2.42, 0.15, pitch - 0.47, 3.17, 0.29, ink)
        const [tx, tz] = pos(a, 0.31)
        batch.shape('display' + [7, 4, 6, 5][j % 4], tx, y + 2.42, tz, pitch - 0.62, 2.94, 1, '#fff', yaw)
        add('box', a + (side * pitch) / 2, 4.08, 0.29, 0.39, 9.38, 0.61, trim)
        add('box', a, 5.91, 0.16, pitch - 1.04, 2.43, 0.19, '#9c7971')
        add('box', a, 5.91, 0.25, pitch - 1.31, 2.15, 0.14, '#c7a589')
        if (j === 0 || j % 3 === 2) {
          add('box', a, 6.31, 0.46, 1.21, 3.66, 0.16, accent)
          for (const v of [5.31, 5.69, 6.07]) add('box', a, v, 0.56, 0.95, 0.15, 0.1, trim)
          add('box', a, 8.24, 0.57, 1.45, 0.22, 0.64, ink)
          add('box', a, 8.09, 0.66, 1.19, 0.12, 0.52, warm, 0, true)
        }
      }
      if (foodCourt) highSign('DINING  PAVILION', 19.6, 2.26, 6.21, accent, '#fff1cb', u)
    }
    return { add, face, light, pillar, highSign, windows, arcade, arch, carts, wing }
  }

  // Ocean's broad, curved former supermarket roof and two-color channel letters.
  const ocean = front(82.41, 26.49, -1.2982, 2.38)
  ocean.windows(49, 9, [3, 5], [2, 0, 7, 3, 1, 3, 2, 6, 0])
  ocean.add('box', 0, 5.51, 0.82, 49.5, 3.2, 2.01, '#91a9ac')
  ocean.add('box', 0, 4.12, 1.28, 49.8, 0.45, 2.12, aqua)
  ocean.arch(0, 4.36, 1.83, 49.6, 4.15, 2.39, trim)
  ocean.arch(0, 6.75, 1.89, 49.75, 4.15, 0.22, aqua)
  ocean.add('box', 0, 6.8, 1.64, 28, 4.93, 1.1, '#ead4b8')
  ocean.face(0, 7.88, 2.22, 27.9, 2.72, '海洋   O C E A N', '#fff1cf', '#164d8b')
  ocean.face(0, 5.47, 2.22, 27.9, 2.12, 'S U P E R M A R K E T', '#fff1cf', red)
  for (const k of [-1, 1]) {
    ocean.pillar(k * 24, 6.72, 1.18, 0.76)
    ocean.pillar(k * 13.61, 3.85)
    ocean.carts(k * 17.6 - 1, aqua)
    ocean.light(k * 8.7, 4.02, 2.34)
  }
  front(98.39, 73.1, -1.2982).arcade(
    48.1,
    ['KIM LEE', 'VICTORIA LIQUORS', 'Y-LINH SANDWICHES', 'PURE WATER'],
    aqua,
  )
  front(124.17, 91.3, 0.2702).arcade(38.6, ['TRUE CUTS', 'VICTORIA LAUNDRY'], blue)

  // Beresford Square. The former Marina Grocery and CVS share an offset retail strip and brown roof.
  const marina = front(-1490.11, 268.86, 1.943, 2.24)
  marina.windows(57.5, 9, [2, 6], [1, 7, 3, 0, 2, 1, 3, 0, 7])
  marina.add('box', 0, 4.24, 1.17, 58, 0.64, 2.44, '#725446')
  marina.add('hip', 0, 4.55, 0, 58.4, 3.38, 5.1, '#705054')
  for (let j = 0; j < 9; j++) {
    marina.add('box', 0, 4.58 + j * 0.36, 2.54 - j * 0.274, 58 - j * 2.88, 0.08, 0.11, '#523f43')
  }
  marina.add('box', 0, 6.86, 1, 33, 4.67, 2.64, '#c6a484')
  marina.add('hip', 0, 9.18, 0, 34.5, 1.08, 5.6, '#795051')
  marina.face(0, 7.93, 2.36, 32.9, 2.11, 'H A S H I   M A R K E T', '#ffedcd', red)
  marina.face(0, 5.75, 2.36, 32.9, 2.27, 'J A P A N E S E   G R O C E R Y', '#ffedcd', red)
  for (const k of [-1, 1]) {
    for (const u of [3.2, 9.6, 16, 22.4, 28.55]) marina.pillar(k * u, 3.79)
    marina.carts(k * 18.5 - 1, red)
    marina.light(k * 11, 4.5, 2.71, 6)
    for (let i = 0; i < 3; i++) {
      const u = k * (5 + i * 1.26)
      marina.add('box', u, 0.41, 1.02, 1.16, 0.94, 1.02, '#926342')
      marina.add('box', u, 0.9, 1.02, 1.04, 0.14, 0.94, ['#c75b39', '#94ad45', '#eda04c'][i])
      marina.add('box', u, 0.74, 1.54, 0.42, 0.17, 0.04, '#ffefc2')
    }
  }
  front(-1519.38, 199.91, 1.9856).arcade(51.7, ['CHASE', 'CVS pharmacy'], '#a5263c')
  front(-1543.48, 154.88, 1.9886).arcade(48.6, ['HANGSANG TOFU', 'CLEANERS', 'MOUNTAIN MIKE’S'], '#764d40')
  front(-1508.11, 234.42, 1.9981).arcade(18.8, ['SIMPLE HAIR'], '#635161')
  front(-1467.64, 316.91, 1.9871).arcade(18.8, ['SHERWIN-WILLIAMS'], '#275284')

  // Milpitas Town Center. Arches, hipped tile towers and a raised central parapet.
  const safe = front(-1182.63, 73.39, 1.0442, 1.14)
  safe.windows(70.75, 11, [2, 8], [0, 2, 3, 6, 1, 7])
  safe.add('box', 0, 6, 0.44, 70.9, 4.22, 1.7, plaster)
  for (const k of [-1, 1]) {
    safe.add('box', k * 29.54, 8.1, 0.98, 12.12, 0.28, 2.52, trim)
    safe.add('hip', k * 29.54, 8.22, 0, 12.13, 2.02, 5.4, tile)
  }
  safe.add('box', 0, 8.97, 0, 28, 5.92, 4.45, '#e9c59a')
  safe.add('box', 0, 11.84, 0, 28.7, 0.29, 4.92, trim)
  safe.add('box', 0, 11.38, 0, 28.32, 0.18, 4.76, '#b98666')
  safe.face(0, 9.25, 2.25, 26.6, 3.61, 'S A F E W A Y', '#f4d4aa', red)
  safe.face(-28, 6.35, 1.32, 12, 1.68, 'PHARMACY', '#f4d4aa', red)
  safe.face(28, 6.35, 1.32, 12, 1.68, 'BAKERY', '#f4d4aa', red)
  for (const k of [-1, 1]) {
    const u = k * 19.3
    safe.add('box', u, 7.72, 0, 9.2, 7.57, 3.28, plaster)
    safe.add('box', u, 11.41, 0, 9.7, 0.43, 4.08, trim)
    safe.add('hip', u, 11.58, -1.56, 10.2, 2.73, 9.11, tile)
    safe.add('box', u, 7.41, 1.67, 6.5, 6.91, 0.2, '#826659')
    for (let j = -2; j <= 2; j++) safe.add('box', u + j * 1.13, 7.5, 1.85, 0.9, 5.96, 0.23, '#485068')
    safe.arch(u, 8.87, 1.95, 6.49, 1.75, 0.42, trim)
    safe.carts(k * 25 - 1, red)
    safe.light(u, 4.02, 2.34)
  }
  for (let i = -4; i <= 4; i++) {
    const u = 7.72 * i
    safe.arch(u, 3.97, 1.09, 7.72, 1.35, 0.41, trim)
    safe.pillar(u - 3.86, 4.12, 0.79, 0.52, plaster)
  }
  safe.pillar(34.74, 4.12, 0.79, 0.52, plaster)

  // The six public entrance bays wrap the former assembly plant. Each sits
  // against the mapped perimeter, facing the adjacent loop or parking aisle.
  const wingSpans = [
    [52, 41],
    [35, 39],
    [53, 15],
    [47, 53],
    [43, 17],
    [12, 47],
  ]
  mallEntries.forEach(([x, z, yaw, color], i) => {
    const f = front(x, z, yaw)
    f.windows(29.2, 5, [1, 2, 3], [6, 3, 3, 3, 7])
    f.wing(-1, wingSpans[i][0], color, i === 3)
    f.wing(1, wingSpans[i][1], color, false)
    f.add('box', 0, 7.2, 0.35, 29.4, 6.56, 1.2, '#2f3c52')
    for (let k = -6; k <= 6; k++) {
      f.add('box', k * 2.18, 6.12, 1.02, 2.07, 4.32, 0.18, k % 3 ? '#617087' : '#798298', 0, true)
      f.add('box', k * 2.18, 6.18, 1.14, 2.15, 0.13, 0.22, ink)
    }
    f.add('box', 0, 11.08, 0.3, 31.4, 5.74, 3.92, '#d6b394')
    f.add('box', 0, 13.97, 0.4, 32.2, 0.21, 4.47, trim)
    f.add('box', 0, 8.17, 1.31, 30.8, 0.19, 2.58, brass)
    f.add('box', 0, 4.11, 2.03, 30.1, 0.38, 4.31, ink)
    f.add('box', 0, 4.42, 2.04, 30.2, 0.3, 4.4, color)
    f.add('box', 0, 4.27, 4.27, 30.2, 0.08, 0.08, warm, 0, true)
    f.face(0, 10.69, 2.28, 25.6, 3.83, 'G R E A T  M A L L', '#f2d4b4', '#222338')
    f.add('box', 0, 6.21, 1.63, 12.5, 2.73, 0.96, ink)
    f.face(0, 6.21, 2.13, 12.28, 2.53, 'ENTRY   ' + (i + 1), color)
    for (const k of [-1, 1]) {
      f.pillar(k * 15.25, 13.76, 0.83, 1.68, trim)
      f.add('box', k * 15.25, 7.41, 1.72, 0.89, 12.1, 0.17, color)
      f.add('box', k * 15.25, 7.41, 1.84, 0.11, 11.67, 0.1, warm, 0, true)
      f.light(k * 12.53, 4.58, 3.83)
    }
  })
  // The large anchors break up long runs of solid precast wall. Their store
  // names are drawn with the game's lettering, independent of any logo art.
  const anchors = [
    [-1353.91, 2087.98, -1.1538, 54, 'KOHL’S', '#374345'],
    [-1303.26, 2297.52, -1.1505, 38, 'DICK’S SPORTING GOODS', '#285449'],
    [-942.26, 2320.37, 0.4145, 38, 'BURLINGTON', '#ae3243'],
    [-947.47, 2456.67, 0.4106, 49, 'MARSHALLS', '#2a517d'],
    [-1008.79, 2514.25, 0.409, 34, 'OLIVE GARDEN', '#375846'],
    [-1225.85, 1902.17, -2.7288, 45, 'DAVE & BUSTER’S', '#b04a26'],
  ] as const
  for (const [x, z, yaw, w, name, color] of anchors) {
    const f = front(x, z, yaw)
    f.windows(w, 7)
    f.add('box', 0, 6.6, 0.27, w, 5.25, 0.85, '#e3c6a4')
    f.add('box', 0, 9.33, 0.42, w + 0.35, 0.32, 1.22, color)
    f.highSign(name, Math.min(w - 6, 12 + name.length * 1.19), 3.35, 6.85, color)
    for (const k of [-1, 1]) {
      f.pillar(k * (w / 2 - 0.56), 9.45, 0.89, 0.9, trim)
    }
  }
  const cinema = front(-1294.21, 1960.79, 0.416)
  cinema.windows(24, 5, [1, 2, 3])
  cinema.add('box', 0, 7, 0, 24.5, 6.2, 1.64, '#42334e')
  cinema.highSign('CENTURY  20', 22.5, 3.41, 7.81, '#842649')
  cinema.add('box', 0, 4.91, 1.18, 25, 1.96, 3.53, ink)
  cinema.face(0, 4.91, 2.97, 23.9, 1.17, 'N O W   S H O W I N G    •    X D', warm, ink)
  for (let i = -25; i <= 25; i++) {
    for (const h of [4.18, 5.66]) cinema.add('box', i * 0.47, h, 2.98, 0.18, 0.18, 0.14, warm, 0, true)
  }
  const ranch = front(-2890.25, 1420.88, -1.1432)
  ranch.windows(60, 9, [3, 5], [7, 2, 0, 3, 1, 3, 6, 1, 0])
  ranch.add('box', 0, 5.31, 0.34, 61, 2.77, 1.54, aqua)
  ranch.add('hip', 0, 6.64, 0.02, 62, 1.65, 4.48, '#306454')
  ranch.highSign('99 RANCH MARKET', 24, 2.48, 5.26, '#a72b3f')
  for (const k of [-1, 1]) {
    ranch.pillar(k * 14.5, 6.62, 1.23, 0.53)
    ranch.carts(k * 19 - 1, red)
    ranch.face(k * 21.1, 5.26, 1.29, 10.7, 2.04, '大 華 超 市', aqua)
  }
}
