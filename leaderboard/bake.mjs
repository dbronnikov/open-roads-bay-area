// Build-time only. The worker needs neither the full city nor its surface grid.
import { writeFileSync } from 'node:fs'
import { loadRaceMap } from '../scripts/race-map.mjs'
import { segDist } from '../src/map.ts'
import { makeCourse } from '../src/race/course.ts'
import { RULES_VERSION } from '../src/race/ghost.ts'

const gate = ({ x, z, y, yaw, s, halfWidth }) => ({ x, z, y, yaw, s, halfWidth })

export function bake(map, course) {
  const { id, version, start, gates, points, length, halfWidth, roads } = course
  const pavement = start.road.width / 2
  if ([...roads].some(r => r.width !== pavement * 2 || r.deck)) throw Error('Review road width and deck assumptions')

  // A parking access touches the shoulder. Match Terrain.closest's preference
  // for through pavement, then compare distances outside it.
  const near = new Set()
  for (const [x, z] of points) {
    for (const seg of map.near(x, z)) {
      if (roads.has(seg.road) || segDist(seg, x, z) > 2 * halfWidth + 6) continue
      if (!seg.road.parking) throw Error('Review intersecting road on course')
      near.add(seg)
    }
  }
  const access = [...near].map(({ a, b }) => [a[0], a[1], b[0], b[1]])

  // Verify the compact height approximation against the actual driving surface.
  for (let i = 1; i < points.length; i++) {
    const [x, z, y] = points[i - 1], [bx, bz, by] = points[i]
    const dx = bx - x, dz = bz - z, l = Math.hypot(dx, dz)
    if (l <= 0 || l > 6) throw Error('Review course sampling density')
    for (let step = 0; step <= 32; step++) {
      const t = step / 32
      for (let side = -32; side <= 32; side++) {
        const offset = halfWidth * side / 32
        const h = map.roadHeight(x + dx * t - dz * offset / l, z + dz * t + dx * offset / l, start.road)
        if (Math.abs(y + (by - y) * t - h) > 0.15) throw Error('Review compact course elevation')
      }
    }
  }
  return { id, version, rulesVersion: RULES_VERSION, start: gate(start), gates: gates.map(gate),
    length, halfWidth, pavement, points, access }
}

if (import.meta.main) {
  const map = loadRaceMap()
  const data = bake(map, makeCourse(map))
  writeFileSync(new URL('./course.json', import.meta.url), JSON.stringify(data) + '\n')
  console.log(data.id, data.version, data.points.length, 'vertices,', data.access.length, 'access segments')
}
