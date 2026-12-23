import * as T from 'three'
import type { Batches } from '../batch'
import type { Flat } from '../ground'
import type { Terrain } from '../map'
import { ashlandTree } from './ashlandTree'
import { treePart } from './crowns'

// Jacklin east of Campbell. Fit to the two v18 tangents, ways 416207366/7.
// Local metres © OpenStreetMap contributors, ODbL 1.0. City street tree
// stations and April 2020 USGS 3DEP profiles. Lateral offsets are fitted
// to the narrower game road. No new driving surfaces or collision boxes.
const east = (x: number) => -1234.1 - (x + 1185.42) * 8.67 / 172.12
const west = (x: number) => -1242.69 - (x + 1186.1) * 11.97 / 172.12
const screen = (x: number) => -1220.8 - (x + 1186.89) * .07
const middle = (x: number) => (east(x) + west(x)) / 2

// Station, fitted height, crown diameter. The shorter plums share returns
// with the planes above them. Follow the city's height bands at those sites.
const planes = [
  [-1122.87, 13.4, 9.3], [-1107.07, 12.6, 9.1], [-1092.86, 12.5, 8.7],
  [-1082.39, 12.8, 9.1], [-1071.43, 13, 10.4], [-1057.12, 13.1, 10.2], [-1040.93, 12.3, 9.5],
]
const plums = [
  [-1118.82, 4.3, 3.6], [-1116.57, 4.5, 3.3], [-1113.99, 4.55, 3.6],
  [-1051.5, 4.4, 3.7], [-1044.39, 5.8, 4.2],
]
const magnolias = [
  [-1118.73, 4.8, 3.8], [-1110.18, 4.7, 4], [-1102.65, 5, 4.2], [-1095.46, 5.9, 4.6],
  [-1087.13, 5.6, 4.5], [-1078.13, 4.5, 3.6], [-1068.09, 6.4, 4.9],
  [-1059.53, 4.2, 3.6], [-1052.46, 5.7, 4.3], [-1043.9, 4.4, 3.5],
]
const material = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide })
type Section = [number, number, number][] // z, lift, tint

