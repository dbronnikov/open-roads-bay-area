import * as T from 'three'
import { libraryXZ } from '../librarySite'
import type { Props } from './props'

// A short, stout feather palm. The trunk carries the old diamond-cut petiole
// bases. Stagger both halves of each frond around its arched central rib.
function datePalm() {
  const pos: number[] = [],
    rgb: number[] = []
  // Keep the measured envelope on touch screens with fewer leaflets.
  const mobile = document.documentElement.classList.contains('touch-ui')
  const segments = mobile ? 7 : 10,
    count = mobile ? 30 : 40
  const V = T.Vector3
  function tri(a: T.Vector3, b: T.Vector3, c: T.Vector3, tint: T.Color, fade = 1) {
    pos.push(...a.toArray(), ...b.toArray(), ...c.toArray())
    rgb.push(tint.r, tint.g, tint.b, tint.r, tint.g, tint.b, tint.r * fade, tint.g * fade, tint.b * fade)
  }
  const trunk = (i: number, j: number, r: number) => {
    const a = ((i + j * 0.5) * Math.PI) / 5
    return new V(Math.cos(a) * r, 0.21 * j, Math.sin(a) * r)
  }
  const bark = new T.Color('#82604b')
  for (let j = 0; j < 30; j++) {
    const radius = (k: number) => 0.364 + 0.084 * Math.exp(-0.34 * k) + 0.23 * (k / 30) ** 7
    for (let i = 0; i < 10; i++) {
      const a = trunk(i, j, radius(j)),
        b = trunk(i + 1, j, radius(j))
      const mid = trunk(i, j + 1, radius(j + 1))
      tri(a, b, mid, bark.clone().multiplyScalar(0.75 + 0.24 * Math.sin(13 * i + 2 * j)), 1.6)
      tri(mid, trunk(i - 1, j + 1, radius(j + 1)), a, bark, 0.45)
    }
  }
  const sunlit = new T.Color('#869853'),
    shade = new T.Color('#255a4d')
  for (let i = 0; i < count; i++) {
    const a = i * 2.39996,
      k = i / (count - 1),
      curl = Math.cos(i * 5.7)
    const forward = new V(Math.cos(a), 0, Math.sin(a)),
      across = new V(-forward.z, 0, forward.x)
    const reach = 1.32 + 1.95 * Math.sin(0.1 + 3.13 * k) + 0.16 * curl
    const base = 5.72 + 1.27 * k
    const end = 4.25 + 5.5 * k + 0.32 * Math.sin(17 * i)
    const tint =
      k < 0.15
        ? new T.Color('#846243')
        : shade
            .clone()
            .lerp(sunlit, 0.11 + k * k * 0.87)
            .multiplyScalar(0.82 + 0.18 * curl)
    function rib(t: number) {
      const p = forward.clone().multiplyScalar(reach * (1 - (1 - t) ** 1.47))
      p.y = base + (end - base) * t + (1.1 - 0.56 * k + 0.15 * curl) * Math.sin(Math.PI * t)
      return p.addScaledVector(across, 0.38 * curl * t * t)
    }
    for (let j = 0; j < segments; ++j) {
      const t = j / segments,
        next = (j + 1) / segments,
        root = rib(t),
        tip = rib(next)
      const span = (q: number) => 0.068 + 0.364 * Math.sin(Math.PI * q) ** 0.7
      for (const side of [-1, 1]) {
        const seam = (q: number) => {
          const p = rib(q).addScaledVector(across, side * span(q) * 0.48)
          p.y -= 0.18 * span(q)
          return p
        }
        const start = seam(t),
          finish = seam(next)
        const barb = rib(Math.min(1, next + 0.07)).addScaledVector(across, side * span((t + next) / 2))
        barb.y -= 0.51 * span((t + next) / 2) + 0.074 * Math.sin(27 * a + j)
        tri(root, start, tip, tint, 1.1)
        tri(tip, start, finish, tint, 0.75)
        tri(start, finish, barb, tint, 1.21)
      }
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(rgb, 3))
  geo.computeVertexNormals()
  return geo
}

// City trees 36171–36174, registered to the April 2020 canopy profiles.
// Shift the third stem 1.8 m south of the city point for the school sightline.
export const palms = [
  [-19.75, 18.84, 9.1, 5.7],
  [-9.6, 18.85, 10, 6.5],
  [3.1, 18.91, 9.1, 5.9],
  [10.28, 18.94, 10, 6.8],
]

export function palmRow({ map, batch, block, decor }: Props) {
  const form = 'north-main-date'
  if (!batch.parts.has(form)) batch.parts.set(form, { geo: datePalm(), mat: batch.parts.get('oak0')!.mat })
  for (const [u, v, h, d] of palms) {
    const [x, z] = libraryXZ(u, v)
    batch.shape(form, x, map.height(x, z) + 0.47, z, d / 6.6, (h - 0.47) / 9.75, d / 6.6, '#fff3e1', u)
    block(x, z, 0.68, 0.68)
    decor.shadows.push([x - 1.4, z + 0.5, d * 0.37])
  }
}
