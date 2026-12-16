import { el } from './hud'
import type { Controls } from './drive'

// Some tablets report a fine primary pointer when a mouse is attached.
// Also use the compact layout in narrow browser windows.
export function useTouchLayout() {
  return (
    navigator.maxTouchPoints > 0 ||
    matchMedia('(any-pointer: coarse), (max-width: 760px), (max-height: 495px)').matches
  )
}

type Actions = {
  unlock: () => void
  reset: (home: boolean) => void
  camera: () => void
  sound: () => void
  map: () => void
  ready: () => boolean
}
type Press = { source: HTMLElement; button: HTMLElement | null; at: number }
export function touchControls(actions: Actions) {
  const left = el('steerLeft'),
    right = el('steerRight'),
    gas = el('goPad'),
    brake = el('brakePad'),
    hand = el('driftPad')
  const buttons = [left, right, gas, brake, hand]
  const presses = new Map<number, Press>()
  const state: Controls = { gas: false, brake: false, hand: false, steer: 0 }
  const enabled = () => document.documentElement.classList.contains('touch-ui') && actions.ready()
  function sync() {
    const down = new Set<HTMLElement | null>()
    for (const press of presses.values()) down.add(press.button)
    state.steer = Number(down.has(right)) - Number(down.has(left))
    state.hand = down.has(hand)
    state.brake = down.has(brake)
    state.gas = down.has(gas) && !state.brake
    for (const button of buttons) button.classList.toggle('down', down.has(button))
  }
  function clear() {
    for (const { source } of presses.values()) source.classList.remove('down')
    presses.clear()
    sync()
  }
  const tools = [el('nav'), el('resetPad'), el('cameraPad'), el('soundPad')]
  function action(button: HTMLElement, held: number) {
    if (!actions.ready()) return
    if (button === tools[0]) actions.map()
    else if (button === tools[1]) actions.reset(held >= 720)
    else if (button === tools[2]) actions.camera()
    else if (button === tools[3]) actions.sound()
  }
  for (const button of [...buttons, ...tools]) {
    const tool = tools.includes(button)
    button.addEventListener('contextmenu', (e) => e.preventDefault())
    button.addEventListener('pointerdown', (e) => {
      if (!enabled() || e.button !== 0) return
      e.preventDefault()
      button.setPointerCapture(e.pointerId)
      presses.set(e.pointerId, { source: button, button, at: performance.now() })
      if (tool) button.classList.add('down')
      sync()
      actions.unlock()
    })
    button.addEventListener('pointermove', (e) => {
      const press = presses.get(e.pointerId)
      if (!press) return
      // Capture the pointer for a reliable release, but let a thumb change
      // direction or slide from gas to brake without lifting off the glass.
      const target = document.elementFromPoint(e.clientX, e.clientY)?.closest('button')
      let next: HTMLElement | null = null
      if (
        target &&
        target.parentElement === button.parentElement &&
        (tool ? target === button : buttons.includes(target))
      )
        next = target
      else if (!tool && press.button) {
        const r = press.button.getBoundingClientRect()
        if (
          e.clientX >= r.left - 12 &&
          e.clientX <= r.right + 12 &&
          e.clientY >= r.top - 18 &&
          e.clientY <= r.bottom + 18
        )
          next = press.button
      }
      if (press.button === next) return
      press.button = next
      if (tool) button.classList.toggle('down', next !== null)
      sync()
    })
    function finish(e: PointerEvent) {
      const press = presses.get(e.pointerId)
      if (!press) return
      presses.delete(e.pointerId)
      button.classList.remove('down')
      sync()
      if (e.type === 'pointerup' && enabled()) {
        // Audio on mobile Safari needs a completed touch gesture.
        actions.unlock()
        if (tool && press.button === button) action(button, performance.now() - press.at)
      }
    }
    for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
      button.addEventListener(name, finish)
    // Pointer-up handles taps even with a second thumb down. The browser
    // also sends a click for the primary contact, so don't apply it twice.
    if (tool)
      button.addEventListener('click', (e) => {
        if (e.detail === 0 || !document.documentElement.classList.contains('touch-ui')) action(button, 0)
      })
  }
  window.addEventListener('pagehide', clear)
  return { state, clear }
}
