import { stations } from './stations.ts'

// Camera-only easing at the real low gables. Heights are relative to the
// existing terrain. No effect on vehicle physics, the ramps or other stops.
export function shellCeiling(x: number, z: number, ground: number) {
  if (x < -635 || x > -533 || z < 169 || z > 242) return Infinity
  const u = x + 609.75,
    v = z - 212.1
  const roof = Math.max(Math.abs(0.975 * u - 0.223 * v) - 4.8, Math.abs(0.223 * u + 0.975 * v) - 13.2, 0)
  const lane = Math.max(Math.abs(z - 187.04 + 0.0361 * (x + 576)) - 3.4, Math.abs(x + 572.2) - 14.5, 0)
  const tent = Math.max(Math.abs(x + 563.8) - 4, Math.abs(z - 209.65) - 4.1, 0)
  return ground + Math.min(3.48 + roof * 0.27, 2.42 + lane * 0.23, 2.64 + tent * 0.23)
}

const site = stations.find((s) => s.canopies[0].id === 681659792)!
export const pumps = [
  [-2.55, -8.17],
  [-2.55, 0.26],
  [-2.55, 8.87],
  [4.92, -8.17],
  [4.92, 8.87],
] as const
export const bank = [
  [-640, 186],
  [-636, 191],
  [-630, 195.4],
  [-623, 197],
  [-617.6, 195.6],
  [-613.5, 192.1],
  [-612.6, 188.7],
  [-613.4, 181.5],
] as const
export const garden = [
  [-584, 195],
  [-573, 195],
  [-572.2, 201.3],
  [-575.6, 205.7],
  [-580.7, 204.4],
  [-583.5, 201.2],
] as const
export const loop = [
  [-561.6, 197.2],
  [-556.5, 194.6],
  [-552.8, 194.6],
  [-550.1, 197.5],
  [-550.4, 200.3],
  [-553, 203.1],
  [-557, 204.7],
  [-561, 204.3],
] as const

// Keep this in the game's ground texture pass. Sloped driveways, street
// paint, existing headlights and tyre tracks all use the same terrain.
export function paintShell(g: CanvasRenderingContext2D, x: number, z: number, size: number) {
  if (x > -534 || x + size < -677 || z > 240 || z + size < 172) return
  const path = (pts: readonly (readonly [number, number])[], color: string) => {
    g.beginPath()
    pts.forEach(([a, b], i) => (i ? g.lineTo(a, b) : g.moveTo(a, b)))
    g.closePath()
    g.fillStyle = color
    g.fill()
  }
  const slab = (u: number, v: number, w: number, d: number, paint: string) => {
    g.fillStyle = paint
    g.fillRect(u - w / 2, v - d / 2, w, d)
  }
  const frame = (a: number, b: number, r: number, fn: () => void) => {
    g.save()
    g.translate(a, b)
    g.rotate(-r)
    fn()
    g.restore()
  }
  // The stall ends west of the common driveway sit on the adjoining parcel.
  frame(-662.5, 212.7, 0.24, () => {
    slab(0, 0, 23, 18, '#545562')
    for (let i = -4; i <= 4; i++) slab(i * 2.68, 0, 0.085, 5.18, '#b8ad9e')
    slab(0, -2.56, 21.45, 0.12, '#b8ad9e')
  })
  g.save()
  path(site.forecourt, '#676671')
  g.clip()
  // Repaired pavement bands, subtle wheel wear, utility covers, and stall
  // outlines. No fabricated route arrows or roadway legends.
  g.lineWidth = 0.6
  g.strokeStyle = '#49475350'
  for (const sign of [-1, 1]) {
    g.beginPath()
    g.moveTo(-599, 210 + sign)
    g.lineTo(-565, 210 + sign)
    g.bezierCurveTo(-541, 210 + sign, -536, 186 - sign, -563, 186 - sign)
    g.lineTo(-602, 188 - sign)
    g.stroke()
  }
  frame(-620.3, 219.1, -0.6, () => {
    slab(0, 0, 8.6, 7.72, '#b3aba1')
    for (const x of [-2.72, 0, 2.72]) {
      for (const [r, color] of [
        [0.5, '#635d61'],
        [0.4, '#938981'],
        [0.22, '#595760'],
      ] as const) {
        g.beginPath()
        g.arc(x, -0.12, r, 0, Math.PI * 2)
        g.fillStyle = color
        g.fill()
      }
    }
    slab(0, 1.61, 8.6, 0.064, '#806e74')
  })
  frame(-610.95, 212.38, 0.229, () => {
    slab(1.2, 0, 10.8, 24.7, '#aba49c')
    for (let j = -3; j <= 3; j++) slab(1.2, j * 4.1, 10.8, 0.063, '#68626b')
    for (const x of [-2.55, 1.15, 4.92]) slab(x, 0, 0.055, 24.7, '#827777')
    slab(1.2, 0, 8.3, 24.6, '#3329393d')
    for (const [u, v] of pumps) {
      const stain = g.createRadialGradient(u, v, 0.1, u, v, 3.3)
      stain.addColorStop(0, '#2d213aca')
      stain.addColorStop(1, '#29244100')
      g.fillStyle = stain
      g.fillRect(u - 3.3, v - 3.3, 6.6, 6.6)
      for (const s of [-1, 1]) slab(u + s * 0.83, v, 0.1, 4.7, '#e4b752')
    }
  })
  frame(-576, 187.04, 0.0361, () => {
    slab(0, 0, 25, 5.55, '#969399')
    slab(0, 0, 16.3, 5.34, '#404358')
    for (const u of [-6, 0, 6]) slab(u, 0, 0.27, 4.92, '#252735')
    for (const s of [-1, 1]) {
      slab(-0.4, s * 1.06, 21, 0.46, '#27253c63')
      slab(0.3, s * 1.92, 22, 0.11, '#ebc567')
    }
  })
  g.strokeStyle = '#ead393'
  g.lineWidth = 0.12
  for (let j = 0; j < 2; j++) {
    // Keep both outlines alongside the mapped runout.
    g.strokeRect(-600.8, 182.95 + j * 6.94, 7.8, 2.42)
    g.strokeRect(-597.7 + j * 2.8, 194.4, 2.7, 8.3)
  }
  g.restore()
  g.save()
  path(bank, '#787d52')
  path(garden, '#536042')
  path(loop, '#55613c')
  g.restore()
}
