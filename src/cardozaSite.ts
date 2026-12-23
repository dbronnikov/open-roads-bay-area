// Kennedy frontage only. u follows Kennedy east, v runs into the park.
// Origin from v15 lot 38097161 (© OpenStreetMap contributors, ODbL).
export const bearing = 0.263
const search = globalThis.location?.search ?? ''
export const parkLights = !search.includes('daylight')
const litField = parkLights && new URLSearchParams(search).has('night')
export const point = (u: number, v: number): [number, number] => [
  -128.44 + Math.cos(bearing) * u + Math.sin(bearing) * v,
  -710.52 - Math.sin(bearing) * u + Math.cos(bearing) * v,
]

// Warm-season turf, aggregate walks and the infield share the normal ground
// texture and elevation mesh. No parking surfaces or driveable segments here.
export function paintCardoza(ctx: CanvasRenderingContext2D, x: number, z: number, size: number) {
  if (x > 148 || x + size < -129 || z > -565 || z + size < -775) return
  ctx.save()
  ctx.translate(...point(0, 0))
  ctx.rotate(-bearing)
  ctx.beginPath()
  ctx.rect(0, 1.5, 244, 148.5)
  ctx.clip()
  const grass = ctx.createLinearGradient(25, 0, 160, 140)
  grass.addColorStop(0, '#6b8051')
  grass.addColorStop(0.42, '#516d49')
  grass.addColorStop(1, '#637953')
  ctx.fillStyle = grass
  ctx.fillRect(0, 0, 244, 150)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  function stroke(w: number, color: string) {
    ctx.lineWidth = w
    ctx.strokeStyle = color
    ctx.stroke()
  }
  function oval(u: number, v: number, a: number, b: number, color: string, angle = 0) {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.ellipse(u, v, a, b, angle, 0, Math.PI * 2)
    ctx.fill()
  }
  function walk(w: number, color = '#b9a489') {
    stroke(w + 0.55, '#817858')
    stroke(w, color)
  }
  // The Kennedy fork, west plaza and diagonal south walk are quite distinct
  // in the May 2022 NAIP. Interpolate under the mature tree canopy.
  ctx.beginPath()
  ctx.moveTo(65, 0)
  ctx.quadraticCurveTo(63, 19, 69, 33)
  ctx.lineTo(141, 33)
  ctx.bezierCurveTo(169, 33, 185, 42, 201, 61)
  ctx.bezierCurveTo(165, 84, 176, 89, 173, 138)
  ctx.lineTo(77, 140)
  ctx.lineTo(17, 53)
  ctx.moveTo(23, 1)
  ctx.lineTo(22, 133)
  ctx.moveTo(22, 39)
  ctx.lineTo(69, 33)
  ctx.lineTo(62, 57)
  ctx.lineTo(63, 100)
  ctx.lineTo(22, 107)
  ctx.moveTo(185, 0)
  ctx.quadraticCurveTo(186, 19, 173, 18)
  ctx.lineTo(153, 18)
  ctx.moveTo(196, 1)
  ctx.lineTo(196, 93)
  ctx.quadraticCurveTo(197, 111, 222, 115)
  ctx.lineTo(190, 138)
  ctx.lineTo(173, 138)
  walk(2.75)
  ctx.beginPath()
  ctx.moveTo(10, 53)
  ctx.lineTo(10, 58)
  ctx.quadraticCurveTo(10, 63, 22, 64)
  ctx.moveTo(22, 76)
  ctx.lineTo(56, 76)
  ctx.moveTo(40, 57)
  ctx.lineTo(40, 105)
  walk(2.35, '#bcafa2')
  oval(42, 45, 22, 14, '#c2aa8e')
  oval(44, 79, 17, 9, '#ac967d')
  oval(167, 20, 13, 9, '#b69f85')
  oval(206, 125, 14, 11, '#b5a281')
  oval(231, 130, 10, 11, '#b5a281')
  oval(43, 21.1, 4.7, 2.1, '#775d44', -0.76)
  ctx.fillStyle = '#ae9673'
  ctx.fillRect(7, 90, 13, 18)
  // Rubber play surfacing, scalloped at the southeast corner.
  ctx.beginPath()
  ctx.moveTo(13, 133)
  ctx.bezierCurveTo(10, 119, 26, 123, 33, 120)
  ctx.bezierCurveTo(58, 111, 62, 135, 47, 132)
  ctx.bezierCurveTo(38, 130, 36, 147, 13, 133)
  ctx.fillStyle = '#6187a7'
  ctx.fill()
  oval(13, 128, 7, 9, '#c59b74')

  // Home and arc from the air photo. The infield cut is deeper towards
  // center than along either foul line. Use a separate perimeter path.
  ctx.save()
  ctx.translate(79, 126)
  ctx.beginPath()
  ctx.moveTo(-4.5, -89)
  ctx.arc(0, 0, 89, -Math.PI / 2, 0)
  ctx.lineTo(89, 6.8)
  ctx.lineTo(-4.5, 6.8)
  ctx.closePath()
  ctx.fillStyle = '#608358'
  ctx.fill()
  walk(2.5, '#ae987d')
  ctx.save()
  ctx.clip()
  ctx.rotate(0.75)
  ctx.fillStyle = 'rgba(212,213,134,.085)'
  for (let i = -120; i < 120; i += 11) ctx.fillRect(i, -120, 5.5, 240)
  ctx.restore()
  ctx.beginPath()
  ctx.moveTo(-5, 6)
  ctx.lineTo(-5, -33)
  ctx.lineTo(11, -33)
  ctx.quadraticCurveTo(30, -30, 33, -10)
  ctx.lineTo(33, 6)
  ctx.closePath()
  ctx.fillStyle = '#c69c73'
  ctx.fill()
  stroke(0.7, '#b9926d')
  ctx.beginPath()
  ctx.moveTo(0, -87)
  ctx.lineTo(0, 0)
  ctx.lineTo(87, 0)
  ctx.rect(-1.45, -1, 2.9, 2)
  ctx.moveTo(11.75, -9.3)
  ctx.arc(9.3, -9.3, 2.45, 0, Math.PI * 2)
  stroke(0.21, '#fff0d0')
  ctx.fillStyle = '#fff0d0'
  for (const i of [0, 18.3]) for (const j of [0, 18.3]) ctx.fillRect(i - 0.25, -j - 0.25, 0.5, 0.5)
  // Tint the turf within the floodlights' overlapping pools at night.
  // This is baked into the existing tile with no per-frame lighting pass.
  if (litField) {
    for (const [a, b] of [
      [14, -14],
      [16, -53],
      [53, -18],
      [45, -46],
    ]) {
      const pool = ctx.createRadialGradient(a, b, 0, a, b, 36)
      pool.addColorStop(0, 'rgba(239,245,204,.27)')
      pool.addColorStop(1, 'rgba(239,245,204,0)')
      ctx.fillStyle = pool
      ctx.fillRect(a - 36, b - 36, 72, 72)
    }
  }
  ctx.restore()
  ctx.restore()
}
