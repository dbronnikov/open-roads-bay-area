import * as T from 'three'
import type { Bodywork } from './body'
import { mix, type Design } from './shape'
import { matte, solid, type Palette } from './finish'
import { vec, mesh, patch, rail, block, steps } from './surface'

export function interior(body: T.Group, d: Design, m: Palette, surface: Bodywork) {
  const { W, H, cowl, rear, waist, id } = d
  const { black, trim, chrome, gap } = m
  const bmw = id === '135i',
    honda = id === 's2000'
  const leather = matte(bmw ? '#9a3f32' : honda ? '#292933' : '#463640')
  const stitch = matte(bmw ? '#e8b293' : honda ? '#76717a' : '#b36562')
  const cluster = solid(honda ? '#ff8a28' : bmw ? '#ff9259' : '#ff5436')
  const seatZ = bmw ? 0.198 : honda ? 0.391 : 0.35
  const seatX = W * 0.411
  const dashZ = cowl + (bmw ? 0.243 : 0.287),
    wheelZ = dashZ + 0.215
  const lift = H - 0.142
  const ellipse = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    length: number,
    material: T.Material,
  ) => {
    const obj = mesh(body, new T.SphereGeometry(1, 18, 10), material, vec(x, y, z))
    obj.scale.set(w, h, length)
    return obj
  }
  // The seats are separate contoured shells, with wrapped bolsters and
  // contrasting inset cushions. The roadsters have integrated headrests.
  function seat(x: number, z: number, top: number, back = false) {
    const h = back ? 0.479 : 0.659
    const contour = (u: number, t: number) => {
      const head = bmw ? 0 : 1 / (1 + Math.exp((0.718 - t) * 32))
      const w = 0.241 - 0.092 * head - 0.019 * t - 0.035 * t ** 12
      const curve = z + t * 0.155 + 0.057 * u * u * t
      return vec(x + w * u, top - h * (1 - t) - 0.039 * u * u, curve - 0.12 * u * u)
    }
    const us = steps(16, -1, 1)
    const inset = (u: number, t: number) => contour(u, t).add(vec(0, 0, -0.008))
    patch(body, leather, us, 20, contour)
    patch(body, black, us, 20, (u, t) => contour(u, t).add(vec(0, 0, 0.076 + 0.047 * (1 - u * u))))
    for (const sign of [-1, 1]) {
      patch(body, trim, steps(18), 5, (t, v) =>
        contour(sign, t).add(vec(0.018 * sign * Math.sin(v * Math.PI), 0, 0.076 * v)),
      )
      rail(
        body,
        steps(18).map((t) => inset(0.64 * sign, t)),
        0.004,
        stitch,
      )
      rail(
        body,
        steps(18).map((t) => contour(0.914 * sign, t)),
        0.027,
        leather,
      )
    }
    patch(body, leather, us, 5, (u, v) =>
      contour(u, 1).add(vec(0, 0.017 * Math.sin(v * Math.PI), (0.076 + 0.047 * (1 - u * u)) * v)),
    )
    block(body, leather, vec(x, top - h, z - 0.185), 0.462, 0.116, 0.451, 0.055)
    for (const v of [0.44, 0.55, 0.66])
      rail(
        body,
        steps(9, -0.62, 0.62).map((u) => inset(u, v)),
        0.004,
        black,
      )
    if (bmw) {
      for (const s of [-1, 1])
        block(body, chrome, vec(x + s * 0.07, top + 0.022, z + 0.188), 0.026, 0.136, 0.026, 0.005)
      block(body, leather, vec(x, top + 0.086, z + 0.192), 0.307, 0.174, 0.167, 0.07).rotation.x = 0.112
    } else {
      block(body, black, vec(x, top - 0.117, z + 0.116), 0.181, 0.058, 0.055, 0.022)
      block(body, trim, vec(x, top - 0.116, z + 0.149), 0.137, 0.028, 0.022, 0.01)
    }
  }
  block(body, gap, vec(0, 0.283, (rear + cowl) / 2), W * 1.74, 0.105, rear - cowl)
  block(body, black, vec(0, waist - 0.034, dashZ - 0.044), W * 1.604, 0.214, 0.334, 0.076)
  block(body, trim, vec(0, waist + (bmw ? 0.034 : 0.006), dashZ - 0.047), W * 1.567, 0.092, 0.249, 0.043)
  block(body, trim, vec(0, waist - 0.21, 0), 0.235, 0.179, 0.812, 0.049)
  block(body, black, vec(0, waist - 0.07, dashZ + 0.112), 0.228, 0.27, 0.15, 0.036)
  const center = vec(0, waist + (honda ? 0.03 : 0.117), dashZ + 0.064)
  if (!honda) {
    block(body, black, center, 0.236, 0.131, 0.041, 0.017)
    block(body, gap, center.clone().add(vec(0, 0, 0.022)), 0.207, 0.105, 0.005, 0.002)
    for (let i = 0; i < 3; i++)
      block(
        body,
        i === 1 ? cluster : trim,
        center.clone().add(vec(-0.037, 0.021 - i * 0.023, 0.026)),
        0.092,
        0.008,
        0.004,
        0.002,
      )
  }
  for (const x of [-0.6, -0.083, 0.083, 0.6]) {
    const v = vec(x, waist - 0.004, dashZ + 0.136)
    mesh(body, new T.TorusGeometry(0.039, 0.005, 5, 14), chrome, v)
    for (const dy of [-0.016, 0, 0.016])
      block(body, trim, v.clone().add(vec(0, dy, 0)), 0.063, 0.006, 0.013, 0)
  }
  rail(body, [vec(0, waist - 0.144, wheelZ), vec(0, waist - 0.015, wheelZ + 0.021)], 0.017, black)
  ellipse(0, waist - 0.024, wheelZ + 0.014, 0.038, 0.041, 0.039, chrome)
  const driver = -seatX
  ellipse(
    driver,
    waist + (bmw ? 0.064 : 0.038),
    dashZ + 0.063,
    0.206,
    bmw ? 0.122 : 0.099,
    bmw ? 0.155 : 0.123,
    black,
  )
  block(body, gap, vec(driver, waist + 0.085, dashZ + 0.188), 0.274, 0.093, 0.031, 0.013)
  if (honda) {
    // The exterior model also carries the AP2 bar graph under the binnacle.
    const p = (x: number, y: number) => vec(driver + x, waist + 0.085 + y, dashZ + 0.206)
    rail(
      body,
      steps(16, -1, 1).map((x) => p(0.116 * x, 0.032 - 0.024 * x * x)),
      0.003,
      trim,
    )
    for (let i = 0; i < 9; i++)
      block(body, cluster, p(-0.11 + i * 0.005, 0.013 + i * 0.0016), 0.003, 0.009, 0.002, 0)
    for (const s of [-1, 1]) {
      block(body, cluster, p(s * 0.009, -0.005), 0.003, 0.022, 0.002, 0)
      block(body, cluster, p(0, s * 0.011 - 0.005), 0.019, 0.003, 0.002, 0)
    }
  } else
    for (const dx of [-0.072, 0.072]) {
      const dial = vec(driver + dx, waist + 0.085, dashZ + 0.208)
      mesh(body, new T.TorusGeometry(0.036, 0.003, 4, 15), chrome, dial)
      rail(body, [dial, dial.clone().add(vec(-0.026, 0.017, 0.005))], 0.0035, cluster)
    }
  const wheel = vec(driver, waist + 0.077, wheelZ)
  mesh(body, new T.TorusGeometry(0.161, 0.018, 8, 36), black, wheel).rotation.x = -0.32
  rail(
    body,
    [wheel.clone().add(vec(-0.151, 0.022, 0)), wheel, wheel.clone().add(vec(0.151, 0.022, 0))],
    0.022,
    trim,
  )
  rail(body, [wheel, wheel.clone().add(vec(0, -0.152, 0.049))], 0.024, trim)
  ellipse(driver, wheel.y, wheelZ, 0.072, 0.063, 0.051, black)
  mesh(body, new T.TorusGeometry(0.019, 0.003, 4, 15), chrome, wheel.clone().add(vec(0, 0, 0.051)))

  // A low, curved tonneau panel closes the rear of the well.
  const shelf = bmw ? rear - 0.214 : rear - 0.328
  patch(body, black, steps(24, -1, 1), steps(8), (u, v) => {
    const p = surface.top(u * 0.827, shelf + (rear + 0.042 - shelf) * v)
    return p.add(vec(0, 0.028 - 0.022 * u * u + 0.016 * Math.sin(Math.PI * v), 0))
  })
  const shelfEdge = steps(24, -1, 1).map((u) => surface.top(u * 0.821, shelf, 0.024))
  rail(body, shelfEdge, 0.023, trim)
  patch(body, black, steps(24, -1, 1), 1, (u, v) => surface.top(u * 0.821, shelf, 0.024 - v * 0.335))
  if (!bmw) {
    const upright = (x: number, v: number) =>
      vec(x * 0.18, waist + 0.054 + v * (honda ? 0.134 : 0.108), shelf + 0.07 + v * 0.025)
    patch(body, honda ? m.screen : black, 6, 3, upright)
    rail(body, [upright(-1, 1), upright(1, 1)], 0.007, honda ? trim : black)
    if (!honda)
      for (const u of steps(11, -0.91, 0.91)) rail(body, [upright(u, 0.16), upright(u, 0.87)], 0.004, trim)
  }
  for (const sign of [-1, 1]) {
    const x = sign * seatX
    const door = steps(28, cowl + 0.153, rear - 0.052).map((s) => surface.top(sign * 0.81, s))
    rail(body, door, 0.024, black)
    rail(
      body,
      door.map((p) => p.clone().add(vec(-sign * 0.019, -0.027, 0))),
      0.008,
      chrome,
    )
    seat(x, seatZ, lift - (bmw ? 0.195 : 0))
    if (bmw) seat(x, 0.913, lift - 0.248, true)
    else {
      const z = shelf + 0.068
      const hoop = (u: number) => {
        const angle = Math.PI * u
        const dx = (honda ? 0.159 : 0.17) * Math.cos(angle)
        return vec(
          x + dx,
          waist + 0.044 + (H - waist - 0.168) * Math.sin(angle) ** (honda ? 0.77 : 0.42),
          z + 0.037 * Math.sin(angle),
        )
      }
      rail(body, steps(24).map(hoop), 0.039, trim)
      rail(
        body,
        steps(24).map((t) => hoop(t).add(vec(0, 0.004, 0.032))),
        0.014,
        honda ? black : trim,
      )
      patch(body, black, steps(16), 1, (u, v) => hoop(u).lerp(vec(x, waist, z), v))
      if (!honda) {
        patch(body, trim, steps(22), 5, (u, v) => {
          const p = hoop(u)
          p.y = mix(p.y, waist + 0.041, v)
          p.z += 0.04 + 0.109 * v
          return p
        })
      }
    }
  }
}
