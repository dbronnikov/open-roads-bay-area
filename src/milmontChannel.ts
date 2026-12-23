import * as T from 'three'
import type { Terrain } from './map.ts'
import type { RoadLights } from './roadLighting.ts'
import { crossing } from './milmontBridge.ts'
import { bankSkyline } from './milmontBanks.ts'
import { level, milmont, pathLevel, point, ramp, rim } from './milmontPlan.ts'
import { creekWater, finish, Surface, type Vertex } from './milmontSurface.ts'

const mix = T.MathUtils.lerp
const { downstream, upstream } = milmont
const blend = (v: number) => ramp(Math.min(v - downstream, upstream - v), 1, 19)

// Reach 4 has exposed sloping concrete. Downstream the stream narrows
// between reed beds, then divides around an island about 73 m from the deck.
function section(v: number) {
  const marsh = ramp(-v, 10, 38)
  const fork = ramp(-v, 51, 91)
  const west = rim(-1, v)
  const east = rim(1, v)
  const edge = 0.24 * Math.sin(v * 0.41) + 0.17 * Math.sin(v * 0.95)
  const left = -8.48 + marsh * (7.19 + 1.32 * Math.sin(0.11 * v) + edge)
  const right = 8.78 - ramp(Math.abs(v), 7, 20) * (4.72 + Math.sin(v * 0.15) - edge) - 1.15 * marsh
  const close = ramp(Math.abs(v), 111, 139)
  return { marsh, fork, west, east, left: mix(left, -0.82, close), right: mix(right, 0.76, close) }
}

// Original cutouts on crossed planes. The stems are
// drawn just once, then reused throughout the creek in one instance batch.
function rushes(mobile: boolean) {
  let seed = 3779
  const rand = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
  const tile = document.createElement('canvas')
  tile.width = tile.height = 256
  const g = tile.getContext('2d')!
  for (let i = 0; i < 260; i++) {
    const x = 128 + (rand() - 0.5) * 130,
      bend = (x - 128) * 0.44 + (rand() - 0.5) * 72
    const top = 3 + 169 * rand() + 0.38 * Math.abs(bend)
    const shade = g.createLinearGradient(0, 256, 0, top)
    shade.addColorStop(0, '#292217')
    shade.addColorStop(0.58, i % 2 ? '#9d9447' : '#807737')
    shade.addColorStop(1, i % 3 ? '#efcd75' : '#baba70')
    g.fillStyle = shade
    g.beginPath()
    g.moveTo(x - 2.7, 256)
    g.quadraticCurveTo(x - 2, top + 56, x + bend, top)
    g.quadraticCurveTo(x + 2, top + 60, x + 2.7, 256)
    g.fill()
  }
  const mask = new T.CanvasTexture(tile)
  mask.colorSpace = T.SRGBColorSpace
  const surf = new Surface(),
    uv: number[] = []
  for (const a of mobile ? [0, Math.PI / 2] : [0, Math.PI / 3, (2 * Math.PI) / 3]) {
    const x = Math.cos(a) * 0.65,
      z = Math.sin(a) * 0.65
    const p = surf.row([
      [-x, -0.13, -z, 0x79766d],
      [-x, 1, -z, 0xffffff],
    ])
    surf.row(
      [
        [x, -0.13, z, 0x79766d],
        [x, 1, z, 0xffffff],
      ],
      p,
    )
    uv.push(0, 0, 0, 1, 1, 0, 1, 1)
  }
  const prototype = surf.mesh(
    'Rush',
    new T.MeshLambertMaterial({
      vertexColors: true,
      side: T.DoubleSide,
      map: mask,
      alphaTest: 0.26,
      alphaToCoverage: true,
    }),
  )
  prototype.geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  const items: [number, number, number, number, number][] = []
  for (let v = downstream + 11; v < upstream - 10; v += (mobile ? 1.06 : 0.72) + rand() * 0.59) {
    if (Math.abs(v) < 12) continue
    const { left, right, marsh, west, fork } = section(v)
    const h = level(v) - 0.06
    const tuft = (u: number, y: number, size: number) => {
      const gain = blend(v) * size * (0.61 + rand() * 0.65)
      if (gain > 0.2) items.push([u, y, v + rand(), gain, rand() > 0.51 ? 0xffe9be : 0xb6d8a4])
    }
    if (v < 0 || Math.sin(v * 0.14) + rand() > 0.38) {
      tuft(right + 0.15, h, 1.55)
      tuft(right + 0.78 + rand() * 1.2, h + 0.18, 1.75)
      tuft(6.4 + 1.83 * rand(), h + 0.28, 1.37)
      if (rand() > 0.39) tuft((right + 8) * 0.5, h + 0.25, 1.57)
    }
    if (marsh > 0.22) {
      tuft(left - rand() * 0.6, h, 1.2)
      if (marsh > 0.54) tuft(left - 1.86, h + 0.13, 1.42)
      if (marsh > 0.82) {
        tuft(left - 2 - rand() * 3, h + 0.24 + fork, 1.72)
        tuft(west + 13 + rand() * (4 + fork * 2), h + 0.16, 1.32)
      }
      if (fork > 0.54) {
        tuft(west + 12.3, h, 1.83)
        tuft(west + 12.9 + fork * 5.3, h + 0.2, 1.58)
      }
    }
  }
  const mesh = new T.InstancedMesh(prototype.geometry, prototype.material, items.length)
  mesh.name = 'Milmont • Rush beds'
  mesh.position.copy(prototype.position)
  mesh.rotation.y = milmont.angle
  const obj = new T.Object3D(),
    tint = new T.Color()
  items.forEach(([u, y, v, k, hex], i) => {
    obj.position.set(u, y, v)
    obj.scale.set(1.75, k, 1.98)
    obj.rotation.y = rand() * 6.28
    obj.updateMatrix()
    mesh.setMatrixAt(i, obj.matrix)
    mesh.setColorAt(i, tint.setHex(hex))
  })
  mesh.computeBoundingSphere()
  return mesh
}

