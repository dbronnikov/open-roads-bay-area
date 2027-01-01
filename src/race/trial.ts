import { angle, dt, lerp, type Car } from '../drive.ts'
import type { Road } from '../map.ts'
import { CourseRun, type Course } from './course.ts'
import { PracticeRun } from './practice.ts'
import { MAX_RUN_MS, Recorder, RULES_VERSION, type GhostPose, type RaceKey } from './records.ts'

export function rules(course: Course, car: Car): RaceKey {
  return {
    segmentId: course.id,
    courseVersion: course.version,
    rulesVersion: RULES_VERSION,
    handling: car.handling,
  }
}

// Race frames use the speed-fidelity 0.5 s budget. A longer gap ends the
// attempt instead of silently dropping time. No changes to free drive.
export class RaceClock {
  private fraction = 0
  ticks(elapsed: number) {
    if (!Number.isFinite(elapsed) || elapsed > 0.5) return -1
    this.fraction += Math.max(0, elapsed) / dt
    const ticks = Math.floor(this.fraction + 1e-9)
    this.fraction -= ticks
    return ticks
  }
}

function between(a: GhostPose, b: GhostPose, f: number): GhostPose {
  return {
    x: lerp(a.x, b.x, f),
    y: lerp(a.y, b.y, f),
    z: lerp(a.z, b.z, f),
    yaw: a.yaw + angle(b.yaw - a.yaw) * f,
    tilt: lerp(a.tilt, b.tilt, f),
    bank: lerp(a.bank, b.bank, f),
  }
}

export class Trial {
  readonly clock = new RaceClock()
  readonly key: RaceKey
  readonly carId: string
  readonly splits: number[] = []
  private readonly maxRunMs: number
  private state: { route: CourseRun; recorder: Recorder } | PracticeRun
  private previous: GhostPose
  private ticks = 0
  staging = Math.round(3 / dt)

  constructor(course: Course, car: Car, pose: GhostPose) {
    this.key = rules(course, car)
    this.carId = car.spec.id
    this.maxRunMs = course.maxRunMs ?? MAX_RUN_MS
    this.state = { route: new CourseRun(course), recorder: new Recorder(pose, this.maxRunMs) }
    this.previous = pose
  }

  get route() {
    return this.state instanceof PracticeRun ? this.state : this.state.route
  }

  get practiceReason() {
    return this.state instanceof PracticeRun ? this.state.reason : undefined
  }

  get elapsed() {
    return this.ticks * dt * 1000
  }

  // The car never accumulates steering, torque or velocity on the grid.
  // Invoke once per physics tick even if a frame spans the green light.
  before(car: Car) {
    if (car.spec.id !== this.carId || car.handling !== this.key.handling) return 'The car or handling changed.'
    if (car.x !== this.previous.x || car.z !== this.previous.z || car.yaw !== this.previous.yaw)
      return 'The car moved outside the simulation.'
    if (this.staging) {
      if (car.speed !== 0) return 'False start.'
      this.staging--
      return 'hold'
    }
    return 'drive'
  }

  after(course: Course, pose: GhostPose, road: Road) {
    if (!(this.state instanceof PracticeRun)) {
      const { route, recorder } = this.state
      const { invalid, fraction } = route.step(pose, road)
      const wrongLevel = fraction !== undefined && !course.contains(pose.x, pose.z, pose.y)
      const fault = invalid ?? (wrongLevel ? 'Wrong level' : undefined)
      if (fault) {
        const practice = PracticeRun.begin(fault, this.splits.length, route.progress)
        if (!practice) return { invalid: fault }
        // One-way transition. Release the recorder as well as the ranked route.
        this.state = practice
      } else if (fraction !== undefined) {
        const split = Math.round((this.ticks + fraction) * dt * 1000)
        this.splits.push(split)
        if (route.passed === course.gates.length) {
          const finish = between(this.previous, pose, fraction)
          return { result: recorder.finish(this.key, this.carId, this.splits, finish) }
        }
      }
    }
    if (this.state instanceof PracticeRun) {
      const { invalid, fraction } = this.state.step(course, this.previous, pose, road)
      if (invalid) return { invalid }
      if (fraction !== undefined) {
        const elapsedMs = Math.round((this.ticks + fraction) * dt * 1000)
        return { practiceFinish: { reason: this.state.reason, elapsedMs } }
      }
    }
    this.ticks++
    if (this.elapsed >= this.maxRunMs) return { invalid: 'Time limit reached.' }
    if (!(this.state instanceof PracticeRun)) this.state.recorder.step(this.elapsed, pose)
    this.previous = pose
    return {}
  }
}
