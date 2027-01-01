import { deriveChassis, stepSim, type ChassisParams } from './sim.ts'
import { Drivetrain, type Transmission } from './drivetrain.ts'
export type { Transmission }
import { surfaceModifiers, type SurfaceKind, type Weather } from './surfacePhysics.ts'
import { defaultTireCompound, type TireCompoundId } from './tires.ts'
import { defaultVehicle, type Vehicle } from './vehicles.ts'

export interface Pose {
  x: number
  z: number
  yaw: number
}
export type Handling = 'arcade' | 'sim'
export interface Controls {
  throttle?: number
  pressure?: number
  steer: number
  gas: boolean
  brake: boolean
  hand: boolean
  shiftUp?: boolean
  shiftDown?: boolean
  clutch?: boolean
}
export interface WheelState {
  omega: number // angular velocity (rad/s, +forward)
  angle: number // cumulative roll angle (rad)
  steer: number // actual Ackermann steer angle (rad, +right)
  offset: number // vertical suspension displacement from rest (m, +up)
  load: number // vertical tire normal load (N)
  slipAngle: number // tire slip angle (rad)
  slipRatio: number // longitudinal slip ratio
  skid: number // [0..1] visual/audio slip intensity
}

export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
export const angle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
export const dt = 1 / 120
const G = 9.81

// Convert the outside front tire's curb radius to the bicycle model's
// rear-axle radius. This keeps short wheelbases from getting double credit,
// while guarding extra-long wheelbases (e.g. 10m school buses) against NaN.
function steeringLock({ turnRadius, wheelbase, track }: Vehicle) {
  const effTurn = Math.max(turnRadius, wheelbase + track * 0.65)
  const radius = Math.max(0.5, Math.sqrt(effTurn ** 2 - wheelbase ** 2) - track / 2)
  return Math.atan(wheelbase / radius)
}

function makeWheels(): [WheelState, WheelState, WheelState, WheelState] {
  const w = (): WheelState => ({
    omega: 0,
    angle: 0,
    steer: 0,
    offset: 0,
    load: 0,
    slipAngle: 0,
    slipRatio: 0,
    skid: 0,
  })
  return [w(), w(), w(), w()]
}

// Local axes: +X east, +Z south. Heading clockwise from north.
// Dual-mode vehicle model: bit-exact v21 'arcade' and 4-wheel Pacejka 'sim'.
// Polar (speed, course) and body-frame (vx, vz) stay synchronized whenever
// BarrierContact or external callers write speed, course, or yaw.
export class Car {
  x = 0
  z = 0
  private _yaw = 0
  private _course = 0
  private _speed = 0
  vx = 0 // chassis longitudinal speed (m/s, +forward)
  vz = 0 // chassis lateral speed (m/s, +right)
  wheel = 0
  spin = 0
  slide = 0
  rack = 0
  stopTime = 0
  braking = false
  drift = 0
  odometer = 0
  handling: Handling
  brakePressure = 0
  longitudinal = 0
  lateral = 0
  // Sprung body suspension state (relative to road plane)
  heave = 0
  heaveVel = 0
  pitch = 0 // +nose up (squat), -nose down (dive)
  pitchVel = 0
  roll = 0 // +lean left (right turn), -lean right
  rollVel = 0
  // Drivetrain & driver assists
  rpm = 850
  gear = 0
  redline = 7500
  throttleLoad = 0
  shiftCut = false
  transmission: Transmission = 'auto'
  clutch = 0
  revLimiter = false
  revBlip = false
  assists = true
  // Weather persists across reset() and select(); thermal/surface state resets.
  weather: Weather = 'dry'
  surfaceKind: SurfaceKind = 'asphalt'
  brakeTempFront = 0
  brakeTempRear = 0
  brakeFade = 1
  hydroplane = 0
  wheels: [WheelState, WheelState, WheelState, WheelState] = makeWheels()
  tireCompound: TireCompoundId
  spec: Vehicle
  private lock: number
  private chassis: ChassisParams
  private drivetrain = new Drivetrain()
  private prevDh = [0, 0, 0, 0]
  private lastThrottle = 0

  constructor(spec = defaultVehicle, handling: Handling = 'sim', tireCompound?: TireCompoundId) {
    this.handling = handling
    this.spec = spec
    this.tireCompound = tireCompound ?? defaultTireCompound(spec)
    this.lock = steeringLock(spec)
    this.chassis = deriveChassis(spec, this.tireCompound)
    this.reset(this)
  }

  get yaw() {
    return this._yaw
  }
  set yaw(v: number) {
    this._yaw = v
    if (this.handling === 'sim') this.syncBodyFromPolar()
  }
  get course() {
    return this._course
  }
  set course(v: number) {
    this._course = v
    if (this.handling === 'sim') this.syncBodyFromPolar()
  }
  get speed() {
    return this._speed
  }
  set speed(v: number) {
    const prev = this._speed
    this._speed = v
    if (this.handling === 'sim') {
      this.syncBodyFromPolar()
      // Sync wheel speeds & gearbox when speed is injected externally or jumps on impact.
      if (Math.abs(v - prev) > 0.25) {
        const w = this.vx / this.spec.tireRadius
        for (const wheel of this.wheels) wheel.omega = w
        this.drivetrain.syncSpeed(this.spec, this.vx)
        this.rpm = this.drivetrain.rpm
        this.gear = this.drivetrain.gear
      }
    }
  }

