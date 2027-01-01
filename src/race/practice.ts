import type { Road } from '../map.ts'
import { crossing, type Course } from './course.ts'
import type { GhostPose } from './records.ts'

// Only known driving faults allow continuation. New validator failures,
// corrupt poses, resets and interruptions remain terminal by default.
const recoverable = new Set([
  'Left the course', 'Wrong road', 'Wrong level', 'Missed checkpoint', 'Wrong way', 'Wrong way through gate',
])
export type PracticeFinish = { reason: string; elapsedMs: number }

export class PracticeRun {
  readonly reason: string
  // Next marker index, including any missed checkpoints. Never a split count.
  passed: number
  progress: number
  private onCourse = false

  static begin(reason: string, passed: number, progress: number) {
    if (recoverable.has(reason)) return new PracticeRun(reason, passed, progress)
  }
  private constructor(reason: string, passed: number, progress: number) {
    this.reason = reason
    this.passed = passed
    this.progress = progress
  }

  step(course: Course, before: GhostPose, pose: GhostPose, road: Road) {
    // The ranked validator stops at its first fault. Continue checking for
    // discontinuities here so a jump can never sweep a practice finish.
    const { x, y, z, yaw } = pose
    if (![x, y, z, yaw].every(Number.isFinite)) return { invalid: 'Invalid position' }
    if (Math.hypot(x - before.x, z - before.z) > 1.1) return { invalid: 'Position jump' }
    const gate = course.gates[this.passed]
    const joined = this.onCourse
    const { s, d } = course.project(x, z)
    this.onCourse = course.acceptsRoad(road, s, d) && course.contains(x, z, y)
    if (!gate || !this.onCourse) return {}
    this.progress = Math.max(0, Math.min(s, course.length))
    const next = course.gates[this.passed + 1]
    // Resume between gates after a miss. Don't let a shortcut across
    // several gates or an off-level projection advance straight to finish.
    if (next && s > gate.s + 2 && s < next.s - 3) {
      this.passed++
      return {}
    }
    if (!joined || Math.abs(s - gate.s) > 3 || Math.cos(yaw - gate.yaw) <= 0) return {}
    const fraction = crossing(gate, before, pose)
    if (fraction === undefined) return {}
    if (!next) return { fraction }
    this.passed++
    return {}
  }
}
