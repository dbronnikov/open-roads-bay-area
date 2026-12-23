import { etronBody } from './etron'
import { tundraBody } from './tundra'
import { priusBody } from './prius'
import { z06Body } from './z06'
import { evo9Body } from './evo9'
import { crownBody } from './crown'
import { rivianBody } from './rivian'
import { e90Body } from './e90'
import { coupeShell } from './z3m'
import * as T from 'three'
import { type Design, mix, smooth, sat } from './shape'
import { type Palette } from './finish'
import { type Face } from './face'
import { seamX } from './rear'
import { block, patch, rail, steps, vec } from './surface'

const bell = (v: number) => Math.exp(-v * v)
const unique = (list: number[]) =>
  list.sort((a, b) => a - b).filter((x, i, a) => !i || x - a[i - 1] > 0.00001)

export function bodywork(body: T.Group, d: Design, m: Palette, front: Face, back: Face) {
  if (d.spec.id === 'etron') return etronBody(body, d, m, front, back)
  if (d.spec.id === 'tundra') return tundraBody(body, d, m, front, back)
  if (d.spec.id === 'prius') return priusBody(body, d, m, front, back)
  if (d.id === 'z06') return z06Body(body, d, m, front, back)
  if (d.id === 'evo9') return evo9Body(body, d, m, front, back)
  if (d.id === 'crown') return crownBody(body, d, m, front, back)
  if (d.spec.id === 'r1s') return rivianBody(body, d, m, front, back)
  if (d.spec.id === 'e90') return e90Body(body, d, m, front, back)
  if (d.spec.id === 'z3m') return coupeShell(body, d, m, front, back)
  const {
    W,
    L,
    A,
    R,
    id,
    waist,
    cowl,
    rear,
    arch,
    boxy,
    tall,
    open,
    sporty,
    truck,
    pillar,
    haunch,
    deck,
    nose,
  } = d
  const bottom = truck ? 0.305 : boxy ? 0.272 : tall ? 0.183 : 0.128
  const { paint, black, trim, gap, chrome } = m
  const axles = [-A, A]
  const signs = [-1, 1]
  const opening = truck ? [rear - 0.025, L - 0.236] : open ? [cowl + 0.17, rear - 0.08] : []
  const cut = (truck ? 0.79734 : 0.786) / 0.97
  const faceAt = (s: number) => (s < 0 ? front : back)
  const corner = (s: number) => sat((Math.abs(s) - A - arch) / (L - A - arch))
  const flare = (s: number) => bell((Math.abs(s) - A) / (0.583 + haunch))
  const stations = steps(52, -L, L)
  for (const a of axles) {
    for (const theta of steps(24, 0, Math.PI)) stations.push(a + arch * Math.cos(theta))
    for (const v of [0.016, 0.036, 0.077, 0.137]) stations.push(a + arch + v, a - arch - v)
  }
  for (const sign of signs)
    for (const v of [0.014, 0.03, 0.065, 0.105, 0.19, 0.265]) stations.push(sign * (L - v))
  const zs = unique([...stations, ...opening, cowl, rear])
  const uSide = front.ys
  const cross = front.xs.map((x) => x / 0.97)
  const mirror = (list: number[]) => [
    ...list
      .slice(1)
      .reverse()
      .map((x) => -x),
    ...list,
  ]

  // Stations map to the physical longitudinal axis at the axles. Only the
  // outer overhangs sweep back to meet the corners of each bumper.
  function width(s: number) {
    const narrow = sporty ? 0.948 : boxy ? 0.976 : 0.962
    const t = corner(s)
    return W * mix(narrow + (0.995 - narrow) * flare(s), 0.97, t ** 3) + 0.029 * t * t * (1 - t)
  }
  function topHeight(u: number, s: number) {
    const v = Math.abs(u),
      f = faceAt(s),
      t = corner(s)
    const hood = sat((cowl - s) / (cowl + L))
    const hoodFall = mix(hood, hood ** 2, boxy ? 0.23 : 0.64)
    const tail = smooth(cowl - 0.18, L - 0.16, s)
    const hump = bell((s + A) / 0.635),
      rearArch = bell((s - A) / 0.58)
    const center = mix(waist, deck, tail) + (nose - waist) * hoodFall
    const crown = (id === 'e90' || id === 'e46' ? 0.052 : boxy ? 0.032 : 0.018) * hump * bell(v / 0.41)
    const fenders = haunch * (hump + rearArch * (id === 'z3m' ? 1.15 : 0.81)) * bell((v - 0.818) / 0.221)
    const shoulder = (boxy ? 0.042 : 0.057) * smooth(0.878, 1.037, v)
    const valley = (sporty ? 0.016 : 0.009) * v * v + (id === 'miata' ? 0.04 : 0.012) * bell(s / 0.562) * v
    const crease = (boxy ? 0.022 : 0.014) * hump * bell((v - 0.61) / 0.085)
    const y = center + fenders + crown - shoulder - valley + crease
    return mix(y, f.rim(u * 0.97), t * t)
  }
  function top(u: number, s: number, lift = 0) {
    const f = faceAt(s),
      t = corner(s)
    const edge = f.edge(u * 0.97, 1)
    const z = s + (edge.z - Math.sign(s) * L) * t
    return vec(width(s) * u + (edge.x - u * 0.97 * W) * t * t, topHeight(u, s) + lift, z)
  }
  function side(sign: number, s: number, t: number, offset = 0) {
    const cornerT = corner(s),
      f = faceAt(s)
    const base = mix(bottom, f.bottom, cornerT)
    const rise = topHeight(1, s)
    const y = mix(base, rise, t)
    const edge = f.edge(0.97, t)
    const z = s + (edge.z - Math.sign(s) * L) * cornerT
    const archDistance = Math.hypot(Math.abs(s) - A, Math.max(0, y - R)) - arch
    const muscle = bell((archDistance - 0.038) / (tall ? 0.098 : 0.082))
    const fold = smooth(0.664, 0.772, t) * (1 - smooth(0.784, 0.935, t))
    const scoop = (sporty ? 0.029 : 0.015) * (1 - flare(s)) * bell((t - 0.345 - (0.097 * s) / A) / 0.225)
    const bevel = 0.026 * smooth(0.181, 0, t) + 0.012 * smooth(0.263, 0.14, t)
    const shape = (0.007 + 0.012 * fold + 0.017 * muscle - scoop - bevel) * smooth(1, 0.915, t)
    const x = width(s) + shape * (1 - cornerT ** 2) + (edge.x - 0.97 * W) * cornerT ** 2
    return vec(sign * (x + offset), y, z)
  }
  function sill(s: number) {
    const a = Math.abs(Math.abs(s) - A)
    if (a > arch + 0.01599) return 0
    const y = R + Math.sqrt(Math.max(0, arch * arch - a * a))
    const amount = (y - bottom) / (topHeight(1, s) - bottom)
    return sat(amount * smooth(arch + 0.016, arch, a))
  }
  // Keep a real aperture in the hood/deck surface so one can see into the
  // roadsters and truck bed when orbiting, including from directly above.
  if (opening.length) {
    const [start, end] = opening
    const sides = cross.filter((u) => u >= cut)
    patch(
      body,
      paint,
      mirror(cross),
      zs.filter((s) => s <= start),
      top,
    )
    patch(
      body,
      paint,
      mirror(cross),
      zs.filter((s) => s >= end),
      top,
    )
    const zCut = zs.filter((s) => s >= start && s <= end)
    for (const sign of signs) {
      patch(body, paint, sides, zCut, (u, s) => top(sign * u, s))
      patch(body, black, 1, zCut, (v, s) => {
        const p = top(sign * cut, s)
        p.y = mix(p.y, truck ? deck - 0.49 : 0.29, v)
        return p
      })
      patch(body, black, mirror(cross.filter((u) => u <= cut)), 1, (u, v) => {
        const p = top(u, sign < 0 ? start : end)
        p.y = mix(p.y, truck ? deck - 0.49 : 0.29, v)
        return p
      })
    }
  } else patch(body, paint, mirror(cross), zs, top)

  block(body, black, vec(0, bottom + 0.065, 0), W * 1.49, 0.126, 2 * L - 0.476, 0.047)
  for (const sign of signs) {
    patch(body, paint, zs, uSide, (s, t) => side(sign, s, mix(sill(s), 1, t)))
    // Return the wheel openings into the shell to form dark inner arches.
    patch(body, black, zs, 1, (s, t) => {
      const p = side(sign, s, sill(s))
      p.x = mix(p.x, sign * W * 0.626, t)
      return p
    })
    for (const a of axles) {
      const range = zs.filter((s) => Math.abs(s - a) < arch + 0.0161)
      patch(body, black, range, 1, (s, t) => {
        const p = side(sign, s, sill(s))
        return vec(sign * W * 0.64, mix(p.y, bottom, t), p.z)
      })
      // Shaped wheel-arch lip with a rolled edge and an outer bevel.
      const lip = tall ? 0.052 : 0.019
      patch(body, tall ? trim : paint, steps(32, 0, Math.PI), [0, 0.09, 0.24, 0.74, 1], (angle, t) => {
        const r = arch + t * lip
        const s = a + r * Math.cos(angle),
          y = R + r * Math.sin(angle)
        return side(sign, s, (y - bottom) / (topHeight(1, s) - bottom), 0.002 + 0.008 * Math.sin(Math.PI * t))
      })
    }
    const rocker = steps(32, -A + arch + 0.027, A - arch - 0.027)
    patch(body, tall ? trim : paint, rocker, [0, 0.14, 0.52, 0.84, 1], (s, u) => {
      const p = side(sign, s, u * (tall ? 0.133 : 0.12))
      p.x += sign * (0.004 + 0.027 * Math.sin(Math.PI * u))
      return p
    })
    rail(
      body,
      rocker.map((s) => side(sign, s, 0.023, 0.02)),
      tall ? 0.016 : 0.009,
      black,
    )

    // Door cuts wrap over the upper shoulder, curve under the handles and
    // follow the trailing wheel opening on the four-door models.
    const mCar = id === 'e46' || id === 'e90' || id === 'z3m'
    const doorFront = Math.max(-A + arch + (mCar ? 0.256 : 0.087), cowl + 0.109)
    const doors = [doorFront, pillar]
    if (d.four) doors.push(truck ? 0.986 : A - 0.185)
    for (const z of doors) {
      const isRear = z > pillar
      const zsill = Math.min(z, A - arch - 0.065)
      const seam = steps(29, 0.13, 1).map((t) => {
        const curve =
          mix(zsill, z, smooth(0.23, 0.831, t)) +
          (z === doorFront ? 0.039 : -0.042) * bell((t - 0.128) / 0.113)
        return side(sign, curve, t, 0.002)
      })
      for (const u of [0.99, 0.964, 0.928, 0.89, 0.84]) seam.push(top(sign * u, z, 0.002))
      rail(body, seam, 0.0047, gap)
      if (z === doorFront) continue
      const mid = z - (isRear ? 0.173 : 0.166)
      const y = tall ? 0.834 : 0.835
      const pivot = side(sign, mid, y, 0.008)
      const w = tall ? 0.202 : 0.175
      const cup = block(body, black, pivot, 0.018, 0.041, w + 0.013, 0.016)
      const grab = block(
        body,
        boxy ? chrome : paint,
        pivot.clone().add(vec(sign * 0.01, 0.009, 0)),
        0.031,
        0.035,
        w,
        0.016,
      )
      grab.rotation.y = cup.rotation.y = (sign * (width(mid + 0.06) - width(mid - 0.06))) / 0.12
    }
    const hoodLine = steps(32, -L + 0.045, cowl + 0.131).map((s) => {
      const t = sat((s + L) / (cowl + L))
      return top(sign * mix(boxy ? 0.56 : 0.476, 0.809, Math.sqrt(t)), s, 0.002)
    })
    rail(body, hoodLine, 0.0036, gap)
    if (id === 'e90') {
      const atVent = (u: number, v: number) =>
        top(sign * (0.407 + v * 0.061 * (1 - u * 0.19)), cowl - 0.437 + 0.132 * u - 0.029 * v, 0.005)
      patch(body, gap, steps(10, -1, 1), steps(8, -1, 1), atVent)
      for (const u of [-0.7, -0.3, 0.1, 0.5, 0.9])
        rail(
          body,
          steps(8, -1, 1).map((v) => atVent(u, v)),
          0.006,
          trim,
        )
    }
    if (!truck)
      rail(
        body,
        steps(22, rear - 0.096, L).map((s, i) => top(sign * mix(0.77, seamX(id) / 0.97, i / 22), s, 0.003)),
        0.0038,
        gap,
      )
    // Continue the bumper shut lines to the arches. These follow the paint,
    // including where the plastic valances curl under the corners.
    for (const end of signs) {
      const front = end < 0
      const level = boxy ? 0.373 : front ? 0.536 : 0.48
      const from = A + arch + 0.012
      const gapLine = steps(21, from, L).map((s) =>
        side(sign, end * s, level + 0.031 * smooth(from, L, s), 0.002),
      )
      rail(body, gapLine, 0.0031, gap)
      if (tall || id === 'e46') {
        const apron = steps(20, from, L)
        patch(body, tall ? trim : paint, apron, 4, (s, t) =>
          side(sign, s * end, t * (tall ? 0.18 : 0.082), 0.007),
        )
      }
    }
    if (mCar) {
      // M gills: the Z3's deep vertical opening, the E46 side grille,
      // and the E90's tapered blade have different cross sections.
      const z = -A + arch + 0.134
      const w = id === 'z3m' ? 0.126 : 0.11,
        t = id === 'z3m' ? 0.627 : 0.701
      const at = (u: number, v: number, offset: number) => {
        const height = id === 'z3m' ? 0.143 : id === 'e46' ? 0.071 : 0.043 - 0.032 * u
        return side(sign, z + u * w + 0.013 * v, t + v * height - 0.011 * u, offset)
      }
      const us = steps(14, -1, 1)
      patch(body, gap, us, steps(6, -1, 1), (u, v) => at(u, v, 0.007))
      const bands =
        id === 'z3m'
          ? [-0.71, -0.32, 0.07, 0.46, 0.85]
          : id === 'e46'
            ? [-0.66, -0.26, 0.14, 0.54, 0.87]
            : [0.61]
      for (const band of bands)
        rail(
          body,
          us.map((u) => at(u, band, 0.012)),
          id === 'e90' ? 0.008 : 0.005,
          chrome,
        )
      if (id === 'e46') {
        for (const [start, stop] of [
          [-A + arch + 0.01, A - arch - 0.01],
          [-L, -A - arch - 0.01],
          [A + arch + 0.01, L],
        ]) {
          const band = steps(32, start, stop).map((z) =>
            side(sign, z, 0.481 + 0.053 * smooth(A + arch, L, Math.abs(z)), 0.004),
          )
          rail(body, band, 0.012, black)
        }
      }
    } else if (id === 'frs' || id === 's2000' || id === 'miata') {
      const z = id === 'frs' ? -A + 0.248 : -A + arch + 0.084
      const y = id === 'frs' ? 0.896 : 0.67
      const size = id === 'frs' ? 0.119 : 0.046
      const band = steps(8, -size, size).map((v) => side(sign, z + v, y - 0.24 * v, 0.008))
      rail(body, band, 0.016, black)
      rail(
        body,
        band.map((p) => p.clone().add(vec(sign * 0.012, 0.003, 0))),
        0.009,
        chrome,
      )
    }
    const electric = id === 'etron' || id === 'r1s'
    const fuelSide = truck || id === 'prius' || id === 's2000' || id === 'miata' || electric ? -1 : 1
    if (sign === fuelSide) {
      const z = electric ? -A + (id === 'r1s' ? -0.368 : 0.366) : A + (truck ? -0.648 : 0.294)
      const center = id === 'r1s' ? 0.821 : truck ? 0.667 : 0.823
      const radius = tall ? 0.085 : 0.065
      const shape = (v: number) => Math.sign(v) * Math.abs(v) ** (electric || id === 'e90' ? 0.52 : 1)
      const port = steps(24, 0, Math.PI * 2).map((a) => {
        const s = z + radius * shape(Math.cos(a))
        return side(
          sign,
          s,
          (center * (topHeight(1, z) - bottom) + radius * shape(Math.sin(a))) / (topHeight(1, s) - bottom),
          0.004,
        )
      })
      rail(body, port, 0.0034, gap)
    }
    if (truck) {
      rail(
        body,
        steps(18, 0, 1).map((t) => side(sign, rear, t, 0.003)),
        0.009,
        gap,
      )
      block(body, trim, vec(sign * W, 0.255, 0), 0.167, 0.081, 2.489, 0.036)
    }
  }
  if (truck) {
    const [z0, z1] = opening
    const length = z1 - z0,
      z = (z0 + z1) / 2
    block(body, black, vec(0, deck - 0.478, z), W * 1.714, 0.056, length + 0.078)
    for (let i = -7; i <= 7; i++)
      block(body, trim, vec(i * 0.104, deck - 0.442, z), 0.053, 0.02, length - 0.04, 0.009)
    for (const sign of signs) {
      block(body, trim, vec(sign * W * 0.786, deck - 0.353, A), 0.342, 0.258, 0.852, 0.108)
      block(body, black, vec(sign * W * 0.881, deck - 0.005, z), 0.17, 0.044, length, 0.017)
    }
    block(body, black, vec(0, deck + 0.002, z1 + 0.036), 1.77 * W, 0.025, 0.128)
  }
  return { top, side }
}
export type Bodywork = ReturnType<typeof bodywork>
