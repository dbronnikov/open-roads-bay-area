// Metres downhill (s) and to the right (u) at Sierra Road node 7241413496.
// Keep the frame fixed across the transition from 416196328 to 776123737.
const c = Math.sqrt(0.75)
export const point = (s: number, u: number): [number, number] => [
  3522.05 - c * s - 0.5 * u,
  3846.03 + 0.5 * s - c * u,
]

// Irregular crown groups from April 2020 public lidar. Inferred stems.
// [s, u, total height, spread]. Leave the farmhouse, field and sidewalk open.
export const grove = [
  [-176, 6.7, 5.4, 5],
  [-170.8, 8.6, 6.2, 6.2],
  [-151.1, 6.63, 8.9, 5.8],
  [-148, -15.6, 5, 6.1],
  [-116, -14.9, 12.8, 10.4],
  [-111.6, -9.3, 13.7, 10.8],
  [-106, -9.4, 10.8, 10.2],
  [-99.3, -13.6, 7.3, 8.5],
  [-94, -9.05, 8.6, 9.2],
  [-89, -12.9, 8.8, 11],
  [-82.3, -9.4, 10.1, 11.4],
  [-76, -9.5, 9.4, 9.4],
  [-69.6, -9.6, 10.5, 11.4],
  [-65, -14.9, 7.1, 7.4],
  [-60.9, -11, 8.9, 8],
  [-55.5, -8, 9.7, 6.7],
  [-34.6, 13.8, 6.1, 7.4],
  [-28.8, 18.5, 10.3, 10.2],
  [1.9, -16, 13.9, 10.5],
  [6.4, -11.9, 7.1, 6.6],
  [11.6, 11.8, 18.9, 13.7],
  [32.8, 15, 10.7, 7],
  [53.3, 14.9, 8.1, 9.6],
]

// San José street trees 352814/352871/352860 (young elms), 285130/131
// (bottlebrush, crape myrtle) and 284372/371 (red box). The survey stems
// are set back where they would occupy the wider in-game paved shoulders.
export const streetTrees = [
  [-38.3, -6.5, 2.74, 0.64],
  [-27, -6.2, 2.74, 0.76],
  [-14.9, -6.95, 2.74, 0.64],
  [17, 10.72, 6.1, 6.8],
  [31, 10.41, 7.62, 6.4],
  [105.1, -8.98, 16.76, 12.8],
  [122.9, -9.12, 23.9, 12.1],
]
export const lamps = [
  [-35.8, 6.12],
  [39.3, -7.48],
  [97.3, -8.92],
]
// Linear features from the lidar. Shorten at every simulated access.
export const walls = [
  [0.8, 19.8, -9.74, 1.92],
  [66.2, 88.9, 10.47, 1.39],
  [98.2, 109, -10.32, 1.88],
]
// Independent walk starts and gaps. Right walk follows the slope up
// past the width change. Leave breaks for all four working aprons.
export const walks = [
  [-46.7, 59.6, 7.13, 8.77],
  [65.6, 130, 7.14, 8.82],
  [1.9, 22.1, -7.01, -8.79],
  [28.8, 41.6, -7.0, -8.8],
  [65.7, 79.3, -6.98, -8.78],
  [87, 109.7, -6.96, -8.69],
  [117.6, 128.3, -6.96, -8.7],
]

// Only retire secondary grass, scrub and random oaks on the fitted banks
// and paved shoulders. Apply after all random choices for the original item.
export function lowerClearing(x: number, z: number) {
  if (x < 3510 || x > 3715 || z < 3720 || z > 3870) return false
  const s = -c * (x - 3522.05) + 0.5 * (z - 3846.03)
  const u = -0.5 * (x - 3522.05) - c * (z - 3846.03)
  if (s < -212 || s > 1) return false
  return (
    (u > 0 && s < -168 && u < 9) ||
    (s >= -168 && s < -48 && u > -15 && u < (s < -100 ? 9 : 4.8)) ||
    (s >= -48 && Math.abs(u) < 9.3)
  )
}

