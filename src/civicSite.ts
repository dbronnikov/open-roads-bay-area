// Local metres along the main office wing. Positive v faces the intersection
// of Calaveras and Milpitas. The origin is inside OSM way 157811593.
export const cityHallId = 157811593
export const civicYaw = -0.515
const c = Math.cos(civicYaw),
  s = Math.sin(civicYaw)
export function civicXZ(u: number, v: number): [number, number] {
  return [-1302 + c * u + s * v, 291 - s * u + c * v]
}

// Leave the forecourt, water garden and the trees beside the sign to the
// landmark model. Procedural street planting streams independently of it.
export function civicGround(x: number, z: number) {
  if (Math.abs(x + 1302) > 70 || Math.abs(z - 291) > 70) return false
  const u = (x + 1302) * c - (z - 291) * s
  const v = (x + 1302) * s + (z - 291) * c
  return u > -39 && u < 40 && v > -27 && v < Math.min(52, 69 - Math.abs(u) * 0.92)
}
