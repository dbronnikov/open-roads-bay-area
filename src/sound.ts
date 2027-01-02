import { defaultVehicle, type Vehicle } from './vehicles'
import { powertrainAudio, type SimAudioState } from './powertrainAudio'
import type { SurfaceKind, Weather } from './surfacePhysics'
export { gearLabel } from './powertrain'

function smoothstep(edge0: number, edge1: number, x: number) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

export interface AmbientEnv {
  elevation: number
  x: number
  daylight: number
  night: number
}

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

  // Sparse rain-droplet micro-bursts for richer patter texture over steady rain wash.
  const dropBuffer = ctx.createBuffer(1, samples, ctx.sampleRate)
  const dropOut = dropBuffer.getChannelData(0)
  let dropSeed = 419
  const rand = () => {
    dropSeed = (Math.imul(dropSeed, 1664525) + 1013904223) >>> 0
    return dropSeed / 4294967296
  }
  const drops = 165
  for (let d = 0; d < drops; d++) {
    const start = Math.floor(rand() * samples)
    const decay = ctx.sampleRate * (0.0009 + rand() * 0.0026)
    const len = Math.min(Math.ceil(decay * 5), samples)
    const amp = 0.18 + rand() * 0.62
    for (let j = 0; j < len; j++) {
      const idx = (start + j) % samples
      dropOut[idx] += (rand() * 2 - 1) * amp * Math.exp(-j / decay)
    }
  }
  const droplets = ctx.createBufferSource()
  droplets.buffer = dropBuffer
  droplets.loop = true

  // Subtle organic chirp envelope (3 gentle groups per 2.4 s loop) for foothill crickets.
  const cricketLen = Math.round(ctx.sampleRate * 2.4)
  const cricketBuf = ctx.createBuffer(1, cricketLen, ctx.sampleRate)
  const cricketEnvData = cricketBuf.getChannelData(0)
  const groups: ReadonlyArray<readonly [number, number, number]> = [
    [0.14, 0.36, 9],
    [0.92, 0.32, 8],
    [1.76, 0.38, 10],
  ]
  for (const [startSec, durSec, pulses] of groups) {
    const s0 = Math.floor(startSec * ctx.sampleRate)
    const span = Math.floor(durSec * ctx.sampleRate)
    for (let j = 0; j < span && s0 + j < cricketLen; j++) {
      const u = j / span
      const groupEnv = Math.sin(Math.PI * u)
      const pulse = Math.pow(Math.max(0, Math.sin(Math.PI * u * pulses)), 2)
      cricketEnvData[s0 + j] += groupEnv * pulse
    }
  }
  const cricketEnv = ctx.createBufferSource()
  cricketEnv.buffer = cricketBuf
  cricketEnv.loop = true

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
  // Shared cabin lowpass damps both rain wash and droplet texture realistically in cockpit mode.
  const rainBus = ctx.createBiquadFilter()
  rainBus.type = 'lowpass'
  rainBus.frequency.value = 9500
  rainBus.Q.value = 0.65
  rainBus.connect(master)
  const rainAmbient = level(filter(noise, 'bandpass', 1450, 0.45), rainBus)
  const rainDropFilter = filter(droplets, 'bandpass', 4200, 0.65)
  const rainPatter = level(rainDropFilter, rainBus)
  // Ultra-subtle distant valley traffic murmur (cascaded lowpass to avoid mid/high hiss).
  const urbanHum = level(filter(filter(noise, 'lowpass', 135, 0.6), 'lowpass', 95, 0.7))
  // Gentle LFO-modulated foothill canyon wind.
  const windFilter = filter(noise, 'bandpass', 370, 1.15)
  const windLfo = ctx.createOscillator()
  windLfo.type = 'sine'
  windLfo.frequency.value = 0.13
  const windLfoDepth = ctx.createGain()
  windLfoDepth.gain.value = 120
  windLfo.connect(windLfoDepth)
  windLfoDepth.connect(windFilter.frequency)
  const windAmp = ctx.createGain()
  windAmp.gain.value = 0.72
  const windAmpLfo = ctx.createOscillator()
  windAmpLfo.type = 'sine'
  windAmpLfo.frequency.value = 0.08
  const windAmpDepth = ctx.createGain()
  windAmpDepth.gain.value = 0.28
  windAmpLfo.connect(windAmpDepth)
  windAmpDepth.connect(windAmp.gain)
  windFilter.connect(windAmp)
  const foothillWind = level(windAmp)
  // Tasteful dusk/night cricket shimmer (two gently detuned carriers shaped by cricketEnv).
  const cricketMix = ctx.createGain()
  cricketMix.gain.value = 0.5
  const cricketA = ctx.createOscillator()
  cricketA.type = 'sine'
  cricketA.frequency.value = 3980
  const cricketB = ctx.createOscillator()
  cricketB.type = 'sine'
  cricketB.frequency.value = 4009
  cricketA.connect(cricketMix)
  cricketB.connect(cricketMix)
  const cricketGate = ctx.createGain()
  cricketGate.gain.value = 0
  cricketEnv.connect(cricketGate.gain)
  cricketMix.connect(cricketGate)
  const crickets = level(cricketGate)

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
  windLfo.start()
  windAmpLfo.start()
  cricketA.start()
  cricketB.start()
  cricketEnv.start()
  droplets.start()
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
    rainBus,
    rainAmbient,
    rainDropFilter,
    rainPatter,
    urbanHum,
    windFilter,
    foothillWind,
    crickets,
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
      const { ctx, master, rainAmbient, rainPatter, urbanHum, foothillWind, crickets } = this.nodes
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
          const t = ctx.currentTime
          master.gain.setTargetAtTime(0, t, 0.02)
          rainAmbient.setTargetAtTime(0, t, 0.02)
          rainPatter.setTargetAtTime(0, t, 0.02)
          urbanHum.setTargetAtTime(0, t, 0.02)
          foothillWind.setTargetAtTime(0, t, 0.02)
          crickets.setTargetAtTime(0, t, 0.02)
        }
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
    env?: AmbientEnv,
  ) {
    if (!this.nodes) return
    const {
      ctx,
      master,
      engine,
      surface,
      road,
      wetHiss,
      gravelRumble,
      rainBus,
      rainAmbient,
      rainDropFilter,
      rainPatter,
      urbanHum,
      windFilter,
      foothillWind,
      crickets,
      squeal,
      tires,
    } = this.nodes
    const now = ctx.currentTime
    const v = Math.abs(speed)
    const ramp = (p: AudioParam, to: number, tau = 0.06) => p.setTargetAtTime(to, now, tau)
    const silenced = this.muted || paused || document.hidden
    ramp(master.gain, silenced ? 0 : 0.7, 0.025)
    // Fade the old powertrain out in the garage before a new one can take over.
    if (paused) {
      engine.reset()
      ramp(tires, 0, 0.025)
      ramp(road, 0, 0.025)
      ramp(wetHiss, 0, 0.025)
      ramp(gravelRumble, 0, 0.025)
      ramp(rainAmbient, 0, 0.025)
      ramp(rainPatter, 0, 0.025)
      ramp(urbanHum, 0, 0.025)
      ramp(foothillWind, 0, 0.025)
      ramp(crickets, 0, 0.025)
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
    const raining = weather === 'rain' && !silenced
    ramp(rainBus.frequency, cockpit ? 1150 : 9500, 0.09)
    ramp(rainDropFilter.frequency, cockpit ? 1550 : 4200, 0.09)
    ramp(rainAmbient, raining ? (cockpit ? 0.055 : 0.085) : 0, 0.14)
    ramp(rainPatter, raining ? (cockpit ? 0.055 : 0.105) : 0, 0.14)
    if (env && !silenced) {
      const foothill = Math.max(smoothstep(1150, 1350, env.x), smoothstep(24, 52, env.elevation))
      const urban = 1 - foothill
      const ridge = smoothstep(45, 220, env.elevation)
      const daylight = Math.max(0, Math.min(1, env.daylight))
      const night = Math.max(0, Math.min(1, env.night))
      const dusk = 1 - smoothstep(0.18, 0.65, daylight)
      const nightBoost = 0.78 + 0.22 * night
      const cricketWeather = weather === 'rain' ? 0 : weather === 'wet' ? 0.35 : 1
      ramp(urbanHum, urban * (0.017 + 0.007 * daylight) * (cockpit ? 0.5 : 1) * (weather === 'rain' ? 0.6 : 1), 0.28)
      ramp(windFilter.frequency, cockpit ? 260 : 370 + ridge * 95, 0.24)
      ramp(foothillWind, foothill * (0.024 + ridge * 0.018) * (cockpit ? 0.42 : 1) * (weather === 'rain' ? 1.15 : 1), 0.28)
      ramp(crickets, foothill * dusk * nightBoost * cricketWeather * (cockpit ? 0.22 : 1) * 0.011, 0.32)
    } else {
      ramp(urbanHum, 0, 0.12)
      ramp(foothillWind, 0, 0.12)
      ramp(crickets, 0, 0.12)
    }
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
