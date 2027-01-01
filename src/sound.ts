import { defaultVehicle, type Vehicle } from './vehicles'
import { powertrainAudio, type SimAudioState } from './powertrainAudio'
import type { SurfaceKind, Weather } from './surfacePhysics'
export { gearLabel } from './powertrain'

// All signals are local. Keep one graph alive and ramp its parameters between frames.
function engineGraph(ctx: AudioContext) {
  const noise = ctx.createBufferSource()
  const samples = ctx.sampleRate * 3
  const buffer = ctx.createBuffer(1, samples, ctx.sampleRate)
  const out = buffer.getChannelData(0)
  let seed = 171
  for (let i = 0; i < samples; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    out[i] = seed / 2147483648 - 1
  }
  noise.buffer = buffer
  noise.loop = true
  const master = ctx.createGain()
  master.gain.value = 0
  master.connect(ctx.destination)
  function filter(input: AudioNode, type: BiquadFilterType, frequency: number, q: number) {
    const node = ctx.createBiquadFilter()
    node.type = type
    node.frequency.value = frequency
    node.Q.value = q
    input.connect(node)
    return node
  }
  function level(input: AudioNode, output: AudioNode = master) {
    const gain = ctx.createGain()
    input.connect(gain)
    gain.gain.value = 0
    gain.connect(output)
    return gain.gain
  }

  function wave(...partials: number[]) {
    return ctx.createPeriodicWave(new Float32Array(partials.length), new Float32Array(partials))
  }
  const engine = powertrainAudio(ctx, master, noise)
  const surface = ctx.createGain()
  surface.connect(master)
  const road = level(filter(noise, 'lowpass', 625, -4), surface)
  const wetHiss = level(filter(noise, 'highpass', 2400, 0.7), surface)
  const gravelRumble = level(filter(noise, 'bandpass', 260, 0.9), surface)
  const rainAmbient = level(filter(noise, 'bandpass', 1450, 0.45))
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
  const tires = level(squeal, surface)
  const thud = level(filter(noise, 'lowpass', 132, 7))
  noise.start()
  return {
    ctx,
    master,
    engine,
    surface: surface.gain,
    road,
    wetHiss,
    gravelRumble,
    rainAmbient,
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
  private spec = defaultVehicle

  select(spec: Vehicle) {
    this.spec = spec
    this.nodes?.engine.select(spec)
  }

  reset() {
    this.nodes?.engine.reset()
  }

  unlock() {
    if (typeof AudioContext === 'undefined') return
    if (!this.nodes) {
      this.nodes = engineGraph(new AudioContext())
      this.nodes.engine.select(this.spec)
      // A hidden tab can stop receiving animation frames before its next update.
      const { ctx, master } = this.nodes
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) master.gain.setTargetAtTime(0, ctx.currentTime, 0.02)
      })
    }
    const { ctx } = this.nodes
    if (ctx.state !== 'running') void ctx.resume().catch(() => {})
  }

  update(
    speed: number,
    gas: boolean,
    drift: number,
    paused: boolean,
    throttle = gas ? 1 : 0,
    brake = 0,
    cockpit = false,
    real?: SimAudioState,
    weather: Weather = 'dry',
    surfaceKind: SurfaceKind = 'asphalt',
  ) {
    if (!this.nodes) return
    const { ctx, master, engine, surface, road, wetHiss, gravelRumble, rainAmbient, squeal, tires } = this.nodes
    const now = ctx.currentTime
    const v = Math.abs(speed)
    const ramp = (p: AudioParam, to: number, tau = 0.06) => p.setTargetAtTime(to, now, tau)
    ramp(master.gain, this.muted || paused || document.hidden ? 0 : 0.7, 0.025)
    // Fade the old powertrain out in the garage before a new one can take over.
    if (paused) {
      engine.reset()
      ramp(tires, 0, 0.025)
      ramp(road, 0, 0.025)
      ramp(wetHiss, 0, 0.025)
      ramp(gravelRumble, 0, 0.025)
      ramp(rainAmbient, 0, 0.025)
      return
    }

    // The brake pedal drives reverse after the car has come to a stop.
    // Keep road and wind on their own bus when changing camera.
    engine.update(speed, speed < -0.1 ? brake : throttle, brake, cockpit, real)
    ramp(surface, cockpit ? 0.68 : 1, 0.085)
    ramp(road, Math.min(0.31, v * 0.007))
    const wetAsphalt = (weather === 'wet' || weather === 'rain') && surfaceKind === 'asphalt'
    ramp(wetHiss, wetAsphalt ? Math.min(0.18, v * (weather === 'rain' ? 0.0055 : 0.0038)) : 0, 0.09)
    ramp(gravelRumble, surfaceKind !== 'asphalt' ? Math.min(0.24, v * (surfaceKind === 'dirt' ? 0.0095 : 0.0075)) : 0, 0.08)
    ramp(rainAmbient, weather === 'rain' ? (cockpit ? 0.055 : 0.085) : 0, 0.14)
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
