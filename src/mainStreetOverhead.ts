import * as T from 'three'
import { hazeTexture } from './roadster'
import type { DeckPanels } from './decks'

type Point = [number, number, number]
type Position = (along: number, right: number, height: number) => Point
type Profile = [number, number][]

// A row along each deck sample, with optional intermediate sections for the
// curved wire screen. UVs measure distance rather than counting OSM segments.
function skin(stations: number[], profile: Profile, point: Position, scale: number, repeat: number) {
  const xyz: number[] = [],
    uv: number[] = [],
    index: number[] = []
  const n = profile.length
  for (const d of stations) {
    let v = 0
    for (const [i, [u, h]] of profile.entries()) {
      if (i) v += Math.hypot(u - profile[i - 1][0], h - profile[i - 1][1])
      const k = xyz.length / 3
      xyz.push(...point(d, u, h))
      uv.push(v / scale, d / repeat)
      if (i && k >= n) index.push(k - n - 1, k - n, k, k - n - 1, k, k - 1)
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  g.setIndex(index)
  g.computeVertexNormals()
  return g
}

// One small tiling diamond. Mipmaps preserve average wire coverage through
// oblique driver views instead of switching the mesh on and off with distance.
function wire() {
  const c = document.createElement('canvas')
  c.width = c.height = 32
  const g = c.getContext('2d')!
  g.lineWidth = 2.55
  g.strokeStyle = '#53535f'
  g.moveTo(0, 0)
  g.lineTo(32, 32)
  g.moveTo(32, 0)
  g.lineTo(0, 32)
  g.stroke()
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.anisotropy = 4
  const material = new T.MeshBasicMaterial({ map, side: T.DoubleSide, transparent: true, depthWrite: false })
  material.forceSinglePass = true
  return material
}

const lamps = [71.72, 163.6]

// Both directions have two lanes. The westbound street sequence shows
// paired SIGNAL / AHEAD legends on the descent. Keep paint on the deck
// itself so the headlamps, tire shadow and markings all follow one surface.
function paving(west: boolean, length: number, half: number, daylight: boolean) {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 2048
  const g = c.getContext('2d')!
  const sx = c.width / (2 * half),
    sy = c.height / length
  g.translate(c.width / 2, c.height)
  g.scale(sx, -sy)
  const base = g.createLinearGradient(-half, 0, half, 0)
  for (const [i, tint] of [
    '#514f57',
    '#78777a',
    '#838083',
    '#79787b',
    '#807e82',
    '#747379',
    '#828084',
    '#77767a',
    '#514f57',
  ].entries())
    base.addColorStop(i / 8, tint)
  g.fillStyle = base
  g.fillRect(-half, 0, 2 * half, length)
  if (!daylight) {
    g.fillStyle = '#18203f26'
    g.fillRect(-half, 0, 2 * half, length)
  }
  // Subtle traffic wear and dark gutter lines along the concrete pour.
  for (const side of [-1, 1]) {
    for (const wheel of [-0.8, 0.8]) {
      const center = side * 1.66 + wheel
      const wear = g.createLinearGradient(center - 0.53, 0, center + 0.53, 0)
      wear.addColorStop(0, '#29273d00')
      wear.addColorStop(0.5, '#29273d31')
      wear.addColorStop(1, '#29273d00')
      g.fillStyle = wear
      g.fillRect(center - 0.53, 0, 1.06, length)
    }
    g.fillStyle = side < 0 ? '#efbc56' : '#e4e1db'
    g.fillRect(side * (half - 0.36) - 0.058, 0, 0.116, length)
  }
  g.fillStyle = '#edeae3'
  for (let d = 1.6; d < length; d += 12.2) g.fillRect(-0.07, d, 0.14, 3.05)
  if (west) {
    g.save()
    g.scale(1, -1)
    g.font = 'bold 4px sans-serif'
    g.textAlign = 'center'
    for (const x of [-1.65, 1.65]) {
      g.fillText('SIGNAL', x, -138, 2.2)
      g.fillText('AHEAD', x, -152, 1.96)
    }
    g.restore()
  }
  for (const joint of [0.1, 12, 41, 70, 99, 125, 148, length - 0.18]) {
    const d = west ? joint : length - joint
    g.fillStyle = '#484552'
    g.fillRect(-half, d, 2 * half, 0.092)
    g.fillStyle = '#a7a1a4'
    g.fillRect(-half, d + 0.094, 2 * half, 0.045)
  }
  if (west && !daylight)
    for (const d of lamps) {
      g.save()
      g.translate(2.5, d)
      g.scale(1, 1.7)
      const pool = g.createRadialGradient(0, 0, 0, 0, 0, 10)
      pool.addColorStop(0, '#ffdb9d80')
      pool.addColorStop(1, '#ffbd7400')
      g.fillStyle = pool
      g.fillRect(-10, -10, 20, 20)
      g.restore()
    }
  let seed = 514
  const pixels = g.getImageData(0, 0, c.width, c.height)
  for (let i = 0; i < pixels.data.length; i += 4) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    const grit = (seed >>> 27) * 0.64 - 10 - (pixels.data[i] > 190 && seed % 9 === 0 ? 67 : 0)
    for (let k = i; k < i + 3; k++) pixels.data[k] += grit
  }
  g.putImageData(pixels, 0, 0)
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 8
  return map
}

// Main Street Overhead, Caltrans 37-0355L/R. The UP line passes below.
// All offsets fit the existing gameplay width. The raised north sidewalk
// begins at the original westbound barrier contact, outside the lane.
export function mainStreetOverhead(
  scene: T.Scene,
  way: number,
  stations: number[],
  half: number,
  point: Position,
  face: DeckPanels['face'],
  concrete: T.Material,
) {
  const west = way === 157811615,
    length = stations.at(-1)!
  const daylight = location.search.includes('daylight')
  const pavement = new T.MeshStandardMaterial({
    map: paving(west, length, half, daylight),
    side: T.DoubleSide,
    roughness: 0.84,
    metalness: 0.03,
    envMapIntensity: 0.68,
  })
  pavement.customProgramCacheKey = () => 'ld-mainst-overhead'
  pavement.onBeforeCompile = concrete.onBeforeCompile
  const road = new T.Mesh(
    skin(
      stations,
      [
        [-half, 0],
        [half, 0],
      ],
      point,
      2 * half,
      length,
    ),
    pavement,
  )
  road.name = 'Main Street Overhead pavement ' + way
  road.receiveShadow = true
  scene.add(road)

  const walk = west ? 1.5 : 0
  const fence = half + walk + 0.28
  const screen: Profile = west
    ? [
        [fence, 0.61],
        [fence, 2.15],
        [fence - 0.035, 2.38],
        [fence - 0.14, 2.59],
        [fence - 0.31, 2.76],
        [fence - 0.77, 3.08],
      ]
    : [
        [fence, 0.55],
        [fence, 2.42],
      ]
  const mesh = new T.Mesh(skin(stations, screen, point, 0.095, 0.095), wire())
  mesh.name = 'Main Street Overhead screen ' + way
  scene.add(mesh)

  // Cross-section ribbons use the shared concrete batch and its vehicle lighting.
  const color = new T.Color()
  function shade(tint: number, d: number, u: number) {
    if (daylight) return tint
    const range = Math.min(Math.abs(d - lamps[0]), Math.abs(d - lamps[1]))
    const lit = west ? (u > 0 ? 1 : 0.55) * Math.exp(-((range / 11) ** 2)) : 0
    color.setHex(tint)
    color.r *= 0.43 + 0.59 * lit
    color.g *= 0.49 + 0.35 * lit
    color.b *= 0.71 + 0.12 * lit
    return color.getHex()
  }
  function ribbon(a: number, b: number, u: number, h: number, v: number, k: number, tint: number) {
    face(
      point(a, u, h),
      point(a, v, k),
      point(b, v, k),
      point(b, u, h),
      h > 10 ? tint : shade(tint, (a + b) / 2, u),
    )
  }
  function panel(d: number, u: number, h: number, v: number, k: number, tint: number) {
    face(point(d, u, h), point(d, v, h), point(d, v, k), point(d, u, k), tint)
  }
  function box(d: number, depth: number, u: number, v: number, h: number, k: number, tint: number) {
    const a = d - depth / 2,
      b = d + depth / 2
    for (const end of [a, b]) panel(end, u, h, v, k, tint)
    ribbon(a, b, u, h, u, k, tint)
    ribbon(a, b, v, h, v, k, tint)
    ribbon(a, b, u, k, v, k, 0xded4c1)
    ribbon(a, b, u, h, v, h, 0x504e59)
  }
  for (let i = 1; i < stations.length; i++) {
    const a = stations[i - 1],
      b = stations[i]
    if (west) {
      ribbon(a, b, half, 0, half, 0.13, 0x726b70)
      ribbon(a, b, half, 0.13, half + 0.035, 0.17, 0xe3d7c6)
      ribbon(a, b, half + 0.035, 0.17, half + 1.3, 0.17, 0xb9ada4)
      ribbon(a, b, half + 1.3, 0.17, half + walk, 0.17, 0x91868a)
      ribbon(a, b, half + 0.38, -0.43, half + walk, -0.43, 0x3b374d)
      ribbon(a, b, half, 0, half + 0.38, -0.43, 0x625e6b)
    }
    for (const side of [-1, 1]) {
      const edge = side < 0 ? -half : half + walk
      const base = side > 0 && west ? 0.17 : 0
      const top = base + (base ? 0.46 : 0.56)
      const strip = (u: number, h: number, v: number, k: number, color: number) =>
        ribbon(a, b, edge + side * u, h, edge + side * v, k, color)
      strip(0, base, 0, base + 0.09, 0x716b73)
      strip(0, base + 0.09, 0.018, top - 0.04, side < 0 ? 0x948991 : 0xada19b)
      strip(0.018, top - 0.04, 0.05, top, 0xd4c6b2)
      strip(0.05, top, 0.38, top, 0xbfb5a7)
      strip(0.38, top, 0.38, -0.43, 0x928992)
      if (base) strip(0, -0.43, 0.38, -0.43, 0x3b374d)
      // Paired tubes over the walk, single lower rail on the median.
      for (const h of base ? [0.86, 1.15] : [0.91]) {
        strip(0.16, h - 0.077, 0.055, h - 0.05, 0x57535d)
        strip(0.055, h - 0.05, 0.055, h + 0.018, 0x9e978f)
        strip(0.055, h + 0.018, 0.104, h + 0.071, 0xe7d5b5)
        strip(0.104, h + 0.071, 0.193, h + 0.054, 0xc6bdaf)
        strip(0.193, h + 0.054, 0.16, h - 0.077, 0x787381)
      }
    }
    for (const j of west ? [1, 4, 5] : [1]) {
      const [u, h] = screen[j]
      ribbon(a, b, u - 0.015, h - 0.022, u - 0.015, h + 0.021, 0x65636d)
      ribbon(a, b, u - 0.02, h + 0.021, u + 0.02, h + 0.021, 0xb4b0ad)
    }
  }

  // Bent uprights, cast joints and short saddles along each pipe rail.
  const bays = Math.round(length / 3.05)
  for (let j = 0; j <= bays; j++) {
    const d = 0.12 + ((length - 0.24) * j) / bays
    for (let i = 1; i < screen.length; i++) {
      const [u, h] = screen[i - 1],
        [v, k] = screen[i]
      for (const s of [-0.035, 0.035])
        face(
          point(d + s, u - 0.034, h),
          point(d + s, u + 0.034, h),
          point(d + s, v + 0.034, k),
          point(d + s, v - 0.034, k),
          0x5b5863,
        )
      for (const s of [-0.034, 0.034]) ribbon(d - 0.035, d + 0.035, u + s, h, v + s, k, 0x939199)
    }
    if (west && j > 0 && j < bays) ribbon(d - 0.013, d + 0.013, half + 0.034, 0.173, half + walk, 0.173, 0x635e65)
    for (const side of [-1, 1]) {
      const edge = side < 0 ? -half : half + walk
      const foot = side > 0 && west ? 0.63 : 0.56
      box(d, 0.13, edge + side * 0.15, edge + side * 0.245, foot, foot > 0.6 ? 1.17 : 0.91, 0x757077)
      if (j % 2 === 0)
        ribbon(d - 0.018, d + 0.018, edge - side * 0.002, foot - 0.44, edge + side * 0.015, foot - 0.02, 0x554e55)
      if (j === 0 || j === bays) {
        box(d, 0.23, edge, edge + side * 0.38, -0.42, foot + 0.5, 0xa39895)
        if (side > 0 && west) panel(j === 0 ? 0 : length, half, -0.43, half + walk, 0.17, 0x7f7580)
      }
    }
  }
  if (!west) return

  // Two heads resolved in the 2020 survey. The last mast carries the
  // printed traffic-signal warning visible on the downhill approach.
  for (const d of lamps) {
    const offset = d === lamps[0] ? 0 : 0.85
    const mast: Profile = [
      [fence + 0.035, 0.63],
      [fence + 0.035, 8.49],
      [5.39, 9.15],
      [5.2, 9.63],
      [4.91, 9.95],
      [4.55, 10.16],
      [2.78 + offset, 10.55],
    ]
    const head = 2.78 + offset
    for (let j = 1; j < mast.length; j++) {
      const [u, h] = mast[j - 1],
        [v, k] = mast[j]
      const angle = Math.atan2(k - h, v - u)
      const rim = (x: number, y: number, i: number) => {
        const r = 0.105 - 0.005 * y,
          s = r * Math.sin((i * Math.PI) / 4)
        return point(d + r * Math.cos((i * Math.PI) / 4), x + s * Math.sin(angle), y - s * Math.cos(angle))
      }
      for (let i = 0; i < 8; i++)
        face(
          rim(u, h, i),
          rim(u, h, i + 1),
          rim(v, k, i + 1),
          rim(v, k, i),
          [0x68616a, 0x847d80, 0xc7bcae, 0xada6a4][i % 4],
        )
    }
    box(d, 0.36, head - 0.43, head + 0.34, 10.37, 10.57, 0x777582)
    box(d, 0.31, head - 0.4, head + 0.13, 10.32, 10.38, daylight ? 0xd9d7ca : 0xffdf99)
    ribbon(d - 0.146, d + 0.146, head - 0.39, 10.319, head + 0.12, 10.319, daylight ? 0xd9d7ca : 0xffdf99)
  }
  if (!daylight) {
    const glow = new T.BufferGeometry()
    glow.setAttribute(
      'position',
      new T.Float32BufferAttribute(
        lamps.flatMap((d, i) => point(d, 2.65 + i * 0.85, 10.24)),
        3,
      ),
    )
    const halos = new T.Points(
      glow,
      new T.PointsMaterial({
        map: hazeTexture(),
        color: 0xffdc9c,
        size: 5.1,
        opacity: 0.8,
        transparent: true,
        depthWrite: false,
        blending: T.AdditiveBlending,
        toneMapped: false,
      }),
    )
    halos.name = 'Main Street Overhead lamps ' + way
    scene.add(halos)
  }
  const sign = lamps[1] - 0.15
  const center = fence + 0.035,
    y = 4.21
  const front = (x: number, h: number, depth = 0): Point => point(sign - depth, center + x, y + h)
  for (const [r, depth, tint] of [
    [0.72, -0.028, 0x858389],
    [0.72, 0, 0xffbf33],
    [0.69, 0.009, 0x393544],
    [0.66, 0.018, 0xffbb25],
  ])
    face(front(-r, 0, depth), front(0, r, depth), front(r, 0, depth), front(0, -r, depth), tint)
  panel(sign - 0.027, center - 0.15, y - 0.4, center + 0.15, y + 0.4, 0x282936)
  for (const [h, color] of [
    [0.25, 0xcf4737],
    [0, 0xffc347],
    [-0.25, 0x369276],
  ]) {
    const p = (i: number) =>
      front(0.106 * Math.cos((i * Math.PI) / 6), h + 0.106 * Math.sin((i * Math.PI) / 6), 0.036)
    for (let i = 0; i < 12; i += 2) face(front(0, h, 0.036), p(i), p(i + 1), p(i + 2), color)
  }
}
