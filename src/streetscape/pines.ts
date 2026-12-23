import { STRIDE, bucket } from '../map'
import type { Props } from './props'
import { section } from './ashlandGround'
import { residentialWalk } from './ashlandWalk'
import { pinewood, streetTrees } from './pinesTrees'
import { walks } from './pinesWalks'

// Surveyed lamp heads from the four v17 districts. Bake just their warm
// falloff into the raised concrete, matching the terrain under each ramp.
const lights = [
  [-2119.45, 2783.11], [-2161.78, 2790.07], [-2162.15, 2842.75], [-2196.93, 2802.64],
  [-2070.29, 2868.55], [-2150.07, 2887.99], [-2106.14, 2885.64],
]

export function pines(key: number, props: Props) {
  if (
    key !== -12 + 14 * STRIDE &&
    key !== -11 + 14 * STRIDE &&
    key !== -12 + 15 * STRIDE &&
    key !== -11 + 15 * STRIDE
  )
    return
  pinewood(key, props)
  if (key === bucket(-2130, 2835))
    residentialWalk(props, 'Moonlight Circle', walks, streetTrees, lights)
}

// Carry the lowered lip, pan and pedestrian scoring through flush apron
// openings on the existing ground. No raised mesh across a parking pad.
export function paintPines(ctx: CanvasRenderingContext2D, x: number, z: number, size: number) {
  if (x > -2055 || x + size < -2205 || z > 2905 || z + size < 2765) return
  const near = (a: number, b: number, r: number) =>
    x < a + r && x + size > a - r && z < b + r && z + size > b - r
  ctx.save()
  for (const { knots, runs } of walks) {
    for (let i = 1; i < runs.length; i++) {
      const start = runs[i - 1][1] - .36, end = runs[i][0] + .36
      const first = section(knots, start)
      if (!near(first.x, first.z, 17)) continue
      const n = Math.round((end - start) / 1.2192)
      for (let j = 0; j < n; j++) {
        const lo = start + (end - start) * j / n, hi = start + (end - start) * (j + 1) / n
        const a = section(knots, lo), b = section(knots, hi)
        function band(u: number, v: number, color: string) {
          ctx.fillStyle = color
          ctx.beginPath()
          ctx.moveTo(a.x + u * a.dx, a.z + u * a.dz)
          ctx.lineTo(b.x + u * b.dx, b.z + u * b.dz)
          ctx.lineTo(b.x + v * b.dx, b.z + v * b.dz)
          ctx.lineTo(a.x + v * a.dx, a.z + v * a.dz)
          ctx.fill()
        }
        band(0, .955, '#aea499')
        band(0, .222, '#847e7b')
        band(.222, .31, '#c4b6a7')
        band(.205, .225, '#625b5a')
        band(.304, .321, '#797067')
        ctx.beginPath()
        ctx.moveTo(a.x + .31 * a.dx, a.z + .31 * a.dz)
        ctx.lineTo(a.x + .95 * a.dx, a.z + .95 * a.dz)
        ctx.strokeStyle = '#7b726e'
        ctx.lineWidth = .035
        ctx.stroke()
      }
    }
  }
  for (const [a, b, h, w] of streetTrees) {
    if (!near(a, b, 11)) continue
    ctx.beginPath()
    ctx.arc(a, b, h > 8 ? .65 : .48, 0, Math.PI * 2)
    ctx.fillStyle = '#584231'
    ctx.fill()
    // Broken edges around the soft, continuous crown shadow.
    for (let j = 0; j < 12; j++) {
      const angle = 2.4 * j + a, d = w * (.32 + .07 * Math.sin(j * 7))
      ctx.beginPath()
      ctx.ellipse(a - .13 * h + d * Math.cos(angle), b + .72 * d * Math.sin(angle),
        w * .184, w * .125, angle, 0, Math.PI * 2)
      ctx.fillStyle = 'rgba(23,21,40,.17)'
      ctx.fill()
    }
  }
  ctx.restore()
}
