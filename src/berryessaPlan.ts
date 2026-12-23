// © OpenStreetMap contributors, ODbL 1.0. See data/berryessa.manifest.json.
// Way 1590809438, vertices 8–20, game metres. Flow runs toward decreasing z.
// The last segment is clipped well short of the Piedmont confluence.
export const course = [
  [-356.041, 1841.677], [-386.397, 1714.409], [-390.035, 1697.528],
  [-398.124, 1654.688], [-406.292, 1615.965], [-415.249, 1577.419],
  [-424.647, 1540.35], [-438.87, 1468.032], [-448.693, 1423.493],
  [-459.305, 1379.132], [-472.783, 1327.213], [-476.545, 1302.851],
  [-541.505, 1032.446],
]
// Road axes are eastbound. Span follows the NBI. Width is fitted to the
// existing game's carriageway + sidewalks, particularly on Yosemite.
export const bridges = [
  { way: 51383728, name: 'Ames Avenue', x: -388.05, z: 1706.74, yaw: 0.2474, span: 20.3, edge: 8.3 },
  { way: 711093908, name: 'Yosemite Drive', x: -474.60, z: 1315.41, yaw: 0.2456, span: 20.4, edge: 8.7 },
].map(b => ({ ...b, c: Math.cos(b.yaw), s: Math.sin(b.yaw) }))
export const north = 1190, south = 1790
export function intersectsCreek(x: number, z: number, size: number) {
  return x < -330 && x + size > -540 && z < south + 12 && z + size > north - 12
}
export function axis(z: number) {
  let i = 1
  while (i < course.length - 1 && course[i][1] > z) i++
  const [x0, z0] = course[i - 1], [x1, z1] = course[i]
  return x0 + (z - z0) * (x1 - x0) / (z1 - z0)
}
export function bridgeAt(z: number) {
  return bridges[z > 1510 ? 0 : 1]
}
export function clearance(x: number, z: number) {
  const b = bridgeAt(z)
  return Math.abs((x - b.x) * b.s + (z - b.z) * b.c) - b.edge
}
export function corridor(x: number, z: number) {
  return z >= north && z <= south && x > -530 && x < -333 && Math.abs(x - axis(z)) < 15.5
}

// Use the existing ground opening. Signed lateral/end distance in X, clip
// ceiling in Y. The latter interpolates relative to the terrain triangles,
// so the edge of the deck stays straight at both terrain resolutions.
// This short reach does not overlap any rail cuts. Never edit the height grid.
export function creekOpening(x: number, z: number, y: number, field: Float32Array, i: number) {
  if (x < -540 || x > -330 || z < north - 12 || z > south + 12) return
  const dx = Math.abs(x - axis(z))
  if (dx > 22) return
  const margin = Math.max(dx - section(z).lip - 4.5, north + 6 - z, z - south + 6)
  if (field[i] < 0) return
  field[i] = margin
  field[i + 1] = y + clearance(x, z) + 0.13
}

// Estimated invert fitted to game 3DEP grades and bridge clearances.
// Design sections converted from feet, with short graded transitions.
// The longitudinal bed falls continuously toward Lower Berryessa.
const grades = [[1190, 8.99], [1280, 9.38], [1315.41, 9.54], [1400, 10.43],
  [1540, 11.28], [1650, 11.96], [1706.74, 12.13], [1790, 13.09]]
export function section(z: number) {
  let i = 1
  while (i < grades.length - 1 && z > grades[i][0]) i++
  const [a, h] = grades[i - 1], [b, k] = grades[i]
  const bed = h + (k - h) * (z - a) / (b - a)
  const distance = Math.abs(bridgeAt(z).z - z)
  const depth = 2.896 + 0.762 * Math.min(1, Math.max(0, (36 - distance) / 24))
  const half = 1.829 + 1.219 * Math.min(1, Math.max(0, (1357 - z) / 30))
  return { bed, depth, half, lip: half + depth * 2 }
}
