// Smooth short DEM ripples beneath parking rows and their approaches.
// Fade the filter out before it reaches the existing street profiles.
export function gradeParking(plan, grid, blend, bounds, width) {
  const { x, z, step } = bounds
  const mask = new Uint8Array(grid.length),
    pixels = []
  for (const [a, b, , flags] of plan.edges) {
    const [u, v] = plan.nodes[a],
      [p, q] = plan.nodes[b]
    const dx = p - u,
      dz = q - v,
      length2 = dx * dx + dz * dz
    const radius = flags & 1 ? 14 : 10
    const left = Math.ceil((Math.min(u, p) - radius - x) / step)
    const top = Math.ceil((Math.min(v, q) - radius - z) / step)
    const right = Math.floor((Math.max(u, p) + radius - x) / step)
    const bottom = Math.floor((Math.max(v, q) + radius - z) / step)
    for (let j = top; j <= bottom; j++)
      for (let i = left; i <= right; i++) {
        const k = j * width + i
        if (mask[k] === 255 || blend[k] >= 0.999) continue
        const rx = x + i * step - u,
          rz = z + j * step - v
        const t = Math.max(0, Math.min(1, (rx * dx + rz * dz) / length2))
        const d = Math.sqrt((rx - dx * t) ** 2 + (rz - dz * t) ** 2)
        const amount = Math.round(Math.min(1, (radius - d) / 6) * 255)
        if (amount <= mask[k]) continue
        if (!mask[k]) pixels.push(k)
        mask[k] = amount
      }
  }
  // The 2 m grid stores 2 cm increments. Read all taps before rounding
  // so that low gradients remain continuous across tile boundaries.
  const taps = [],
    weights = []
  let sum = 0
  for (let j = -5; j <= 5; j++)
    for (let i = -5; i <= 5; i++) {
      const w = Math.exp(-((i * i + j * j) * step * step) / (2 * 3.7 ** 2))
      taps.push(j * width + i)
      weights.push(w)
      sum += w
    }
  const heights = new Uint16Array(pixels.length)
  for (let i = 0; i < pixels.length; i++) {
    const k = pixels[i]
    let total = 0
    for (let j = 0; j < taps.length; j++) total += grid[k + taps[j]] * weights[j]
    const f = (mask[k] / 255) * (1 - blend[k])
    heights[i] = Math.round(grid[k] + (total / sum - grid[k]) * f)
  }
  for (let i = 0; i < pixels.length; i++) grid[pixels[i]] = heights[i]
}
