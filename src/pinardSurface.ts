import {
  curbs,
  eastWalk,
  end,
  grove,
  lower,
  north,
  south,
  start,
  upper,
  westWalk,
  type Point,
} from './pinardPlan'

// Drape onto both existing road textures. The stock boulevard sidewalk
// crosses the island. Keep the two yellow edges and through paint clear.
export function paintPinard(g: CanvasRenderingContext2D, x: number, z: number, size: number) {
  if (x > 2010 || x + size < 1896 || z > 1284 || z + size < 1000) return
  g.save()
  g.lineCap = 'butt'
  g.lineJoin = 'round'
  const near = (a: number, b: number, r: number) =>
    a > x - r && a < x + size + r && b > z - r && b < z + size + r
  function stroke(w: number, c: string) {
    g.lineWidth = w
    g.strokeStyle = c
    g.stroke()
  }
  function line(a: number, b: number, u: number, v: number, w: number, c: string) {
    g.beginPath()
    g.moveTo(a, b)
    g.lineTo(u, v)
    stroke(w, c)
  }
  function spot(u: number, v: number, w: number, h: number, c: string) {
    g.beginPath()
    g.ellipse(u, v, w, h, 0.19, 0, 2 * Math.PI)
    g.fillStyle = c
    g.fill()
  }
  function path(p: Point[], dx = 0) {
    g.beginPath()
    for (const [a, b] of p) g.lineTo(a + dx, b)
  }

  // A sloping, unpaved median with leaf litter and thin concrete lips.
  // Fade out where the next block resumes the game's two stock walks.
  const bed = g.createLinearGradient(0, start, 0, end)
  for (const [t, c] of [
    [0, '#72634700'],
    [0.026, '#776844'],
    [0.24, '#776544'],
    [0.56, '#675c40'],
    [0.76, '#686345'],
    [0.98, '#7b6949'],
    [1, '#79674600'],
  ] as const)
    bed.addColorStop(t, c)
  path(lower)
  for (let i = upper.length - 1; i >= 0; i--) g.lineTo(...upper[i])
  g.fillStyle = bed
  g.fill()
  for (let b = start + 4; b < end - 3; b += 0.49) {
    if (b < z - 1 || b > z + size + 1) continue
    if (!near(north(b), b, 18)) continue
    const a = south(b) + 4.55,
      u = north(b) - 4.55
    const mid = (a + u) * 0.5 + 0.41 * (u - a) * Math.sin(b * 32.8)
    spot(mid, b, 0.24, 0.41, '#38273926')
    spot(mid + 0.19, b - 0.13, 0.11, 0.075, '#e9c58550')
  }

  // The eastern edge opens onto a short apron, with no new route.
  const lip = g.createLinearGradient(1972, 0, 1978, 0)
  lip.addColorStop(0, '#777176')
  lip.addColorStop(1, '#8f7d6700')
  path([
    [1971.53, 1246],
    [1973, 1250],
    [1977.4, 1253.4],
    [1977.6, 1271.3],
    [1973.5, 1274.5],
    [1971.9, 1278],
  ])
  g.fillStyle = lip
  g.fill()
  for (const group of [westWalk, eastWalk]) {
    const side = group === westWalk ? -1 : 1
    for (const p of group) {
      path(p, 2.32 * side)
      stroke(1.38, side > 0 ? '#8c7651' : '#6d6a4f')
      path(p, side * 0.98)
      stroke(1.71, '#a89e90')
      for (let i = 1; i < p.length; i++) {
        const [a, b] = p[i]
        line(a, b, a + 1.77 * side, b - 0.21 * side, 0.048, '#514447bd')
      }
    }
  }
  for (const p of curbs) {
    path(p)
    stroke(0.46, '#30273784')
    stroke(0.21, '#c6b8a3')
  }
  // Leaf clusters cast a broken shadow down the hill. Reuse the same
  // footprint in the driver's 40 m texture, including over tile seams.
  const day = location.search.includes('daylight')
  for (const { x: a, z: b, w, h } of grove) {
    if (!near(a, b, 12)) continue
    spot(a, b, w * 0.47, w * 0.42, '#271a303e')
    spot(a, b, w * 0.21, w * 0.19, '#1f142d56')
    if (!day) continue
    const u = a - 0.73 * h,
      v = b + 0.1 * h
    line(a, b, u, v, w * 0.045, '#22173247')
    spot(u, v, w * 0.36, w * 0.33, '#16122d37')
    for (let j = 0; j < 7; j++) {
      const t = j * 2.4 + b
      spot(
        u + 0.28 * w * Math.cos(t),
        v + 0.26 * w * Math.sin(t),
        w * (0.2 + 0.035 * Math.cos(t)),
        0.22 * w,
        '#15112731',
      )
    }
  }
  g.restore()
}
