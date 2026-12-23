// E Calaveras at Park Victoria. Measurements are local metres. The location
// pins are game UI. Only separately evidenced faces receive physical artwork.
import * as T from 'three'
import type { Batches } from './batch'
import { footprint } from './businessEvidence'
import type { Flat } from './ground'
import type { Lot, Lots, Terrain } from './map'
import { stations, type Canopy, type Station } from './stations'
import type { Block } from './storefronts'

const white = '#eeeae0',
  steel = '#a7a69e',
  dark = '#3c424a'
type Corner = 'north' | 'south'
type Ink = CanvasRenderingContext2D

// Fingerprints bind the site to the exact occupied building, canopy layout,
// dated mount and parcel, including the formerly reversed Marathon structures.
export function cornerStation(s: Station, shops: Map<number, Lot>): Corner | undefined {
  const lot = s.shop && shops.get(s.shop.id)
  if (!lot) return
  const c = s.canopies
  if (
    s.address === '27 S Park Victoria Dr' &&
    s.brand === '76' &&
    s.name === '76 · S Park Victoria' &&
    s.pylon[2] === -2.161 &&
    c[0]?.angle === 0.265 &&
    lot.osmId === 95777764 &&
    footprint(lot.ring) === 932699806 &&
    c.length === 1 &&
    c[0].id === 95777765 &&
    c[0].x === -5.81 &&
    c[0].z === 34.38 &&
    s.pylon[0] === -6.04 &&
    s.pylon[1] === 14.54
  )
    return 'south'
  if (
    s.address === '12 N Park Victoria Dr' &&
    s.brand === 'Marathon' &&
    s.name === 'Marathon · N Park Victoria' &&
    s.pylon[2] === 0.972 &&
    c[0]?.angle === 0.245 &&
    c[1]?.angle === 1.8158 &&
    lot.osmId === 304323237 &&
    footprint(lot.ring) === 1536488826 &&
    c.length === 2 &&
    c[0].id === 304323238 &&
    c[1].id === 304323239 &&
    c[0].x === 11.85 &&
    c[0].z === -49.45 &&
    c[1].x === 28.86 &&
    c[1].z === -33.28 &&
    s.pylon[0] === 14.82 &&
    s.pylon[1] === -26.66
  )
    return 'north'
}

export function oceanTenant(lots: Lots) {
  const entries = lots.directory?.businesses.filter((m) => m.id === 'n6682154727')
  const m = entries?.[0]
  if (
    entries?.length !== 1 ||
    !m ||
    m.name !== 'Ocean Supermarket' ||
    lots.directory!.businesses.some(
      (other) =>
        other !== m &&
        other.building === m.building &&
        (other.address === m.address || (other.x === m.x && other.z === m.z)),
    ) ||
    m.approx ||
    m.door ||
    m.address !== '2 South Park Victoria Drive' ||
    m.center !== 'w1103151626' ||
    m.building !== 39041817 ||
    m.x !== 103.55 ||
    m.z !== 19.23
  )
    return false
  const b = lots.buildings.filter((b) => b.osmId === m.building)
  return b.length === 1 && !b[0].omitted && footprint(b[0].ring) === 233793657
}

