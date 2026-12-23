import { STRIDE, type Segment, type Terrain } from './map.ts'
import { angle, clamp, dt, type Car } from './drive.ts'

// Private collision data only. The map and renderer decide which spans exist.
// Each district owns its index so eviction also removes all of its colliders.
interface Span {
  x: number
  z: number
  dx: number
  dz: number
  length2: number
  radius: number
  level: number
}

export class BarrierGrid {
  private bins = new Map<number, Span[]>()

  add(x: number, z: number, bx: number, bz: number, radius: number, level = 0) {
    const dx = bx - x, dz = bz - z
    const length2 = dx * dx + dz * dz
    if (length2 < 1e-8) return
    const span = { x, z, dx, dz, length2, radius, level }
    // Include the longest vehicle's half-length plus clearance for correction.
    const pad = 4 + radius
    for (let i = Math.floor((Math.min(x, bx) - pad) / 16); i <= (Math.max(x, bx) + pad) / 16; i++)
      for (let j = Math.floor((Math.min(z, bz) - pad) / 16); j <= (Math.max(z, bz) + pad) / 16; j++) {
        const key = i + j * STRIDE
        if (!this.bins.has(key)) this.bins.set(key, [])
        this.bins.get(key)!.push(span)
      }
  }

  // The nose reaches a narrowing before the center changes levels.
  // Include only spans joined at this abutment, never unrelated viaducts.
  collectDecks(car: Car, map: Terrain, seg: Segment, out: Span[]) {
    if (seg.road.deck) this.collect(car.x, car.z, out, seg.road.way)
    for (const p of [seg.a, seg.b]) {
      const arms = map.deckEnds.get(p)
      if (!arms || Math.abs((car.x - p[0]) * seg.dx + (car.z - p[1]) * seg.dz) > 4 * seg.l) continue
      for (const { road } of arms) {
        if (road.deck && road.way !== seg.road.way) this.collect(car.x, car.z, out, road.way)
      }
    }
  }

  collect(x: number, z: number, out: Span[], level = 0) {
    const bin = this.bins.get(Math.floor(x / 16) + Math.floor(z / 16) * STRIDE)
    if (bin) for (const span of bin) if (span.level === level) out.push(span)
  }
}

interface Contact {
  nx: number
  nz: number
  depth: number
}

// The car is a round-ended capsule. At 120 Hz the fastest car advances
// <0.58 m per step, less than even the narrowest car's radius (0.87 m).
// Before the two axes can cross, one of the four endpoints is in range.
// Test both directions so a short segment or exposed end cannot slip
// between nose and tail. Prefer the deepest face over a neighboring cap.
function closest(car: Car, spans: Span[]): Contact | undefined {
  const r = car.spec.width / 2, reach = car.spec.length / 2 - r
  const fx = Math.sin(car.yaw), fz = -Math.cos(car.yaw)
  let hit: Contact | undefined
  for (const s of spans) {
    const x = car.x - s.x, z = car.z - s.z
    const gap = r + s.radius
    for (const end of [-1, 1]) {
      const u = x + end * reach * fx, v = z + end * reach * fz
      const t = clamp((u * s.dx + v * s.dz) / s.length2, 0, 1)
      check(u - t * s.dx, v - t * s.dz, gap)
      const a = x - (end > 0 ? s.dx : 0), b = z - (end > 0 ? s.dz : 0)
      const k = clamp(a * fx + b * fz, -reach, reach)
      check(a - k * fx, b - k * fz, gap)
    }
  }
  function check(dx: number, dz: number, gap: number) {
    const d2 = dx * dx + dz * dz
    if (d2 >= gap * gap || d2 < 1e-16) return
    const d = Math.sqrt(d2)
    if (!hit || gap - d > hit.depth) hit = { nx: dx / d, nz: dz / d, depth: gap - d }
  }
  return hit
}

// Work on world velocity, not the body heading. A slide, a reversing
// car and a normal forward strike all get the same dissipative response.
function deflect(car: Car, { nx, nz }: Contact, scraping: boolean) {
  const vx = car.speed * Math.sin(car.course), vz = -car.speed * Math.cos(car.course)
  const closing = -(vx * nx + vz * nz)
  if (closing <= 0) return 0
  const tangent = vx * nz - vz * nx
  const incidence = closing / Math.abs(car.speed)
  // Friction scales with normal impulse. Below walking speed suppress
  // rebound, so holding the wheel against the rail doesn't cause chatter.
  const along = Math.sign(tangent) * Math.max(0, Math.abs(tangent) - 0.16 * closing)
  const away = scraping ? 0 : Math.min(2.1, Math.max(0, closing - 0.65) * (0.18 - 0.1 * incidence ** 2))
  const x = along * nz + away * nx, z = -along * nx + away * nz
  const speed = Math.hypot(x, z)
  if (speed < 0.01) {
    car.speed = car.spin = 0
    car.course = car.yaw
    return closing
  }
  // A steep glance can briefly point velocity behind the front axle.
  // Keep the gear when the surviving motion is mostly along the face.
  const sign = Math.abs(along) > away ? Math.sign(car.speed)
    : Math.sign(x * Math.sin(car.yaw) - z * Math.cos(car.yaw)) || 1
  car.speed = speed * sign
  car.course = car.yaw + angle(Math.atan2(sign * x, -sign * z) - car.yaw)
  // The leading corner turns away. Limit how far the body can rotate
  // on one step, particularly on a broadside hit or at a rail end.
  if (Math.abs(along) > away && sign * (Math.sin(car.yaw) * nx - Math.cos(car.yaw) * nz) < 0) {
    const limit = 0.12 + 0.13 * (1 - incidence)
    car.yaw += clamp(angle(car.course - car.yaw), -limit, limit)
  }
  if (car.spin * sign * (Math.cos(car.yaw) * nx + Math.sin(car.yaw) * nz) < 0) car.spin *= 0.25
  return closing
}

export class BarrierContact {
  readonly candidates: Span[] = []
  private recent?: Contact
  private elapsed = 0

  reset() {
    this.recent = undefined
  }

  // Return the strongest normal impulse speed, or -1 when clear.
  resolve(car: Car) {
    this.elapsed += dt
    let impact = -1
    if (!this.candidates.length) return impact
    for (let pass = 0; pass < 6; pass++) {
      const hit = closest(car, this.candidates)
      if (!hit) break
      car.x += hit.nx * (hit.depth + 0.0001)
      car.z += hit.nz * (hit.depth + 0.0001)
      // Re-contact along the same face (including an adjacent span)
      // is sliding friction, not another elastic impact.
      const scraping = this.recent !== undefined && this.elapsed < 0.25 &&
        hit.nx * this.recent.nx + hit.nz * this.recent.nz > 0.94
      const closing = deflect(car, hit, scraping)
      impact = Math.max(impact, scraping ? 0 : closing)
      this.recent = hit
      this.elapsed = 0
    }
    return impact
  }
}