  /** @internal */
  getChassis() {
    return this.chassis
  }
  /** @internal */
  getLock() {
    return this.lock
  }
  isStockTires(): boolean {
    return this.tireCompound === defaultTireCompound(this.spec)
  }
  setTireCompound(compound: TireCompoundId) {
    if (this.tireCompound === compound) return
    this.tireCompound = compound
    this.chassis = deriveChassis(this.spec, compound)
  }
  /** @internal */
  getDrivetrain() {
    return this.drivetrain
  }
  /** @internal */
  getPrevDh() {
    return this.prevDh
  }
  /** @internal */
  setLastThrottle(v: number) {
    this.lastThrottle = v
  }
  /** @internal */
  setYawRaw(v: number) {
    this._yaw = v
  }
  /** @internal */
  syncPolarFromBody() {
    const vMag = Math.hypot(this.vx, this.vz)
    if (vMag < 1e-6) {
      this._speed = 0
      this._course = this._yaw
      return
    }
    // Preserve exact world velocity (wx, wz) = (speed*sin(course), -speed*cos(course))
    // while keeping reverse as negative speed (avoiding a 180° slip flip near rest).
    const sign = this.vx < 0 ? -1 : 1
    this._speed = sign * vMag
    this._course = vMag < 0.01 ? this._yaw : this._yaw + Math.atan2(sign * this.vz, sign * this.vx)
  }

  private syncBodyFromPolar() {
    const slip = this._course - this._yaw
    this.vx = this._speed * Math.cos(slip)
    this.vz = this._speed * Math.sin(slip)
  }

  gearText(): string {
    return this.drivetrain.gearLabel(this._speed, this.lastThrottle, this.transmission === 'manual')
  }

  select(spec: Vehicle, handling = this.handling, tireCompound?: TireCompoundId) {
    this.handling = handling
    this.spec = spec
    this.tireCompound = tireCompound ?? defaultTireCompound(spec)
    this.lock = steeringLock(spec)
    this.chassis = deriveChassis(spec, this.tireCompound)
    this.reset(this)
  }

  steeringRange(speed: number) {
    const reduction = this.spec.understeer * speed * speed
    if (this.handling === 'sim') {
      const k = 0.0045 + 0.35 * this.spec.understeer
      return this.lock / (1 + k * speed * speed) + 0.02 * Math.min(1, speed / 20)
    }
    return this.lock / (1 + reduction)
  }

  reset(p: Pose) {
    this.x = p.x
    this.z = p.z
    this._yaw = this._course = p.yaw
    this._speed = this.vx = this.vz = this.wheel = this.spin = this.slide = this.rack = this.stopTime = this.drift = 0
    this.heave = this.heaveVel = this.pitch = this.pitchVel = this.roll = this.rollVel = 0
    this.braking = false
    this.shiftCut = false
    this.clutch = 0
    this.revLimiter = false
    this.revBlip = false
    this.throttleLoad = this.lastThrottle = 0
    this.longitudinal = this.lateral = this.brakePressure = 0
    this.surfaceKind = 'asphalt'
    this.brakeTempFront = 0
    this.brakeTempRear = 0
    this.brakeFade = 1
    this.hydroplane = 0
    this.prevDh = [0, 0, 0, 0]
    this.drivetrain.reset(this.spec)
    this.rpm = this.drivetrain.rpm
    this.gear = this.drivetrain.gear
    this.redline = this.drivetrain.redline
    const m = this.spec.mass
    const wF = (m * this.chassis.frontBias * G) / 2
    const wR = (m * (1 - this.chassis.frontBias) * G) / 2
    const loads = [wF, wF, wR, wR]
    for (let i = 0; i < 4; i++) {
      const w = this.wheels[i]
      w.omega = 0
      w.angle = 0
      w.steer = 0
      w.offset = 0
      w.load = loads[i]
      w.slipAngle = 0
      w.slipRatio = 0
      w.skid = 0
    }
  }

  // Physical collision impulse along a world-space outward normal (nx, nz).
  // Returns the normal impact speed (m/s) for audio/bump counting.
  resolveCollision(nx: number, nz: number, depth: number, armX = 0, armZ = 0): number {
    this.x += nx * (depth + 0.01)
    this.z += nz * (depth + 0.01)
    const sin = Math.sin(this._yaw)
    const cos = Math.cos(this._yaw)
    // World velocity from polar state so both Sim and Arcade stay consistent.
    let wx = this._speed * Math.sin(this._course)
    let wz = -this._speed * Math.cos(this._course)
    const vn = wx * nx + wz * nz
    if (vn >= 0) return 0

    const tx = -nz
    const tz = nx
    const vt = wx * tx + wz * tz
    const restitution = 0.2
    const wallFriction = 0.22
    const newVn = -vn * restitution
    const newVt = vt * (1 - wallFriction)
    wx = nx * newVn + tx * newVt
    wz = nz * newVn + tz * newVt

    // World (wx, wz) -> body (vx, vz)
    this.vx = wx * sin - wz * cos
    this.vz = wx * cos + wz * sin

    const cross = armX * nz - armZ * nx
    const impulse = -vn * this.spec.mass
    this.spin = clamp(this.spin + (cross * impulse * 0.14) / this.chassis.Iz, -2.5, 2.5)
    this.syncPolarFromBody()
    const wMatch = this.vx / this.spec.tireRadius
    for (const w of this.wheels) w.omega = lerp(w.omega, wMatch, 0.7)
    return -vn
  }