// The 2024 completed sections show capped sheet piling on both banks
// downstream and only on the west upstream. Fold each sheet in plan.
function piles(bank: Surface, side: number, direction: number) {
  const end = direction < 0 ? -downstream : upstream
  const height = direction < 0 ? 1.676 : 1.829
  let sheet: number | undefined, cap: number | undefined
  for (let i = 0; i <= end - 24; i += 2) {
    const at = (t: number) => {
      const v = (14 + i + t) * direction,
        u = rim(side, v)
      const y = pathLevel(v),
        top = y + blend(v) * (0.24 + (height - 0.24) * ramp(Math.abs(v), 14, 40))
      return { v, u, y, top }
    }
    for (const [d, offset] of [
      [0, -0.145],
      [0.59, -0.145],
      [1, 0.145],
      [1.59, 0.145],
    ]) {
      const { v, u, y, top } = at(d)
      const a = u + offset * side
      sheet = bank.row(
        [
          [a, y - 0.55, v, 0x47342c],
          [a, top - 0.11, v, offset < 0 ? 0xb57a40 : 0x86532e],
        ],
        sheet,
      )
    }
    const { v, u, top } = at(0)
    cap = bank.row(
      [
        [u - 0.22, top - 0.215, v, 0x715047],
        [u - 0.22, top, v, 0xc3997a],
        [u + 0.22, top, v, 0xd6b097],
        [u + 0.22, top - 0.215, v, 0x92664e],
      ],
      cap,
    )
  }
}

