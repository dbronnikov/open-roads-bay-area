import * as T from 'three'
import type { Design } from './shape'
import { mix, sat, smooth } from './shape'
import type { Palette } from './finish'
import type { Face } from './face'
import { block, rail, patch, steps, vec } from './surface'
import { axleFit } from './axles'
import { seamX } from './seam'
import { lightweightGlass } from './lightweightGlass'

// Longitudinal sections in mm: station, shoulder half-width, centreline,
// fender crest, break into the side. Width is measured inboard of the flare.
// Negative Z faces the road ahead. None of these stations feed collision.
type Section = [number, number, number, number, number]
const drawings: Record<'s2000' | 'frs' | 'miata', Section[]> = {
  s2000: [
    [-2060, 822, 665, 704, 665],
    [-1840, 842, 703, 747, 694],
    [-1530, 851, 737, 776, 722],
    [-1230, 855, 766, 796, 737],
    [-760, 840, 797, 807, 750],
    [-430, 826, 803, 805, 752],
    [100, 822, 807, 813, 758],
    [557, 833, 836, 846, 789],
    [943, 853, 864, 884, 815],
    [1230, 857, 877, 896, 833],
    [1640, 853, 887, 898, 834],
    [2060, 834, 895, 894, 838],
  ],
  frs: [
    [-2120, 825, 680, 720, 676],
    [-1840, 853, 706, 770, 706],
    [-1560, 869, 745, 829, 758],
    [-1260, 871, 775, 853, 781],
    [-850, 857, 822, 843, 777],
    [-460, 849, 837, 851, 782],
    [90, 844, 855, 868, 792],
    [563, 852, 887, 910, 815],
    [1030, 870, 922, 975, 870],
    [1340, 874, 939, 992, 888],
    [1640, 867, 935, 975, 882],
    [1870, 861, 924, 960, 874],
    [2120, 843, 935, 933, 871],
  ],
  miata: [
    [-1960, 808, 625, 666, 609],
    [-1720, 837, 667, 739, 678],
    [-1420, 849, 702, 805, 722],
    [-1180, 850, 722, 820, 741],
    [-880, 833, 744, 782, 704],
    [-542, 812, 752, 751, 677],
    [-75, 802, 751, 754, 682],
    [345, 821, 778, 797, 708],
    [760, 846, 819, 869, 778],
    [1100, 853, 852, 915, 811],
    [1370, 849, 855, 911, 815],
    [1680, 840, 846, 882, 808],
    [1960, 820, 860, 854, 781],
  ],
}
const sides = [-1, 1]
const bell = (x: number) => Math.exp(-x * x)
const sort = (a: number[]) => a.sort((a, b) => a - b).filter((x, i) => !i || x - a[i - 1] > 0.00001)

function sample(table: Section[], z: number) {
  const x = z * 1000
  let i = 0
  while (i < table.length - 2 && table[i + 1][0] < x) i++
  const a = table[i],
    b = table[i + 1],
    p = table[i - 1] || a,
    q = table[i + 2] || b
  const dz = b[0] - a[0],
    t = sat((x - a[0]) / dz)
  return [1, 2, 3, 4].map((k) => {
    const da = (b[k] - p[k]) / (b[0] - p[0]),
      db = (q[k] - a[k]) / (q[0] - a[0])
    return (mix(a[k], b[k], t * t * (3 - 2 * t)) + dz * t * (1 - t) * ((1 - t) * da - t * db)) * 0.001
  })
}

