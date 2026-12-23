import * as T from 'three'
import type { Vehicle } from '../vehicles'
import { batch, mesh, vec } from '../cars/surface'
import { gt310Wheel, gt310Badge, gt310Suede } from './gt310'
import { sti04Wheel, sti04Badge } from './sti04'

type ID = Vehicle['id']
type Outline = number[][]
const sides = [-1, 1]
const tau = 2 * Math.PI
const sportBMW = (id: ID) => id === 'e46' || id === 'e90' || id === 'z3m'

// The leather unwrap starts at the bottom. The folded seam follows the
// inside edge of the grip, so both stitches and dimples rotate with the rim.
function leather(id: ID) {
  const sheet = document.createElement('canvas')
  sheet.width = 1024
  sheet.height = 128
  const g = sheet.getContext('2d')!
  const m = sportBMW(id)
  const color = id === 'crown' ? '#55545a' : id === 'r1s' ? '#29282a' : id === 'prius' ? '#474951' : '#2b2d36'
  g.fillStyle = color
  g.fillRect(0, 0, 1024, 128)
  let seed = 317
  for (let i = 0; i < 26000; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    g.fillStyle = seed & 1 ? '#eee8ff12' : '#00000035'
    g.fillRect((seed >>> 16) % 1024, (seed >>> 5) % 128, 1, 1)
  }
  if (!['tundra', 'prius', 'r1s', 'crown', 'z06', 'nsx91'].includes(id)) {
    for (const x of [148, 660]) {
      for (let y = 0; y < 128; y += 6) {
        for (let j = 0; j < 36; j++) {
          const u = x + j * 6 + (y % 12 === 0 ? 0 : 3)
          g.fillStyle = '#53555a'
          g.fillRect(u, y + 1, 2, 2)
          g.fillStyle = '#0d0d17'
          g.fillRect(u, y, 2, 2)
        }
      }
      for (const edge of [x - 4, x + 221]) {
        g.fillStyle = '#0b0b13'
        g.fillRect(edge, 0, 2, 128)
        g.fillStyle = '#50515a'
        g.fillRect(edge - 1, 0, 1, 128)
      }
    }
  }
  if (id === 'gt310') gt310Suede(g)
  g.fillStyle = '#11111b'
  g.fillRect(0, 77, 1024, 4)
  g.lineWidth = 2.12
  g.lineCap = 'round'
  const seam = id === 'frs' || id === 'miata' ? '#f5574b' : id === 'r1s' ? '#bd8662' :
    id === 'evo9' ? '#966262' : id === 'z06' ? '#75737c' : '#87879a'
  for (let i = 0; i < 128; i++) {
    const u = 8 * i
    g.strokeStyle = m ? ['#47a9ea', '#696fee', '#ee4c51'][i % 3] : seam
    if (id === 'sti04') g.strokeStyle = '#e3415a'
    g.beginPath()
    g.moveTo(u, 75)
    g.lineTo(u + 5, 83)
    g.moveTo(u + 1, 74)
    g.lineTo(u + 6, 74)
    g.stroke()
  }
  const map = new T.CanvasTexture(sheet)
  map.colorSpace = T.SRGBColorSpace
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.anisotropy = 4
  return new T.MeshStandardMaterial({ map, roughness: 0.63, side: T.DoubleSide })
}

