import {
  backdrop,
  beds,
  cos,
  island,
  lights,
  oaks,
  origin,
  paperbarks,
  shrubs,
  sin,
  walls,
} from './piedmontPlan'

// Draw into both existing levels of the draped road texture. Keep the
// original through route, garage aprons and the unconnected side street
// gap intact. No new junctions, stop lines, signs or navigation geometry.
export function paintPiedmont(g: CanvasRenderingContext2D, x: number, z: number, size: number) {
  if (x > 2588 || x + size < 2460 || z > 2352 || z + size < 2180) return
  g.save()
  g.transform(cos, -sin, -sin, -cos, ...origin)
  g.lineCap = 'butt'
  g.lineJoin = 'round'
  const fill = (color: string) => {
    g.fillStyle = color
    g.fill()
  }
  const line = (a: number, b: number, c: number, d: number, width: number, color: string) => {
    g.beginPath()
    g.moveTo(a, b)
    g.lineTo(c, d)
    g.strokeStyle = color
    g.lineWidth = width
    g.stroke()
  }
  function band(a: number, b: number, c: number, d: number, e: number, f: number, color: string) {
    g.beginPath()
    g.moveTo(b, a)
    g.lineTo(c, a)
    g.lineTo(f, d)
    g.lineTo(e, d)
    g.closePath()
    fill(color)
  }
  function spot(u: number, s: number, w: number, h: number, color: string) {
    g.beginPath()
    g.ellipse(u, s, w, h, 0, 0, 2 * Math.PI)
    fill(color)
  }

  for (const [s, u, t, v] of walls) {
    const side = Math.sign(u)
    const width = side < 0 ? 3.34 : 1.31
    const strip = side < 0 ? '#756348' : '#69684e'
    band(s, u + side * 0.43, u - side * width, t, v + side * 0.43, v - side * width, strip)
    line(u, s, v, t, 0.97, '#291f304c')
    line(u, s, v, t, 0.48, '#2118316a')
    line(u - side * width, s, v - side * width, t, 0.15, '#b4a699')
  }

  // The stock two yellow strokes cross each other where two distinct
  // one-way road chains meet the single road. Replace just that overlap
  // with a taper. Blend into the stock edge lines at either end.
  for (const side of [-1, 1]) {
    const edge = (side < 0 ? 8.09 : 8.22) * side
    const inner = (side < 0 ? 3.09 : 3.22) * side
    band(-8, -0.1 * side, 6.73 * side, 12.1, -0.1 * side, edge, '#474961')
    band(2, 0, 0.35 * side, 12.1, 0, 2.93 * side, '#373744')
    line(0.15 * side, -8.1, 0.15 * side, 2, 0.115, '#edb15f')
    line(0.15 * side, 1.9, inner, 12.1, 0.16, '#edb15f')
    line(6.46 * side, -8, edge - 0.24 * side, 12.1, 0.18, '#808091')
    // Buffered Class II stripes on the through road. End before the
    // northbound widening into the turn lanes. Paint follows each bend.
    const stop = side < 0 ? -9.47 : 8.22
    for (const [offset, width] of [
      [1.39, 0.15],
      [1.84, 0.115],
    ]) {
      const k = side * offset
      if (side < 0) line(-5.15, -8, edge - k, 12, 0.13, '#d0cfce')
      else line(5.15, -8, 5.46, -3, 0.14, '#d0cfce')
      line(edge - k, 12, stop - k, 86.5, width, '#d2d1cc')
    }
    for (let i = 16; i < 85; i += 5.4) {
      const u = edge + ((stop - edge) * (i - 12)) / 74.5
      line(u - side * 1.43, i, u - side * 1.78, i + 0.7, 0.095, '#c4c6c4')
    }
  }
  // A few joints and the darker gutter at the heel of each sidewalk.
  // End the joints short of the garage entries.
  for (const side of [-1, 1]) {
    const edge = (s: number) => (side < 0 ? -8.04 - (s - 12) * 0.022 : 8.24)
    line(edge(13), 13, edge(84), 84, 0.1, '#393648')
    for (let s = 15; s < 85; s += 2.12) {
      if (side > 0 && [33.8, 57.8, 75.7].some((d) => Math.abs(d - s) < 3.14)) continue
      line(edge(s) + 0.41 * side, s, edge(s) + side * 1.99, s, 0.047, '#34344185')
    }
    // Worn tracks follow the grade through the middle of the split.
    for (const r of [0, 1]) {
      const u = edge(15) - side * (1.9 + 1.55 * r)
      line(u, 15, u + edge(84) - edge(15), 84, 0.39, '#26202d14')
    }
  }
  for (let i = 1; i < island.length; i++) {
    const [a, b, w] = island[i - 1],
      [d, e, v] = island[i]
    const bed = beds.some(([s, t]) => a >= s && d <= t)
    band(a, b - w - 0.2, b + w + 0.2, d, e - v - 0.2, e + v + 0.2, '#433a3e')
    band(a, b - w, b + w, d, e - v, e + v, bed ? '#765e41' : '#ad9781')
    const length = d - a
    for (let j = 0; j < length; j += bed ? 0.32 : 1.24) {
      const u = b + ((e - b) * j) / length,
        r = w + ((v - w) * j) / length
      if (bed) {
        spot(u + Math.sin(47 * j) * r * 0.61, a + j, 0.11, 0.15, '#392e353b')
        spot(u + Math.sin(74 * j) * r * 0.7, a + j, 0.064, 0.086, '#e2bd8848')
      } else line(u - r, a + j, u + r, a + j, 0.035, '#624f49')
    }
  }

  // Contact under each fork and a dappled silhouette across the road.
  // No additional render targets. Project toward the west in daylight.
  for (const [s, u, r] of shrubs) spot(u, s, r * 1.23, r, '#1a132b61')
  const day = location.search.includes('daylight')
  for (const group of [oaks, paperbarks, backdrop]) {
    for (const [s, u, h, w] of group) {
      const r = Math.min(w * 0.44, 5.6)
      spot(u, s, r * 0.8, r * 0.74, '#17112738')
      spot(u, s, r * 0.36, r * 0.3, '#100f224d')
      if (!day) continue
      const tx = u - h * 0.57,
        tz = s + h * 0.1
      line(u, s, tx, tz, 0.075 * w, '#130e242b')
      for (let j = 0; j < 9; j++) {
        const a = j * 2.4 + s
        spot(
          tx + r * 0.6 * Math.cos(a),
          tz + r * 0.65 * Math.sin(a),
          r * (0.38 + 0.14 * Math.sin(a)),
          r * 0.46,
          '#0d122233',
        )
      }
      spot(tx, tz, r * 0.8, r * 0.77, '#10122a38')
    }
  }
  if (day)
    for (const [s, u] of lights) {
      line(u, s, u - 6.2, s + 1.1, 0.14, '#221d303d')
      line(u - 6.2, s + 1.1, u - 6.2 - Math.sign(u) * 2.44, s + 1.1, 0.11, '#211c3140')
    }
  g.restore()
}