function surface(w: number, h: number, paint: (g: Ink) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  paint(canvas.getContext('2d')!)
  const texture = new T.CanvasTexture(canvas)
  texture.colorSpace = T.SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

function plane(batch: Batches, key: string, texture: T.Texture) {
  batch.parts.set(key, {
    geo: new T.PlaneGeometry(),
    mat: new T.MeshBasicMaterial({ map: texture, alphaTest: 0.32 }),
  })
}

function local(batch: Batches, x: number, y: number, z: number, yaw: number) {
  const c = Math.cos(yaw),
    s = Math.sin(yaw)
  const at = (u: number, v: number): [number, number] => [x + u * c + v * s, z - u * s + v * c]
  const add = batch.frame(x, y, z, yaw)
  function face(key: string, u: number, h: number, v: number, w: number, d: number, tint = '#ffffff') {
    const [a, b] = at(u, v)
    batch.shape(key, a, y + h, b, w, d, 1, tint, yaw)
  }
  function attach(mesh: T.Mesh, u: number, h: number, v: number) {
    const [a, b] = at(u, v)
    mesh.position.set(a, y + h, b)
    mesh.rotation.y = yaw
    batch.attach(mesh)
  }
  return { at, add, face, attach }
}

// The observed globe is unprinted here. Exact mark orientations are unconfirmed.
function globe(batch: Batches, map: Terrain, station: Station, block: Block) {
  const [x, z, a] = station.pylon
  const f = local(batch, x, map.height(x, z), z, a)
  f.add('cylinder', 0, 2.34, 0, 0.39, 5.88, 0.39, '#746d67')
  f.add('cylinder', 0, 0.34, 0, 0.82, 1.36, 0.82, steel)
  f.add('cylinder', 0, 4.91, 0, 0.81, 0.29, 0.81, '#675956')
  f.add('box', 0, 2.84, 0, 3.02, 1.34, 0.59, '#696467')
  for (const k of [-1, 1]) {
    f.add('box', 0, 2.84, k * 0.31, 2.85, 1.17, 0.049, '#292831')
    for (let i = -1; i <= 1; i++) f.add('box', 0, 2.84 + i * 0.363, k * 0.34, 2.71, 0.305, 0.036, '#1d1f26')
  }
  block(x, z, 0.81, 0.81, a)
  const ball = new T.Mesh(
    new T.SphereGeometry(1.29, 40, 22),
    new T.MeshLambertMaterial({color: '#ff531d', emissive: '#ff531d', emissiveIntensity: 0.58}),
  )
  f.attach(ball, 0, 6.19, 0)
  locationPin(batch, '76', x, map.height(x, z) + 7.72, z)
}

// Use the same instanced parts as the generic pump hardware. The two
// separate north hips do not carry inferred chain marks or price copy.
export function cornerRoof(batch: Batches, c: Canopy, y: number, side: Corner) {
  const add = batch.frame(c.x, y, c.z, c.angle),
    north = side === 'north',
    w = c.width,
    d = c.depth
  add('box', 0, 0.105, 0, w, 0.21, d, white)
  add('box', 0, 0.26, 0, w + 0.055, 0.18, d + 0.055, north ? '#c7bca4' : '#bcb9af')
  add('box', 0, 0.125, 0, w + 0.072, 0.07, d + 0.072, '#fff0cc', 0, true)
  if (north) {
    // Four triangular faces around a single apex.
    const geo = new T.ConeGeometry(1, 1, 4, 1, true, Math.PI / 4)
    geo.scale(w / Math.SQRT2, 1.79, d / Math.SQRT2)
    const mesh = new T.Mesh(geo, new T.MeshLambertMaterial({ color: '#e4dcbd' }))
    mesh.position.set(c.x, y + 1.237, c.z)
    mesh.rotation.y = c.angle
    batch.attach(mesh)
    for (const k of [-1, 1])
      for (const j of [-1, 1]) {
        const u = (k * w) / 2,
          v = (j * d) / 2
        batch.beam(
          [c.x, y + 2.14, c.z],
          [
            c.x + u * Math.cos(c.angle) + v * Math.sin(c.angle),
            y + 0.35,
            c.z - u * Math.sin(c.angle) + v * Math.cos(c.angle),
          ],
          0.089,
          '#d3cab7',
        )
      }
  } else {
    // Low terracotta apron around a shallow mechanical roof.
    for (let i = 0; i < 6; i++)
      add(
        'box',
        0,
        0.37 + i * 0.097,
        0,
        w + 0.12 - 0.31 * i,
        0.12,
        d + 0.12 - 0.31 * i,
        i % 2 ? '#a67357' : '#8e5c48',
      )
    add('box', 0, 0.92, 0, w - 1.8, 0.08, d - 1.8, '#916048')
  }
}

// A map pin is intentionally screen-facing, offset above the measured cabinet.
// The March 2026 sign permit establishes Marathon, not the artwork on any face.
function locationPin(
  batch: Batches,
  title: 'Marathon' | 'Ocean Supermarket' | '76',
  x: number,
  y: number,
  z: number,
) {
  const width = title === 'Marathon' ? 572 : title === '76' ? 257 : 968
  const texture = surface(width, 160, (g) => {
    g.fillStyle = 'rgba(15,29,43,.94)'
    g.strokeStyle = '#d0e5e1'
    g.lineWidth = 4
    g.beginPath()
    g.roundRect(4, 4, width - 8, 123, 40)
    g.fill()
    g.stroke()
    g.fillStyle = '#ffcd72'
    g.beginPath()
    g.moveTo(width / 2 - 22, 132)
    g.lineTo(width / 2, 158)
    g.lineTo(width / 2 + 22, 132)
    g.fill()
    g.fill(new Path2D('M67 103C59 91 35 69 35 50A32 32 0 1 1 99 50C99 69 75 91 67 103Z'))
    g.fillStyle = '#15232d'
    g.beginPath()
    g.arc(67, 50, 13, 0, Math.PI * 2)
    g.fill()
    g.fillStyle = '#fff'
    g.font = '700 90px Barlow,Arial,sans-serif'
    g.textBaseline = 'middle'
    g.fillText(title, 121, 65, width - 156)
  })
  const mat = new T.SpriteMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
    sizeAttenuation: false,
    fog: false,
  })
  const pin = new T.Sprite(mat)
  pin.position.set(x, y, z)
  pin.center.set(0.5, 0)
  pin.onBeforeRender = (_renderer, _scene, camera) => {
    // Keep the long market name clear of the touch controls on the approach.
    const compact = window.innerHeight < 550
    const h = compact ? 0.055 : 0.042
    pin.scale.set(Math.min((h * width) / 160, compact ? 0.239 : 0.255), h, 1)
    pin.updateMatrixWorld()
    const r = pin.position.distanceTo(camera.position)
    const smooth = T.MathUtils.smoothstep
    // Keep the observed market entrance legible up close.
    let fade = title === 'Ocean Supermarket' ? smooth(r, 43, 67) : 1
    // Looking east, the near globe passes directly across the market.
    // Fade the whole UI label through that sightline instead of clipping words.
    if (title === 'Ocean Supermarket' && camera.position.x < -6.04) {
      const dx = -6.04 - camera.position.x,
        dz = 14.54 - camera.position.z
      const separation = Math.abs(dx * (z - camera.position.z) - dz * (x - camera.position.x))
      fade *= smooth(separation / Math.max(1, Math.hypot(dx, dz) * r), 0.075, 0.125)
    }
    mat.opacity =
      fade *
      smooth(r, 6, 12) *
      (1 - smooth(r, title === 'Ocean Supermarket' ? 141 : 103, title === 'Ocean Supermarket' ? 176 : 139))
  }
  pin.userData.release = () => texture.dispose()
  batch.attach(pin)
}

