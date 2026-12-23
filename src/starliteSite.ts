// Starlite Park, facing Rudyard Drive and N Abbott. Local metres from the
// NW vertex of v17 park 39321452 (© OpenStreetMap contributors, ODbL).
// u follows the 98.04 m north edge eastward. v increases into the park.
export const bearing = .17625
const c = Math.cos(bearing), s = Math.sin(bearing)
export function at(u: number, v: number): [number, number] {
  return [-2811.07 + c * u + s * v, 482.4 - s * u + c * v]
}

// Narrow replacement area inside the public parcel. Leave the southern
// grove and all trees on the other sides of the streets alone.
export function starliteGrove(x: number, z: number) {
  if (x < -2812 || x > -2684 || z < 465 || z > 571) return false
  const u = (x + 2811.07) * c - (z - 482.4) * s
  const v = (x + 2811.07) * s + (z - 482.4) * c
  return v > 0 && v < 83 && u > 2.1 + Math.max(0, v - 75) * .43 &&
    u < Math.min(98 + v * .84, 106 + .034 * v)
}

// USGS 3DEP Santa Clara April 2020, checked against USDA NAIP 2022.
// Clusters of returns grouped into approximate trees. Heights in metres,
// fitted diameters and silhouettes, with stems set back from walk mouths.
export const trees: [number, number, number, number, ('tall' | 'wide')?][] = [
  [5, 3, 7.3, 8], [17.6, 3.1, 9, 10], [21.4, 4.5, 11.2, 10.6, 'wide'],
  [12.2, 10, 8, 6.9], [41.8, 3.2, 11.4, 10, 'wide'], [44.7, 13, 6.9, 7],
  [67.5, 3.2, 9.6, 9.8], [78, 3.2, 10.3, 10.1, 'wide'], [83.7, 3.5, 10.6, 8.7],
  [89.3, 9.6, 19.1, 7.9, 'tall'], [95.5, 9.4, 4.9, 5.1], [102.4, 6, 6.4, 6.1],
  // The hook of trees that separates the north terrace from the open lawn.
  [89.4, 19.9, 9.3, 8.1], [100.5, 20.5, 10.5, 9.1, 'wide'], [95.7, 23.9, 10.9, 8.3],
  [86.9, 33, 7.1, 7], [91, 42.6, 15.5, 7.2, 'tall'], [78.3, 36.1, 12.7, 11],
  [83, 43.6, 12.1, 10], [76.2, 49.1, 12.7, 10.6], [65.8, 48.5, 11.6, 10.7],
  [60.9, 51.8, 11.6, 9.9], [48.4, 53.4, 11.3, 11.8], [33.2, 54.9, 11.6, 10],
  // West rim, kept short of the lots, then the Abbott pair by the light.
  [6.7, 19.3, 15.9, 7.8, 'tall'], [5.2, 30.2, 10.1, 8], [10.1, 37.3, 15.2, 9],
  [9.8, 49.3, 14.3, 12.2], [18.4, 54.7, 15.5, 12.6], [11.4, 56.6, 16, 11],
  [17.2, 64, 16.4, 14], [31.6, 63.5, 13.5, 13], [35, 71.5, 12.4, 11.8],
  [21.8, 71.5, 13.5, 11], [8.3, 73, 11.1, 12],
  [101.7, 60.2, 10.8, 10, 'wide'], [105, 70.4, 12.6, 10.3, 'wide'],
]

// Two planted pockets around the entrances. Local x,z, radius and height.
// The bed by Abbott wraps a lower central clearing.
export const beds = [
  [30.7, 6.7, 1.2, .83], [31.5, 5.1, 1.4, .95], [33.2, 3.4, 1.5, .86],
  [35.3, 3.1, 1.5, .78], [37.6, 3.4, 1.5, .89], [39.5, 4.2, 1.2, .72],
  [31.2, 8.7, 1.25, .9], [32, 10.4, 1.4, .73], [33.9, 11.8, 1.2, .64],
  [100.9, 31, 1, .72], [102.3, 30.4, 1.2, .83], [103.9, 30.3, 1.1, .86],
  [105, 31.5, 1.1, .91], [105, 33.3, 1, .84], [105, 35, 1.15, .79],
  [104.3, 36.9, 1.1, .8], [102.7, 36.3, 1.2, .74], [101.3, 35.1, 1.1, .65],
]

