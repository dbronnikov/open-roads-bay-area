import { gearIndex, shaftRPM, voiceFor, type Voice } from './powertrain'
import type { Vehicle } from './vehicles'

const unit = (value: number) => Math.min(1, Math.max(0, value))
const smooth = (x: number) => unit(x) ** 2 * (3 - 2 * unit(x))
type Ice = NonNullable<Voice['ice']>

export interface SimAudioState {
  rpm: number
  gear: number
  load: number
  shiftCut: boolean
  revBlip?: boolean
  revLimiter?: boolean
}

// Fourier sum of one complete 720° cycle. Ignitions are equally spaced.
// Pulse strength models how much of each runner/bank reaches the listener.
// A second, shorter pulse train excites a separate intake resonance.
function cycle(ctx: BaseAudioContext, ice: Ice, intake: boolean) {
  const re = new Float32Array(97), im = new Float32Array(97)
  const n = ice.pulses.length
  for (let h = 1; h < re.length; h++) {
    const order = h / n
    const width = intake ? 7 : 1.5 + ice.edge * 4.8
    const [half, firing, third, second, triple, fourth] = ice.orders
    const response = order === .5 ? half : order === 1 ? firing : order === 1.5 ? third :
      order === 2 ? second : order === 3 ? triple : order === 4 ? fourth : order < 2 ? 1.45 : .78
    const spectrum = Math.exp(-order / width) / Math.pow(1 + order, intake ? .22 : .54)
    for (let i = 0; i < n; i++) {
      const pulse = ice.pulses[i]
      const lag = (pulse - 1) * (intake ? -.081 : .098)
      const phase = 2 * Math.PI * order * (i + lag) + (intake ? .41 : .11) * order ** 1.47
      const weight = spectrum * response * (intake ? 1.35 - .76 * pulse : pulse)
      re[h] += weight * Math.cos(phase)
      im[h] += weight * Math.sin(phase)
    }
  }
  return ctx.createPeriodicWave(re, im)
}