  step(
    input: Controls,
    off: number,
    grade: number,
    surface?: (x: number, z: number) => number,
    bank = 0,
  ) {
    if (this.handling === 'sim') {
      stepSim(this, input, off, grade, surface, bank)
    } else {
      this.arcade(input, off, grade)
      this.x += Math.sin(this._course) * this._speed * dt
      this.z -= Math.cos(this._course) * this._speed * dt
      this.odometer += Math.abs(this._speed) * dt
    }
  }

  // Bit-exact v21 arcade physics.
  private arcade(input: Controls, off: number, grade: number) {
    const { gas, brake, hand, steer } = input
    const v = Math.abs(this._speed)
    const sign = Math.sign(this._speed)
    const oppose = (brake && sign > 0) || (gas && sign < 0)
    const spec = this.spec
    const coast = !brake && !gas && !hand
    this.braking = hand || oppose || (brake && v < 0.1) || (coast && spec.regen > 1.3 && v > 1)
    let thrust = 0
    if (oppose || !brake) this.stopTime = 0
    else if (this._speed === 0) this.stopTime += dt
    if (!hand && !oppose) {
      if (gas) {
        const launch = spec.launch * (1 + spec.pull * Math.min(1, v / 16))
        const power = (spec.power * 745.7 * 0.89) / (spec.mass * Math.max(v, 1))
        thrust = Math.min(launch, power) * (input.throttle ?? 1)
      } else if (brake && (sign < 0 || this.stopTime > 0.22) && v < 9.5) thrust = -Math.min(5, spec.launch) * (input.pressure ?? 1)
    }
    const allWheel = spec.drive === 'AWD' || spec.drive === '4WD'
    const mod = surfaceModifiers(this.weather, off, this._speed, allWheel)
    this.surfaceKind = mod.kind
    this.hydroplane = mod.hydroplane
    let drag = 0.26 + (0.613 * spec.aero * v * v) / spec.mass
    drag += mod.rollingDrag
    if (coast) drag += 0.31 + spec.regen * Math.min(v / 2, 1)
    if (oppose) drag += spec.brake * this.brakeFade * ((brake ? input.pressure : input.throttle) ?? 1)
    if (hand) drag += spec.brake * 0.55
    if (v > 0.1 || thrust) thrust -= grade * 9.81
    const next = this._speed + (thrust - sign * drag) * dt
    this._speed = sign && next * sign <= 0 ? 0 : clamp(next, -10, spec.topSpeed)

    const response = spec.steering * (!steer ? 2 : steer * this.rack < 0 ? 1.9 : 1)
    this.rack = lerp(this.rack, steer, 1 - Math.exp(-response * dt))
    const push = clamp((v - 4) / 8, 0, 1)
    const load = gas && !oppose ? push * this.rack ** 2 : 0
    const powerSlide = spec.drive === 'RWD' ? 0.16 * spec.rotation * load : 0
    const slide = hand ? push * Math.min(1, 0.46 + 0.54 * spec.rotation) : powerSlide
    this.slide = lerp(this.slide, slide, 1 - Math.exp(-dt * (hand ? 9 : 3.3)))
    this.wheel = this.rack * this.steeringRange(v)
    const yawRate = (this._speed * Math.tan(this.wheel)) / spec.wheelbase
    const target =
      clamp(yawRate, -1.45, 1.45) *
      (1 + this.slide * 0.78 * spec.rotation) *
      (spec.drive === 'FWD' ? 1 - 0.19 * load : 1)
    const agility = Math.sqrt(1450 / spec.mass) * (2.56 / spec.wheelbase)
    this.spin = lerp(this.spin, target, 1 - Math.exp(-dt * agility * (9 - 3.1 * this.slide)))
    this._yaw += this.spin * dt
    const stress = clamp((v * Math.abs(this.spin) - 7) / 14, 0, 1)
    const weatherGrip = this.weather === 'dry' ? 1 - off * 0.28 : mod.gripScale
    const grip = spec.grip * (1 - 0.45 * stress) * (1 - 0.83 * this.slide) * weatherGrip
    const slip = angle(this._yaw - this._course)
    this._course = this._yaw - clamp(slip * Math.exp(-grip * dt), -1.1, 1.1)
    this.drift = push * clamp((Math.abs(slip) - 0.105) * 2.4 + this.slide * 0.31, 0, 1)
    this._speed *= Math.exp(-this.drift * 0.23 * dt)
  }
}