// Baked into the graded ground along with the v17 road texture. Gravel
// paths and dry worn margins only. No driveable links, cuts or lot paint.
export function paintStarlite(ctx: CanvasRenderingContext2D, x: number, z: number, size: number) {
  if (x > -2684 || z > 574 || x + size < -2812 || z + size < 465) return
  ctx.save()
  ctx.translate(...at(0, 0))
  ctx.rotate(-bearing)
  ctx.beginPath()
  ctx.moveTo(1.7, 0)
  ctx.lineTo(97.9, 0)
  ctx.quadraticCurveTo(105.6, 1.6, 106.3, 9.9)
  ctx.lineTo(108.9, 86)
  ctx.lineTo(7, 86)
  ctx.lineTo(2.2, 75)
  ctx.closePath()
  ctx.clip()
  const lawn = ctx.createLinearGradient(0, 0, 0, 86)
  lawn.addColorStop(0, '#889756')
  lawn.addColorStop(.11, '#7e934b')
  lawn.addColorStop(.26, '#677d47')
  lawn.addColorStop(.55, '#587346')
  lawn.addColorStop(.83, '#677e4e')
  lawn.addColorStop(1, '#395c55')
  ctx.fillStyle = lawn
  ctx.fillRect(0, 0, 110, 86)
  function oval(u: number, v: number, a: number, b: number, angle: number, color: string) {
    ctx.beginPath()
    ctx.ellipse(u, v, a, b, angle, 0, 2 * Math.PI)
    ctx.fillStyle = color
    ctx.fill()
  }
  function stroke(w: number, tint: string) {
    ctx.lineWidth = w
    ctx.strokeStyle = tint
    ctx.stroke()
  }
  ctx.lineJoin = ctx.lineCap = 'round'
  // Golden patches in the grass on the open side of the curved treeline.
  for (let i = 0; i < 75; i++) {
    const u = 4 + i * 27.18 % 102, v = 3 + i * 31.52 % 72
    oval(u, v, 2 + i % 6, 1.9 + Math.sin(u), i * .74, 'rgba(208,175,87,.064)')
  }
  // Walk from the gap just west of Silvera, forking around the north bank.
  ctx.beginPath()
  ctx.moveTo(24.5, -.6)
  ctx.bezierCurveTo(24, 11, 27, 16, 25.1, 26)
  ctx.bezierCurveTo(23, 39, 23, 51, 27.5, 58)
  ctx.quadraticCurveTo(31, 64, 25.5, 74)
  ctx.moveTo(24.7, 7)
  ctx.quadraticCurveTo(16.5, 10.8, 16.5, 16)
  ctx.quadraticCurveTo(16.2, 24, 17.2, 29)
  ctx.quadraticCurveTo(18, 31.5, 25, 30)
  ctx.moveTo(25.3, 21)
  ctx.quadraticCurveTo(41, 15, 60, 16)
  ctx.bezierCurveTo(89, 16, 87, 27, 98.8, 38.3)
  ctx.lineTo(109, 46.3)
  ctx.moveTo(25.8, 30.1)
  ctx.bezierCurveTo(34, 37, 39.8, 46.8, 50.7, 43)
  ctx.lineTo(72, 37)
  ctx.quadraticCurveTo(78, 35, 76, 17.7)
  stroke(4.4, '#897b50')
  stroke(3.85, '#a48c65')
  stroke(3.27, '#c6b197')
  // Gravel terrace and the sand margin adjoining the existing play area.
  ctx.beginPath()
  ctx.moveTo(25, 21)
  ctx.bezierCurveTo(42, 16, 64, 12.9, 76.1, 18.1)
  ctx.quadraticCurveTo(79, 34, 72, 37)
  ctx.lineTo(47, 44.1)
  ctx.quadraticCurveTo(39.5, 45.3, 25, 30.5)
  ctx.fillStyle = '#b9a58c'
  ctx.fill()
  ctx.beginPath()
  ctx.moveTo(46.5, 21.5)
  ctx.lineTo(67.2, 21.8)
  ctx.bezierCurveTo(72, 22, 73.2, 34.3, 68.1, 36)
  ctx.lineTo(47, 42.3)
  ctx.bezierCurveTo(36, 44.3, 40.8, 21.7, 46.5, 21.5)
  ctx.fillStyle = '#ccb594'
  ctx.fill()
  stroke(.54, '#938171')

  // Shade the foot of the bank and the junctions where walkers cut
  // the corners. Keep the same world-space marks at every tile resolution.
  for (const [u, v, a, b] of [[24, 4, 3.4, 4], [26, 22, 5, 4], [104, 42, 6, 3.4], [28, 55, 4, 8]])
    oval(u, v, a, b, .55, 'rgba(201,174,135,.22)')
  const fade = ctx.createLinearGradient(0, 61, 0, 85)
  fade.addColorStop(0, 'rgba(103,126,78,0)')
  fade.addColorStop(.64, '#536f54')
  fade.addColorStop(1, '#395c55')
  ctx.fillStyle = fade
  ctx.fillRect(0, 61, 110, 25)
  for (const [u, v, r] of beds) oval(u, v, r * 1.24, r * 1.16, u, '#6e5139')
  for (const [u, v, h, w] of trees) {
    const [a, b] = at(u, v)
    if (a < x - 14 || a > x + size + 14 || b < z - 14 || b > z + size + 14) continue
    oval(u, v, .52 + .047 * w, .47 + .041 * w, v, '#79573b')
    oval(u, v, .48, .4, v, '#43352c')
    for (let i = 0; i < 13; i++) {
      const t = i * 2.4 + u, r = w * (.28 + .12 * Math.cos(i * 4))
      oval(u - h * .12 + r * Math.cos(t), v + r * Math.sin(t) * .72,
        w * .18, w * .129, t, 'rgba(24,22,38,.136)')
    }
  }
  ctx.restore()
}
