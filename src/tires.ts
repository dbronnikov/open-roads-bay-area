// Pacejka Magic Formula tire model with load sensitivity and combined-slip
// friction ellipse. Pure math (no DOM/WebGL) so Node test scripts run it directly.

export interface TireSpec {
  mu: number // nominal peak lateral friction at refLoad
  peakSlipRatio: number // longitudinal slip ratio at peak grip
  peakSlipAngle: number // lateral slip angle (rad) at peak grip
  B: number // stiffness factor
  C: number // shape factor
  E: number // curvature factor
  loadSensitivity: number // exponent reducing mu as vertical load rises
  refLoad: number // reference wheel normal load (N)
  longBias?: number // longitudinal vs lateral peak friction ratio
}

export interface TireForces {
  fx: number // longitudinal tire force along wheel heading (N)
  fy: number // lateral tire force perpendicular to wheel heading (N, +right)
  slipRatio: number // normalized longitudinal slip
  slipAngle: number // tire slip angle (rad)
  skid: number // [0..1] visual/audio slip intensity
  aligning: number // self-aligning torque proxy (N·m)
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

export function pacejka(sigma: number, B: number, C: number, E: number): number {
  const bx = B * sigma
  return Math.sin(C * Math.atan(bx - E * (bx - Math.atan(bx))))
}

// Compute tire forces in the wheel frame: +long is forward along the tire,
// +lat is to the right of the wheel.
export function tireForces(
  vLong: number,
  vLat: number,
  omega: number,
  radius: number,
  load: number,
  surfaceGrip: number,
  spec: TireSpec,
): TireForces {
  if (load <= 1) {
    return { fx: 0, fy: 0, slipRatio: 0, slipAngle: 0, skid: 0, aligning: 0 }
  }

  // Load sensitivity: heavier corner loads yield slightly lower friction coefficient,
  // which naturally creates understeer/oversteer shifts under weight transfer.
  const muLoad = clamp((Math.max(load, 50) / spec.refLoad) ** -spec.loadSensitivity, 0.78, 1.22)
  const muY = spec.mu * muLoad * surfaceGrip
  const muX = muY * (spec.longBias ?? 1.06)

  // Low-speed regularization prevents division-by-zero instability near rest.
  const vWheel = omega * radius
  const longDenom = Math.max(Math.abs(vLong), Math.abs(vWheel), 0.7)
  const slipRatio = clamp((vWheel - vLong) / longDenom, -1.5, 1.5)
  const latDenom = Math.max(Math.abs(vLong), 0.35)
  const slipAngle = -Math.atan2(vLat, latDenom)

  // Combined slip friction ellipse.
  const sx = slipRatio / spec.peakSlipRatio
  const sy = slipAngle / spec.peakSlipAngle
  const s = Math.hypot(sx, sy)
  if (s < 1e-6) {
    return { fx: 0, fy: 0, slipRatio, slipAngle, skid: 0, aligning: 0 }
  }

  const mag = pacejka(s, spec.B, spec.C, spec.E)
  const fx = (sx / s) * mag * muX * load
  let fy = (sy / s) * mag * muY * load

  // Smoothly damp lateral force near standstill so stopped cars don't creep or ring.
  const vMag = Math.hypot(vLong, vLat)
  if (Math.abs(vLong) < 0.7) {
    fy *= clamp(vMag / 0.35, 0, 1)
  }

  // Visual/audio skid intensity ramps smoothly past peak slip when actually sliding.
  const sliding = vMag > 1.8 || Math.abs(vWheel - vLong) > 2.2
  const speedRamp = clamp((Math.max(vMag, Math.abs(vWheel)) - 1.5) / 4, 0, 1)
  const skid = sliding ? clamp((s - 0.82) * 0.55, 0, 1) * speedRamp : 0

  // Self-aligning moment from pneumatic trail behind kingpin (restoring torque).
  const aligning = -fy * 0.045 * Math.exp(-Math.max(0, s - 0.8) * 1.2)

  return { fx, fy, slipRatio, slipAngle, skid, aligning }
}
