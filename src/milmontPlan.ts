// Lower Penitencia Creek. Frame fitted to OSM ways 6403720 and 157811592
// in the v15 street grid. See public/data/milmont.manifest.json for sources.
// u runs NE along the deck. Positive v runs SE, upstream.
const angle = 0.497
export const milmont = {
  x: -2750.785,
  z: -1298.18,
  angle,
  c: Math.cos(angle),
  s: Math.sin(angle),
  span: 29.4,
  edge: 8.55,
  downstream: -144,
  upstream: 142,
}
export function point(u: number, v: number): [number, number] {
  const { x, z, c, s } = milmont
  return [x + c * u + s * v, z - s * u + c * v]
}
export function frame(x: number, z: number) {
  const { c, s } = milmont,
    dx = x - milmont.x,
    dz = z - milmont.z
  return { u: dx * c - dz * s, v: dx * s + dz * c }
}
export function ramp(x: number, start: number, end: number) {
  const t = Math.max(0, Math.min(1, (x - start) / (end - start)))
  return t * t * (3 - 2 * t)
}
// Approximate path and bank stations, relative to the game lanes. The west
// bank spreads out to accommodate a second channel in Reach 3.
export function rim(side: number, v: number) {
  return side < 0 ? -21.8 - 16.8 * ramp(-v, 24, 85) : 22 - 2 * ramp(v, 98, 138)
}
export function pathLevel(v: number) {
  return 5.87 + 1.55 * (1 - ramp(Math.abs(v), 11, 40))
}
export function level(v: number) {
  return 1.29 + v * 0.0007
}

export function milmontTile(x: number, z: number, size: number) {
  return x < -2640 && x + size > -2868 && z < -1144 && z + size > -1448
}
// Reuse the ground shader's interpolated opening. The second field keeps
// the entire existing deck, even on the coarse mobile grid. No grid edits.
export function milmontCut(x: number, z: number, y: number, field: Float32Array, i: number) {
  const { u, v } = frame(x, z)
  const margin = Math.max(rim(-1, v) - u, u - rim(1, v), milmont.downstream + 7 - v, v - milmont.upstream + 7)
  if (margin > 7 || field[i] < 0) return
  field[i] = margin
  field[i + 1] = y + Math.abs(v) - (milmont.edge - 0.24)
}