// The dark shoulder fans out in advance of the wider road. Keep both
// white edge lines and the yellow strokes from the underlying road bake.
export function lowerSurface(g: CanvasRenderingContext2D, x: number, z: number, size: number) {
  if (x > 3720 || x + size < 3370 || z > 3950 || z + size < 3710) return
  g.save()
  g.transform(-c, 0.5, -0.5, -c, 3522.05, 3846.03)
  g.lineCap = 'butt'
  const rect = (s: number, u: number, a: number, b: number, color: string) => {
    g.fillStyle = color
    g.fillRect(s, u, a, b)
  }
  const line = (s: number, u: number, t: number, v: number, width: number, color: string) => {
    g.strokeStyle = color
    g.lineWidth = width
    g.beginPath()
    g.moveTo(s, u)
    g.lineTo(t, v)
    g.stroke()
  }
  for (const d of [1, -1]) {
    const start = d === 1 ? -53 : -21
    // Blend mineral soil into a compacted margin. Cover the round sidewalk
    // end cap but leave the original asphalt and striping inside it.
    const grade = g.createLinearGradient(start, 0, 0, 0)
    grade.addColorStop(0, '#86705a')
    grade.addColorStop(0.34, '#726361')
    grade.addColorStop(0.68, '#5d5967')
    grade.addColorStop(1, '#474961')
    g.fillStyle = grade
    g.beginPath()
    g.moveTo(start, 3.37 * d - start * 0.005)
    g.lineTo(start + 8, (d === 1 ? 5.63 : 4.1) * d)
    g.lineTo(-6, d * 6.8)
    g.lineTo(0, d * 6.8)
    g.lineTo(0, d * 3.37)
    g.closePath()
    g.fill()
    if (d < 0) rect(-9, -8.8, 9, 2.05, '#8b7355')
    else {
      // A shallow gutter and a gravel seam down to the first curb.
      rect(-46.7, 5.57, 46.7, 1.63, '#655d5d')
      line(-46.7, 6.88, 0, 6.88, 0.25, '#524b50')
    }
    for (let j = 0; j < 115; j++) {
      const s = start * (j / 115),
        u = d * (3.54 + 0.62 * Math.abs(Math.sin(j * 3.37))) - s * 0.005
      rect(s, u, 0.03 + 0.16 * Math.abs(Math.sin(2.2 * j)), 0.092, j % 2 ? '#94847152' : '#4039374c')
    }
  }
  for (const [s, t, u, v] of walks) {
    const k = Math.sign(u)
    rect(s, u, t - s, v - u, '#a8a09a')
    line(s, u, t, u, 0.38, '#56505a')
    line(s, v, t, v, 0.094, '#4e474b')
    for (let a = s + 1.64; a < t; a += 1.64) line(a, u, a, v, 0.046, '#5044529c')
    if (k < 0) rect(s, u - 0.45, t - s, 0.4, '#78704f')
  }
  for (const [s, t, u] of walls) {
    line(s, u, t, u, 1.17, '#22172954')
    line(s, u, t, u, 0.56, '#180e255c')
  }
  const shadow = (s: number, u: number, w: number, color: string) => {
    g.fillStyle = color
    g.beginPath()
    g.ellipse(s, u, w, w * 0.81, 0, 0, Math.PI * 2)
    g.fill()
  }
  const day = location.search.includes('daylight')
  for (const group of [grove, streetTrees])
    for (const [s, u, h, w] of group) {
      if (
        Math.abs(x + size / 2 - point(s, u)[0]) > size / 2 + 26 ||
        Math.abs(z + size / 2 - point(s, u)[1]) > size / 2 + 26
      )
        continue
      shadow(s, u, w * 0.36, '#24172949')
      shadow(s, u, w * 0.18, '#130c2159')
      if (!day) continue
      const a = s + h * 0.44,
        b = u + h * 0.29
      line(s, u, a, b, 0.038 * w, '#17132945')
      shadow(a, b, w * 0.33, '#100d2344')
      for (let j = 0; j < 15; j++) {
        const r = w * (0.27 + 0.093 * Math.sin(3.27 * j)),
          angle = 2.4 * j + s
        shadow(
          a + r * Math.cos(angle),
          b + r * Math.sin(angle),
          w * (0.148 + 0.048 * Math.sin(j + u)),
          '#170c2733',
        )
      }
    }
  if (day) for (const [s, u] of lamps) line(s, u, s + 4.1, u + 3, 0.13, '#221e325c')
  g.restore()
}
