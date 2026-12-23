import type { Plot } from '../ground'
import type { Terrain } from '../map'
import { beds, crowns, screens, walks } from './ashlandData'

// Interpolate between mitered corners. Station follows the street-side edge.
export function section(knots: number[][], t: number) {
  const i = knots.findIndex(([s]) => s >= t)
  const a = knots[i - 1], b = knots[i]
  const at = (j: number) => a[j] + ((b[j] - a[j]) * (t - a[0])) / (b[0] - a[0])
  const x = at(1), z = at(2)
  return { x, z, dx: at(3) - x, dz: at(4) - z }
}

// The existing terrain pass provides car shadows and headlights on driveways.
// Keep its original rectangles. Stamp expansion joints and stain onto those
// same plots before v15 paints asphalt, street markings and lamp pools.
export function paintAshland(
  ctx: CanvasRenderingContext2D, map: Terrain, paving: Plot[], x: number, z: number, size: number,
) {
  if (x > 620 || x + size < 328 || z > 322 || z + size < 230) return
  const near = (u: number, v: number, r: number) =>
    x < u + r && x + size > u - r && z < v + r && z + size > v - r
  ctx.save()
  for (const p of paving) {
    if (!p.driveway || !near(p.x, p.z, 12) || map.closest(p.x, p.z, 0).seg.road.way !== 8966100) continue
    ctx.save()
    ctx.translate(p.x, p.z)
    ctx.rotate(p.yaw)
    const w = p.w / 2, d = p.d / 2
    const shade = ctx.createLinearGradient(0, -d, 0, d)
    shade.addColorStop(0, 'rgba(35,26,31,.63)')
    shade.addColorStop(0.16, 'rgba(207,175,130,.11)')
    shade.addColorStop(0.7, 'rgba(242,209,159,.19)')
    shade.addColorStop(1, 'rgba(117,98,83,.2)')
    ctx.fillStyle = shade
    ctx.fillRect(-w, -d, p.w, p.d)
    for (const k of [-1, 1]) {
      const track = ctx.createLinearGradient(k * .84 - .33, 0, k * .84 + .33, 0)
      track.addColorStop(0, 'rgba(54,38,32,0)')
      track.addColorStop(.51, 'rgba(54,38,32,.11)')
      track.addColorStop(1, 'rgba(54,38,32,0)')
      ctx.fillStyle = track
      ctx.fillRect(k * .84 - .33, -d, .66, p.d)
    }
    ctx.fillStyle = 'rgba(60,48,51,.50)'
    for (const u of [-w, -.012, w - .03]) ctx.fillRect(u, -d, .03, p.d)
    ctx.restore()
  }
  for (const { knots, runs } of walks) {
    // Low lip and adjoining scored pedestrian strip across the flush cuts.
    for (let j = 1; j < runs.length; j++) {
      const lo = runs[j - 1][1], hi = runs[j][0]
      if (hi - lo > 9) continue // cross streets and the Monmouth junction cap
      const a = section(knots, lo - .38), b = section(knots, hi + .38)
      if (!near(a.x, a.z, 12)) continue
      ctx.save()
      ctx.transform((b.x - a.x) / (hi - lo + .76), (b.z - a.z) / (hi - lo + .76),
        a.dx / 1.94, a.dz / 1.94, a.x, a.z)
      const w = hi - lo + .76
      ctx.fillStyle = '#a79b90'
      ctx.fillRect(0, .04, w, 1.79)
      ctx.fillStyle = '#877e79'
      ctx.fillRect(0, 0, w, .405)
      ctx.fillStyle = '#b9aea2'
      ctx.fillRect(0, .42, w, .12)
      ctx.fillStyle = 'rgba(57,39,39,.65)'
      for (const y of [.38, .60, 1.8]) ctx.fillRect(0, y, w, .03)
      const count = Math.round(w / 1.2192)
      for (let i = 1; i < count; i++) ctx.fillRect(w * i / count, i % 3 ? .6 : 0, .028, i % 3 ? 1.2 : 1.8)
      ctx.restore()
    }
  }
  const oval = (a: number, b: number, r: number, d: number, angle: number, color: string) => {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.ellipse(a, b, r, d, angle, 0, Math.PI * 2)
    ctx.fill()
  }
  // Break up the grass beneath return clusters. Positions derive from the
  // survey. Earth color, garden borders and the leaf shadows are illustrative.
  for (const [a, b, h] of beds) {
    if (!near(a, b, 2)) continue
    oval(a, b, 1.17 * h, .85 * h, .3, '#725340')
    oval(a, b, 1.08 * h, .77 * h, .3, '#48382c')
  }
  for (const [a, b, h, w] of crowns) {
    if (!near(a, b, 12)) continue
    const basin = Math.min(.85, .38 + .04 * h)
    oval(a, b, basin, basin, 0, '#634630')
    oval(a, b, basin * .91, basin * .91, 0, '#382d29')
    for (let i = 0; i < 17; i++) {
      const angle = i * 2.4 + a, r = w * (.29 + .12 * Math.cos(i * 4))
      oval(a - h * .115 + Math.cos(angle) * r, b + Math.sin(angle) * r * .76,
        w * .185, w * .119, angle, 'rgba(25,19,38,.14)')
    }
  }
  for (const [a, b, u, v] of screens) {
    if (!near(a, b, 13)) continue
    ctx.beginPath()
    ctx.moveTo(a, b)
    ctx.lineTo(u, v)
    ctx.lineTo(u - 1.63, v + .37)
    ctx.lineTo(a - 1.63, b + .37)
    ctx.fillStyle = 'rgba(23,16,35,.27)'
    ctx.fill()
  }
  ctx.restore()
}
