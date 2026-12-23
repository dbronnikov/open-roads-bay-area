import * as T from 'three'
import type { Batches } from '../batch'
import { bucket, type Terrain } from '../map'
import { treePart } from './crowns'
import { planting } from './piperPlanting'

// Piper Drive, west side only. Station t runs from street point 6039
// toward 6771. w is the perpendicular distance toward the BART cut.
// Street alignment © OpenStreetMap contributors, ODbL.
const a = -0.40511952659,
  b = -0.91426373065
const at = (t: number, w: number) => [-626.17 + a * t + b * w, 2674.82 + b * t - a * w] as const
export const piperCell = bucket(...at(240, 11))
const smooth = T.MathUtils.smoothstep
const mix = T.MathUtils.lerp

// Keep the five existing rooted positions, random sequence and blocking
// dimensions. Shorter, rounded forms suggest the uneven planted screen.
// Species and growth since the 2020 survey are unknown.
export function piperTree(batch: Batches, map: Terrain, x: number, z: number, turn: number) {
  if (x < -766 || x > -720 || z < 2390 || z > 2485) return false
  const t = (x + 626.17) * a + (z - 2674.82) * b
  const w = (x + 626.17) * b - (z - 2674.82) * a
  if (w < 10.5 || w > 12.7 || t < 216 || t > 313) return false
  const h = t > 300 ? 4.6 : t < 235 ? 4.15 : t < 250 ? 2.85 : 3.35
  const width = h * (0.73 + 0.09 * Math.sin(turn))
  batch.shape(
    treePart(batch, 'round', 0, true),
    x,
    map.height(x, z) - 0.08,
    z,
    width,
    h,
    width,
    t < 230 || t > 300 ? '#d5e9cc' : '#f7dfa8',
    turn,
  )
  return true
}

const finish = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide })

