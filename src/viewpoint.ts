import type { Lot, Terrain } from './map.ts'

// Orient the preview by the sight line to the building. At a cul-de-sac
// this can be very different from the direction of the last road segment.
export function viewpoint(map: Terrain, site: Lot) {
  if (site.omitted) return
  const count = site.ring.length
  const gx = site.ring.reduce((n, [x]) => n + x, 0) / count,
    gz = site.ring.reduce((n, [, z]) => n + z, 0) / count
  const hit = map.closest(gx, gz, 0)
  if (hit.d >= 45 || hit.d < 0.01) return
  const { seg } = hit
  const dx = (gz - hit.z) / hit.d,
    dz = (hit.x - gx) / hit.d
  const point = (a: number, b: number) => [hit.x + a * dx - b * dz, hit.z + a * dz + b * dx]
  const side = seg.road.width * 0.5
  let yaw = seg.heading
  if (!seg.road.dir) {
    if ((gx - hit.x) * Math.cos(yaw) + (gz - hit.z) * Math.sin(yaw) < 0) yaw += Math.PI
    const ahead = (angle: number) =>
      map.closest(hit.x + 7 * Math.sin(angle), hit.z - 7 * Math.cos(angle), 0).margin
    if (ahead(yaw) > -0.8 && ahead(yaw + Math.PI) < -0.8) yaw += Math.PI
  }
  const centered = seg.road.dir || seg.road.parking
  const offset = centered ? 0 : Math.min(2.75, side * 0.62)
  const u = centered ? 0 : 1.95
  let x = hit.x + u * Math.sin(yaw) + offset * Math.cos(yaw),
    z = hit.z - u * Math.cos(yaw) + offset * Math.sin(yaw)
  if (map.closest(x, z, 0).margin > -0.98) {
    x = hit.x
    z = hit.z
  }
  // Prefer the three-quarter view. On short or sharply curving streets
  // move the camera back to a guaranteed clear location on the road.
  const along = Math.min(8, hit.d * 0.5)
  let cx = hit.x,
    cz = hit.z
  for (const factor of [1, -1, 0.5, -0.5, 0]) {
    const [a, b] = point(along * factor, -Math.min(6, side * 0.9))
    if (map.closest(a, b, 0).margin < -0.22) {
      cx = a
      cz = b
      break
    }
  }
  return { gx, gz, hit, dx, dz, point, cx, cz, pose: { x, z, yaw } }
}