export function lightweightBody(group: T.Group, d: Design, m: Palette, front: Face, rear: Face) {
  const { id, L, spec, cowl, open } = d
  if (id !== 's2000' && id !== 'frs' && id !== 'miata') throw Error('No lightweight drawing')
  const ap2 = id === 's2000',
    nd = id === 'miata'
  const { paint, black, trim, gap, chrome } = m
  const table = drawings[id]
  const base = ap2 ? 0.148 : nd ? 0.154 : 0.139
  const axles = [axleFit(spec, true), axleFit(spec, false)]
  const aperture = (i: number) => axles[i].radius + (nd ? 0.047 : 0.042)
  const cut = 0.809
  const crest = nd ? 0.829 : ap2 ? 0.806 : 0.843
  const cache = new Map<number, ReturnType<typeof station>>()
  function station(s: number) {
    const i = +(s > 0),
      a = axles[i],
      f = i ? rear : front
    const start = Math.abs(a.z) + aperture(i) + 0.014
    const t = sat((Math.abs(s) - start) / (L - start))
    const [width, center, ridge, shoulder] = sample(table, s)
    return { a, f, t, width, center, ridge, shoulder, radius: aperture(i) }
  }
  function at(s: number) {
    let row = cache.get(s)
    if (!row) {
      row = station(s)
      cache.set(s, row)
    }
    return row
  }
  // Match both edges at the cap and roll the last few cm around the corner.
  function turn(s: number, p: T.Vector3) {
    const { a, radius, t } = at(s)
    const span = Math.abs(p.z) - Math.abs(a.z) - radius - 0.014
    return 0.29 * t * t * (1 - t) * span
  }
  function top(u: number, s: number, lift = 0) {
    const { f, t, width, center, ridge, shoulder } = at(s)
    const x = Math.abs(u),
      p = f.edge(0.97 * u, 1)
    const nose = 1 - smooth(cowl - 0.16, cowl + 0.12, s)
    const crown = smooth(nd ? 0.38 : 0.48, crest, x)
    const groove = bell((x - (nd ? 0.61 : 0.58)) / 0.058) * nose
    const drop = Math.max(0, (x - crest) / (1 - crest))
    const y =
      mix(center, ridge, crown) +
      0.006 * (1 - crown) * (1 - 4 * x * x) -
      (ap2 ? 0.004 : 0.011) * groove -
      (ridge - shoulder) * (drop ** 2.35 + 0.17 * (drop ** 9 - drop ** 2))
    // Ease the cap into the shoulder without reversing longitudinal direction.
    const lip = ap2 ? 0.016 * bell((s - L + 0.071) / 0.085) * (1 - smooth(0.65, 0.88, x)) : 0
    return vec(
      mix(u * width, p.x, t * t) + u * turn(s, p),
      mix(y, p.y, t * t) + lip * (1 - t) + lift,
      s + (p.z - Math.sign(s) * L) * t,
    )
  }
  function side(sign: number, s: number, v: number, offset = 0) {
    const { a, f, t, width, shoulder, radius } = at(s)
    const p = f.edge(0.97, v),
      y = mix(base, shoulder, v)
    const dist = Math.hypot(s - a.z, Math.max(y - a.radius, 0)) - radius
    const hip = bell((s - a.z) / 0.56)
    const waist = smooth(0.95, 0.22, Math.abs(s))
    const crease = ap2 ? 0.864 : nd ? 0.79 - 0.11 * bell((s - 0.12) / 0.7) : 0.87 + 0.03 * s
    const fold = (ap2 ? 0.009 : 0.014) * bell((v - crease) / 0.094)
    const flute = waist * (nd ? 0.036 : ap2 ? 0.012 : 0.026) * bell((v - 0.31 - 0.13 * s) / 0.21)
    const arch = (nd ? 0.013 : 0.009) * bell((dist - 0.025) / 0.079)
    const flare =
      0.012 * Math.sin(Math.PI * v) +
      0.005 * hip +
      fold +
      arch -
      flute -
      0.047 * smooth(0.26, 0, v) -
      0.013 * smooth(0.27, 0.09, v)
    const limit = d.W - 0.006
    const span = width + flare * smooth(1, 0.884, v)
    const capped = span < limit - 0.019 ? span : limit - 0.019 * Math.exp((limit - 0.019 - span) / 0.019)
    const x = mix(capped, width, smooth(0.925, 1, v))
    return vec(
      sign * (mix(x, p.x, t * t) + turn(s, p) + offset),
      mix(y, p.y, t * t),
      s + (p.z - Math.sign(s) * L) * t,
    )
  }

  // Openings follow the individual tire radii. End the circle on a tangent
  // down to the rocker and carry a rolled return into a separate dark liner.
  function edge(s: number) {
    const { a, radius, shoulder } = at(s)
    const dz = Math.abs(s - a.z)
    if (dz > radius + 0.014) return 0
    const y = a.radius + Math.sqrt(Math.max(0, radius ** 2 - dz ** 2))
    return sat((y - base) / (shoulder - base)) * smooth(radius + 0.014, radius, dz)
  }
  const start = cowl + 0.178,
    end = d.rear - 0.075
  const all = [...steps(38, -L, L), start, end]
  axles.forEach((a, i) => {
    const r = aperture(i)
    for (const theta of steps(24, 0, Math.PI)) all.push(a.z + r * Math.cos(theta))
    for (const sign of sides)
      for (const delta of [0.007, 0.014, 0.045, 0.104]) all.push(a.z + sign * (r + delta))
  })
  const zs = sort(all)
  const us = sort([...front.xs.map((x) => x / 0.97), cut, crest, 0.61, 0.644, 0.995])
  const both = [
    ...us
      .slice(1)
      .reverse()
      .map((x) => -x),
    ...us,
  ]
  // Sample derivatives on the complete panel before clipping the wheel wells
  // and cabin. This keeps specular bands continuous through the narrow strips.
  function skin(
    us: number[],
    vs: number[],
    surface: (u: number, v: number) => T.Vector3,
    lower = (s: number) => 0,
  ) {
    const obj = patch(group, paint, us, vs, (u, v) => surface(u, mix(lower(u), 1, v)))
    const normal = obj.geometry.getAttribute('normal')
    let i = 0
    for (const v of vs)
      for (const u of us) {
        const h = mix(lower(u), 1, v),
          k = 0.00035
        const a = surface(u + k, h).sub(surface(u - k, h))
        const b = surface(u, h + k).sub(surface(u, h - k))
        const n = b.cross(a).normalize()
        normal.setXYZ(i++, n.x, n.y, n.z)
      }
  }
  function deck(rows: number[], columns: number[]) {
    // Transpose the parameter grid for longitudinal sampling.
    skin(rows, columns, (s, u) => top(u, s))
  }
  if (open) {
    deck(
      zs.filter((z) => z <= start),
      both,
    )
    deck(
      zs.filter((z) => z >= end),
      both,
    )
    const middle = zs.filter((z) => z >= start && z <= end)
    for (const sign of sides) {
      deck(middle, sort(us.filter((u) => u >= cut).map((u) => sign * u)))
      patch(group, black, middle, 1, (s, t) => top(sign * cut, s).lerp(vec(sign * 0.651, 0.267, s), t))
      patch(
        group,
        black,
        both.filter((u) => Math.abs(u) <= cut),
        1,
        (u, t) => {
          const p = top(u, sign < 0 ? start : end)
          p.y = mix(p.y, 0.27, t)
          return p
        },
      )
    }
  } else deck(zs, both)
  block(group, black, vec(0, base + 0.048, 0), 1.09, 0.092, 2 * L - 0.53, 0)
  const script = ap2 ? document.createElement('canvas') : null
  const emblem = script ? new T.MeshBasicMaterial({ map: new T.CanvasTexture(script), alphaTest: 0.4 }) : null
  if (script && emblem?.map) {
    script.width = 256
    script.height = 64
    const ctx = script.getContext('2d')!
    ctx.font = 'italic 900 47px Arial'
    ctx.textAlign = 'center'
    ctx.strokeStyle = '#201f26'
    ctx.lineWidth = 6
    ctx.strokeText('S2000', 128, 51, 243)
    ctx.fillStyle = '#f8f7f3'
    ctx.fillText('S2000', 128, 51, 243)
    emblem.map.colorSpace = T.SRGBColorSpace
  }
  for (const sign of sides) {
    const panel = (s: number, v: number) => side(sign, s, v)
    skin(zs, front.ys, panel, edge)
    patch(group, black, zs, [0, 0.19, 0.65, 1], (s, t) => {
      const p = panel(s, edge(s))
      p.x = mix(p.x, sign * 0.531, sat(t / 0.65))
      const { a } = at(s)
      p.y += 0.026 * sat(t / 0.19) * smooth(a.radius - 0.01, a.radius + 0.07, p.y)
      p.y = mix(p.y, base, sat((t - 0.65) / 0.35))
      return p
    })
    axles.forEach((a, i) => {
      const angles = steps(28, 0, Math.PI)
      patch(group, paint, angles, [0, 0.13, 0.45, 0.87, 1], (theta, v) => {
        const r = aperture(i) + (nd ? 0.026 : 0.016) * v,
          z = a.z + r * Math.cos(theta)
        const y = a.radius + r * Math.sin(theta),
          t = (y - base) / (at(z).shoulder - base)
        return side(sign, z, t, 0.001 + 0.004 * Math.sin(Math.PI * v))
      })
      const direction = i === 0 ? -1 : 1
      const z = a.z + direction * (aperture(i) + 0.015)
      const y = i === 0 ? (nd ? 0.452 : 0.477) : d.deck - (ap2 ? 0.25 : nd ? 0.196 : 0.215)
      const seam = steps(18, z, direction * L).map((s, j) => {
        const h = mix(y - 0.022, y, j / 18)
        return side(sign, s, (h - panel(s, 0).y) / (panel(s, 1).y - panel(s, 0).y), 0.002)
      })
      const endPanel = i === 0 ? front : rear
      const join = ap2 ? (i === 0 ? 0.772 : 0.966) : nd ? (i === 0 ? 0.807 : 0.928) : i === 0 ? 0.853 : 0.924
      for (const u of steps(9, 0.97, join)) {
        const yy = mix(
          y,
          i === 0 ? (ap2 ? 0.493 : nd ? 0.552 : 0.534) : d.deck - (ap2 ? 0.25 : nd ? 0.185 : 0.211),
          (0.97 - u) / (0.97 - join),
        )
        seam.push(endPanel.at(sign * u, yy, 0.003))
      }
      rail(group, seam, 0.0027, gap)
    })
    const sill = steps(22, axles[0].z + aperture(0) + 0.016, axles[1].z - aperture(1) - 0.016)
    patch(group, paint, sill, [0, 0.2, 0.62, 0.87, 1], (z, t) =>
      side(sign, z, 0.146 * t, 0.002 + 0.028 * Math.sin(Math.PI * t) + 0.018 * (1 - t)),
    )
    rail(
      group,
      sill.map((z) => side(sign, z, 0.009, 0.018)),
      nd ? 0.011 : 0.007,
      black,
    )
    const door = ap2 ? [-0.562, 0.723] : nd ? [-0.468, 0.643] : [-0.794, 0.548]
    const lower = door.map((z, i) => z + (i ? (nd ? -0.145 : ap2 ? -0.124 : -0.052) : 0.041))
    for (const i of [0, 1]) {
      const line = steps(22, 0.151, 1).map((v) => {
        const z = mix(lower[i], door[i], smooth(0.15, i ? 0.655 : 0.326, v))
        return side(sign, z + (i ? -0.017 : 0.014) * bell((v - 0.157) / 0.034), v, 0.0019)
      })
      for (const u of steps(9, 0.993, open ? cut : 0.916)) line.push(top(sign * u, door[i], 0.0016))
      rail(group, line, 0.0031, gap)
    }
    rail(
      group,
      steps(24, lower[0] + 0.014, lower[1] - 0.017).map((z) => side(sign, z, 0.151, 0.002)),
      0.0026,
      gap,
    )
    const h = door[1] - 0.164
    const handle = (a: number, k: number) =>
      side(sign, h + 0.103 * k * Math.cos(a), 0.841 + 0.042 * k * Math.sin(a), 0.004)
    patch(group, gap, steps(20, 0, 2 * Math.PI), [0, 1], handle)
    const grip = steps(12, -1, 1).map((t) =>
      side(sign, h + t * 0.089, 0.85 - 0.008 * t, 0.008 + 0.006 * (1 - t * t)),
    )
    rail(group, grip, 0.0125, paint)
    rail(
      group,
      steps(32, -L + 0.045, cowl + 0.125).map((z) => {
        const t = Math.sqrt(sat((z + L) / (cowl + L)))
        return top(sign * mix(0.476, 0.809, t), z, 0.0025)
      }),
      0.003,
      gap,
    )
    const trunk = nd ? 0.988 : ap2 ? 1.11 : 1.519
    rail(
      group,
      steps(26).map((t) =>
        top(sign * mix(open ? 0.677 : 0.74, seamX(id) / 0.97, smooth(0, 1, t)), mix(trunk, L, t), 0.002),
      ),
      0.003,
      gap,
    )
    if (sign === (open ? -1 : 1)) {
      const z = axles[1].z + (ap2 ? 0.326 : nd ? 0.249 : 0.274)
      rail(
        group,
        steps(30, 0, 2 * Math.PI).map((a) => {
          const s = z + 0.071 * Math.cos(a)
          return side(
            sign,
            s,
            (0.825 * (at(z).shoulder - base) + 0.071 * Math.sin(a)) / (at(s).shoulder - base),
            0.002,
          )
        }),
        0.003,
        gap,
      )
    }
    if (ap2 || nd) {
      const z = axles[0].z + (ap2 ? 0.412 : 0.455)
      const p = side(sign, z, 0.666, 0.008)
      const marker = block(group, chrome, p, 0.013, 0.023, nd ? 0.064 : 0.078, 0.006)
      marker.rotation.y = sign * -0.052
      if (emblem) {
        const plate = new T.Mesh(new T.PlaneGeometry(0.198, 0.049), emblem)
        plate.position.copy(side(sign, z + 0.158, 0.666, 0.009))
        plate.rotation.y = sign * 1.51
        group.add(plate)
      }
    } else {
      // Boxer piston motif ahead of the door and a tapering fender garnish.
      const z = axles[0].z + 0.236
      const span = steps(15, -1, 1)
      patch(group, trim, span, 4, (u, t) =>
        side(sign, z + 0.163 * u, 0.929 - 0.029 * u + t * (0.048 - 0.011 * u), 0.006),
      )
      rail(
        group,
        span.map((u) => side(sign, z + 0.163 * u, 0.972 - 0.036 * u, 0.011)),
        0.007,
        chrome,
      )
      const center = z + 0.095
      for (const [r, mat, offset] of [
        [0.047, chrome, 0.006],
        [0.039, black, 0.01],
      ] as const)
        patch(group, mat, steps(24, 0, 2 * Math.PI), [0, 1], (a, t) =>
          side(sign, center + r * t * Math.cos(a), 0.904 + (r * t * Math.sin(a)) / 0.62, offset),
        )
      for (const u of [-1, 1])
        rail(
          group,
          steps(16, 0, Math.PI * 2).map((a) =>
            side(sign, center + u * 0.014 + 0.011 * Math.cos(a), 0.905 + 0.028 * Math.sin(a), 0.014),
          ),
          0.003,
          chrome,
        )
    }
  }
  const surface = { top, side }
  lightweightGlass(group, d, m, surface)
  return surface
}
