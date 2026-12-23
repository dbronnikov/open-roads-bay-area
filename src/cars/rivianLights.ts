import type * as T from 'three'
import type { Palette } from './finish'
import type { Face } from './face'
import { mix, smooth } from './shape'
import { patch, rail, steps } from './surface'
import { solid } from './finish'

type Corner = (sign: number, z: number, y: number, off: number) => T.Vector3

// The wrap uses one set of lens sections across the front/rear and the
// outboard returns. No alpha texture or separate per-diode draw calls.
export function rivianLights(body: T.Group, m: Palette, front: Face, back: Face, at: Corner) {
  const { gap, black, trim, chrome, glass, tail } = m
  const pearl = solid('#f7feff'), ice = solid('#b6deed'), red = solid('#ab1027')
  const { W } = front
  const span = front.xs.slice(1).reverse().map(x => -x).concat(front.xs)
  for (const end of [-1, 1]) {
    const f = end < 0 ? front : back
    const y = end < 0 ? 1.054 : 1.187
    const length = end < 0 ? 0.35 : 0.343
    function strip(low: number, high: number, mat: T.Material, depth: number, shorten = 0) {
      patch(body, mat, span, 2, (x, v) => f.at(x, y + mix(low, high, v), depth))
      for (const sign of [-1, 1]) {
        patch(body, mat, 12, [0, 0.05, 0.19, 0.53, 0.81, 0.95, 1], (u, v) => {
          const rise = mix(low, high, v)
          const corner = Math.abs(rise / 0.058)
          const reach = length - shorten - 0.041 * corner ** 4 + (end < 0 ? rise * 0.37 : 0)
          return at(sign, end * (2.55 - u * reach), y + rise, depth)
        })
      }
    }
    strip(-0.058, 0.058, black, 0.006)
    strip(-0.052, 0.052, end < 0 ? trim : red, 0.01, 0.007)
    if (end < 0) {
      strip(-0.024, 0.041, ice, 0.014, 0.016)
      strip(-0.015, 0.032, pearl, 0.018, 0.022)
      strip(-0.046, -0.039, chrome, 0.014, 0.032)
    } else {
      strip(-0.028, 0.035, tail, 0.016, 0.015)
      strip(-0.042, -0.036, gap, 0.014, 0.016)
      strip(0.041, 0.046, tail, 0.015, 0.025)
    }
  }

  // The four projectors sit inside a raised stadium lens. Cross sections
  // of all the mouldings follow the paint, including the forward rake.
  const bar = (a: number, b: number, c: number, d: number, mat: T.Material, z: number) =>
    patch(body, mat, steps(Math.ceil((b - a) / 0.039), a, b), Math.ceil((d - c) / 0.026), (x, v) =>
      front.at(x, mix(c, d, v), z))
  const semicircle = steps(12, 0, Math.PI)
  const angles = [...semicircle, ...semicircle.map(v => v + Math.PI)]
  function oval(x: number, y: number, leg: number, inside: number, outside: number, mat: T.Material, z: number) {
    patch(body, mat, steps(angles.length), [0, 0.21, 0.81, 1], (u, t) => {
      const i = Math.round(u * angles.length) % angles.length
      const a = angles[i], r = mix(inside, outside, t)
      return front.at(x + r * Math.cos(a) / W, y + r * Math.sin(a) + (i < semicircle.length ? leg : -leg),
        z + 0.002 * Math.sin(t * Math.PI))
    })
  }
  for (const sign of [-1, 1]) {
    const x = sign * 0.664
    bar(x - 0.077, x + 0.077, 0.879, 1.078, black, 0.023)
    oval(x, 0.978, 0.084, 0, 0.084, black, 0.025)
    oval(x, 0.978, 0.084, 0.056, 0.079, chrome, 0.027)
    oval(x, 0.978, 0.084, 0.047, 0.071, ice, 0.031)
    oval(x, 0.978, 0.084, 0.05, 0.068, pearl, 0.035)
    for (const y of [0.89, 0.939, 1.017, 1.066]) {
      oval(x, y, 0, 0, 0.023, glass, 0.03)
      oval(x, y, 0, 0.017, 0.023, trim, 0.033)
      bar(x - 0.018, x + 0.018, y + 0.003, y + 0.011, ice, 0.036)
      bar(x - 0.014, x + 0.014, y - 0.008, y + 0.003, y > 1 ? pearl : chrome, 0.035)
    }
    bar(x - 0.047, x + 0.047, 0.974, 0.984, trim, 0.035)
    front.line([[sign * 0.543, 1.191], [sign * 0.524, 1.116]], 0.003, gap, 0.004)
    front.line([[sign * 0.524, 0.979], [sign * 0.524, 0.866], [sign * 0.508, 0.833],
      [sign * 0.477, 0.822], [0, 0.822]], 0.003, gap, 0.005)
    front.line([[sign * 0.952, 0.993], [sign * 0.952, 0.743], [sign * 0.922, 0.713], [sign * 0.84, 0.708]], 0.003, gap)
  }
  // Forward camera and compass on the frunk.
  oval(0, 0.986, 0, 0, 0.021, gap, 0.021)
  oval(0, 0.986, 0, 0, 0.011, glass, 0.026)
  const accent = solid('#ffd651')
  for (let k = 0; k < 4; k++) {
    const a = Math.PI * k / 2
    const p = (u: number, v: number) => front.at((u * Math.cos(a) - v * Math.sin(a)) / W,
      1.148 + 0.69 * (v * Math.cos(a) + u * Math.sin(a)), 0.007)
    rail(body, [p(-0.027, 0.009), p(0, 0.038), p(0.027, 0.009)], 0.005, accent)
  }

  // Gen 2 shutter opening with narrow outboard indicator pockets. The
  // graphite bumper projects below it and rolls around to the arches.
  patch(body, trim, span, 12, (x, v) => front.at(x, mix(front.bottom, 0.652, v), 0.011))
  patch(body, black, span, 2, (x, v) => front.at(x, 0.617 + 0.032 * v, 0.014))
  patch(body, black, span, 6, (x, v) => {
    const h = 0.054 - 0.024 * smooth(0.665, 1, Math.abs(x))
    return front.at(x * (0.888 - 0.022 * (2 * v - 1) ** 6), 0.696 + h * (2 * v - 1), 0.009)
  })
  for (const y of [0.664, 0.682, 0.701, 0.72, 0.738]) bar(-0.608, 0.608, y, y + 0.005, trim, 0.015)
  for (let i = -6; i <= 6; i++) bar(i * 0.097 - 0.004, i * 0.097 + 0.004, 0.652, 0.74, gap, 0.018)
  for (const sign of [-1, 1]) {
    patch(body, glass, 9, 2, (u, v) => front.at(sign * mix(0.633, 0.846, u), 0.663 + u * 0.018 + 0.041 * v, 0.017))
    front.line([[sign * 0.635, 0.711], [sign * 0.835, 0.715]], 0.004, chrome, 0.023)
    front.line([[sign * 0.518, 0.492], [sign * 0.518, 0.555], [sign * 0.534, 0.574],
      [sign * 0.681, 0.574], [sign * 0.702, 0.555], [sign * 0.702, 0.492]], 0.019, black, 0.03)
    for (const x of [0.34, 0.784]) oval(sign * x, 0.56, 0, 0, 0.012, gap, 0.019)
  }
  patch(body, black, span, 5, (x, v) => front.at(x * mix(0.578, 0.802, v),
    0.293 + v * (0.184 - 0.031 * smooth(0.38, 0.53, Math.abs(x))), 0.013))
  patch(body, chrome, span, 2, (x, v) => front.at(x * 0.694,
    0.431 + v * 0.019 - 0.031 * smooth(0.36, 0.58, Math.abs(x)), 0.02))
}
