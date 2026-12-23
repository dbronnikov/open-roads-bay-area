import './mapPanel.css'

// These icons are decorative. The game keeps the full, searchable name on
// every result button, even when the map itself uses an abbreviated label.
const paths = {
  Fuel: 'M3 21h12M5 21V5a2 2 0 0 1 2-2h5a2 2 0 0 1 2 2v16M5 10h9m0 3h1a2 2 0 0 1 2 2v2a2 2 0 0 0 4 0V8l-4-4m1 1v4h3',
  Centers: 'M2 21h20M4 21V7h7v14m0-18h8v18M7 11h1m-1 4h1m6-8h2m-2 4h2m-2 4h2',
  Food: 'M4 3v6a3 3 0 0 0 6 0V3M7 3v18M19 3c-3 1-5 5-5 10h5m0-10v18',
  Shops: 'M5 7h14l1 14H4L5 7Zm4 2V6a3 3 0 0 1 6 0v3',
  More: 'M5 11a1 1 0 1 0 0 2 1 1 0 1 0 0-2Zm7 0a1 1 0 1 0 0 2 1 1 0 1 0 0-2Zm7 0a1 1 0 1 0 0 2 1 1 0 1 0 0-2Z',
  place: 'M12 22S4 14 4 9a8 8 0 1 1 16 0c0 5-8 13-8 13Zm0-16a3 3 0 1 0 0 6 3 3 0 1 0 0-6Z',
  street: 'M8 4 3 20M16 4l5 16M12 4v3m0 4v2m0 4v3',
  hill: 'M2 19 11 4l5 9 2-3 5 9ZM8 10l3 2 3-2',
  car: 'M3 18v-6l3-7h12l3 7v6H3Zm0-7h18M6 15h2m8 0h2M5 18v2m14-2v2',
  rail: 'M5 15V6c0-4 14-4 14 0v9a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2Zm0-5h14M8 14h1m6 0h1M8 17l-3 4m11-4 3 4',
  turn: 'm12 2 10 10-10 10L2 12Zm-4 13v-4h8m-3-3 3 3-3 3',
  up: 'm6 15 6-6 6 6',
}
export function mapIcon(key: keyof typeof paths) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  const path = document.createElementNS(svg.namespaceURI, 'path')
  path.setAttribute('d', paths[key])
  svg.append(path)
  return svg
}

export function resultIcon(name: string, landmark: boolean, category?: keyof typeof paths) {
  if (!landmark) return mapIcon('street')
  if (category && category !== 'More') return mapIcon(category)
  if (/^Sierra |^Felter |Park$/.test(name)) return mapIcon('hill')
  if (/Garage/.test(name)) return mapIcon('car')
  if (/^I-\d|^CA-\d|Ramp$/.test(name)) return mapIcon('street')
  if (/BART|Light Rail|Freight Yard/.test(name)) return mapIcon('rail')
  return mapIcon(name === 'Great Mall' ? 'Shops' : 'place')
}

// A single Tab stop for the directory keeps the destination actions within
// reach even when every street is listed. Enter still accepts the first hit.
export function directoryKeys(search: HTMLInputElement, results: HTMLElement) {
  function move(target?: Element | null) {
    if (!(target instanceof HTMLButtonElement)) {
      search.focus()
      return
    }
    results.querySelector('button[tabindex="0"]')?.setAttribute('tabindex', '-1')
    target.tabIndex = 0
    target.focus({ preventScroll: true })
    target.scrollIntoView({ block: 'nearest' })
  }
  search.addEventListener('keydown', e => {
    if (e.isComposing || e.altKey || e.ctrlKey || e.metaKey) return
    if (e.key === 'Enter') results.querySelector('button')?.click()
    else if (e.key === 'ArrowDown') move(results.querySelector('button'))
    else return
    e.preventDefault()
  })
  results.addEventListener('keydown', e => {
    if (!(e.target instanceof HTMLButtonElement)) return
    const buttons = Array.from(results.querySelectorAll('button'))
    const i = buttons.indexOf(e.target)
    if (e.key === 'ArrowDown') move(buttons[Math.min(buttons.length - 1, i + 1)])
    else if (e.key === 'ArrowUp') move(buttons[i - 1])
    else if (e.key === 'Home') move(buttons[0])
    else if (e.key === 'End') move(buttons.at(-1))
    else return
    e.preventDefault()
  })
}

export function mapDrawer(summary: HTMLElement, searching: (open: boolean) => void) {
  const handle = document.createElement('button')
  handle.id = 'mapBrowse'
  handle.type = 'button'
  handle.setAttribute('aria-controls', 'matches')
  handle.append('Destinations', mapIcon('up'))
  summary.before(handle)
  let swiped = false
  handle.onclick = e => {
    if (!swiped || !e.detail) searching(handle.getAttribute('aria-expanded') !== 'true')
  }
  // Keep sheet swipes off the scrolling list and the map's pinch surface.
  let start = 0
  handle.onpointerdown = e => {
    if (!e.isPrimary) return
    swiped = false
    handle.setPointerCapture(e.pointerId)
    start = e.clientY
  }
  handle.onpointerup = e => {
    if (!handle.hasPointerCapture(e.pointerId)) return
    const delta = e.clientY - start
    if (Math.abs(delta) < 20) return
    swiped = true
    searching(delta < 0)
  }
  return handle
}
