import * as T from 'three'
import type { DeckPanels } from './decks'

// 04-SCL-880 PM 6.69, Montague Expressway OC (37 0375). One two-span
// concrete box across the freeway and both collector roads. u follows the
// normal to the freeway, w the normal to Montague. The 3DEP deck class
// bounds are skewed, so square end cuts would land in the collector roads.
export const montagueDecks = new Set([157782105, 157782115, 976213062, 1051001181, 23980061, 23980071])
const a = Math.cos(0.188),
  b = Math.sin(0.188)
const skew = 0.599,
  run = Math.sqrt(1 - skew * skew)
const west = -46,
  east = 44.4,
  north = -21.45,
  south = 19.35
type Point = [number, number, number]
type Face = DeckPanels['face']

function point(u: number, w: number, y: number): Point {
  const v = (w - skew * u) / run
  return [-2178 + a * u + b * v, y, 3775 - b * u + a * v]
}

// Keep the infill just below both v18 driving surfaces. Crown and outer
// fascia heights follow the airborne profile, falling off toward the ends.
function top(u: number, w: number) {
  const t = (u - skew * w) / run
  return 20.03 - 0.000222 * (t - 3) ** 2
}

function deck(u: number, w: number, h: number) {
  return point(u, w, top(u, w) + h)
}

// Recessed webs and a smooth soffit, with form lines and a darker contact
// band over the centre bent. The subdivision follows the vertical curve.
function shell(face: Face) {
  const section = [
    [north, 0, 0xaea09a],
    [north, -0.23, 0x70677a],
    [north + 0.14, -0.31, 0x504959],
    [north + 1.95, -0.53, 0x403a50],
    [north + 2.36, -1.94, 0x635869],
    [north + 2.54, -2.06, 0],
    [south - 2.54, -2.06, 0x675c70],
    [south - 2.36, -1.94, 0x574d61],
    [south - 1.95, -0.53, 0x494257],
    [south - 0.14, -0.31, 0x857589],
    [south, -0.23, 0xc1a899],
    [south, 0, 0],
  ]
  const lo = north + 2.54,
    hi = south - 2.54
  for (let i = 0; i < 20; i++) {
    const u = west + ((east - west) * i) / 20,
      v = west + ((east - west) * (i + 1)) / 20
    const strip = (w: number, j: number, h: number, k: number, color: number) =>
      face(deck(u, w, h), deck(v, w, h), deck(v, j, k), deck(u, j, k), color)
    for (let j = 1; j < section.length; j++) {
      const [w, h, tint] = section[j - 1]
      if (tint) strip(w, section[j][0], h, section[j][1], tint)
      // Close the cut against the two abutments.
      if ((i === 0 || i === 19) && w !== section[j][0]) {
        const end = i ? v : u
        const [r, k] = section[j]
        face(deck(end, w, h), deck(end, r, k), deck(end, r, 0), deck(end, w, 0), 0x766879)
      }
    }
    for (let j = 0; j < 3; j++) strip(lo + ((hi - lo) * j) / 3, lo + ((hi - lo) * (j + 1)) / 3, 0, 0, 0x57586a)
    for (let j = 0; j < 12; j++) {
      const w = lo + ((hi - lo) * j) / 12,
        r = lo + ((hi - lo) * (j + 1)) / 12
      strip(w, r - 0.046, -2.06, -2.06, i === 9 || i === 10 ? 0x393548 : j % 2 ? 0x484255 : 0x4b4559)
      strip(r - 0.046, r, -2.06, -2.06, 0x302d40)
    }
    for (const side of [-1, 1]) {
      const edge = side < 0 ? north : south
      strip(edge, edge - side * 2.54, 0, 0, 0x93888a)
      strip(edge - side * 1.52, edge - side * 1.52, 0, 0.13, 0x554d5a)
      strip(edge, edge - side * 1.52, 0.13, 0.13, 0xb6a594)
    }
  }
}

