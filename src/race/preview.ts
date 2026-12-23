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
  const a = Math.atan2(finish.z - start.z, finish.x - start.x) + 0.17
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
  const low = Math.min(start.y, finish.y)
  const span = Math.abs(course.rise) + 40
  const image = ctx.createImageData(canvas.width, canvas.height)
  const row = new Float32Array(canvas.width)
  for (let j = 0; j < canvas.height; j++) {
    const py = (j - h) / (2 * scale) + v.center
    let prev = 0
    for (let i = 0; i < canvas.width; i++) {
      const px = (i - w) / (2 * scale) + u.center
      const y = map.height(px * c - py * s, py * c + px * s)
      const slope = i && j ? Math.max(-1, Math.min(1, (2 * y - row[i] - prev) * scale)) : 0
      const line = Math.abs(y / 12 - Math.round(y / 12))
      const ink = 25 * slope + Math.max(0, 1 - line * 19) * 34
      const warmth = Math.min(1, Math.max(0, (y - low + 15) / span))
      const p = (i + j * canvas.width) * 4
      image.data[p] = 28 + 48 * warmth + ink
      image.data[p + 1] = 33 + 29 * warmth + ink
      image.data[p + 2] = 37 + 8 * warmth + ink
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
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = '600 19px "IBM Plex Mono", monospace'
  for (const [i, gate] of [start, ...gates].entries()) {
    const [x, y] = screen(gate.x, gate.z)
    const end = gate === finish,
      first = !i
    const color = first || end ? '#ffb84c' : '#fff8e9'
    ctx.fillStyle = '#131517'
    ctx.strokeStyle = color
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.arc(x, y, first || end ? 10 : 16, 0, 2 * Math.PI)
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = color
    if (first || end) {
      const word = first ? 'START' : 'FINISH'
      const top = y + (first ? 31 : -30)
      ctx.strokeStyle = '#121416'
      ctx.lineWidth = 5
      ctx.strokeText(word, x, top)
      ctx.fillText(word, x, top)
    } else ctx.fillText(String(i), x, y)
  }
}
