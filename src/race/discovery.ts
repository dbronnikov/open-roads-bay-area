import type { Car } from '../drive.ts'
import type { Hit, Terrain } from '../map.ts'
import { calaveras, type Course } from './course.ts'

export const discoveryRadius = 18

type Driver = Pick<Car, 'x' | 'z' | 'yaw' | 'speed'>
type Store = Pick<Storage, 'getItem' | 'setItem'>
const key = (id: string) => 'mah-race-discovered-v1:' + id

// A grid is tied to this exact graph. Keep coordinates, versions and road
// references out of storage so a rebake cannot restore an obsolete pin.
function validStart(map: Terrain, course: Course) {
  const { x, y, z, yaw, road } = course.start
  if (!road || road.parking || ![x, y, z, yaw, road.width].every(Number.isFinite) ||
      road.width <= 0 || !map.data.profiles.includes(road)) return false
  const hit = map.driveHit(x, z, road)
  return hit.seg.road === road && hit.d < 0.1 && Math.abs(map.roadHeight(x, z, road) - y) < 0.1
}

// Pass the post-contact driveHit with its prior-road/deck continuity. A
// coordinate lookup alone can select the bridge while driving underneath.
// Hit.margin can include adjoining lots and driveways, so use Hit.d here.
function inRange(car: Driver, hit: Hit, course: Course, range: number) {
  const { road, x, z } = course.start
  return hit.seg.road === road && hit.d <= road.width / 2 &&
    (x - car.x) ** 2 + (z - car.z) ** 2 <= range * range &&
    Math.abs(Math.hypot(car.x - hit.x, car.z - hit.z) - hit.d) < 0.1
}

export function createDiscovery(map: Terrain, catalog: readonly Course[], storage?: Store) {
  const courses = catalog.filter(c => validStart(map, c))
  const known = new Set([calaveras.id])
  for (const { id } of courses) {
    if (known.has(id)) continue
    try {
      if ((storage ?? localStorage).getItem(key(id)) === '1') known.add(id)
    } catch { /* Storage may be disabled. Keep unlocks for this session. */ }
  }
  const unlocked = (course: Course) => known.has(course.id)
  function sync(catalog: readonly Course[]) {
    const next = catalog.filter(c => validStart(map, c))
    for (const { id } of next) {
      if (known.has(id)) continue
      try {
        if ((storage ?? localStorage).getItem(key(id)) === '1') known.add(id)
      } catch { /* Storage may be disabled. Keep unlocks for this session. */ }
    }
    courses.splice(0, courses.length, ...next)
  }
  return {
    courses,
    unlocked,
    sync,
    nearby(car: Driver, hit: Hit) {
      return courses.find(c => unlocked(c) && inRange(car, hit, c, 32))
    },
    // Only the free-drive physics loop calls this. A map visit, reset,
    // countdown or camera move never supplies a driven step.
    step(car: Driver, hit: Hit, oldX: number, oldZ: number) {
      if (!(car.speed >= 1 && Number.isFinite(car.speed))) return
      for (const course of courses) {
        if (unlocked(course) || !inRange(car, hit, course, discoveryRadius)) continue
        const dx = car.x - oldX, dz = car.z - oldZ
        const travel = Math.hypot(dx, dz)
        const { yaw, road } = course.start
        const along = dx * Math.sin(yaw) - dz * Math.cos(yaw)
        // GPS can arrive from either end of a two-way street. Reject
        // reversing, sliding across the road and wrong-way freeway traffic.
        if (!(travel > 0 && travel <= 1.1 &&
            dx * Math.sin(car.yaw) - dz * Math.cos(car.yaw) > 0.5 * travel &&
            (road.dir ? along : Math.abs(along)) > 0.5 * travel)) continue
        known.add(course.id)
        try {
          const store = storage ?? localStorage
          if (store.getItem(key(course.id)) === '1') return
          store.setItem(key(course.id), '1')
          return { course, saved: true }
        } catch {
          return { course, saved: false }
        }
      }
    },
  }
}