// Oval cross sections and local palm swells make the two thumb rests
// part of the rim rather than separate blocks. Coordinates below are mm.
function grip(id: ID) {
  const geometry = new T.PlaneGeometry(1, 1, 112, 16)
  const p = geometry.attributes.position,
    uv = geometry.attributes.uv
  const base =
    id === 'crown'
      ? 14.4
      : id === 'evo9'
        ? 18
        : id === 'miata'
          ? 15
          : id === 'tundra' || id === 'e90'
            ? 19
            : id === 'e46'
              ? 18
              : 16.8
  const flat = id === 'r1s' ? 13 : id === 'prius' ? 12 : id === 'etron' ? 8 : 0
  for (let i = 0; i < p.count; i++) {
    const a = tau * uv.getX(i) - Math.PI / 2,
      b = tau * uv.getY(i)
    const palm = Math.exp(-(((Math.sin(a) - 0.322) / 0.141) ** 2)) *
      (sportBMW(id) ? 8.2 : id === 'evo9' ? 7.9 : id === 'z06' ? 6 : 4.3)
    const r = 180 - base - palm + Math.cos(b) * (base + palm)
    const u = Math.max(0, -Math.sin(a))
    p.setXYZ(i, Math.cos(a) * r, Math.sin(a) * r + flat * u ** 12, (base + 2 + palm * 0.48) * Math.sin(b))
  }
  geometry.computeVertexNormals()
  // Average the coincident normals at both UV cuts.
  const n = geometry.attributes.normal
  function weld(i: number, j: number) {
    const v = vec(n.getX(i) + n.getX(j), n.getY(i) + n.getY(j), n.getZ(i) + n.getZ(j)).normalize()
    n.setXYZ(i, v.x, v.y, v.z)
    n.setXYZ(j, v.x, v.y, v.z)
  }
  for (let i = 0; i <= 112; i++) weld(i, i + 113 * 16)
  for (let j = 0; j <= 16; j++) weld(j * 113, j * 113 + 112)
  return geometry
}

