import './touch-pads.css'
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

let zoomLocked = false
export function lockTouchViewportZoom() {
  if (zoomLocked) return
  zoomLocked = true
  const isTouchUi = () => document.documentElement.classList.contains('touch-ui')
  const blockZoom = (e: Event) => {
    if (isTouchUi()) e.preventDefault()
  }
  document.addEventListener('gesturestart', blockZoom, { passive: false })
  document.addEventListener('gesturechange', blockZoom, { passive: false })
  document.addEventListener('gestureend', blockZoom, { passive: false })
  document.addEventListener(
    'touchmove',
    (e) => {
      if (isTouchUi() && e.touches.length > 1) e.preventDefault()
    },
    { passive: false },
  )
}

type Actions = {
  unlock: () => void
  reset: (home: boolean) => void
  camera: () => void
  sound: () => void
  size: () => void
  restartTrial: () => void
  exitTrial: () => void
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
  // Secondary fingers do not reliably produce a click. Use the same
  // captured-pointer path for timed actions as for the driving controls.
  const tools = new Map<HTMLElement, (held: number) => void>([
    [el('nav'), actions.map],
    [el('resetPad'), (held) => actions.reset(held >= 720)],
    [el('cameraPad'), actions.camera],
    [el('soundPad'), actions.sound],
    [el('sizePad'), actions.size],
    [el('raceRestart'), actions.restartTrial],
    [el('raceQuit'), actions.exitTrial],
  ])
  function action(button: HTMLElement, held: number) {
    if (actions.ready()) tools.get(button)?.(held)
  }
  for (const button of [...buttons, ...tools.keys()]) {
    const tool = tools.has(button)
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

// Store the preference, not dimensions. CSS fits the same preset to the
// current viewport, including insets after rotation or browser bar changes.
export function touchSizePicker(resume: () => void) {
  const dialog = el('touchSize') as HTMLDialogElement
  const normal = el('sizeDefault')
  const large = el('sizeLarge')
  const key = 'milpitas.touchSize'
  function select(value: 'default' | 'large', save = true) {
    document.documentElement.dataset.touchSize = value
    normal.setAttribute('aria-pressed', String(value === 'default'))
    large.setAttribute('aria-pressed', String(value === 'large'))
    if (save) {
      try {
        localStorage.setItem(key, value)
      } catch {
        // When storage is disabled the selection still lasts for this drive.
      }
    }
  }
  let saved = null
  try {
    saved = localStorage.getItem(key)
  } catch {
    // Storage can be unavailable in embedded browsers.
  }
  select(saved === 'large' ? 'large' : 'default', false)
  normal.onclick = () => select('default')
  large.onclick = () => select('large')
  el('sizeDone').onclick = () => dialog.close()
  dialog.addEventListener('close', resume)
  return dialog
}