// The survey resolves the sloping end faces and the support line at the
// median. The hidden crosshead, six shafts and panel joints are estimated.
function supports(face: Face) {
  for (const sign of [-1, 1]) {
    // Offset the slope toward the open span to clear v18's smoothed bank.
    const end = sign < 0 ? west : east,
      toe = sign < 0 ? -35.8 : 32.8
    const seat = end - 2.75 * sign
    for (let i = 0; i < 18; i++) {
      const l = north + ((south - north) * i) / 18,
        r = north + ((south - north) * (i + 1)) / 18
      const panel = (u: number, v: number, h: number, k: number, color: number) => {
        const p = (x: number, w: number, y: number) => point(x, w, y > 0 ? y : top(end, w) + y)
        face(p(u, l, h), p(u, r, h), p(v, r, k), p(v, l, k), color)
      }
      const exposure = Math.min(i, 17 - i)
      const tint = exposure < 2 ? [0x988990, 0x9e8e94] : exposure < 5 ? [0x897c89, 0x8f828e] : [0x766c7e, 0x7b7182]
      panel(toe, seat, 11.82, -2.32, tint[i % 2])
      panel(seat, seat, -2.32, -1.94, 0x514959)
      panel(seat, end, -1.94, -1.94, 0x494454)
      panel(seat, seat, -1.94, -0.46, 0x766b7b)
      panel(seat, end, -0.46, -0.12, 0xab968f)
      // Cast the narrow returns into the bank at both exposed corners.
      if (i === 0 || i === 17) {
        const w = i ? r : l
        face(point(toe, w, 11.82), deck(seat, w, -2.26), deck(end, w, -0.12), point(end, w, 11.8), 0x897887)
      }
    }
  }
  const mid = -0.77
  for (const s of [-1, 1]) {
    const u = mid + s * 1.1
    for (let j = 0; j < 9; j++) {
      const l = north + 2.8 + j * 3.91,
        r = l + 3.91
      face(deck(u, l, -2), deck(u, r, -2), deck(u, r, -2.54), deck(u, l, -2.54), 0x625869)
      face(deck(mid, l, -2.54), deck(mid, r, -2.54), deck(u, r, -2.54), deck(u, l, -2.54), 0x353143)
    }
  }
  for (const w of [north + 2.8, north + 2.8 + 9 * 3.91]) {
    const l = mid - 1.1,
      r = mid + 1.1
    face(deck(l, w, -2), deck(r, w, -2), deck(r, w, -2.54), deck(l, w, -2.54), 0x84788a)
  }
  for (let i = 0; i < 6; i++) {
    const w = -18.05 + 6.82 * i,
      y = top(mid, w)
    const ring = [
      [11.8, 0.46, 1.24],
      [13.74, 0.46, 1.24],
      [13.88, 0.42, 1.04],
      [y - 3.05, 0.42, 1.04],
      [y - 2.48, 0.73, 1.47],
    ]
    const p = (j: number, k: number) => {
      const [h, rx, rz] = ring[k],
        t = (j * Math.PI) / 8,
        x = rx * Math.cos(t)
      return point(mid + x, w + x * skew + rz * Math.sin(t) * run, h)
    }
    for (let j = 0; j < 16; j++) {
      const light = Math.sin(((j + 0.5) * Math.PI) / 8 + 0.6)
      for (let k = 1; k < ring.length; k++)
        face(
          p(j, k - 1),
          p(j + 1, k - 1),
          p(j + 1, k),
          p(j, k),
          k === 1 ? 0x695f73 : k === 4 ? 0x60596e : light > 0.64 ? 0xb8a39e : light > -0.4 ? 0x928596 : 0x71687f,
        )
    }
  }
}

