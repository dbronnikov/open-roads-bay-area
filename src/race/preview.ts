import type { Terrain } from '../map'
import type { Course } from './course'

// Draw the actual driving line over shaded relief sampled from the same
// terrain as the tires. Rotate the chart to put the course left-to-right.
export function profile(canvas: HTMLCanvasElement, course: Course, map: Terrain) {
  const ctx = canvas.getContext('2d')!
  const { start, points, gates } = course
  const finish = gates.at(-1)!
  const w = 560,
    h = 240
  canvas.width = 2 * w
  canvas.height = 2 * h
  const chord = Math.hypot(finish.x - start.x, finish.z - start.z)
  let dx = finish.x - start.x,
    dz = finish.z - start.z
  if (chord < (0.25 * course.length) / Math.PI) {
    let best = -1
    for (const [x, z] of points) {
      const dist = Math.hypot(x - start.x, z - start.z)
      if (dist > best) {
        best = dist
        dx = x - start.x
        dz = z - start.z
      }
    }
  }
  const a = Math.atan2(dz, dx) + 0.17
  const c = Math.cos(a),
    s = Math.sin(a)
  const project = (x: number, z: number) => [x * c + z * s, z * c - x * s]
  const outline = points.map(([x, z]) => project(x, z))
  const bounds = (i: number) => {
    const values = outline.map((p) => p[i])
    const l = Math.min(...values),
      r = Math.max(...values)
    return { center: (l + r) / 2, span: r - l }
  }
  const u = bounds(0),
    v = bounds(1)
  const scale = Math.min((w - 116) / u.span, (h - 92) / v.span)
  const screen = (x: number, z: number): [number, number] => {
    const [px, py] = project(x, z)
    return [(px - u.center) * scale + w / 2, (py - v.center) * scale + h / 2]
  }
  let low = Infinity,
    high = -Infinity
  for (const p of points) {
    if (p[2] < low) low = p[2]
    if (p[2] > high) high = p[2]
  }
  const span = Math.max(40, high - low + 40)
  const image = ctx.createImageData(canvas.width, canvas.height)
  const row = new Float32Array(canvas.width).fill(NaN)
  const miss = new Set<number>()
  const sampleHeight = (wx: number, wz: number) => {
    const k = Math.floor(wx / 64) + 1_000_000 * Math.floor(wz / 64)
    if (miss.has(k)) return NaN
    try {
      return map.height(wx, wz)
    } catch (err) {
      if (err instanceof Error && err.message.startsWith('Terrain sample unavailable')) {
        miss.add(k)
        return NaN
      }
      throw err
    }
  }
  for (let j = 0; j < canvas.height; j++) {
    const py = (j - h) / (2 * scale) + v.center
    let prev = NaN
    for (let i = 0; i < canvas.width; i++) {
      const px = (i - w) / (2 * scale) + u.center
      const y = sampleHeight(px * c - py * s, py * c + px * s)
      const p = (i + j * canvas.width) * 4
      if (Number.isFinite(y)) {
        const slope =
          i && j && Number.isFinite(row[i]) && Number.isFinite(prev)
            ? Math.max(-1, Math.min(1, (2 * y - row[i] - prev) * scale))
            : 0
        const line = Math.abs(y / 12 - Math.round(y / 12))
        const ink = 25 * slope + Math.max(0, 1 - line * 19) * 34
        const warmth = Math.min(1, Math.max(0, (y - low + 15) / span))
        image.data[p] = 28 + 48 * warmth + ink
        image.data[p + 1] = 33 + 29 * warmth + ink
        image.data[p + 2] = 37 + 8 * warmth + ink
      } else {
        image.data[p] = 28
        image.data[p + 1] = 33
        image.data[p + 2] = 37
      }
      image.data[p + 3] = 255
      row[i] = prev = y
    }
  }
  ctx.putImageData(image, 0, 0)
  ctx.scale(2, 2)
  // A faint survey grid keeps the terrain separate from the driving line.
  ctx.strokeStyle = '#fff6da18'
  ctx.beginPath()
  for (let x = 0; x <= w; x += 40) {
    ctx.moveTo(x, 0)
    ctx.lineTo(x, h)
  }
  for (let y = 0; y <= h; y += 40) {
    ctx.moveTo(0, y)
    ctx.lineTo(w, y)
  }
  ctx.stroke()
  ctx.lineCap = ctx.lineJoin = 'round'
  ctx.beginPath()
  for (const [x, z] of points) ctx.lineTo(...screen(x, z))
  ctx.strokeStyle = '#101113'
  ctx.lineWidth = 12
  ctx.stroke()
  ctx.strokeStyle = '#ffb84c'
  ctx.lineWidth = 6
  ctx.stroke()
  const [sx, sy] = screen(start.x, start.z)
  const [fx, fy] = screen(finish.x, finish.z)
  const gap = Math.hypot(fx - sx, fy - sy)
  const ux = gap > 0.5 ? (fx - sx) / gap : 1
  const uy = gap > 0.5 ? (fy - sy) / gap : 0
  const compact = gates.length > 6
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = compact ? '600 15px "IBM Plex Mono", monospace' : '600 19px "IBM Plex Mono", monospace'
  for (const [i, gate] of [start, ...gates].entries()) {
    const [x, y] = screen(gate.x, gate.z)
    const end = gate === finish,
      first = !i
    const color = first || end ? '#ffb84c' : '#fff8e9'
    ctx.fillStyle = '#131517'
    ctx.strokeStyle = color
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.arc(x, y, first || end ? 10 : compact ? 12 : 16, 0, 2 * Math.PI)
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = color
    if (first || end) {
      const word = first ? 'START' : 'FINISH'
      let lx = x,
        ly = y + (first ? 31 : -30)
      if (gap < 36) {
        const sign = first ? -1 : 1
        const midX = (sx + fx) / 2,
          midY = (sy + fy) / 2
        lx = Math.max(42, Math.min(w - 42, midX + sign * ux * 44))
        ly = Math.max(18, Math.min(h - 18, midY + sign * uy * 30))
      }
      ctx.font = '600 19px "IBM Plex Mono", monospace'
      ctx.strokeStyle = '#121416'
      ctx.lineWidth = 5
      ctx.strokeText(word, lx, ly)
      ctx.fillText(word, lx, ly)
      if (compact) ctx.font = '600 15px "IBM Plex Mono", monospace'
    } else ctx.fillText(String(i), x, y)
  }
}