// The emblem and control legends share a tiny, locally drawn texture.
function faceArt(spec: Vehicle) {
  const sheet = document.createElement('canvas')
  sheet.width = sheet.height = 512
  const c = sheet.getContext('2d')!,
    { id } = spec
  const silver = c.createLinearGradient(0, 64, 0, 310)
  silver.addColorStop(0, '#fbfcff')
  silver.addColorStop(0.48, '#aeb3be')
  silver.addColorStop(0.54, '#fdf6ed')
  silver.addColorStop(1, '#9295a3')
  c.save()
  c.translate(192, 192)
  c.lineCap = 'round'
  c.lineJoin = 'round'
  c.lineWidth = 15
  c.strokeStyle = silver
  c.fillStyle = silver
  c.textAlign = 'center'
  const oval = (x: number, y: number, w: number, h: number) => {
    c.beginPath()
    c.ellipse(x, y, w, h, 0, 0, tau)
    c.stroke()
  }
  if (spec.make === 'BMW') {
    c.fillStyle = '#0d1018'
    oval(0, 0, 174, 174)
    c.fill()
    for (let k = 0; k < 4; k++) {
      c.fillStyle = k % 2 === 0 ? '#1c9cec' : '#fbfbff'
      c.beginPath()
      c.moveTo(0, 0)
      c.arc(0, 0, 113, (k * Math.PI) / 2, ((k + 1) * Math.PI) / 2)
      c.fill()
    }
    c.lineWidth = 4
    oval(0, 0, 114, 114)
    c.font = 'bold 43px Arial'
    for (let k = 0; k < 3; k++) {
      c.save()
      c.rotate((k - 1) * 0.75)
      c.fillText('BMW'[k], 0, -125)
      c.restore()
    }
  } else if (id === 'nsx91') {
    // Low relief wordmark moulded into the pad. Draw the highlight just
    // below its dark impression. The same UV sheet supplies the horn keys.
    c.scale(1.22, 1)
    for (const dy of [5, 0]) {
      c.fillStyle = dy ? '#858491' : '#11111a'
      c.font = 'bold 65px Arial'
      c.fillText('ACURA', 0, 18 + dy)
      c.font = 'bold 27px Arial'
      c.fillText('S R S', 0, 127 + dy)
    }
  } else if (id === 'sti04') {
    sti04Badge(c)
  } else if (id === 'evo9') {
    for (let i = 0; i < 3; i++) {
      c.fill(new Path2D('M0 0 L -52 -86 L0 -171 L52 -86 Z'))
      c.rotate(tau / 3)
    }
  } else if (id === 'z06') {
    // Locally drawn crossed flags, checkered field and gold bow tie.
    c.lineWidth = 12
    for (const s of sides) {
      c.save()
      c.scale(s, 1)
      c.stroke(new Path2D('M-21 127 L91 -116'))
      const flag = new Path2D('M90 -116 Q139 -86 185 -114 L144 -17 Q94 25 42 -12 Z')
      c.fillStyle = s < 0 ? '#ece9dc' : '#c62331'
      c.fill(flag)
      c.lineWidth = 7
      c.stroke(flag)
      c.clip(flag)
      if (s < 0) {
        c.transform(1, 0, -0.43, 1, 0, 0)
        c.fillStyle = '#11121b'
        for (let i = 0; i < 6; i++)
          for (let j = 0; j < 5; j++) if ((i + j) % 2 === 0) c.fillRect(36 + i * 24, -119 + j * 24, 24, 24)
      } else {
        c.fillStyle = '#ffcb44'
        c.fill(new Path2D('M94 -81 h36 v11 h25 l-9 18 h-16 v10 h-36 v-10 h-24 l9 -18 h15 Z'))
      }
      c.restore()
    }
  } else if (id === 'crown') {
    oval(0, 0, 173, 78)
    c.fillStyle = '#17396f'
    c.fill()
    c.fillStyle = '#f2f5fc'
    c.font = 'italic bold 99px Georgia'
    c.fillText('Ford', 0, 32)
  } else if (id === 'gt310') {
    gt310Badge(c)
  } else if (id === 'r1s') {
    const brass = c.createLinearGradient(-100, -150, 115, 170)
    brass.addColorStop(0, '#fff0b2')
    brass.addColorStop(.53, '#e7b449')
    brass.addColorStop(1, '#a47538')
    c.fillStyle = brass
    for (let i = 0; i < 4; i++) {
      c.fill(new Path2D('M-81 -91 L-10 -162 Q0 -172 10 -162 L81 -91 L59 -69 L0 -128 L-59 -69Z'))
      c.fill(new Path2D('M-51 -61 L0 -112 L51 -61 L34 -44 L0 -78 L-34 -44Z'))
      c.rotate(Math.PI / 2)
    }
  } else if (id === 'etron') {
    c.lineWidth = 11
    for (let i = 0; i < 4; i++) oval((i - 1.5) * 82, 0, 53, 53)
  } else if (id === 's2000') {
    c.stroke(
      new Path2D(
        'M -115 -123 Q 0 -135 115 -123 Q 168 -121 155 -34 L 139 79 Q 134 118 99 120 Q 0 128 -99 120 Q -134 118 -139 79 L -155 -34 Q -168 -121 -115 -123Z',
      ),
    )
    c.fill(
      new Path2D(
        'M-97 -117 L-69 -117 L-51 -34 Q-44 -13 0 -15 Q44 -13 51 -34 L69 -117 L97 -117 L82 117 L55 117 L47 40 Q39 14 0 15 Q-39 14 -47 40 L-55 117 L-82 117Z',
      ),
    )
  } else if (id === 'miata') {
    oval(0, 0, 161, 128)
    c.lineWidth = 21
    c.stroke(new Path2D('M-151 -38 Q-48 -17 0 58 Q48 -17 151 -38'))
  } else if (id === 'frs') {
    oval(0, 0, 174, 103)
    c.fill(
      new Path2D('M-102 -122 L-11 -29 L169 -17 L169 15 L37 33 L106 124 L-11 41 L-165 14 L-165 -15 L-41 -30Z'),
    )
    c.font = 'bold 42px Arial'
    c.fillStyle = '#181d27'
    c.fillText('SCION', 0, 15)
  } else {
    oval(0, 0, 168, 115)
    oval(0, -55, 124, 48)
    oval(0, 4, 54, 104)
  }
  c.restore()
  c.textAlign = 'center'
  c.font = 'bold 47px Arial'
  c.fillStyle = '#e9f3ff'
  const labels =
    id === 'crown' ? ['RES', '± SET', 'ON OFF', 'NEXT', '± VOL', '± TEMP'] :
    id === 'etron' ? ['‹', '≡', '›', '☆', '♫', '↗', '+', '−'] : ['+', '−', '‹', '›', '▲', '▼', '○', '≡']
  if (id === 'crown') c.font = 'bold 29px Arial'
  for (const [i, s] of labels.entries()) c.fillText(s, 448, 42 + i * 64, id === 'crown' ? 116 : undefined)
  if (id === 'nsx91') {
    c.clearRect(384, 0, 128, 512)
    c.strokeStyle = '#c4c4cc'
    c.lineWidth = 3
    c.stroke(new Path2D('M426 29 h17 l13 -8 v22 l-13 -8 h-17 Z M462 25 q7 7 0 14 M468 20 q10 12 0 24'))
  }
  for (const [i, color] of ['#46c5ff', '#324eb1', '#f73541'].entries()) {
    c.fillStyle = color
    c.fill(new Path2D('M' + (42 + 46 * i) + ' 483 l55 -72 h40 l-55 72 Z'))
  }
  c.fillStyle = '#ece8df'
  c.font = 'italic 900 94px Arial'
  c.fillText('M', 275, 483)
  if (id === 'evo9') {
    c.clearRect(0, 384, 384, 128)
    c.fillStyle = '#cacbd2'
    c.font = 'italic 900 92px Arial'
    c.fillText('momo', 192, 478)
  }
  if (id === 'evo9' || id === 'z06') {
    c.clearRect(384, 0, 128, 256)
    c.save()
    c.translate(448, 96)
    c.scale(0.48, 0.58)
    c.fillStyle = '#61616a'
    c.font = 'bold 17px Arial'
    c.fillText(id === 'evo9' ? 'SRS AIRBAG' : 'AIRBAG', 0, 5)
    c.restore()
  }
  const map = new T.CanvasTexture(sheet)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  return new T.MeshBasicMaterial({ map, alphaTest: 0.25 })
}

