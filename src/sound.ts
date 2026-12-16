import type { Vehicle } from './vehicles'

// First gear speed in m/s, intake brightness and electric pitch in Hz per m/s.
type Voice =
  | { cylinders: 4 | 6 | 8; limit: number; first: number; tone: number; motor?: never }
  | { cylinders: 4; motor: number; tone: number }
  | { cylinders: 0; motor: number }

const voices: Record<Vehicle['id'], Voice> = {
  frs: { cylinders: 4, limit: 7400, first: 14, tone: 0.87 },
  s2000: { cylinders: 4, limit: 8000, first: 18, tone: 1.32 },
  '135i': { cylinders: 6, limit: 6900, first: 15, tone: 0.78 },
  e46: { cylinders: 6, limit: 8000, first: 17, tone: 1.23 },
  e90: { cylinders: 8, limit: 8400, first: 19, tone: 1.08 },
  r1s: { cylinders: 0, motor: 10.5 },
  z3m: { cylinders: 6, limit: 7400, first: 14, tone: 1.05 },
  prius: { cylinders: 4, motor: 13, tone: 0.65 },
  etron: { cylinders: 0, motor: 7.4 },
  miata: { cylinders: 4, limit: 7500, first: 12, tone: 1.08 },
  tundra: { cylinders: 8, limit: 5600, first: 13, tone: 0.64 },
}
const ratios = [1, 1.62, 2.28, 3.04, 3.95, 5]

// Separate shift thresholds prevent hunting in corners. The HUD also uses
// this zero-based index when no AudioContext is available.
function gearIndex(first: number, speed: number, gear: number) {
  while (gear < ratios.length - 1 && speed > first * ratios[gear]) gear++
  while (gear > 0 && speed < first * ratios[gear - 1] - 3) gear--
  return gear
}

export function gearLabel(spec: Vehicle, speed: number, previous: string): string {
  if (Math.abs(speed) <= 0.1) return 'N'
  if (speed < 0) return 'R'
  const voice = voices[spec.id]
  if (voice.motor !== undefined) return 'D'
  const index = /^[1-6]$/.test(previous) ? Number(previous) - 1 : 0
  return String(1 + gearIndex(voice.first, speed, index))
}

// All signals are local. Keep one graph alive and ramp its parameters between frames.
function engineGraph(ctx: AudioContext) {
  const master = ctx.createGain()
  master.gain.value = 0
  master.connect(ctx.destination)

  const noise = ctx.createBufferSource()
  noise.buffer = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate)
  const samples = noise.buffer.getChannelData(0)
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
  noise.loop = true

  function filter(input: AudioNode, type: BiquadFilterType, hz: number, q: number) {
    const node = ctx.createBiquadFilter()
    node.type = type
    node.frequency.value = hz
    node.Q.value = q
    input.connect(node)
    return node
  }
  function level(input: AudioNode) {
    const gain = ctx.createGain()
    input.connect(gain)
    gain.gain.value = 0
    gain.connect(master)
    return gain.gain
  }

  // The second harmonic carries the firing rate. Half-orders give the
  // eight its rumble and the higher harmonics give the fours their rasp.
  function wave(...partials: number[]) {
    return ctx.createPeriodicWave(new Float32Array(partials.length), new Float32Array(partials))
  }
  const pulses = {
    4: wave(0, 0.37, 1, 0.19, 0.72, 0.08, 0.42, 0.15, 0.31, 0.08, 0.22, 0, 0.13),
    6: wave(0, 0.28, 1, 0.12, 0.57, 0.09, 0.32, 0.05, 0.18, 0.03, 0.11, 0, 0.08),
    8: wave(0, 0.89, 1, 0.32, 0.41, 0.19, 0.22, 0.11, 0.08),
  }
  const exhaust = ctx.createOscillator()
  const tune = (voice: Voice) => {
    if (voice.cylinders) exhaust.setPeriodicWave(pulses[voice.cylinders])
  }
  exhaust.frequency.value = 21
  const flutter = ctx.createGain()
  filter(noise, 'lowpass', 18, -3).connect(flutter)
  flutter.gain.value = 275
  flutter.connect(exhaust.detune)
  const intake = filter(exhaust, 'lowpass', 270, -3)
  const engine = level(intake)
  const rotor = ctx.createOscillator()
  rotor.setPeriodicWave(wave(0, 1, 0.23, 0.055, 0.09))
  rotor.frequency.value = 65
  const whine = level(rotor)
  const road = level(filter(noise, 'lowpass', 625, -4))
  const pass = filter(noise, 'bandpass', 680, 0.84)
  const pan = ctx.createStereoPanner()
  pass.connect(pan)
  const traffic = level(pan)
  const traction = ctx.createOscillator()
  traction.setPeriodicWave(wave(0, 1, 0.28, 0.075, 0.09, 0.04, 0.018))
  const trainMotor = level(traction)
  const wheels = level(filter(noise, 'bandpass', 192, 1.22))
  const air = level(filter(noise, 'bandpass', 1760, 0.85))
  traction.start()
  const squeal = filter(noise, 'bandpass', 1250, 6)
  const tires = level(squeal)
  const thud = level(filter(noise, 'lowpass', 132, 7))
  noise.start()
  exhaust.start()
  rotor.start()
  return {
    ctx,
    master,
    tune,
    exhaust,
    intake,
    engine,
    rotor,
    whine,
    road,
    squeal,
    tires,
    thud,
    traffic,
    traction,
    trainMotor,
    wheels,
    air,
    pass,
    pan,
  }
}

