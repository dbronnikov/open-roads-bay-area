// I-680 NB at the east end of Dixon Road. The exit is Scott Creek Road.
// Metres along the mainline from node 412299224, positive right. Milpitas
// pavement edges 23739–43 and 2020 USGS intensity sections, fitted inside
// the existing rails. The shoulder is narrower in-game, especially at +16.
type Row = [number, number, number, number]
const fan: Row[] = [
  // Station, outer white, pavement limit, inner ramp edge (after the fork).
  [-36, 5.07, 7.07, 0],
  [-23, 5.22, 7.19, 0],
  [-12, 5.63, 7.29, 0],
  [0, 6.31, 7.4, 0],
  [9, 6.86, 7.4, 0],
  [16, 7.19, 7.4, 0],
  [20, 7.67, 7.85, 0],
  [26, 8.49, 8.95, 5.39],
  [32, 8.97, 9.65, 5.77],
  [45, 9.87, 10.97, 6.47],
  [60, 11.05, 12.32, 7.48],
  [72, 12.07, 13.28, 8.47],
  [86, 13.07, 14.26, 9.47],
  [99, 13.9, 15.1, 10.3],
  [112, 14.67, 15.87, 11.07],
]
const fork = fan.findIndex((r) => r[3] > 0)
const nose = fan.findIndex((r) => r[0] === 86)
const heading = Math.atan2(-841, -541)
const dx = Math.cos(heading), dz = Math.sin(heading)

export function scottCreekPaint(ctx: CanvasRenderingContext2D, detail: boolean) {
  ctx.save()
  ctx.transform(dx, dz, -dz, dx, -1611.89, -3029.36)
  ctx.lineCap = 'butt'
  ctx.lineJoin = 'round'
  ctx.lineDashOffset = 0
  const last = fan.length - 1
  type Edge = (p: Row) => number
  const outer: Edge = (p) => p[1]
  const shoulder: Edge = (p) => p[2]
  const inner: Edge = (p) => p[3]
  const through: Edge = (p) => 5.4 - p[0] * 0.00047

  function band(start: number, end: number, a: Edge, b: Edge, color: string) {
    ctx.fillStyle = color
    ctx.beginPath()
    for (let i = start; i <= end; i++) ctx.lineTo(fan[i][0], a(fan[i]))
    for (let i = end; i >= start; i--) ctx.lineTo(fan[i][0], b(fan[i]))
    ctx.closePath()
    ctx.fill()
  }
  function stripe(start: number, end: number, edge: Edge, width: number, color: string) {
    ctx.beginPath()
    for (let i = start; i <= end; i++) ctx.lineTo(fan[i][0], edge(fan[i]))
    ctx.strokeStyle = color
    ctx.lineWidth = width
    ctx.stroke()
  }

  // One open throat. The two paint lines diverge before the rails start.
  // End the fill at the rail tips to leave the ground between them intact.
  band(0, nose, () => 4.56, shoulder, '#56586b')
  band(fork, last, inner, outer, '#4d5066')
  band(nose, last, (p) => inner(p) - 1.14, inner, '#414357')
  band(fork, nose, through, inner, '#626273')
  band(0, last, outer, shoulder, '#434558')
  if (detail) {
    stripe(0, last, (p) => shoulder(p) - 0.07, 0.13, '#2c2c40')
    for (const offset of [-0.84, 0.84]) {
      const track: Edge = (p) => (outer(p) + inner(p)) / 2 + offset
      stripe(fork, last, track, 0.78, '#201c360d')
      stripe(fork, last, track, 0.39, '#14162b0b')
    }
    stripe(fork, nose, (p) => (through(p) + inner(p)) / 2, 0.05, '#36384a')
  }
  stripe(0, last, outer, 0.19, '#e6e3db')
  stripe(fork, nose, through, 0.3, '#edeae1')
  stripe(fork, nose, inner, 0.3, '#edeae1')
  stripe(nose, last, inner, 0.19, '#ffc461')
  ctx.restore()
}