function northSite(batch: Batches, map: Terrain, s: Station, block: Block) {
  const [x, z, a] = s.pylon,
    y = map.height(x, z)
  const pole = batch.frame(x, y, z, a)
  pole('cylinder', 0, 2.37, 0, 0.47, 5.88, 0.47, steel)
  pole('cylinder', 0, 0.28, 0, 0.91, 1.42, 0.91, '#878684')
  // Keep the measured pole fixed. Offset the cabinet clear of signal 6653.
  pole('box', 0.35, 6.04, 0, 2.71, 3.47, 0.82, '#a49f91')
  for (const k of [-1, 1]) {
    pole('box', 0.35, 6.8, k * 0.42, 2.46, 1.64, 0.06, white)
    pole('box', 0.35, 5.21, k * 0.42, 2.46, 1.33, 0.06, dark)
    for (const h of [4.81, 5.21, 5.61]) pole('box', 0.35, h, k * 0.46, 2.24, 0.33, 0.05, '#20212a')
  }
  block(x, z, 0.92, 0.92, a)
  locationPin(batch, 'Marathon', x, y + 7.96, z)
  const shop = batch.frame(22.33, map.height(15.76, -55.97), -48.075, Math.atan2(-15.79, 13.14))
  shop('box', 0, 4.83, -5.81, 20.43, 0.89, 11.6, '#c9bba2')
  shop('box', 0, 5.34, -5.81, 20.64, 0.18, 11.81, white)
  shop('box', -6.23, 3.22, 0.97, 7.87, 0.34, 2.72, white)
  shop('box', -6.23, 3.01, 2.27, 7.87, 0.1, 0.13, '#ffeac2', 0, true)
  shop('box', -3.58, 5.89, -9.74, 1.61, 1.14, 0.94, steel)
}

