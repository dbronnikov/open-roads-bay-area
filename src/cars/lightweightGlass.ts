import type * as T from 'three'
import type { Palette } from './finish'
import type { Bodywork } from './body'
import { type Design, mix, smooth } from './shape'
import { interior } from './interior'
import { block, rail, patch, steps, vec } from './surface'

export function lightweightGlass(group: T.Group, d: Design, m: Palette, skin: Bodywork) {
  const { id, cowl, open, H } = d
  const { top } = skin
  const { paint, trim, black, chrome, glass, tail } = m
  const ap2 = id === 's2000',
    nd = id === 'miata'
  const frame = nd ? black : paint
  const signs = [-1, 1]
  const front = ap2 ? -0.045 : nd ? -0.111 : -0.222
  const sweep = ap2 ? 0.137 : nd ? 0.151 : 0.142
  const width = ap2 ? 0.9 : nd ? 0.92 : 0.917
  const back = 1.57
  const across = steps(32, -1, 1)
  const roof = (u: number, t: number) => {
    const w = open ? (ap2 ? 0.638 : 0.613) : 0.615 + 0.021 * Math.sin(Math.PI * t) - 0.027 * t
    const bubble = 0.013 * Math.sin(Math.PI * t) * Math.cos(1.52 * Math.PI * u)
    const y = open
      ? H - 0.031 - (ap2 ? 0.068 : 0.061) * u * u
      : 1.284 - 0.047 * (1 - t) ** 3 - 0.051 * t * t - 0.041 * u * u - 0.029 * u ** 8 - bubble
    return vec(u * w, y, mix(front + 0.087 * u * u, 0.772 - 0.117 * u * u, t))
  }
  const pane = (u: number, v: number, aft = false) => {
    const p = top(u * (aft ? 0.746 : width), aft ? back - 0.12 * u * u : cowl + sweep * u * u).lerp(
      roof(u, +aft),
      v,
    )
    const f = Math.sin(Math.PI * v)
    p.y += f * (aft ? 0.026 : 0.017)
    p.x += u * 0.016 * f
    p.z += (aft ? 0.017 : -0.034) * f * (1 - u * u)
    return p
  }
  for (const aft of open ? [false] : [false, true]) {
    const border = (v: number) => (aft ? 0.894 : open ? 0.94 : 0.928) - 0.044 * smooth(0.805, 1, v)
    const glassAt = (u: number, v: number) => pane(u * border(v), v, aft)
    const vv = steps(13)
    patch(group, open ? m.screen : glass, across, vv, glassAt)
    for (const sign of signs) {
      patch(group, frame, 4, vv, (u, v) => pane(sign * mix(border(v), 1, u), v, aft))
      rail(
        group,
        vv.map((v) => glassAt(sign, v)),
        0.011,
        black,
      )
      rail(
        group,
        vv.map((v) => pane(sign, v, aft)),
        open ? 0.022 : 0.012,
        frame,
      )
      if (!aft) {
        rail(
          group,
          steps(15, -0.386, 0.386).map((u) =>
            glassAt(u + sign * 0.431, 0.06 + 0.056 * u).add(vec(0, 0.005, -0.009)),
          ),
          0.008,
          black,
        )
      }
    }
    for (const v of [0, 1])
      rail(
        group,
        across.map((u) => glassAt(u, v)),
        open && v ? 0.022 : 0.011,
        black,
      )
    if (open) {
      for (const sign of signs)
        rail(group, [pane(sign, 0.95), pane(sign, 1), pane(sign * 0.963, 1)], 0.022, frame, true)
      rail(
        group,
        across.map((u) => pane(u, 1).add(vec(0, 0.013, -0.011))),
        0.018,
        frame,
      )
      rail(
        group,
        across.map((u) => pane(u, 1).add(vec(0, -0.011, 0.013))),
        0.012,
        trim,
      )
      block(group, trim, vec(0, H - 0.139, front + 0.047), 0.225, 0.062, 0.036, 0.015)
      rail(group, [vec(0, H - 0.05, front), vec(0, H - 0.139, front + 0.048)], 0.011, black)
    }
    if (aft) {
      for (const v of steps(8, 0.159, 0.819))
        rail(
          group,
          steps(20, -0.93, 0.93).map((u) => glassAt(u, v).add(vec(0, 0.003, 0.002))),
          0.0013,
          trim,
        )
      rail(
        group,
        steps(16, -0.254, 0.254).map((u) => glassAt(u, 0.084).add(vec(0, 0.003, 0.008))),
        0.016,
        black,
      )
      rail(
        group,
        steps(16, -0.239, 0.239).map((u) => glassAt(u, 0.084).add(vec(0, 0.009, 0.018))),
        0.009,
        tail,
      )
    }
  }
  if (open) {
    interior(group, d, m, skin)
    // Roadster deck brake lamps sit in the sheet metal. The coupe lamp
    // sits inside the base of the backlight, leaving the boot lid clean.
    const z = ap2 ? 1.976 : 1.133
    const span = ap2 ? 0.252 : 0.236
    rail(
      group,
      steps(18, -span, span).map((u) => top(u, z, 0.003)),
      0.021,
      ap2 ? paint : black,
    )
    rail(
      group,
      steps(18, -span + 0.011, span - 0.011).map((u) => top(u, z, 0.009).add(vec(0, 0, 0.018))),
      0.011,
      tail,
    )
    rail(
      group,
      steps(24, -0.677, 0.677).map((u) => top(u, ap2 ? 1.11 : 0.988, 0.002)),
      0.003,
      m.gap,
    )
    const base = top(nd ? 0.801 : -0.805, ap2 ? 1.59 : 1.421)
    rail(group, [base, base.clone().add(vec(0, 0.034, 0.011))], 0.016, black)
    rail(group, [base, base.clone().add(vec(0, ap2 ? 0.241 : 0.324, 0.054))], 0.005, black)
  } else {
    patch(group, paint, across, 22, roof)
    const base = roof(0, 0.96)
    rail(group, [base, base.clone().add(vec(0, 0.032, 0.028))], 0.021, black)
    rail(group, [base, base.clone().add(vec(0, 0.146, 0.242))], 0.005, black)
    // A separate C pillar joins the backlight to the rising beltline.
    // Tile the glass and opaque areas so there's no second paint layer.
    for (const sign of signs) {
      const panel = (u: number, v: number) => {
        const p = top(sign * mix(width, 0.746, smooth(0.42, 1, u)), mix(cowl + sweep, back - 0.12, u)).lerp(
          roof(sign, u),
          v,
        )
        p.x += 0.016 * sign * Math.sin(v * Math.PI)
        p.y += mix(0.017, 0.026, u) * Math.sin(v * Math.PI)
        return p
      }
      const heights = steps(20, 0.041, 0.908)
      const a = (v: number) => 0.021 + 0.057 * smooth(0.762, 0.918, v) ** 2
      const b = (v: number) =>
        0.676 + 0.037 * smooth(0.04, 0.304, v) + 0.12 * v - 0.052 * smooth(0.72, 0.916, v) ** 2
      const bounds = (v: number) => [0, a(v), b(v), 1]
      for (const i of [0, 1, 2]) {
        patch(group, i === 1 ? glass : paint, i === 1 ? 26 : 9, heights, (t, v) => {
          const edges = bounds(v)
          return panel(mix(edges[i], edges[i + 1], t), v)
        })
      }
      for (const v of [0.041, 0.908]) {
        patch(group, paint, 34, [v < 0.5 ? 0 : v, v < 0.5 ? v : 1], panel)
        rail(
          group,
          steps(26, a(v), b(v)).map((u) => panel(u, v)),
          0.01,
          black,
        )
      }
      for (const bound of [a, b])
        rail(
          group,
          heights.map((v) => panel(bound(v), v)),
          0.011,
          black,
        )
      const pillar = (k: number, v: number) => {
        const nose = panel(0, v).z,
          tail = panel(1, v).z
        return panel((0.514 + 0.026 * v + 0.04 * k - nose) / (tail - nose), v).add(vec(sign * 0.006, 0, 0))
      }
      patch(group, black, [-1, 0, 1], heights, pillar)
      rail(
        group,
        heights.map((v) => pillar(1, v)),
        0.006,
        trim,
      )
      rail(
        group,
        steps(22).map((u) => roof(sign * 0.925, u)),
        0.004,
        m.gap,
      )
    }
  }
  for (const sign of signs) {
    const anchor = top(sign * 0.919, cowl + sweep + (ap2 ? 0.135 : nd ? 0.167 : 0.085))
    const centre = anchor.clone().add(vec(0.151 * sign, nd ? 0.112 : 0.097, 0.051))
    rail(
      group,
      [anchor, anchor.clone().add(vec(0.073 * sign, 0.041, 0.02)), centre],
      0.022,
      ap2 ? paint : black,
      true,
    )
    const outline = steps(24, 0, 2 * Math.PI)
    const pod = (u: number, v: number) => {
      const r = Math.sqrt(1 - (1 - v) ** 2)
      const power = (x: number) => Math.sign(x) * Math.abs(x) ** (ap2 ? 0.825 : 0.701)
      const x = power(Math.cos(u)) * r
      return centre
        .clone()
        .add(vec(sign * 0.11 * x, 0.057 * power(Math.sin(u)) * r + 0.009 * x, 0.143 * v - 0.091 + 0.019 * x))
    }
    patch(group, paint, outline.slice(0, 13), 8, pod)
    patch(group, ap2 ? paint : black, outline.slice(12), 8, pod)
    patch(group, chrome, outline, [0, 0.94, 1], (u, v) =>
      pod(u, 1).lerp(centre.clone().add(vec(0, 0, 0.056)), 1 - v),
    )
    rail(
      group,
      outline.map((u) => pod(u, 1)),
      0.007,
      black,
    )
  }
}
