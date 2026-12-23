import { rivianCabin } from './rivian'
import { e90Cabin } from './e90'
import { coupeGlass } from './z3m'
import * as T from 'three'
import type { Bodywork } from './body'
import { type Design, mix, smooth } from './shape'
import type { Palette } from './finish'
import { vec, mesh, patch, rail, block, steps } from './surface'
import { interior } from './interior'

export function cabin(body: T.Group, d: Design, m: Palette, surface: Bodywork) {
  if (d.spec.id === 'etron') return
  if (d.spec.id === 'prius' || d.spec.id === 'tundra') return
  if (d.id === 'sti04' || d.id === 'gt310' || d.id === 'nsx91') return
  if (d.id === 'z06' || d.id === 'evo9' || d.id === 'crown') return // Integrated glazing.
  if (d.spec.id === 'r1s') return rivianCabin(body, d, m, surface)
  if (d.spec.id === 'e90') return e90Cabin(body, d, m, surface)
  if (d.spec.id === 'z3m') return coupeGlass(body, d, m, surface)
  const { top } = surface
  const { id, H, W, L, cowl, header, rear, roofEnd, roofWidth, open, tall, boxy, truck, deck, pillar } = d
  const { paint, black, gap, glass, chrome, tail, trim } = m
  const suv = id === 'r1s' || id === 'etron'
  const hatch = suv || id === 'prius' || id === 'z3m'
  const shadowRoof = id === 'r1s'
  const frame = shadowRoof || open ? black : paint
  const shoulder = boxy ? 0.92 : open ? 0.873 : 0.894
  const signs = [-1, 1]
  const sweep = boxy ? 0.123 : 0.177
  const rearSweep = truck ? 0.026 : boxy ? 0.09 : 0.158
  const round = boxy
    ? 0.019
    : open
      ? 0.018
      : id === 'prius'
        ? 0.085
        : id === 'frs'
          ? 0.058
          : id === 'e90'
            ? 0.041
            : 0.026
  // Roof crown and glass share exactly the same curved front and rear edges.
  function roof(u: number, v: number) {
    const x = W * (roofWidth + (boxy ? 0.014 : 0.039) * Math.sin(v * Math.PI)) * u
    const z = mix(header + 0.078 * u * u, roofEnd - (truck ? 0.022 : 0.083) * u * u, v)
    const y =
      H - (open ? 0.03 : 0) - round * (v * 2 - 1) ** 2 - (boxy ? 0.055 : 0.062) * u * u - 0.024 * u ** 8
    return vec(x, y, z)
  }
  function pane(u: number, v: number, back = false) {
    const base = top(shoulder * u, back ? rear - rearSweep * u * u : cowl + sweep * u * u)
    const p = base.lerp(roof(u, back ? 1 : 0), v)
    p.z += (back ? 0.023 : -0.033) * Math.sin(Math.PI * v)
    p.y += (d.sporty || id === 'prius' ? 0.028 : 0.016) * Math.sin(Math.PI * v)
    p.x += 0.012 * u * Math.sin(Math.PI * v)
    return p
  }
  const span = steps(32, -1, 1),
    levels = steps(12)
  for (const back of open ? [false] : [false, true]) {
    const windowAt = (u: number, v: number) => pane(u, v, back)
    patch(body, open ? m.screen : glass, span, levels, windowAt)
    const low = span.map((u) => windowAt(u, 0))
    rail(body, low, 0.014, black)
    const high = span.map((u) => windowAt(u, 1))
    rail(body, high, open ? 0.027 : 0.012, black)
    if (open)
      rail(
        body,
        high.map((p) => p.clone().add(vec(0, 0.024, 0))),
        0.009,
        id === '135i' ? chrome : trim,
      )
    const width = back ? (truck ? 0.86 : hatch ? 0.898 : 0.815) : open ? 0.973 : 0.94
    for (const sign of signs) {
      patch(body, back && shadowRoof ? black : frame, steps(4, width, 1), levels, (u, v) => {
        const p = windowAt(u * sign, v)
        p.z += back ? 0.009 : -0.009
        p.y += 0.009
        return p
      })
      rail(
        body,
        levels.map((v) => windowAt(sign * width, v)),
        open ? 0.023 : 0.011,
        black,
      )
      rail(
        body,
        levels.map((v) => windowAt(sign, v)),
        open ? 0.031 : 0.019,
        frame,
      )
    }
    if (back && !truck) {
      // Thin heater elements lie just above the curved inside of the glass.
      for (const t of steps(8, 0.156, 0.804)) {
        const defrost = steps(18, -width + 0.059, width - 0.059).map((u) =>
          windowAt(u, t).add(vec(0, 0.003, 0.003)),
        )
        rail(body, defrost, 0.00135, trim)
      }
    }
    if (back && hatch) {
      const wiper = steps(18, 0, 0.716).map((u) => pane(u, 0.114 + 0.049 * u, true).add(vec(0, 0.016, 0.023)))
      rail(body, wiper, 0.013, black)
      rail(body, [pane(0, 0.047, true), ...wiper.slice(0, 6)], 0.016, black)
    }
    if (!back) {
      for (const sign of signs) {
        const blade = steps(13, -0.363, 0.338).map((u) =>
          pane(u + sign * 0.418, 0.047 + u * 0.064).add(vec(0, 0.01, -0.008)),
        )
        rail(body, blade, 0.009, black)
      }
    }
  }
  if (open) {
    interior(body, d, m, surface)
    block(body, trim, vec(0, H - 0.149, header + 0.055), 0.224, 0.072, 0.041, 0.022)
    rail(body, [vec(0, H - 0.056, header), vec(0, H - 0.149, header + 0.055)], 0.012, black)
  } else {
    patch(body, shadowRoof ? glass : paint, span, steps(24), roof)
    const frontS = cowl + sweep,
      backS = rear - rearSweep
    for (const sign of signs) {
      // Interpolate between the glass edges with tumblehome and a curved
      // cant rail. The side windows and pillars use local horizontal metres.
      function sideAt(u: number, v: number, offset = 0) {
        const p = pane(sign, v).lerp(pane(sign, v, true), u)
        const foot = top(sign * shoulder, mix(frontS, backS, u))
        const head = roof(sign, u)
        p.x = mix(foot.x, head.x, v) + sign * (offset + 0.012 * Math.sin(Math.PI * v))
        const slope = mix(top(sign * shoulder, frontS).y, top(sign * shoulder, backS).y, u)
        const camber = round * (1 - (2 * u - 1) ** 2)
        p.y += (foot.y - slope) * (1 - v) + camber * v
        return p
      }
      function zAt(z: number, v: number) {
        const start = pane(sign, v).z,
          end = pane(sign, v, true).z
        return (z - start) / (end - start)
      }
      const us = steps(32)
      patch(body, frame, us, levels, sideAt)
      // The sail panel, the kick at the back of the quarter light, and the
      // rise of the lower window edge are particular to each silhouette.
      const sail = {
        frs: 0.447,
        e46: 0.252,
        e90: 0.218,
        r1s: 0.096,
        prius: 0.313,
        etron: 0.197,
        z3m: 0.228,
        tundra: 0.118,
        s2000: 0,
        miata: 0,
        '135i': 0,
      }[id]
      const kink = id === 'e46' || id === 'e90' || id === 'z3m' ? 0.185 : 0.028
      function glazing(u: number, v: number) {
        const lift =
          id === 'frs' ? 0.225 : id === 'prius' || id === 'etron' ? 0.131 : id === 'z3m' ? 0.095 : 0.018
        const y = mix(0.048 + lift * smooth(0.57, 1, u), 0.897, v)
        const arch = 1 - Math.sqrt(Math.max(0, 1 - (v * 2 - 1) ** 8))
        const rearCut = mix(sail, boxy ? 0.09 : 0.111, v) + kink * (1 - smooth(0, 0.29, v)) + 0.062 * arch
        const a = 0.054 + 0.047 * arch
        const span = pane(sign, y, true).z - pane(sign, y).z
        return sideAt(mix(a / span, 1 - rearCut / span, u), y, 0.009)
      }
      patch(body, glass, us, levels, glazing)
      const lower = us.map((u) => glazing(u, 0))
      rail(body, lower, 0.014, black)
      if (suv || id === 'e46' || id === 'e90')
        rail(
          body,
          lower.map((p) => p.clone().add(vec(0.011 * sign, -0.003, 0))),
          0.007,
          chrome,
        )
      rail(
        body,
        us.map((u) => glazing(u, 1)),
        0.017,
        black,
      )
      for (const u of [0, 1])
        rail(
          body,
          levels.map((v) => glazing(u, v)),
          0.012,
          black,
        )
      rail(
        body,
        us.map((u) => roof(sign, u)),
        0.018,
        frame,
      )
      rail(
        body,
        us.map((u) => sideAt(u, 0)),
        0.009,
        frame,
      )
      const pillars = [pillar]
      if (suv) pillars.push(1.152)
      if (id === 'prius') pillars.push(-0.753)
      for (const z of pillars) {
        const small = z < 0
        const thickness = small ? 0.022 : tall ? 0.057 : 0.042
        const pillarAt = (u: number, v: number) => {
          const t = mix(0.047, 0.905, v)
          const x = z + 0.044 * t + thickness * u + (z > 1 ? 0.068 * t : small ? 0.124 * t : 0)
          return sideAt(zAt(x, t), t, 0.017)
        }
        patch(body, black, [-1, 0, 1], levels, pillarAt)
        rail(
          body,
          levels.map((v) => pillarAt(0, v)),
          0.006,
          trim,
        )
      }
      if (suv) {
        const rack = steps(21, 0.082, 0.943).map((v) => roof(sign * 0.915, v).add(vec(0, 0.05, 0)))
        rail(body, rack, 0.024, shadowRoof ? trim : chrome)
        for (const p of [rack[0], rack[20]])
          block(body, black, p.clone().add(vec(0, -0.027, 0)), 0.066, 0.071, 0.134, 0.031)
      }
    }
    if (id === 'e90' || id === 'etron' || id === 'prius') {
      const p = roof(0, 0.83)
      const fin = mesh(body, new T.SphereGeometry(1, 14, 8), paint, p)
      fin.scale.set(0.037, 0.068, 0.111)
      fin.rotation.x = 0.18
    }
  }
  for (const sign of signs) {
    // Mirrors are tapered pods with a lower dark shell, an inset reflective
    // face, and a short stalk attached at the base of the A-pillar.
    const anchor = top(sign * shoulder, cowl + sweep + 0.03)
    const center = anchor.clone().add(vec(sign * (tall ? 0.271 : 0.209), tall ? 0.133 : 0.1, 0.063))
    rail(
      body,
      [anchor, anchor.clone().add(vec(sign * 0.067, 0.068, 0.015)), center.clone().add(vec(0, -0.021, 0))],
      tall ? 0.032 : 0.022,
      black,
      true,
    )
    const shape = (u: number, v: number) => {
      const r = 0.28 + 0.72 * Math.sqrt(Math.max(0, 1 - (1 - v) ** 2))
      const power = (n: number) => Math.sign(n) * Math.abs(n) ** (truck ? 0.45 : tall ? 0.55 : 0.667)
      return center
        .clone()
        .add(
          vec(
            sign * (0.117 + (tall ? 0.023 : 0)) * r * power(Math.cos(u)),
            (truck ? 0.119 : tall ? 0.079 : 0.065) * r * power(Math.sin(u)) + 0.009 * Math.cos(u),
            mix(-0.097, 0.06, v) - 0.023 * Math.cos(u),
          ),
        )
    }
    patch(body, truck ? trim : paint, steps(14, 0, Math.PI), 9, shape)
    patch(body, black, steps(14, Math.PI, 2 * Math.PI), 9, shape)
    for (const v of [0, 1]) {
      const c = center.clone().add(vec(0, 0, v ? 0.068 : -0.097))
      patch(body, v ? chrome : paint, steps(28, 0, 2 * Math.PI), 4, (u, t) => shape(u, v).lerp(c, t))
      if (v)
        rail(
          body,
          steps(26, 0, 2 * Math.PI).map((u) => shape(u, v)),
          0.009,
          black,
        )
    }
  }

  const highStop = (hatch && id !== 'prius') || truck
  if (hatch && id !== 'prius') {
    const overhang = id === 'z3m' ? 0.112 : 0.168
    const foil = (u: number, v: number) =>
      roof(u, 1).add(vec(0, 0.01 + 0.016 * Math.sin(Math.PI * v), v * overhang))
    patch(body, shadowRoof ? black : paint, span, 5, foil)
    rail(
      body,
      span.map((u) => foil(u, 1)),
      0.023,
      shadowRoof ? black : paint,
    )
    rail(
      body,
      steps(14, -0.33, 0.33).map((u) => foil(u, 1).add(vec(0, -0.004, 0.022))),
      0.013,
      tail,
    )
  } else if (truck) {
    block(body, black, vec(0, H - 0.078, roofEnd + 0.035), 0.453, 0.071, 0.055)
    block(body, tail, vec(0, H - 0.078, roofEnd + 0.07), 0.373, 0.04, 0.02)
  } else if (!open) {
    const spanLip = id === 'prius' ? 0.918 : 0.837
    const wing = (u: number, v: number) => {
      const p = top(u, L - 0.187 + 0.157 * v)
      p.y += (1 - u * u) * (-0.003 + 0.044 * v * v)
      if (id === 'prius') p.z += 0.106 * v
      return p
    }
    const spoiler = id === 'prius' ? black : paint
    patch(body, spoiler, steps(28, -spanLip, spanLip), 6, wing)
    const ends = steps(28, -spanLip, spanLip)
    patch(body, spoiler, ends, 2, (u, v) => wing(u, 1).lerp(top(u, L - 0.027), v))
    rail(
      body,
      ends.map((u) => wing(u, 1)),
      0.011,
      spoiler,
    )
  }
  if (!highStop) {
    const z = id === 'prius' ? L - 0.012 : open ? L - 0.138 : L - 0.093
    const y = deck + (open ? 0.009 : 0.027)
    block(body, black, vec(0, y, z), 0.428, 0.033, 0.053, 0.016)
    block(body, tail, vec(0, y, z + 0.029), 0.396, 0.022, 0.011, 0.005)
  }
}