// Hand-built strokes for the two 海 洋 tiles. Use the same forms regardless
// of the platform's fallback fonts.
function tiles(g: Ink, x: number, y: number, n: number, color: string) {
  g.save()
  g.translate(x, y)
  g.scale(n / 100, n / 100)
  g.lineCap = 'round'
  g.lineJoin = 'round'
  for (let i = 0; i < 2; i++) {
    g.fillStyle = '#fffef5'
    g.fillRect(0, 0, 100, 100)
    g.strokeStyle = color
    g.lineWidth = 5.4
    g.stroke(new Path2D('M12 14l12 9M9 39l12 8M11 83l13-27'))
    g.stroke(
      new Path2D(
        i === 0
          ? 'M49 9Q43 22 30 34M44 19L91 17M46 33L81 30L76 85Q75 95 62 88M46 33L35 75L88 72M29 55L93 52M56 39L64 47M54 60L63 67'
          : 'M45 10L54 22M79 9L71 24M35 29L89 26M38 48L85 45M30 68L94 64M61 28L61 92',
      ),
    )
    g.translate(113, 0)
  }
  g.restore()
}
function oceanInk() {
  return surface(1536, 300, (g) => {
    function raised(t: string, x: number, y: number, w: number, h: number, color: string) {
      g.save()
      g.font = '900 172px Arial,sans-serif'
      const m = g.measureText(t)
      g.translate(x, y)
      g.scale(w / m.width, h / m.actualBoundingBoxAscent)
      g.fillStyle = '#2b2f39'
      g.fillText(t, 3, 7)
      g.fillStyle = color
      g.fillText(t, 0, 0)
      g.restore()
    }
    tiles(g, 212, 18, 143, '#be864d')
    raised('OCEAN', 551, 162, 770, 147, '#39bfea')
    raised('SUPERMARKET', 25, 282, 1483, 94, '#ef343e')
  })
}