// One persistent signal graph for the active car. No audio-rate JS,
// worklet, sample fetch or per-frame node creation.
export function powertrainAudio(ctx: BaseAudioContext, master: GainNode, noise: AudioBufferSourceNode) {
  function filter(type: BiquadFilterType, frequency: number, q: number) {
    const f = ctx.createBiquadFilter()
    f.type = type
    f.frequency.value = frequency
    f.Q.value = q
    return f
  }
  function level(src: AudioNode, dst: AudioNode) {
    const g = ctx.createGain()
    g.gain.value = 0
    src.connect(g)
    g.connect(dst)
    return g.gain
  }
  const cabin = filter('lowpass', 9200, -3)
  const bus = level(cabin, master)
  const tail = ctx.createOscillator(), ports = ctx.createOscillator()
  const body = filter('peaking', 180, 1.25)
  body.gain.value = 5
  const pipe = filter('lowpass', 640, -3)
  tail.connect(body).connect(pipe)
  const exhaust = level(pipe, cabin)
  const chamber = filter('bandpass', 720, 1.3)
  ports.connect(chamber)
  const reflection = ctx.createDelay(.01)
  const reflected = level(ports, reflection)
  reflection.connect(chamber)

  const wobble = filter('lowpass', 18, -4)
  const variation = ctx.createGain()
  variation.gain.value = 0
  noise.connect(wobble).connect(variation)
  variation.connect(tail.detune)
  variation.connect(ports.detune)
  const rush = filter('bandpass', 520, .86)
  const breath = ctx.createGain()
  noise.connect(rush).connect(breath)
  tail.connect(breath.gain)
  const texture = filter('lowpass', 92, -4)
  const flutter = ctx.createGain()
  noise.connect(texture).connect(flutter)
  const throat = ctx.createGain()
  chamber.connect(throat)
  flutter.connect(throat.gain)
  const induction = level(throat, cabin)
  const air = level(breath, cabin)
  const impeller = filter('bandpass', 1350, 1.8)
  noise.connect(impeller)
  const boost = level(impeller, cabin)
  const primary = ctx.createOscillator(), secondary = ctx.createOscillator()
  const rotor = level(primary, cabin), mesh = level(secondary, cabin)
  for (const osc of [tail, ports, primary, secondary]) osc.start()
  let spec: Vehicle, voice: Voice, gear = 0
  let shiftTime = -1, previous = -1, pedal = 0, spool = 0, release = 0, running = false
  const gains = [exhaust, induction, air, boost, rotor, mesh]
  function reset() {
    const t = ctx.currentTime
    gear = pedal = release = spool = 0
    previous = shiftTime = -1
    running = false
    for (const g of gains) g.setTargetAtTime(0, t, .012)
    bus.setTargetAtTime(0, t, .012)
  }
  function select(next: Vehicle) {
    reset()
    spec = next
    voice = voiceFor(next)
    if (voice.ice) {
      tail.setPeriodicWave(cycle(ctx, voice.ice, false))
      ports.setPeriodicWave(cycle(ctx, voice.ice, true))
      const ice = voice.ice
      body.frequency.value = ice.body
      reflection.delayTime.value = 1.35 / ice.box
      reflected.value = .36 + .22 * ice.edge
      flutter.gain.value = 5.3 + 5 * ice.wobble
    }
    if (voice.motor) {
      const edge = voice.motor.edge
      primary.setPeriodicWave(ctx.createPeriodicWave(new Float32Array(5), new Float32Array([0,1,edge,.065,edge*.32])))
    }
  }
  function update(speed: number, throttle: number, brake: number, inside: boolean, real?: SimAudioState) {
    const now = ctx.currentTime
    const ramp = (p: AudioParam, value: number, tau = .043) => p.setTargetAtTime(value, now, tau)
    const pitchAt = (p: AudioParam, hz: number, tau: number) =>
      fresh ? p.setValueAtTime(hz, now) : ramp(p, hz, tau)
    const fresh = previous < 0
    const elapsed = fresh ? 0 : Math.min(.5, Math.max(0, now - previous))
    const v = Math.abs(speed)
    const { ice, motor, box } = voice
    let load: number, cut: boolean, blip = false, limiter = false
    if (real) {
      load = unit(real.load)
      const index = Math.max(0, real.gear - 1)
      if (previous >= 0 && index > gear && real.gear > 0) shiftTime = now
      gear = index
      cut = real.shiftCut
      blip = !!real.revBlip
      limiter = !!real.revLimiter
    } else {
      load = unit(throttle)
      const index = gearIndex(spec, speed, gear)
      if (previous >= 0 && index > gear) shiftTime = now
      gear = index
      cut = now - shiftTime < .095
    }
    previous = now
    const limCut = limiter && Math.sin(now * 14 * Math.PI * 2) < 0
    const demand = (cut && !blip) || limCut ? 0 : blip ? Math.max(load, .85) : load
    release = Math.max(0, release * Math.exp(-elapsed * 6), pedal - demand)
    pedal = demand
    ramp(cabin.frequency, inside ? 2450 : 9200, .09)
    ramp(bus, inside ? .78 : 1, .055)
    if (motor) {
      const regen = load ? 0 : unit(.48 + .52 * brake)
      const torque = load + motor.regen * regen
      const pitch = v * motor.hzPerMps
      const level = motor.level * (.08 + torque) * smooth(v / 3.5) / (1 + v * .013)
      pitchAt(primary.frequency, pitch, .034)
      pitchAt(secondary.frequency, pitch * motor.pair, .034)
      ramp(rotor, level)
      ramp(mesh, level * (.18 + .31 * load))
    }
    if (!ice) return
    let rpm: number
    if (real) {
      if (!box) {
        if (!running && v > 2 && (load > .48 || (v > 12 && load > .17))) running = true
        if (v < 1 || load < .08) running = false
      }
      rpm = Math.min(ice.limit, Math.max(ice.idle, real.rpm))
    } else if (box) {
      const clutch = 1 - smooth(v / 6)
      rpm = Math.max(shaftRPM(spec, speed, gear), ice.idle + 1150 * clutch * demand)
    } else {
      if (!running && speed > 2 && (load > .48 || (speed > 12 && load > .17))) running = true
      if (speed < 1 || load < .08) running = false
      rpm = running ? ice.idle + demand * Math.min(ice.limit - ice.idle, 1800 + v * 105) : ice.idle
    }
    const r = rpm / ice.limit
    const lit = box || running ? ice.trim : 0
    const coast = (1 - demand) * smooth(v / 9)
    const cam = ice.cam ? .55 + .74 * smooth((rpm - ice.cam + 180) / 360) * demand : 1
    const bypass = ice.bypass ? demand * smooth((rpm - ice.bypass + 350) / 700) : 0
    const response = box ? (blip ? .024 : cut || limiter ? .028 : .052) : .24
    pitchAt(tail.frequency, rpm / 120, response)
    pitchAt(ports.frequency, rpm / 120, response)
    ramp(variation.gain, 510 + ice.wobble * 1850 * (1 - r) ** 2 + (limiter ? 420 : 0))
    ramp(pipe.frequency, 175 + (290 + 1620 * ice.edge + 980 * bypass) * r * (.58 + .56 * demand) + 180 * release + (blip ? 320 : 0))
    ramp(exhaust, lit * (.103 + r * .059 + .09 * demand + .067 * bypass + (blip ? .065 : 0) - coast * .051 - (limCut ? .075 : 0)) * (inside ? .85 : 1), limiter ? .012 : .028)
    ramp(chamber.frequency, ice.box * (.78 + .38 * r) * cam)
    ramp(induction, lit * ice.draw * cam * (.023 + (.18 + .26 * r) * demand + (blip ? .09 : 0)) * (inside ? 1.21 : 1), .028)
    ramp(rush.frequency, 235 + ice.edge * (380 + 1250 * r))
    ramp(air, lit * (.047 + .205 * demand * r + .13 * release + .054 * coast + (blip ? .11 : 0)))
    if (ice.turbo) {
      const target = demand * smooth((rpm - 1450) / 2100)
      spool += (target - spool) * (1 - Math.exp(-elapsed * (target > spool ? 4.7 : 7)))
      ramp(impeller.frequency, 880 + 1510 * spool)
      ramp(boost, ice.turbo * spool * (.165 + .34 * release))
    }
  }
  return { select, reset, update }
}
