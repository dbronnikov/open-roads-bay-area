// SB Exit 9, upstream of Jacklin Road. Local metres from node 1083996825,
// along (33.5,74) normalized, right positive. The game drops and regains
// a lane here. Fit the two bright diverging bands in the 2020 Santa Clara
// laser sections to the playable edges rather than moving the road graph.
type Row = [station: number, through: number, inner: number, outer: number, verge: number]
const fan: Row[] = [
  [-31, 7.74, 7.74, 11.34, 13.35],
  [-19, 6.98, 6.98, 10.54, 12.66],
  [-8, 6.23, 6.23, 9.67, 11.76],
  [0, 5.66, 5.66, 8.95, 10.92],
  [6, 5.22, 5.22, 8.41, 9.80],
  [11, 4.99, 4.99, 8.15, 8.90],
  [15, 4.96, 4.96, 8.16, 8.94],
  [22, 5.09, 5.09, 8.46, 9.83],
  [34, 5.36, 5.36, 8.67, 9.70],
  [44, 5.54, 5.54, 8.76, 9.40],
  [51, 5.68, 5.68, 8.93, 9.77],
  [59, 5.96, 5.96, 9.36, 10.40],
  [65, 6.30, 6.52, 9.84, 11.03],
  [73, 6.90, 7.32, 10.80, 12.00],
  [81, 7.66, 8.36, 11.93, 13.13],
  [91, 8.47, 9.78, 13.41, 14.62],
  [101, 8.94, 11.16, 14.79, 16.00],
  [109, 9.05, 12.24, 15.88, 17.09],
  [117, 9.23, 13.34, 17.00, 18.21],
  [126, 9.46, 14.70, 18.36, 19.58],
  [140, 10.36, 17.08, 20.77, 21.99],
]
const start = fan.findIndex(r => r[0] === 59)
const nose = fan.findIndex(r => r[0] === 117)
const end = fan.length - 1
const len = Math.hypot(33.5, 74), dx = 33.5 / len, dz = 74 / len
type Edge = (r: Row) => number

export function jacklinFork(ctx: CanvasRenderingContext2D, detail: boolean) {
  ctx.save()
  ctx.transform(dx, dz, -dz, dx, -763.12, -1743.95)
  ctx.lineCap = 'butt'
  ctx.lineJoin = 'round'
  ctx.lineDashOffset = 0
  function path(a: number, b: number, edge: Edge, reverse = false) {
    for (let k = a; k <= b; k++) {
      const r = fan[reverse ? a + b - k : k]
      ctx.lineTo(r[0], edge(r))
    }
  }
  function fill(a: number, b: number, left: Edge, right: Edge, color: string) {
    ctx.beginPath()
    path(a, b, left)
    path(a, b, right, true)
    ctx.fillStyle = color
    ctx.fill()
  }
  function line(a: number, b: number, edge: Edge, color: string, width: number) {
    ctx.beginPath()
    path(a, b, edge)
    ctx.strokeStyle = color
    ctx.lineWidth = width
    ctx.stroke()
  }
  const through: Edge = r => r[1], inner: Edge = r => r[2], outer: Edge = r => r[3]
  // Carry the outgoing fifth lane past the baked width step. Stop the
  // flush concrete at the two steel rail tips, leaving the infield open.
  // Clear the old right edge of the four-lane section up to its
  // abrupt fifth-lane gain. Leave the new dashed divider visible.
  fill(0, nose, r => r[0] >= 65 && r[0] <= 81 ? 5.22 : r[1] - .73, through, '#56586b')
  fill(0, end, inner, outer, '#505369')
  fill(0, end, outer, r => r[4], '#414357')
  fill(start, nose, through, inner, '#89858a')
  fill(nose, end, r => r[2] - 1.22, inner, '#414357')
  if (detail) {
    for (const shift of [-.81, .81]) {
      const tire: Edge = r => (r[2] + r[3]) / 2 + shift
      line(0, end, tire, '#201c3614', .78)
      line(0, end, tire, '#14162b0b', .39)
    }
    line(start, nose, r => (r[1] + r[2]) / 2, '#534e5a', .06)
    for (let k = start + 3; k < nose; k++) {
      const [d, l, r] = fan[k]
      ctx.fillStyle = '#4c465b99'
      ctx.fillRect(d, l, .065, r - l)
    }
    line(0, end, r => r[4] - .09, '#303143', .13)
  }
  ctx.setLineDash([3.05, 9.14])
  line(0, start, through, '#dedcd7', .16)
  ctx.setLineDash([])
  line(start, nose, through, '#eeeae2', .305)
  line(start, nose, inner, '#eeeae2', .305)
  line(nose, end, inner, '#ffc461', .19)
  line(0, end, outer, '#e6e3db', .19)
  if (detail) {
    ctx.setLineDash([.19, 7.125])
    for (const edge of [inner, through]) line(start, nose, edge, '#fffce7', .195)
    ctx.setLineDash([])
  }
  // The two rails enclose a low, open triangle. Follow their divergent
  // footprints with a worn strip and a soft contact shadow at the wall.
  // No canopy, objects or obstacles are introduced into this clearing.
  const bank = [
    [126, 11.97, 12.85], [139, 12.80, 15.10], [150, 13.58, 17.35],
    [162, 14.42, 20.20], [175, 15.79, 23.69], [190, 17.46, 28.38],
    [204, 19.05, 33.28], [217, 20.75, 37.90], [228, 22.22, 41.73],
  ]
  function wash(left: number, right: number, color: string) {
    ctx.beginPath()
    for (const [d, l, r] of bank) ctx.lineTo(d, l + (r-l) * left)
    for (let j = bank.length - 1; j >= 0; j--) {
      const [d, l, r] = bank[j]
      ctx.lineTo(d, l + (r-l) * right)
    }
    const fade = ctx.createLinearGradient(126, 0, 228, 0)
    fade.addColorStop(0, color.slice(0, 7) + '00')
    fade.addColorStop(.18, color)
    fade.addColorStop(.62, color)
    fade.addColorStop(1, color.slice(0, 7) + '00')
    ctx.fillStyle = fade
    ctx.fill()
  }
  wash(.02, .98, '#bd995f54')
  wash(.03, .30, '#7d693c4a')
  wash(.01, .17, '#27233472')
  wash(.01, .06, '#211e3680')
  wash(.89, .99, '#332e4144')
  ctx.restore()
}