function ocean(batch: Batches, map: Terrain, lots: Lots, decor: Flat, block: Block) {
  const f = local(batch, 82.41, map.height(82.41, 26.49), 26.49, -1.2982)
  const { add } = f
  // Shallow barrel over the supermarket alone. The smaller suites extend
  // past the right shoulder. The neighboring arcade stays unlettered.
  const profile = new T.Shape()
  profile.moveTo(-14.4, 0)
  profile.quadraticCurveTo(0, 3.36, 14.4, 0)
  profile.lineTo(14.4, -0.18)
  profile.lineTo(-14.4, -0.18)
  profile.closePath()
  const arch = new T.Mesh(
    new T.ExtrudeGeometry(profile, { depth: 41.71, curveSegments: 32, bevelEnabled: false }),
    new T.MeshLambertMaterial({ color: '#596470' }),
  )
  f.attach(arch, 1, 4.78, -41.24)
  const edge = new T.Shape()
  edge.moveTo(-14.54, 0)
  edge.quadraticCurveTo(0, 3.4, 14.54, 0)
  edge.lineTo(14.54, 0.22)
  edge.quadraticCurveTo(0, 3.62, -14.54, 0.22)
  edge.closePath()
  const trim = new T.Mesh(
    new T.ExtrudeGeometry(edge, { depth: 1.61, curveSegments: 32, bevelEnabled: false }),
    new T.MeshLambertMaterial({ color: white }),
  )
  f.attach(trim, 1, 4.71, 0.39)
  add('box', 0, 4.22, 0.33, 49.42, 1.04, 0.42, dark)
  add('box', 0, 3.91, 1.32, 49.48, 0.21, 2.43, white)
  for (let i = -7; i <= 7; i++) {
    const u = 1 + i * 3.185,
      h = 0.71 + 1.68 * Math.max(0, 1 - ((u - 1) / 14.4) ** 2)
    add('box', u, 4 + h * 0.5, 0.55, 0.085, h, 0.11, steel)
    add('cylinder', u, 1.8, 2.12, 0.132, 4.14, 0.132, white)
    add('box', u, 3.8, 1.31, 0.11, 0.18, 2.59, white)
    add('box', u, 0.18, 2.12, 0.232, 0.64, 0.232, '#8b8f8b')
    if (Math.abs(i) > 4) add('box', u, 4.76, 1.08, 3.2, 0.23, 1.88, white)
  }
  // Letter returns carried on an open steel grid rather than a backing.
  for (const [h, width] of [
    [4.16, 14.44],
    [4.94, 14.44],
    [5.5, 10.22],
    [6.39, 10.22],
  ])
    add('box', 1, h, 2.14, width, 0.065, 0.065, white)
  for (let i = -7; i <= 7; i++) {
    const tall = Math.abs(i) <= 5
    add('box', 1 + i * 1.023, tall ? 5.18 : 4.46, 2.14, 0.063, tall ? 2.52 : 1.14, 0.073, white)
  }
  if (!oceanTenant(lots)) return
  locationPin(batch, 'Ocean Supermarket', 80.6, map.height(80.6, 27) + 11.2, 27)
  plane(batch, 'pvOcean', oceanInk())
  f.face('pvOcean', 1, 5.257, 2.192, 12.92, 2.53, '#4b3541')
  f.face('pvOcean', 1, 5.303, 2.31, 12.92, 2.53)
  // Keep the pylon blank. The only documented face dates to 2008. The posts
  // sit at the tip of the landscape island. Retain the opening behind it.
  // Set back 0.9 m along the island to clear private way 899339460.
  const x = 28.27,
    z = 6.74,
    a = -0.499
  const p = local(batch, x, map.height(x, z), z, a)
  for (const u of [-1.44, 1.37]) {
    p.add('cylinder', u, 5.35, 0, 0.39, 12.7, 0.39, '#807f7e')
    p.add('cylinder', u, 0.2, 0, 0.65, 1.34, 0.65, steel)
    block(...p.at(u, 0), 0.65, 0.65, a)
  }
  p.add('box', 0, 12.74, 0, 8.11, 2.93, 1.2, '#817c72')
  p.add('box', 0, 12.74, 0.61, 7.96, 2.78, 0.07, white)
  decor.shadows.push([x, z, 1.2, -a, 2])
}

export function parkVictoria(batch: Batches, map: Terrain, lots: Lots, decor: Flat, block: Block) {
  const shops = new Map(
    lots.buildings.filter((b) => b.osmId === 95777764 || b.osmId === 304323237).map((b) => [b.osmId, b]),
  )
  for (const station of stations) {
    const corner = cornerStation(station, shops)
    if (corner === 'south') {
      globe(batch, map, station, block)
      const roof = batch.frame(-18.78, map.height(-18.78, 42), 42, 0.35)
      roof('hip', 0, 4.62, 0, 10.66, 0.89, 7.95, '#88543e', Math.PI / 2)
    }
    if (corner === 'north') northSite(batch, map, station, block)
  }
  ocean(batch, map, lots, decor, block)
}