export function milmontChannel(
  scene: T.Scene,
  map: Terrain,
  grit: T.Texture,
  lights: RoadLights,
  night: boolean,
  daylight: boolean,
  mobile: boolean,
) {
  const bank = new Surface(),
    water = new Surface()
  let strip: number | undefined, wet: number | undefined, secondary: number | undefined
  for (let v = downstream; v <= upstream; v += 2) {
    // Keep both bridge faces and the terminal blends dense. Between them
    // the mobile banks need only a cross section every four to six metres.
    const distance = Math.abs(v)
    if (mobile && distance > 20 && distance < 122 && v % (distance < 42 ? 4 : 6)) continue
    const { left, right, marsh, fork, west, east } = section(v)
    const y = level(v),
      h = pathLevel(v)
    const lit = 0.35 + 0.65 * ramp(Math.abs(v), 7, 12)
    const terrain = (u: number) => map.height(...point(u, v))
    const end = blend(v)
    const row: Vertex[] = []
    function add(u: number, height: number, color: number, gain = 1) {
      const under = Math.abs(v) < 9 ? Math.min(height, terrain(u) - 0.25) : height
      row.push([u, mix(terrain(u) - 0.26, under, end), v, color, lit * gain])
    }
    function shoulder(side: number, crest: number, path: number) {
      const top = crest + side * 3.85
      add(top, terrain(top) - 0.45, 0x4f6047)
      add(crest + side * 1.55, terrain(crest + side * 1.55) + 0.1, 0x868254)
      add(crest + side * 0.36, path, 0x6b654a)
      add(crest - side * 0.23, path, 0x5e5449)
      add(crest - side * 0.68, path, 0xaea088)
      const asphalt = side > 0 && v > 0
      add(crest - side * 0.91, path, asphalt ? 0x5d5d62 : 0xbcb3a2)
      add(crest - side * 4.3, path, asphalt ? 0x55555b : 0xa59d88)
      add(crest - side * 4.69, path - 0.06, 0x938768)
    }
    shoulder(-1, west, h)
    // Reach 3 widens on the west. Near the bridge the exposed concrete
    // flares out into a grassed bench, then the smaller side channel.
    const toe = west + 12.3
    add(west + 5.62, h - 0.59, marsh > 0.5 ? 0x839852 : 0x92834d)
    add(west + 8.1, 4.72, marsh > 0.8 ? 0x638046 : 0xb8ad9f)
    add(toe - 0.65, y + 0.44, marsh > 0.86 ? 0x867f46 : 0xaea398)
    add(toe - 0.22, y + 0.08, 0x645b48)
    add(toe, y - 0.07, 0x564935)
    add(toe + 0.6 + fork * 4.9, y - 0.08, 0x665f43)
    const bar = toe + 0.68 + fork * 5.3
    add(bar, y + 0.12, 0x807244)
    add(mix(bar, left - 0.22, 0.35), y + 0.22 * marsh + 1.94 * fork, 0x938659)
    add(mix(bar, left - 0.22, 0.61), y + 0.33 * marsh + 1.86 * fork, 0x857447)
    add(left - 0.09 - 0.52 * marsh, y + 0.23 * marsh, 0x676438)
    add(left, y - 0.1, 0x3e4332)
    add(right, y - 0.12, 0x46422e)
    add(right + 0.19, y + 0.05, 0x5d5736)
    add((right + 9.28) * 0.5, y + 0.27, 0x827641)
    add(9.28, y + 0.32, 0x6a6a42)
    const levee = v > 0 ? 1.62 * ramp(v, 14, 42) * end : 0
    add(east - 8.36, 4.77, marsh > 0.8 ? 0x758c43 : 0xb9aea0)
    add(east - 5.5, h + levee - 0.57, marsh > 0.4 ? 0x679543 : 0x998553)
    const n = row.length
    shoulder(1, east, h + levee)
    row.push(...row.splice(n).reverse())
    strip = bank.row(row, strip)

    const course = (a: number, b: number, prev?: number) =>
      water.row(
        [0, 0.16, 0.46, 0.79, 1].map((t) => {
          const u = mix(a, b, t)
          return [u, mix(terrain(u) - 0.39, y, end), v, t === 0 || t === 1 ? 0x42432f : 0x526f6f]
        }),
        prev,
      )
    wet = course(left - 0.08, right + 0.14, wet)
    if (v <= -56) {
      const k = ramp(-v, 55, 84) * (1 - ramp(-v, 113, 137))
      secondary = course(toe - 0.08, mix(toe, bar, k), secondary)
    }
  }
  piles(bank, -1, -1)
  piles(bank, 1, -1)
  piles(bank, -1, 1)

  const reach = new T.Group(),
    reeds = rushes(mobile),
    deck = crossing(map, grit, lights)
  reach.add(
    bank.mesh('Lower Penitencia', finish('bank', grit)),
    water.mesh('Low water', creekWater(grit, night, daylight)),
    reeds,
    bankSkyline(map, mobile),
    deck,
  )
  scene.add(reach)
  // The ground stream can keep a cut tile for 860 m. Let the channel
  // outlive that tile, while dropping the alpha-tested rushes much sooner.
  return (x: number, z: number) => {
    const d = Math.hypot(x - milmont.x, z - milmont.z)
    reach.visible = d < 1160
    deck.visible = d < 640
    reeds.visible = d < 365
  }
}