export class Motor {
  muted = false
  private nodes?: ReturnType<typeof engineGraph>
  private voice = voices.frs
  private gear = 0
  private lastShift = -1

  select(spec: Vehicle) {
    this.voice = voices[spec.id]
    this.gear = 0
    this.lastShift = -1
    this.nodes?.tune(this.voice)
  }

  unlock() {
    if (typeof AudioContext === 'undefined') return
    if (!this.nodes) {
      this.nodes = engineGraph(new AudioContext())
      this.nodes.tune(this.voice)
      // A hidden tab can stop receiving animation frames before its next update.
      const { ctx, master } = this.nodes
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) master.gain.setTargetAtTime(0, ctx.currentTime, 0.025)
      })
    }
    const { ctx } = this.nodes
    if (ctx.state !== 'running') void ctx.resume().catch(() => {})
  }

  update(speed: number, gas: boolean, drift: number, paused: boolean) {
    if (!this.nodes) return
    const { ctx, master, exhaust, intake, engine, rotor, whine, road, squeal, tires } = this.nodes
    const now = ctx.currentTime
    const v = Math.abs(speed)
    const ramp = (p: AudioParam, to: number, tau = 0.06) => p.setTargetAtTime(to, now, tau)
    ramp(master.gain, this.muted || paused || document.hidden ? 0 : 0.7, 0.025)
    // Fade the old powertrain out in the garage before a new one can take over.
    if (paused) {
      ramp(engine, 0, 0.025)
      ramp(whine, 0, 0.025)
      ramp(tires, 0, 0.025)
      ramp(road, 0, 0.025)
      return
    }

    const voice = this.voice
    const throttle = gas || speed < -0.5
    if (voice.motor !== undefined) {
      // Direct drive follows road speed continuously, including during regen.
      ramp(rotor.frequency, 65 + v * voice.motor, 0.04)
      const level = ((throttle ? 0.054 : 0.015) * Math.min(v / 2, 1)) / (1 + v * 0.025)
      ramp(whine, voice.cylinders ? level * 0.6 : level)
    } else ramp(whine, 0)
    if (voice.cylinders) {
      let load = Number(throttle)
      let rpm: number
      if (voice.motor !== undefined) {
        // Hybrid e-CVT holds revs under load, then cuts the engine on lift.
        load = gas && speed > 2 ? Math.min(1, (speed - 2) / 5) : 0
        rpm = 1150 + load * Math.min(3900, 1900 + v * 85)
      } else {
        const { first, limit } = voice
        const previous = this.gear
        this.gear = gearIndex(first, speed, previous)
        if (this.gear > previous) this.lastShift = now
        if (now - this.lastShift < 0.105) load = 0
        const revs = v / (first * ratios[this.gear])
        rpm = Math.min(limit, 830 + revs * (limit - 1180) + load * (420 + drift * 540))
      }
      ramp(exhaust.frequency, (rpm * voice.cylinders) / 240, 0.075)
      ramp(intake.frequency, 140 + rpm * voice.tone * (0.123 + 0.21 * load))
      ramp(engine, voice.motor ? 0.075 * load : 0.055 + 0.072 * load + rpm * 0.000007)
    } else ramp(engine, 0)
    ramp(road, Math.min(0.31, v * 0.007))
    ramp(squeal.frequency, 1080 + v * 14 - drift * 270)
    ramp(tires, Math.sqrt(drift) * 0.72, 0.045)
  }

  passBy(field: { level: number; pan: number; approach: number }) {
    if (!this.nodes) return
    const { ctx, traffic, pass, pan } = this.nodes
    const t = ctx.currentTime
    traffic.setTargetAtTime(0.135 * field.level, t, 0.09)
    pass.frequency.setTargetAtTime(715 + 250 * field.approach, t, 0.085)
    pan.pan.setTargetAtTime(field.pan, t, 0.08)
  }

  rail(
    field: { level: number; pitch: number; rolling: number; door: number },
    preview: boolean,
    stopped: boolean,
  ) {
    if (!this.nodes) return
    const { ctx, master, traffic, traction, trainMotor, wheels, air } = this.nodes
    const t = ctx.currentTime
    if (preview) {
      master.gain.setTargetAtTime(stopped || this.muted || document.hidden ? 0 : 0.7, t, 0.045)
      traffic.setTargetAtTime(0, t, 0.06)
    }
    traction.frequency.setTargetAtTime(64 + field.pitch * 11.6, t, 0.09)
    trainMotor.setTargetAtTime(0.032 * field.level, t, 0.12)
    wheels.setTargetAtTime(0.45 * field.rolling, t, 0.095)
    air.setTargetAtTime(0.08 * field.rolling + 0.11 * field.door, t, 0.06)
  }

  bump() {
    if (!this.nodes) return
    const { ctx, thud } = this.nodes
    const now = ctx.currentTime
    thud.cancelScheduledValues(now)
    thud.setTargetAtTime(1.65, now, 0.003)
    thud.setTargetAtTime(0, now + 0.012, 0.056)
  }
}
