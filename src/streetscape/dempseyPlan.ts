// Dempsey Road, OSM 552542019. Local metres south along the v18 chord
// from Richter Court and east across it. © OpenStreetMap contributors, ODbL.
export const east = 45.53 / Math.hypot(45.53, 204.84)
export const south = 204.84 / Math.hypot(45.53, 204.84)
export const at = (u: number, v: number) =>
  [193.47 + east * u + south * v, 1444.08 + south * u - east * v] as const

// Envelope of each v18 garage pad across the entire east walk. Include
// the short diagonal approaches, with the ramp wholly outside the pad.
export const cuts = [
  [23.04, 27.7], [45.1, 51.3], [83.74, 89.9],
  [120.27, 126.4], [131.64, 137.78], [155.48, 161.61],
]

// Air-photo masses, not an inventory of stems. Loose northern edge, a
// deeper belt in the middle and a dry break approaching Mount Shasta.
// The old 3DEP peaks near 141 and 198 m stay in their original positions.
export const belt = [
  // station, lateral, height, spread
  [17, -17, 6.6, 6.7], [34, -19, 7.3, 7.5], [49.5, -11.4, 7.1, 6.3],
  [75, -17, 8.6, 9], [84.5, -15.6, 9.5, 10.3], [92, -18, 8, 8.4],
  [100, -16.3, 10, 9.9], [108.6, -11.9, 9.8, 9.1], [113, -18, 10.2, 9],
  [121, -17.6, 9.4, 10.2], [129.5, -11.4, 9.2, 9.8], [133, -18, 12.3, 10.4],
  [150, -14.4, 10.7, 10.8], [157.5, -16.5, 9.4, 9.7], [164, -13, 7.1, 7.3],
  [185.5, -14, 6.8, 6.9],
]

export const beds = [
  // West side, low cover. Deliberately leave open straw between groups.
  [16, 26, -10.5], [32, 37, -12], [45, 53, -9.3], [74, 91, -11],
  [101, 116, -9.2], [122, 136, -10.4], [145, 166, -10], [183, 191, -11.1],
  // Short east returns, clear of the original driveway and path rectangles.
  [31, 36, 10.1], [39.7, 43, 10.6], [63, 68.7, 10], [91.9, 96, 10.7],
  [114.2, 116.6, 10.8], [140.2, 144, 11.3], [164, 168, 11.6], [184, 189, 11.2],
]

export function paintDempsey(ctx: CanvasRenderingContext2D, x: number, z: number, size: number) {
  if (x > 261 || x + size < 171 || z > 1649 || z + size < 1443) return
  ctx.save()
  ctx.transform(east, south, south, -east, 193.47, 1444.08)
  const rect = (u: number, v: number, w: number, d: number, color: string) => {
    ctx.fillStyle = color
    ctx.fillRect(u, v, w, d)
  }
  // City roadway landscape polygon 15956 sits against the west curb.
  // Fit its 1.7–1.8 m strip to the wider baked road. Blend out at both ends.
  const earth = ctx.createLinearGradient(0, -17, 0, -6.8)
  earth.addColorStop(0, 'rgba(106,88,61,0)')
  earth.addColorStop(.63, '#786744')
  earth.addColorStop(.82, '#9b8257')
  earth.addColorStop(.97, '#8e764f')
  earth.addColorStop(1, '#594d43')
  for (let i = 0; i < 196; i++) {
    ctx.globalAlpha = Math.min(1, i / 6, (195 - i) / 6)
    ctx.fillStyle = earth
    ctx.fillRect(7 + i, -17, 1.06, 10.18)
  }
  ctx.globalAlpha = 1
  for (const [u, v, h, w] of belt) {
    ctx.fillStyle = 'rgba(27,27,36,.33)'
    ctx.beginPath()
    ctx.ellipse(u + .1, v - h * .08, .49 * w, .33 * w, .08, 0, 2 * Math.PI)
    ctx.fill()
  }
  for (const [a, b, v] of beds) {
    ctx.fillStyle = v < 0 ? '#514438' : '#5c4134'
    ctx.beginPath()
    ctx.ellipse((a + b) / 2, v, (b - a) / 2 + .53, v < 0 ? 1.21 : .7, 0, 0, 2 * Math.PI)
    ctx.fill()
  }
  // Stamp the continuous walking surface and gutter THROUGH the six
  // openings on the original terrain. They receive headlights and tire shadows.
  for (const [a, b] of cuts) {
    const span = b - a
    rect(a - 1.5, 6.33, span + 3, 1.84, '#aaa096')
    rect(a - 1.5, 6.35, span + 3, .39, '#807973')
    rect(a - 1.5, 6.74, span + 3, .16, '#beb1a4')
    for (const y of [6.71, 6.91, 8.13]) rect(a - 1.5, y, span + 3, .044, '#635a57')
    for (let i = 0; i <= 4; i++) rect(a + span * i / 4, 6.94, .04, 1.2, '#7a6f6a')
    for (const side of [-1, 1]) {
      const mid = (a + b) / 2 + side * .86
      rect(mid - .23, 7, .46, 1.16, 'rgba(48,38,38,.13)')
      ctx.beginPath()
      ctx.moveTo(side < 0 ? a : b, 8.08)
      ctx.lineTo(side < 0 ? a - 1.44 : b + 1.44, 6.75)
      ctx.lineWidth = .046
      ctx.strokeStyle = '#746765'
      ctx.stroke()
    }
  }
  ctx.restore()
}