export function steering(spec: Vehicle) {
  const wheel = new T.Group()
  const { id } = spec
  const bmw = spec.make === 'BMW',
    classic = id === 'z3m',
    ev = id === 'r1s',
    toyota = spec.make === 'Toyota',
    audi = id === 'etron'
  const padded = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.67, side: T.DoubleSide })
  const alloy = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.36,
    metalness: 0.19,
    side: T.DoubleSide,
  })
  const art = faceArt(spec)
  const hide = id === 'crown' ? 0x55545a : ev ? 0x39383c : 0x32343e,
    black = 0x10111a,
    key = 0x393942,
    metal = 0xbfc4cf,
    dark = 0x52535e
  mesh(wheel, grip(id), leather(id))
  function piece(geom: T.BufferGeometry, shade: number, z: number, polished = false) {
    const tint = new T.Color(shade)
    const colors = new Float32Array(geom.attributes.position.count * 3)
    for (let i = 0; i < colors.length; i += 3) tint.toArray(colors, i)
    geom.setAttribute('color', new T.BufferAttribute(colors, 3))
    mesh(wheel, geom, polished ? alloy : padded, vec(0, 0, z))
  }
  // Each control and spoke is a bevelled die following its own outline.
  function pad(points: Outline, shade: number, front: number, depth: number, bevel: number, side = 1) {
    const shape = new T.Shape()
    const last = points[points.length - 1]
    shape.moveTo((side * (points[0][0] + last[0])) / 2, (points[0][1] + last[1]) / 2)
    points.forEach(([x, y], i) => {
      const next = points[(i + 1) % points.length]
      shape.lineTo(
        side * x * 0.86 + side * points[(i + points.length - 1) % points.length][0] * 0.14,
        y * 0.86 + points[(i + points.length - 1) % points.length][1] * 0.14,
      )
      shape.quadraticCurveTo(x * side, y, side * (x * 0.86 + next[0] * 0.14), y * 0.86 + next[1] * 0.14)
    })
    shape.closePath()
    const geom = new T.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: true,
      bevelSegments: bevel >= 3 ? 2 : 1,
      bevelSize: bevel,
      bevelThickness: bevel,
      curveSegments: bevel >= 2 ? 3 : 1,
    })
    piece(geom, shade, front - depth - bevel, shade === metal || shade === dark)
  }
  function box(x: number, y: number, w: number, h: number, shade: number, z: number, b = 1) {
    pad(
      [
        [x - w / 2, y - h / 2],
        [x + w / 2, y - h / 2],
        [x + w / 2, y + h / 2],
        [x - w / 2, y + h / 2],
      ],
      shade,
      z,
      2,
      b,
    )
  }
  function puck(
    x: number,
    y: number,
    w: number,
    h: number,
    shade: number,
    front: number,
    depth: number,
    b = 2,
  ) {
    const geom = new T.LatheGeometry(
      [
        [0.03, -depth],
        [0.92, -depth],
        [1, -depth + b],
        [1, -b],
        [1 - b / w, -b * 0.18],
        [0.85, 0],
        [0, 0],
      ].map(([u, v]) => new T.Vector2(u * w, v)),
      w > 40 ? 48 : 26,
    )
    geom
      .rotateX(Math.PI / 2)
      .scale(1, h / w, 1)
      .translate(x, y, 0)
    piece(geom, shade, front, shade === metal || shade === dark)
  }
  function mark(x: number, y: number, z: number, size: number, index = -1) {
    const geom = new T.PlaneGeometry(
      size,
      index === 8 ? size / 3 : index >= 0 && id === 'crown' ? size / 2 : size,
    )
    const uv = geom.attributes.uv
    const [left, top, w, h] =
      index === -1 ? [0, 0, 384, 384] : index === 8 ? [0, 384, 384, 128] : [384, index * 64, 128, 64]
    for (let i = 0; i < 4; i++) {
      const u = index >= 0 && index < 8 && id !== 'crown' ? 0.25 + 0.5 * uv.getX(i) : uv.getX(i)
      uv.setXY(i, (left + u * w) / 512, 1 - (top + (1 - uv.getY(i)) * h) / 512)
    }
    mesh(wheel, geom, art, vec(x, y, z))
  }
  puck(0, -6, 51, 49, black, -20, 36, 4)
  if (id === 'nsx91') {
    // Early US three-spoke wheel. Horn pads at nine and three,
    // full-width lower spoke and a broad, rounded SRS shield.
    for (const s of sides) {
      pad([[42, 20],[154, 25],[154, -14],[53, -40]], hide, 5, 25, 6, s)
      pad([[92, 16],[138, 17],[140, -12],[88, -22]], black, 9, 8, 2, s)
      pad([[94, 13],[136, 14],[138, -11],[91, -19]], key, 12, 5, 2, s)
      mark(116 * s, -2, 13, 16, 0)
    }
    pad([[-38,-54],[38,-54],[25,-156],[-25,-156]], hide, 3, 26, 5)
    const hub = [
      [-85,20],[-63,41],[0,45],[63,41],[85,20],[82,-34],
      [53,-71],[32,-86],[-32,-86],[-53,-71],[-82,-34],
    ]
    pad(hub, black, 11, 28, 8)
    pad(hub, hide, 21, 14, 6)
    mark(0, -5, 22, 101)
  } else if (id === 'crown') {
    // Four thick spokes, paired switch banks and broad padded airbag cover.
    for (const s of sides) {
      pad(
        [
          [26, 20],
          [157, 36],
          [154, -5],
          [47, -40],
        ],
        hide,
        6,
        21,
        6,
        s,
      )
      pad(
        [
          [44, -37],
          [83, -49],
          [124, -101],
          [98, -128],
          [48, -79],
        ],
        hide,
        3,
        20,
        5,
        s,
      )
      pad(
        [
          [72, 21],
          [113, 25],
          [118, -8],
          [83, -36],
          [70, -35],
        ],
        black,
        11,
        7,
        3,
        s,
      )
      const count = 3
      for (let i = 0; i < count; i++) {
        const x = s * (93 - i * 2),
          y = 12 - i * 16
        box(x, y, 32, 12, key, 14, 1.4)
        mark(x, y, 15, 28, (s < 0 ? 0 : 3) + i)
      }
    }
    const center = [
      [-75, 31],
      [-57, 46],
      [57, 46],
      [75, 31],
      [69, -50],
      [55, -74],
      [-55, -74],
      [-69, -50],
    ]
    pad(center, black, 10, 28, 6)
    pad(center, hide, 22, 22, 4)
    puck(0, -6, 32, 16, dark, 23, 4)
    mark(0, -6, 25, 67)
  } else if (id === 'gt310') {
    gt310Wheel({ pad, puck, mark, hide, black, metal, dark })
  } else if (id === 'sti04') {
    sti04Wheel({ pad, puck, mark, hide, black, metal, dark })
  } else if (id === 'z06' || id === 'evo9') {
    const evo = id === 'evo9'
    for (const s of sides) {
      pad(
        evo
          ? [
              [32, 11],
              [123, 15],
              [150, 29],
              [158, -25],
              [117, -14],
              [44, -26],
            ]
          : [
              [31, 21],
              [151, 28],
              [154, -18],
              [58, -46],
            ],
        hide,
        7,
        25,
        5,
        s,
      )
      if (evo) {
        pad(
          [
            [55, 12],
            [122, 12],
            [115, -10],
            [55, -17],
          ],
          0x51515b,
          10,
          4,
          2,
          s,
        )
        pad(
          [
            [69, 9],
            [111, 9],
            [106, -6],
            [70, -10],
          ],
          black,
          11,
          3,
          1,
          s,
        )
      } else {
        pad(
          [
            [64, 17],
            [122, 20],
            [116, -13],
            [67, -31],
          ],
          black,
          9,
          5,
          2,
          s,
        )
        pad(
          [
            [67, 15],
            [119, 18],
            [113, -11],
            [70, -27],
          ],
          0x34333b,
          11,
          4,
          1,
          s,
        )
      }
    }
    const w = evo ? 15 : 25
    pad(
      [
        [-w - 7, -40],
        [w + 7, -40],
        [w, -156],
        [-w, -156],
      ],
      hide,
      7,
      25,
      4,
    )
    pad(
      [
        [-w - 3, -52],
        [w + 3, -52],
        [w - 4, -137],
        [-w + 4, -137],
      ],
      evo ? 0x23232c : dark,
      11,
      5,
      2,
    )
    if (evo) mark(0, -115, 12, 24, 8)
    if (evo) {
      puck(0, -5, 56, 56, black, 12, 31, 5)
      puck(0, -5, 54, 54, hide, 21, 17, 6)
      puck(0, -5, 48, 48, 0x1d1e26, 22, 3)
      puck(0, -5, 46, 46, hide, 23, 4)
    } else {
      // Leave the DIC window above the flattened crown of the C6 hub.
      const face = [[-56, 25], [-39, 40], [0, 45], [39, 40], [56, 25],
        [59, -11], [43, -46], [19, -62], [-19, -62], [-43, -46], [-59, -11]]
      pad(face, black, 10, 30, 8)
      pad(face, hide, 22, 19, 5)
    }
    mark(0, -2, 25, evo ? 43 : 67)
    mark(0, evo ? -33 : -43, 25, 30, 1)
  } else {
    for (const s of sides) {
      if (ev) {
        pad(
          [
            [16, 16],
            [153, 16],
            [153, -17],
            [51, -32],
            [24, -29],
          ],
          hide,
          7,
          26,
          5,
          s,
        )
        pad(
          [
            [62, 10],
            [136, 10],
            [136, -9],
            [62, -16],
          ],
          black,
          10,
          3,
          2,
          s,
        )
        pad(
          [
            [65, -19],
            [139, -12],
            [137, -21],
            [64, -32],
          ],
          0x815744,
          11,
          2,
          1,
          s,
        )
        const x = s * 103
        box(x, -2, 21, 16, dark, 14)
        for (let k = -3; k <= 3; k++) box(x, -2 + k * 2, 18, .67, metal, 15, .2)
        for (const t of sides) {
          box(x + t * 22, -2, 17, 16, 0x252429, 11, .8)
          box(x + t * 22, -2, 2, 2, 0xe2e2da, 12, .6)
        }
        pad(
          [
            [21, -39],
            [51, -35],
            [69, -136],
            [52, -146],
          ],
          hide,
          4,
          21,
          5,
          s,
        )
        pad(
          [
            [28, -53],
            [38, -51],
            [62, -140],
            [55, -142],
          ],
          0x815744,
          8,
          3,
          1,
          s,
        )
      } else if (id === 'prius') {
        // Gen III Touch Tracer circles are inset into the silver
        // uprights. The trim extends to the flattened base of the wheel.
        pad([[37,34],[115,28],[151,14],[151,-20],[104,-22],[73,-142],[44,-150],[57,-58]], hide,5,22,5,s)
        pad([[56,42],[90,30],[110,13],[105,-15],[75,-93],[64,-144],[41,-150],[48,-78]],metal,10,6,2,s)
        const X=87*s
        puck(X,3,21,21,dark,13,6)
        puck(X,3,19,19,black,15,4)
        puck(X,3,7,7,key,16,4)
        for(let i=0;i<4;i++) {
          const a=i*Math.PI/2
          mark(X+Math.cos(a)*12,3+Math.sin(a)*12,16,9,(s<0?[3,0,2,1]:[3,4,2,5])[i])
        }
        if (s<0) {
          for(let i=0;i<2;i++) {
            box(-81+i*5,-28-i*14,15,10,dark,13,1)
            mark(-81+i*5,-28-i*14,14,9,6+i)
          }
        }
      } else if (toyota || audi) {
        const truck = id === 'tundra'
        pad(
          [
            [28, 17],
            [153, 24],
            [151, -30],
            [51, -44],
          ],
          hide,
          5,
          24,
          5,
          s,
        )
        pad(
          [
            [28, -36],
            [63, -33],
            [101, -116],
            [74, -134],
          ],
          hide,
          6,
          19,
          4,
          s,
        )
        pad(
          [
            [59, 15],
            [128, 21],
            [128, -24],
            [66, -38],
            [101, -117],
            [86, -125],
            [42, -40],
          ],
          truck ? dark : metal,
          8,
          3,
          1,
          s,
        )
        pad(
          [
            [69, 14],
            [125, 18],
            [123, -20],
            [65, -31],
          ],
          black,
          10,
          3,
          2,
          s,
        )
        if (audi) {
          // Regeneration paddles rotate with the wheel behind the rim.
          pad([[106, 1], [101, 54], [122, 59], [132, 9]], dark, -25, 7, 2, s)
          mark(s * 113, 43, -24, 15, s < 0 ? 7 : 6)
          for (let i = 0; i < 3; i++) {
            box(s * (79 + 17 * i), 5, 14, 14, key, 12)
            mark(s * (79 + 17 * i), 5, 13, 12, s < 0 ? 2 - i : i + 3)
          }
          box(s * 97, -12, 25, 11, dark, 13)
          for (let j = -2; j <= 2; j++) box(s * 97, -12 + 2 * j, 21, .6, metal, 14, .2)
        } else {
          if (truck) {
            pad([[59,18],[127,22],[129,15],[75,9],[73,-27],[63,-34]],metal,12,4,1,s)
            box(112*s,-31,18,12,key,14)
            box(91*s,-33,18,12,key,14)
            mark(112*s,-31,15,11,7)
            mark(91*s,-33,15,11,6)
          }
          puck(s * 99, -3, 18, 18, key, 14, 6)
          puck(s * 99, -3, 8, 8, black, 16, 4)
          for (let k = 0; k < 4; k++)
            mark(
              s * 99 + Math.round(Math.cos((k * Math.PI) / 2)) * 12,
              -3 + Math.round(Math.sin((k * Math.PI) / 2)) * 12,
              15,
              9,
              [3, 0, 2, 1][k],
            )
          if (!truck) box(s * 79, -31, 17, 10, key, 12)
        }
      } else {
        const frs = id === 'frs',
          honda = id === 's2000',
          mazda = id === 'miata'
        const plain = frs || classic || honda
        pad(
          [
            [24, 17],
            [151, 21],
            [153, -12],
            [55, -43],
            [22, -28],
          ],
          hide,
          6,
          25,
          5,
          s,
        )
        if (classic) {
          pad(
            [
              [63, 15],
              [121, 15],
              [132, 9],
              [123, -10],
              [70, -32],
            ],
            0x3c3c45,
            9,
            4,
            2,
            s,
          )
        } else if (plain) {
          pad(
            [
              [54, 15],
              [133, 15],
              [126, -9],
              [57, -35],
            ],
            frs ? metal : dark,
            8,
            3,
            2,
            s,
          )
          pad(
            [
              [64, 11],
              [121, 11],
              [112, -6],
              [66, -24],
            ],
            black,
            10,
            3,
            1,
            s,
          )
          if (honda && s === 1) {
            // Three cruise keys on the right spoke only.
            for (let i = 0; i < 3; i++) {
              const x = 76 + 16*i
              box(x, 2, 13, 13, key, 13)
              mark(x, 2, 14, 9, [0, 6, 1][i])
            }
          }
        } else {
          pad(
            [
              [48, 15],
              [129, 17],
              [121, -16],
              [61, -38],
            ],
            mazda || id === '135i' ? metal : dark,
            9,
            5,
            2,
            s,
          )
          pad(
            [
              [55, 14],
              [124, 15],
              [118, -13],
              [62, -31],
            ],
            black,
            11,
            3,
            1,
            s,
          )
          for (let i = 0; i < 3; i++) {
            const x = s * (72 + 17 * i)
            box(x, 4, 14, 14, key, 13)
            mark(x, 4, 14, 11, i + (s > 0 ? 2 : 0))
            if (i < 2) {
              box(x, -13 + i * 4, 14, 11, key, 13)
              mark(x, -13 + i * 4, 14, 10, s > 0 ? 4 + i : 6 + i)
            }
          }
        }
      }
    }
    if (!ev && !toyota && !audi) {
      const slim = id === 'miata' || id === 's2000'
      const w = slim ? 15 : classic ? 34 : 23
      pad(
        [
          [-w - 12, -36],
          [w + 12, -36],
          [w, -153],
          [-w, -153],
        ],
        hide,
        5,
        23,
        5,
      )
      if (!classic) {
        const color = id === 'frs' || slim || id === '135i' ? metal : id === 'e46' ? 0x464450 : dark
        pad(
          [
            [-w - 9, -43],
            [w + 9, -43],
            [w - 3, -146],
            [-w + 3, -146],
          ],
          color,
          9,
          4,
          2,
        )
        if (!slim && id !== 'e46')
          pad(
            [
              [-w + 3, -64],
              [w - 3, -64],
              [w - 9, -136],
              [-w + 9, -136],
            ],
            black,
            11,
            3,
            1,
          )
      }
      if (sportBMW(id)) mark(0, classic ? -104 : -116, 13, 27, 8)
    }
    if (ev || toyota || classic || audi) {
      const outline = id === 'prius'
        ? [[-60,39],[-32,47],[32,47],[60,39],[52,-28],[33,-68],[-33,-68],[-52,-28]]
        : id === 'tundra'
        ? [[-65,41],[65,41],[66,12],[49,-54],[27,-67],[-27,-67],[-49,-54],[-66,12]]
        : ev
        ? [
            [-57, 48],
            [57, 48],
            [65, 8],
            [53, -46],
            [26, -62],
            [-26, -62],
            [-53, -46],
            [-65, 8],
          ]
        : classic
          ? [
              [-59, 39],
              [-39, 51],
              [39, 51],
              [59, 39],
              [69, 1],
              [46, -44],
              [25, -62],
              [-25, -62],
              [-46, -44],
              [-69, 1],
            ]
          : [
              [-54, 43],
              [54, 43],
              [63, 19],
              [54, -47],
              [31, -63],
              [-31, -63],
              [-54, -47],
              [-63, 19],
            ]
      pad(outline, black, 12, 29, 6)
      pad(outline, ev ? 0x302e30 : hide, 21, 15, 4)
    } else {
      const r = bmw ? 64 : id === 'frs' ? 58 : 54
      puck(0, -5, r, r, black, 13, 33, 5)
      puck(0, -5, r - 3, r - 3, hide, 22, 17, 7)
      if (id === 's2000' || id === 'miata' || id === 'frs') {
        const lip = new T.TorusGeometry(r - 4, id === 'miata' ? 1.8 : 1.25, 6, 48)
        piece(lip.translate(0, -5, 0), id === 'miata' ? metal : dark, 17, true)
      }
    }
    if (bmw) puck(0, 1, 27, 27, dark, 24, 4, 2)
    if(id==='prius' || id==='tundra') {
      puck(0,4,34,24,black,22,4)
      mark(0,4,25,66)
    } else mark(0, 1, 25, bmw ? 54 : ev ? 48 : audi ? 76 : 57)
  }
  batch(wheel)
  for (const child of wheel.children) if (child instanceof T.Mesh) child.geometry.scale(0.001, 0.001, 0.001)
  return wheel
}