// A single local mesh. No change to the terrain, rail cut, lanes, stall
// surfaces, drive graph, random placements or barriers.
export function piper(batch: Batches, map: Terrain) {
  const xyz: number[] = [],
    rgb: number[] = []
  const ink = new T.Color()
  type Point = [number, number, number]
  type Section = [number, number, number][] // west offset, elevation, face colour
  function vertex([t, w, h]: Point, color: number, gain = 1) {
    const [x, z] = at(t, w)
    xyz.push(x, h, z)
    ink.setHex(color)
    rgb.push(ink.r * gain, ink.g * gain, ink.b * gain)
  }
  const ground = (t: number, w: number) => map.height(...at(t, w))
  const road = (t: number) => ground(t, 4)
  const trunks = [216.5, 232.4, 248.6, 264.6, 312.5]
  const shadow = (t: number) =>
    trunks.reduce((s, root) => s * (0.55 + 0.45 * smooth(Math.abs(t - root), 0.4, 2.75)), 1)
  function run(start: number, end: number, profile: (s: number) => Section, pitch: number, seam = 0) {
    const count = Math.ceil((end - start) / pitch)
    let u = start,
      prev = profile(u)
    for (let i = 1; i <= count; i++) {
      const v = mix(start, end, i / count),
        next = profile(v)
      const tone = 1 + 0.047 * Math.cos(27.1 * i)
      for (let j = 1; j < next.length; j++) {
        const [l, h, c] = prev[j - 1],
          [r, kHeight] = prev[j]
        const [s, y] = next[j - 1],
          [d, q] = next[j]
        const p: Point = [u, l, h],
          a: Point = [u, r, kHeight]
        const b: Point = [v, s, y],
          f: Point = [v, d, q]
        if (j === seam) {
          // Score the slab at grade. Keep a continuous triangular surface
          // across joints, including the two service-apron transitions.
          const k = 1 - 0.028 / (v - u)
          const edge: Point = [v - 0.028, mix(l, s, k), mix(h, y, k)],
            back: Point = [v - 0.028, mix(r, d, k), mix(kHeight, q, k)]
          const shade = shadow(u) * tone,
            shadeNext = shadow(v) * tone
          vertex(p, c, tone)
          vertex(edge, c, tone)
          vertex(back, c, shadeNext * 0.76)
          vertex(back, c, shadeNext * 0.76)
          vertex(a, c, shade * 0.76)
          vertex(p, c, tone)
          const joint = i % 3 ? 0x756b62 : 0x534a46
          vertex(edge, joint)
          vertex(b, joint)
          vertex(f, joint)
          vertex(f, joint)
          vertex(back, joint)
          vertex(edge, joint)
        } else {
          vertex(p, c, tone)
          vertex(b, c, tone)
          vertex(f, c, tone)
          vertex(f, c, tone)
          vertex(a, c, tone)
          vertex(p, c, tone)
        }
      }
      prev = next
      u = v
    }
  }

  // City Edge of Pavement 37009 bends outward at stations 254–258.
  // Fit its inboard end to the wider game lane. Grade to the service
  // crossing opposite Garden Street and keep the opening free of shrubs.
  const flare = (t: number) => smooth(t, 253.85, 258.36) * (1 - smooth(t, 317, 324))
  const margin = (t: number) =>
    t < 174 ? 6.55 : t < 242 ? mix(6.55, 6.87, (t - 174) / 68) : mix(6.87, 6.48, smooth(t, 242, 282))
  const curb = (t: number) => mix(margin(t), 8.52 - 0.003 * (t - 258), flare(t))
  const walk = (t: number) => 9.66 - 1.36 * smooth(t, 200, 214) + 0.95 * smooth(t, 219, 236)
  const blend = (t: number) => smooth(t, 150, 155) * (1 - smooth(t, 320, 324))
  const opening = (t: number) => smooth(Math.abs(t - 242), 3.45, 6.35)
  const bank = (t: number) =>
    0.13 +
    0.405 *
      smooth(t, 150, 155) *
      (1 - smooth(t, 229, 239)) *
      (0.28 + 0.72 * smooth(Math.abs(t - 188), 1.1, 8))
  run(
    150,
    324,
    (t) => {
      const e = margin(t),
        c = curb(t),
        p = walk(t)
      const k = blend(t),
        lift = k * opening(t)
      const y = (w: number, h: number) => ground(t, w) + mix(-0.04, h, k)
      const gutter = y(c, 0.028),
        top = gutter + lift * 0.125
      const face = c + 0.19,
        middle = mix(face, p, 0.46)
      const bed = lift > 0.35 ? 0x626748 : 0x928578
      return [
        [e - 0.009, y(e, -0.032), 0x474959],
        [e, y(e, 0.029), 0x515668],
        [c + 0.012, gutter, 0x5b5351],
        [c + 0.036, gutter, 0x948a80],
        [c + 0.068, top - 0.014, 0xd3c8b7],
        [c + 0.092, top, 0xb5a8a0],
        [face, top, 0x56483c],
        [face + 0.019, top - 0.019, bed],
        [middle, y(middle, mix(0.046, bank(t), lift)), bed],
        [p - 0.05, y(p, 0.084), 0x50443c],
        [p, y(p, 0.143), 0xa39891],
        [p + 1.92, y(p + 1.92, 0.165), 0x968779],
        [p + 1.99, y(p + 1.99, 0.115), 0x53493d],
        [p + 2.28, y(p + 2.28, 0.072), 0x4d4837],
        [p + 2.48, y(p + 2.48, -0.08), 0],
      ]
    },
    1.19,
    11,
  )

  // USGS 3DEP Santa Clara tile 15509750. The 2 m game DEM falls
  // toward the track early. Carry the outside shoulder out at street
  // grade and bury a separate road-facing parapet in that slope.
  const rim = (t: number) =>
    road(t) +
    1.47 -
    0.11 * smooth(t, 268, 280) -
    0.89 * smooth(t, 273, 339) +
    0.88 * (1 - smooth(t, 195, 198))
  const shelf = (t: number) => road(t) + 0.085 + 0.155 * smooth(t, 232, 251) - 0.13 * smooth(t, 309, 330)
  run(
    151,
    323.9,
    (t) => {
      const w = walk(t) + 2.04,
        k = smooth(t, 151, 156) * (1 - smooth(t, 320, 323.9))
      const inner = ground(t, w)
      const y = shelf(t),
        top = rim(t)
      const wall = smooth(t, 188, 191) * (1 - smooth(t, 320, 323.9))
      const base = Math.min(ground(t, 19.5), ground(t, 19.12)) - 0.28
      const cap = mix(base + 0.18, top, wall)
      const foot = mix(base, y, wall)
      return [
        [w, inner - 0.09, 0x57473e],
        [w + 0.2, inner + 0.064 * k, 0x514638],
        [13.55, mix(ground(t, 13.55) - 0.12, Math.max(y, ground(t, 13.55) + 0.08), k), 0x625544],
        [15.47, mix(ground(t, 15.47) - 0.11, y + 0.07, k), 0x726956],
        [18.97, foot, 0x494043],
        [19.12, foot, 0x746565],
        [19.12, mix(foot, cap, 0.16), 0xa59a92],
        [19.12, cap - 0.145, 0x615963],
        [19.085, cap - 0.103, 0xbeb3a5],
        [19.085, cap - 0.023, 0xe3d9ca],
        [19.13, cap, 0xcac5b9],
        [19.63, cap, 0x78717a],
        [19.63, base, 0],
      ]
    },
    1.35,
  )
  for (let t = 192; t < 319; t += 3.66) {
    const h = shelf(t),
      y = rim(t) - 0.15
    vertex([t, 19.107, h], 0x655c59)
    vertex([t, 19.107, y], 0x7a6f69)
    vertex([t + 0.037, 19.107, y], 0x7a6f69)
    vertex([t, 19.107, h], 0x655c59)
    vertex([t + 0.037, 19.107, y], 0x7a6f69)
    vertex([t + 0.037, 19.107, h], 0x655c59)
  }
  planting(vertex, ground, shelf, curb, walk, bank)

  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(rgb, 3))
  geo.computeVertexNormals()
  geo.computeBoundingBox()
  const mesh = new T.Mesh(geo, finish)
  mesh.name = 'Piper Drive west shoulder'
  geo.boundingBox!.getCenter(mesh.position)
  geo.translate(-mesh.position.x, -mesh.position.y, -mesh.position.z)
  batch.attach(mesh)
}