export function jacklinWalk(batch: Batches, map: Terrain, decor: Flat) {
  const pos: number[] = [], rgb: number[] = [], index: number[] = []
  const hue = new T.Color()
  const shade: number[][] = []
  const touch = document.documentElement.classList.contains('touch-ui')
  for (const row of [planes, plums, magnolias]) {
    // Keep branch detail on the large median trees. The smaller street
    // trees reuse a compact part on phones, including its existing material.
    const compact = row === plums || (touch && row === magnolias)
    const part = compact ? treePart(batch, 'round', 0, true) : ashlandTree(batch, row === planes)
    for (const [x, h, w] of row) {
      const z = row === magnolias ? screen(x) - 1.13 : middle(x)
      const tint = row === plums ? '#ff7299' : row === planes ? '#ffe9ae' : '#d1efda'
      batch.shape(part, x, map.height(x, z), z, w, h + .12, w, tint, x)
      const shadow = [x - h * .115, z + .18, w * .43]
      shade.push(shadow)
      decor.shadows.push(shadow)
    }
  }

  // One indexed mesh follows the sampled grade. Share a strip only along
  // its length, keeping the lip, walk and planting bed normals separate.
  const lamps = decor.lights.filter(([x, z]) => x > -1130 && x < -1037 && z > -1258 && z < -1218)
  const day = location.search.includes('daylight')
  function point(x: number, z: number, y: number, color: number, gain = 1) {
    pos.push(x + 1080, y, z + 1240)
    hue.setHex(color)
    for (const [u, v, r] of shade) {
      const d = (x - u) ** 2 + (z - v) ** 2
      if (d < r * r) gain *= .53 + .47 * T.MathUtils.smoothstep(d / (r * r), .16, 1)
    }
    if (!day) for (const [u, v, r] of lamps) {
      const glow = Math.max(0, 1 - ((x - u) ** 2 + (z - v) ** 2) / (r * r)) ** 2
      hue.r += .35 * glow
      hue.g += .19 * glow
      hue.b += .075 * glow
    }
    rgb.push(hue.r * gain, hue.g * gain, hue.b * gain)
  }
  function strip(from: number, to: number, median: boolean) {
    const panels = Math.round((to - from) / 1.52)
    const pitch = (to - from) / panels
    function row(x: number, joint: boolean) {
      const rise = T.MathUtils.smoothstep(Math.min(x - from, to - x), 0, 1.45)
      const a = median ? west(x) + 3.7 : east(x) + 3.7
      const b = median ? east(x) - 3.7 : screen(x)
      const section: Section = median ? [
        [a, -.05, 0x635e59], [a + .04, .11, 0xc6b7a8], [a + .09, .16, 0xe2d3bd],
        [a + .24, .16, 0x968574], [a + .26, .095, 0x605344], [(a + b) / 2, .18, 0x796449],
        [b - .26, .095, 0x968574], [b - .24, .16, 0xe2d3bd], [b - .09, .16, 0xc6b7a8],
        [b - .04, .11, 0x635e59], [b, -.05, 0],
      ] : [
        [a, -.04, 0x706965], [a + .05, .035, 0x9d948c], [a + .39, .028, 0x716868],
        [a + .43, .13, 0xd3c8b8], [a + .48, .156, 0xafa59a], [a + .61, .156, 0x786e66],
        [a + .63, .146, 0xb6aca1], [a + 2.34, .182, 0x998b80], [a + 2.39, .17, 0x716455],
        [a + 2.41, .115, 0x74704e], [(a + 2.41 + b) / 2, .134, 0x656748],
        [b - 1, .123, 0x524a37], [b, .094, 0],
      ]
      for (let j = 0; j + 1 < section.length; j++) {
        const color = section[j][2]
        const k = pos.length / 3, n = (section.length - 1) * 2
        const groove = joint && (median ? j !== 4 && j !== 5 : j >= 3 && j <= 7)
        for (const [z, lift] of [section[j], section[j + 1]]) {
          const y = map.height(x, z) + (lift + .04) * rise - .04
          point(x, z, y - (groove ? .008 : 0), color, groove ? .48 : 1)
        }
        if (x > from) index.push(k - n, k - n + 1, k, k, k - n + 1, k + 1)
      }
    }
    row(from, false)
    for (let i = 1; i <= panels; i++) {
      const x = from + i * pitch
      if (i === 1 || i === panels) row(x - pitch / 2, false)
      if (i < panels && i % (touch || median ? 2 : 1) === 0) {
        row(x - .024, false)
        row(x, true)
        row(x + .024, false)
      } else row(x, false)
    }
  }
  strip(-1128, -1038, true)
  strip(-1126, -1042, false)

  // A low stepped screen above a concrete toe. Material and jointing
  // are interpretations. Only one double-sided face per vertical board.
  const bays = 35, pitch = 84 / bays, yaw = Math.atan(.07)
  const wood = [0x996e58, 0x9c725d, 0x93674e, 0xac8165, 0xa47052]
  for (let i = 0; i < bays; i++) {
    const start = -1126 + i * pitch, x = start + pitch / 2
    const z = screen(x), y = map.height(x, z)
    const h = x < -1108 ? 1.74 : x < -1071 ? 1.66 : x < -1052 ? 1.7 : 1.78
    const add = batch.frame(x, y, z, yaw)
    add('box', 0, .04, 0, pitch + .008, .48, .15, '#938477')
    add('box', 0, h + .018, 0, pitch + .008, .072, .164, '#b68e6f')
    add('box', 0, h - .085, 0, pitch + .008, .138, .118, '#795440')
    add('box', 0, .311, 0, pitch + .008, .083, .118, '#775847')
    for (const u of i === bays - 1 ? [-1, 1] : [-1]) {
      add('box', u * pitch * .5012, h / 2, 0, .133, h + .2, .172, '#684f43')
    }
    for (let j = 0; j < 14; j++) {
      const k = pos.length / 3
      const color = wood[(7 * i + 13 * j + j * j) % wood.length]
      const gain = i < 8 || i >= 30 ? .88 : 1
      for (const offset of [0, 1]) {
        const a = start + pitch * (j + offset) / 14
        point(a, screen(a), y + .26, color, gain * .56)
        point(a, screen(a), y + h, color, gain)
      }
      index.push(k, k + 1, k + 2, k + 2, k + 1, k + 3)
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(rgb, 3))
  g.setIndex(index)
  g.computeVertexNormals()
  const mesh = new T.Mesh(g, material)
  mesh.position.set(-1080, 0, -1240)
  mesh.name = 'Jacklin east of Campbell'
  batch.attach(mesh)
}
