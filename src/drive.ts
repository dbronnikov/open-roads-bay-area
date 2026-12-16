import { defaultVehicle, type Vehicle } from './vehicles.ts'

export interface Pose {
  x: number
  z: number
  yaw: number
}
export interface Controls {
  steer: number
  gas: boolean
  brake: boolean
  hand: boolean
}
export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
export const angle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
export const dt = 1 / 120

// Convert the outside front tire's curb radius to the bicycle model's
// rear-axle radius. This keeps short wheelbases from getting double credit.
function steeringLock({ turnRadius, wheelbase, track }: Vehicle) {
  const radius = Math.sqrt(turnRadius ** 2 - wheelbase ** 2) - track / 2
  return Math.atan(wheelbase / radius)
}

// Local axes: +X east, +Z south. Heading clockwise from north.
// Velocity has its own direction: grip limits how quickly it follows the chassis.
export class Car {
  x = 0
  z = 0
  yaw = 0
  course = 0
  speed = 0
  wheel = 0
  spin = 0
  slide = 0
  rack = 0
  stopTime = 0
  braking = false
  drift = 0
  odometer = 0
  spec: Vehicle
  private lock: number

  constructor(spec = defaultVehicle) {
    this.spec = spec
    this.lock = steeringLock(spec)
  }

  select(spec: Vehicle) {
    this.spec = spec
    this.lock = steeringLock(spec)
    this.reset(this)
  }

  steeringRange(speed: number) {
    return this.lock / (1 + this.spec.understeer * speed * speed)
  }

  reset(p: Pose) {
    this.x = p.x
    this.z = p.z
    this.yaw = this.course = p.yaw
    this.speed = this.wheel = this.spin = this.slide = this.rack = this.stopTime = this.drift = 0
    this.braking = false
  }
  step(input: Controls, off: number, grade: number) {
    const { gas, brake, hand, steer } = input
    const v = Math.abs(this.speed)
    const sign = Math.sign(this.speed)
    const oppose = (brake && sign > 0) || (gas && sign < 0)
    const spec = this.spec
    const coast = !brake && !gas && !hand
    this.braking = hand || oppose || (brake && v < 0.1) || (coast && spec.regen > 1.3 && v > 1)
    let thrust = 0
    if (oppose || !brake) this.stopTime = 0
    else if (this.speed === 0) this.stopTime += dt
    if (!hand && !oppose) {
      if (gas) {
        // Launch is torque/traction limited. As speed builds, wheel power
        // limits drive force (P = Fv), so mass matters even at full throttle.
        const launch = spec.launch * (1 + spec.pull * Math.min(1, v / 16))
        const power = (spec.power * 745.7 * 0.89) / (spec.mass * Math.max(v, 1))
        thrust = Math.min(launch, power)
      } else if (brake && this.stopTime > 0.22 && v < 9.5) thrust = -Math.min(5, spec.launch)
    }
    const allWheel = spec.drive === 'AWD' || spec.drive === '4WD'
    let drag = 0.26 + (0.613 * spec.aero * v * v) / spec.mass
    drag += off * (allWheel ? 0.66 : 1) * (2.2 + 0.025 * v * v)
    if (coast) drag += 0.31 + spec.regen * Math.min(v / 2, 1)
    if (oppose) drag += spec.brake
    if (hand) drag += spec.brake * 0.55
    if (v > 0.1 || thrust) thrust -= grade * 9.81
    const next = this.speed + (thrust - sign * drag) * dt
    this.speed = sign && next * sign <= 0 ? 0 : clamp(next, -10, spec.topSpeed)

    const response = spec.steering * (!steer ? 2 : steer * this.rack < 0 ? 1.9 : 1)
    this.rack = lerp(this.rack, steer, 1 - Math.exp(-response * dt))
    const push = clamp((v - 4) / 8, 0, 1)
    // Under power the front tires of a FWD car have less grip to turn with.
    // Rear drive instead starts to rotate the car on a loaded outside tire.
    const load = gas && !oppose ? push * this.rack ** 2 : 0
    const powerSlide = spec.drive === 'RWD' ? 0.16 * spec.rotation * load : 0
    const slide = hand ? push * Math.min(1, 0.46 + 0.54 * spec.rotation) : powerSlide
    this.slide = lerp(this.slide, slide, 1 - Math.exp(-dt * (hand ? 9 : 3.3)))
    this.wheel = this.rack * this.steeringRange(v)
    const yawRate = (this.speed * Math.tan(this.wheel)) / spec.wheelbase
    const target =
      clamp(yawRate, -1.45, 1.45) *
      (1 + this.slide * 0.78 * spec.rotation) *
      (spec.drive === 'FWD' ? 1 - 0.19 * load : 1)
    // Higher mass and a longer wheelbase slow the onset and reversal of yaw.
    const agility = Math.sqrt(1450 / spec.mass) * (2.56 / spec.wheelbase)
    this.spin = lerp(this.spin, target, 1 - Math.exp(-dt * agility * (9 - 3.1 * this.slide)))
    this.yaw += this.spin * dt
    const stress = clamp((v * Math.abs(this.spin) - 7) / 14, 0, 1)
    const grip = spec.grip * (1 - 0.45 * stress) * (1 - 0.83 * this.slide) * (1 - off * 0.28)
    const slip = angle(this.yaw - this.course)
    this.course = this.yaw - clamp(slip * Math.exp(-grip * dt), -1.1, 1.1)
    this.drift = push * clamp((Math.abs(slip) - 0.105) * 2.4 + this.slide * 0.31, 0, 1)
    this.speed *= Math.exp(-this.drift * 0.23 * dt)
    this.x += Math.sin(this.course) * this.speed * dt
    this.z -= Math.cos(this.course) * this.speed * dt
    this.odometer += Math.abs(this.speed) * dt
  }
}
