// Origin below the tip of the front pediment. Local +x runs south along
// North Main, +z looks out to the street. All elevations in game metres.
export const libraryId = 881468581
export const libraryYaw = -1.373
export const libraryBase = 5.13
const cos = Math.cos(libraryYaw),
  sin = Math.sin(libraryYaw)
export function libraryXZ(x: number, z: number): [number, number] {
  return [-2032.44 + cos * x + sin * z, 304.57 - sin * x + cos * z]
}

// The landmark places its own frontage trees and pedestrian lamps. Do
// not change the opposite sidewalk, median or planting on adjacent lots.
export function libraryFront(x: number, z: number) {
  if (Math.abs(x + 2032.44) > 36 || Math.abs(z - 304.57) > 85) return false
  const u = (x + 2032.44) * cos - (z - 304.57) * sin
  const v = (x + 2032.44) * sin + (z - 304.57) * cos
  return u > -53.5 && u < 71 && v > -10 && v < 11.9
}

// Ease the wide portrait camera under the two covered passages. A tall
// pickup's camera can otherwise rise above the first deck. The cutoff
// stays within the garage approaches and never reaches North Main.
export function libraryCeiling(x: number, z: number) {
  if (Math.abs(x + 1978) > 55 || Math.abs(z - 340) > 75) return Infinity
  const u = (x + 2032.44) * cos - (z - 304.57) * sin
  const v = (x + 2032.44) * sin + (z - 304.57) * cos
  const winsor = Math.max(20 - u, u - 87, Math.abs(v + 63.2) - 7)
  const drive = Math.max(Math.abs(u - 76.5) - 8, -64 - v, v + 18)
  const outside = Math.min(winsor, drive)
  return outside > 12 ? Infinity : libraryBase + 4.39 + 0.18 * Math.max(0, outside - 1)
}

// Wide chase can swing through the concrete wall opposite a turn at the
// covered T. Shorten the boom gradually over the last 12 m of each arm.
export function libraryChase(x: number, z: number, back: number) {
  const limit = 8.25
  if (back <= limit || Math.abs(x + 1955) > 21 || Math.abs(z - 367) > 21) return back
  const u = (x + 2032.44) * cos - (z - 304.57) * sin
  const v = (x + 2032.44) * sin + (z - 304.57) * cos
  // Fade out at the far wall so traffic beyond the garage is unaffected.
  const t = Math.max(0, (Math.hypot(u - 76.5, v + 63.2) - 7) / 12, (-66.65 - v) / 3)
  return t >= 1 ? back : limit + (back - limit) * t * t * (3 - 2 * t)
}
