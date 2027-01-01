import { clamp, dt, type Controls } from './drive.ts'

// A frame can contain zero, one or several full physics steps. Accumulate
// fractional ticks and tolerate rounding at exact frame boundaries.
export class DriveClock {
  private fraction = 0

  ticks(elapsed: number) {
    // Keep real time through slow renders. A visible tab that freezes for
    // over half a second still has a bounded recovery (60 collision steps).
    // Blur and map/garage pauses reset the frame timestamp in main.
    this.fraction += clamp(elapsed, 0, 0.5) / dt
    const whole = Math.floor(this.fraction + 1e-9)
    this.fraction -= whole
    return whole
  }
}

export interface GamepadActions {
  camera: () => void
  map: () => void
  reset: (home: boolean) => void
  assists: () => void
  manual?: boolean
  shiftUp?: () => void
  shiftDown?: () => void
}

function axis(value: number, dead: number) {
  return Math.sign(value) * clamp((Math.abs(value) - dead) / (1 - dead), 0, 1)
}

const prevButtons = new Set<number>()
function edge(pad: Gamepad, index: number) {
  const down = !!pad.buttons[index]?.pressed
  const key = pad.index * 32 + index
  const triggered = down && !prevButtons.has(key)
  if (down) prevButtons.add(key)
  else prevButtons.delete(key)
  return triggered
}

// Standard mapping only. Left stick steer, RT gas, LT brake/reverse,
// A/B handbrake, Y camera, Start map.
// Auto mode: LB/Select reset, RB assists toggle.
// Manual mode: LB shift down, RB shift up, X clutch, D-pad Up assists, Select reset.
// Preserve digital precedence and the exact keyboard/touch shape when no
// controller is active.
export function withGamepad(digital: Controls, actions?: GamepadActions): Controls {
  if (typeof navigator === 'undefined' || !navigator.getGamepads || !document.hasFocus() || document.hidden) {
    return digital
  }
  let pads
  try {
    pads = navigator.getGamepads()
  } catch {
    return digital // Some embedded browsers restrict the Gamepad API.
  }
  for (const pad of pads) {
    if (!pad?.connected || pad.mapping !== 'standard') continue
    const manual = !!actions?.manual
    if (actions) {
      if (edge(pad, 3)) actions.camera()
      if (edge(pad, 9)) actions.map()
      if (manual) {
        if (edge(pad, 4)) actions.shiftDown?.()
        if (edge(pad, 5)) actions.shiftUp?.()
        if (edge(pad, 12)) actions.assists()
        if (edge(pad, 8)) actions.reset(false)
      } else {
        if (edge(pad, 8) || edge(pad, 4)) actions.reset(false)
        if (edge(pad, 5)) actions.assists()
      }
    }
    const stick = axis(pad.axes[0] ?? 0, 0.1)
    const throttle = axis(pad.buttons[7]?.value ?? 0, 0.04)
    const pressure = axis(pad.buttons[6]?.value ?? 0, 0.04)
    const hand = !!(pad.buttons[0]?.pressed || pad.buttons[1]?.pressed)
    const clutch = manual && !!pad.buttons[2]?.pressed
    if (!(stick || throttle || pressure || hand || clutch)) continue
    const input = { ...digital }
    if (!input.steer) input.steer = stick * (0.6 + 0.4 * stick * stick)
    if (!input.gas && !input.brake) {
      if (pressure) {
        input.brake = true
        input.pressure = pressure
      } else if (throttle) {
        input.gas = true
        input.throttle = throttle
      }
    }
    if (hand) input.hand = true
    if (clutch) input.clutch = true
    return input
  }
  return digital
}