// Airborne returns back a straight north screen and an inward roll on the
// south edge. A tiny repeating diamond weave keeps all fabric in one draw.
function screens(scene: T.Scene, face: Face) {
  const xyz: number[] = [],
    uv: number[] = [],
    index: number[] = []
  for (const sign of [-1, 1]) {
    const edge = sign < 0 ? north : south
    const profile =
      sign < 0
        ? [
            [0.19, 0.88],
            [0.19, 2.8],
          ]
        : [
            [0.14, 0.88],
            [0.14, 1.81],
            [0.26, 2.16],
            [0.55, 2.57],
            [1, 2.99],
          ]
    const count = 36
    const at = (i: number) => west + ((east - west) * i) / count
    const p = (u: number, inset: number, h: number) => deck(u, edge - sign * inset, h)
    for (let j = 0; j <= count; j++) {
      const u = at(j),
        v = at(j + 1)
      const band = (d: number, h: number, e: number, k: number, tint: number) =>
        face(p(u, d, h), p(v, d, h), p(v, e, k), p(u, e, k), tint)
      if (j < count) {
        band(0, 0, 0, 0.15, 0x74687a)
        band(0, 0.15, 0, 0.83, sign > 0 ? 0xbca89e : 0x9f94a0)
        band(0, 0.83, 0.36, 0.83, 0xe7c8ae)
        band(0.36, 0.83, 0.36, 0.1, 0x73697c)
        band(0, 0.83, 0, 0.9, 0xd1b7a4)
        band(0, 0.9, 0.36, 0.9, 0xeacbb5)
        band(0.36, 0.9, 0.36, 0.83, 0x9a8a8c)
        for (const [d, h] of [profile[0], profile.at(-1)!])
          band(d - 0.035, h - 0.035, d - 0.035, h + 0.035, 0x636174)
      }
      let distance = 0
      for (let l = 0; l < profile.length; l++) {
        const [d, h] = profile[l],
          k = xyz.length / 3,
          n = profile.length
        if (l) {
          const [e, f] = profile[l - 1]
          distance += Math.hypot(d - e, h - f)
          face(p(u - 0.036, e, f), p(u + 0.036, e, f), p(u + 0.036, d, h), p(u - 0.036, d, h), 0x544f63)
          if (j) index.push(k - n - 1, k - n, k, k - n - 1, k, k - 1)
        }
        xyz.push(...p(u, d, h))
        uv.push((u - west) / (run * 0.11), distance / 0.14)
      }
    }
  }
  const pixels = new Uint8Array(32 * 32 * 4)
  for (let i = 0; i < 1024; i++) {
    const x = i % 32,
      y = i >> 5
    pixels.set([255, 255, 255, (x + y) % 32 < 3 || (x - y + 32) % 32 < 3 ? 228 : 0], i * 4)
  }
  const map = new T.DataTexture(pixels, 32, 32)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.magFilter = T.LinearFilter
  map.minFilter = T.LinearMipmapLinearFilter
  map.generateMipmaps = map.needsUpdate = true
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  g.setIndex(index)
  const mesh = new T.Mesh(
    g,
    new T.MeshBasicMaterial({
      color: 0x454556,
      map,
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      forceSinglePass: true,
    }),
  )
  mesh.name = 'Montague OC screens'
  scene.add(mesh)
}

export function montague880(scene: T.Scene, face: Face) {
  shell(face)
  supports(face)
  screens(scene, face)
}

export function montagueShade(ctx: CanvasRenderingContext2D) {
  ctx.save()
  ctx.translate(-2178, 3775)
  ctx.rotate(-0.188)
  const v = (u: number, w: number) => (w - u * skew) / run
  for (const [spread, alpha] of [
    [4, 0.09],
    [2, 0.14],
    [0, 0.25],
    [-2.6, 0.19],
  ]) {
    ctx.fillStyle = 'rgba(15,14,35,' + alpha + ')'
    ctx.beginPath()
    ctx.moveTo(west, v(west, north - spread))
    ctx.lineTo(east, v(east, north - spread))
    ctx.lineTo(east, v(east, south + spread))
    ctx.lineTo(west, v(west, south + spread))
    ctx.fill()
  }
  const grad = ctx.createLinearGradient(-4.77, 0, 3.23, 0)
  grad.addColorStop(0, 'rgba(13,12,24,0)')
  grad.addColorStop(0.5, 'rgba(13,12,24,0.63)')
  grad.addColorStop(1, 'rgba(13,12,24,0)')
  ctx.fillStyle = grad
  ctx.fillRect(-4.77, -23, 8, 46)
  ctx.restore()
}
