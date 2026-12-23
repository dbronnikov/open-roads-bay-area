import './driveMenu.css'
import markup from './driveMenu.html?raw'
import type { Car } from './drive'
import { el } from './hud'
import type { Motor } from './sound'

type Actions = {
  freeze: () => void
  pause: (map: boolean) => void
  garage: () => void
  audio: () => void
  feel: () => 'road' | 'classic'
  toggleFeel: () => void
  size: HTMLDialogElement
}

export function driveMenu(car: Car, sound: Motor, actions: Actions) {
  const template = document.createElement('template')
  template.innerHTML = markup
  const { content } = template
  const dialog = content.querySelector('dialog')!
  el('hud').append(content.querySelector('#driveOpen')!)
  el('resume').before(content.querySelector('#driveHelp')!)
  document.body.append(dialog)

  const tabs = Array.from(dialog.querySelectorAll<HTMLButtonElement>('[role=tab]'))
  function select(tab: HTMLElement) {
    for (const button of tabs) {
      const active = button === tab
      button.tabIndex = active ? 0 : -1
      button.setAttribute('aria-selected', String(active))
      el(button.getAttribute('aria-controls')!).hidden = !active
    }
    dialog.querySelector('.driveBindings')!.scrollTop = 0
  }
  tabs.forEach((tab, i) => {
    tab.onclick = () => select(tab)
    tab.onkeydown = (event) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return
      const index = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: -1 }[event.key]
      if (index === undefined) return
      event.preventDefault()
      const next = tabs[(index + tabs.length) % tabs.length]
      select(next)
      next.focus()
    }
  })
  function soundState() {
    el('driveSound').setAttribute('aria-checked', String(!sound.muted))
    el('driveSound').querySelector('span')!.textContent = sound.muted ? 'Off' : 'On'
  }
  function feelState() {
    const road = actions.feel() === 'road'
    el('driveFeel').setAttribute('aria-checked', String(road))
    el('driveFeel').querySelector('span')!.textContent = road ? 'Road' : 'Classic'
  }
  function sizeState() {
    el('driveSize').querySelector('span')!.textContent =
      document.documentElement.dataset.touchSize === 'large' ? 'Large' : 'Default'
  }
  const onMap = () => !el('pause').hidden
  function open() {
    sound.unlock()
    actions.freeze()
    el('driveCar').textContent = car.spec.make + ' ' + car.spec.model
    el('driveStreet').textContent = el('street').textContent
    el('driveGarage').querySelector('span')!.textContent = car.handling === 'sim' ? 'Sim' : 'Arcade'
    soundState()
    feelState()
    sizeState()
    select(el(document.documentElement.classList.contains('touch-ui') ? 'driveTouch' : 'driveKeys'))
    dialog.showModal()
    dialog.scrollTop = 0
  }
  // When layered on the map, leave its search, selection and zoom intact.
  function exit(map: boolean) {
    dialog.close()
    if (!map || !onMap()) actions.pause(map)
  }
  dialog.oncancel = (e) => {
    e.preventDefault()
    exit(onMap())
  }
  el('driveOpen').onclick = el('driveHelp').onclick = open
  // A second thumb can pause while the primary touch is on a pedal.
  // Browsers only synthesize a click for the primary pointer.
  el('driveOpen').onpointerup = (e) => {
    if (e.pointerType === 'touch' && !e.isPrimary &&
        el('driveOpen').contains(document.elementFromPoint(e.clientX, e.clientY))) open()
  }
  el('driveResume').onclick = () => exit(false)
  el('driveMap').onclick = () => exit(true)
  el('driveSound').onclick = () => {
    actions.audio()
    soundState()
  }
  el('driveFeel').onclick = () => {
    actions.toggleFeel()
    feelState()
  }
  el('driveGarage').onclick = actions.garage
  el('driveSize').onclick = () => actions.size.showModal()
  actions.size.addEventListener('close', sizeState)
  dialog.onkeydown = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    const action = { KeyM: 'driveMap', KeyF: 'driveSound', KeyG: 'driveGarage', KeyP: 'driveResume' }[e.code]
    if (!action) return
    e.preventDefault()
    e.stopPropagation()
    if (!e.repeat) el(action).click()
  }
  return { dialog, open }
}
