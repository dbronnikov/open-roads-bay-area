import type { Car } from '../drive'
import { el } from '../hud'
import type { Terrain } from '../map'
import { vehicles, localOnly as localCar } from '../vehicles'
import { TIRE_COMPOUNDS } from '../tires'
import type { Course } from './course'
import type { RaceEntry } from './catalog'
import { exportGhost, importGhost, KEEP_PER_CAR, LocalBoard, type Ghost, type Score } from './records'
import { publicBoard } from './public'
import { profile } from './preview'
import type { PracticeFinish } from './practice'
import { rules } from './trial'
import {
  gapOutLimit,
  getTougeWin,
  isTougeCourse,
  pickRival,
  TOUGE_TIERS,
  type TougeDifficulty,
  type TougeResult,
} from './touge'

export function time(ms: number) {
  const n = Math.round(ms)
  return (
    Math.floor(n / 60000) +
    ':' +
    String(Math.floor(n / 1000) % 60).padStart(2, '0') +
    '.' +
    String(n % 1000).padStart(3, '0')
  )
}
export const delta = (ms: number) => (ms > 0 ? '+' : ms < 0 ? '−' : '±') + (Math.abs(ms) / 1000).toFixed(3)
const name = (id: string) => {
  const spec = vehicles.find((v) => v.id === id)!
  return [spec.year, spec.make, spec.model].join(' ')
}
const text = (id: string, value: string) => {
  el(id).textContent = value
}
const errorText = (error: unknown) => (error instanceof Error ? error.message : 'Local storage unavailable.')
const button = (id: string) => el(id) as HTMLButtonElement
const select = (id: string) => el(id) as HTMLSelectElement

export function racePanel(
  map: Terrain,
  entries: RaceEntry[],
  car: Car,
  testing: boolean,
  launch: (course: Course, best?: Score, ghost?: Ghost) => void,
  launchTouge: (course: Course, difficulty: TougeDifficulty) => void,
  leave: () => void,
  garage: () => void,
  unlocked: (course: Course) => boolean,
  directions: (course: Course) => void,
  prefetch?: (course: Course) => void,
) {
  const dialog = el('racePanel') as HTMLDialogElement
  const board = new LocalBoard()
  const selector = select('raceCourse')
  const storageKey = 'mah-race-course-v1'
  const climb = entries[0].course
  const km = (c: Course) => (c.length / 1000).toFixed(2) + ' km'
  const number = (n: number) => String(n).padStart(2, '0')
  let stored: string | null = null
  try { stored = localStorage.getItem(storageKey) } catch { /* Storage is optional. */ }
  let entry = entries.find(e => e.course.id === stored) ?? entries[0]
  let course = entry.course
  const localOnly = () => course !== climb
  const customTires = () => car.handling === 'sim' && !car.isStockTires()
  el('raceChooser').hidden = entries.length < 2
  for (const { course: c } of entries) selector.add(new Option(c.name, c.id))
  let format: 'trial' | 'touge' = 'trial'
  let difficulty: TougeDifficulty = 'touge'
  const formatBox = el('raceFormat')
  const tougeBox = el('tougeBox')
  const formatButtons = {
    trial: button('raceFormatTrial'),
    touge: button('raceFormatTouge'),
  }
  const tierButtons: Record<TougeDifficulty, HTMLButtonElement> = {
    street: button('tougeStreet'),
    touge: button('tougeTouge'),
    ace: button('tougeAce'),
  }
  function renderTougeBox() {
    const canTouge = isTougeCourse(course)
    if (!canTouge) format = 'trial'
    const isMenu = dialog.dataset.state === 'course'
    formatBox.hidden = !canTouge || !isMenu
    const tougeActive = canTouge && format === 'touge'
    formatButtons.trial.setAttribute('aria-pressed', String(!tougeActive))
    formatButtons.touge.setAttribute('aria-pressed', String(tougeActive))
    tougeBox.hidden = !tougeActive
    dialog.classList.toggle('tougeMode', tougeActive)
    for (const tier of ['street', 'touge', 'ace'] as const) {
      tierButtons[tier].setAttribute('aria-pressed', String(difficulty === tier))
    }
    const rival = pickRival(course.id, car.spec.id, difficulty)
    text('tougeRivalName', name(rival.id))
    text('tougeRivalMeta', [rival.engine, rival.power + ' hp', rival.drive].join(' · '))
    const gapRule = gapOutLimit(course)
    text('tougeRivalRule', 'Gap-out knockout at ' + gapRule + ' m · First across finish wins')
    const win = getTougeWin(course.id)
    text(
      'tougeBest',
      win
        ? 'Best cleared: ' + TOUGE_TIERS[win.bestTier].label + ' (+' + Math.round(win.bestMarginM) + ' m)'
        : 'Not cleared yet',
    )
    const locked = !unlocked(course)
    if (!locked && dialog.dataset.state === 'course') {
      text('raceStart', tougeActive ? 'Start battle' : 'Start trial')
    }
  }
  formatButtons.trial.onclick = () => {
    format = 'trial'
    renderTougeBox()
  }
  formatButtons.touge.onclick = () => {
    if (!isTougeCourse(course)) return
    format = 'touge'
    renderTougeBox()
  }
  for (const tier of ['street', 'touge', 'ace'] as const) {
    tierButtons[tier].onclick = () => {
      difficulty = tier
      renderTougeBox()
    }
  }
  function choose(next: RaceEntry) {
    entry = next
    course = entry.course
    if (!isTougeCourse(course)) format = 'trial'
    try { localStorage.setItem(storageKey, course.id) } catch { /* Session only. */ }
    prefetch?.(course)
    show()
  }
  selector.onchange = () => choose(entries[selector.selectedIndex] ?? entries[0])
  const cycle = (step: number) => choose(entries[(selector.selectedIndex + entries.length + step) % entries.length])
  button('racePrevious').onclick = () => cycle(-1)
  button('raceNextCourse').onclick = () => cycle(1)
  const filter = select('raceCar'),
    all = button('raceAll'),
    ghost = select('raceGhost')
  const start = button('raceStart'),
    file = el('raceFile') as HTMLInputElement
  let scores: Score[] = [],
    best: Score | undefined,
    imported: Ghost | undefined
  let selected = 'auto',
    fromMap = true,
    drawn: Course | undefined,
    busy = false,
    generation = 0
  let pending: Promise<unknown> | undefined
  const pick = () => (selected === 'auto' ? best : scores.find((s) => s.id === selected))
  const note = (value = '') => text('raceNote', value)
  let publicTab = true, opponentName = '', latestId: string | undefined
  // Bind the network client to the original course for its whole lifetime.
  const online = publicBoard(climb, () => rules(climb, car), name, time,
    (carId) => {
      if (filter.value && carId) filter.value = carId
      switchBoard(true)
    },
    (opponent, driver) => {
      imported = opponent
      opponentName = driver
      selected = 'imported'
      refreshGhost()
      highlight()
    },
  )
  function switchBoard(value: boolean) {
    if (localOnly()) return
    publicTab = value
    renderRanks()
  }
  button('racePublic').onclick = button('raceRefresh').onclick = () => switchBoard(true)
  button('raceLocal').onclick = () => switchBoard(false)
  function lock(value: boolean) {
    busy = value
    for (const node of [
      start,
      filter,
      all,
      ghost,
      button('raceGarage'),
      button('racePostSaved'),
      button('racePublish'),
      button('raceImport'),
      button('raceDownload'),
    ])
      node.disabled = value
  }
  function postSelection() {
    const choice = pick()
    const post = button('racePostSaved')
    // The finish already has its own Post time button.
    post.hidden = localOnly() || publicTab || !choice || choice.id === latestId || testing || localCar(choice.carId) || customTires()
    if (choice) post.textContent = 'Post ' + time(choice.timeMs) + ' · ' + name(choice.carId)
  }
  function highlight() {
    postSelection()
    const current = pick()?.id
    for (const row of el('raceList').querySelectorAll('button'))
      row.setAttribute('aria-pressed', String(row.dataset.run === current))
  }
  function renderRanks() {
    const world = !localOnly() && publicTab
    all.textContent = filter.value ? 'All cars' : 'My car'
    all.title = filter.value ? 'Show all cars' : 'Show your current car'
    const mode = car.handling === 'sim' ? 'Sim' : 'Arcade'
    button('racePublic').setAttribute('aria-pressed', String(world))
    button('raceLocal').setAttribute('aria-pressed', String(!world))
    el('raceRefresh').hidden = !world
    el('raceWorld').hidden = !world
    el('raceList').hidden = world
    postSelection()
    text('raceNotice', '')
    text('raceScope', world ? mode + ' · Top 50 + yours · 30 days · Unverified'
      : mode + ' · Top ' + KEEP_PER_CAR + ' per car · This browser only')
    if (world) {
      void online.show(car.spec.localOnly ? car.spec.id : filter.value)
      return
    }
    online.stop()
    const filtered = scores.filter((s) => !filter.value || s.carId === filter.value)
    const list = el('raceList')
    list.replaceChildren()
    if (!filtered.length) {
      const empty = document.createElement('div')
      empty.className = 'raceEmpty'
      empty.textContent = 'No times yet. Finish a clean run to set the first one.'
      list.append(empty)
    }
    filtered.forEach((score, i) => {
      const row = document.createElement('button')
      row.className = 'raceRow'
      row.dataset.run = score.id
      if (score.id === latestId) row.classList.add('raceLatest')
      row.setAttribute('aria-pressed', String(pick()?.id === score.id))
      row.title = 'Race this ghost'
      row.setAttribute('aria-label', (score.id === latestId ? 'Latest run · ' : '') +
        'Race ghost ' + (i + 1) + ' · ' + name(score.carId) + ' · ' + time(score.timeMs))
      for (const value of [String(i + 1).padStart(2, '0'), name(score.carId), time(score.timeMs)]) {
        const span = document.createElement('span')
        span.textContent = value
        row.append(span)
      }
      row.onclick = () => {
        if (busy) return
        selected = score.id
        refreshGhost()
        highlight()
      }
      list.append(row)
    })
  }
  function refreshGhost() {
    ghost.replaceChildren(
      new Option(best ? 'Personal best · ' + time(best.timeMs) : 'Personal best · no run yet', 'auto'),
      new Option('Off', 'off'),
    )
    if (imported)
      ghost.add(
        new Option((opponentName || 'Friend') + ' · ' + time(imported.score.timeMs) + ' · ' + name(imported.score.carId), 'imported'),
      )
    scores.forEach((score, i) =>
      ghost.add(new Option(time(score.timeMs) + ' · ' + name(score.carId) + ' · Run ' + (i + 1), score.id)),
    )
    ghost.value = selected
    if (ghost.selectedIndex < 0) ghost.value = selected = 'auto'
    el('raceDownload').hidden = !pick()
    note(selected === 'imported' && !opponentName ? 'Unranked friend · available until you leave.' : '')
    postSelection()
  }
  filter.onchange = renderRanks
  all.onclick = () => {
    filter.value = filter.value ? '' : car.spec.id
    renderRanks()
  }
  ghost.onchange = () => {
    selected = ghost.value
    text('raceNotice', '')
    refreshGhost()
    highlight()
  }

  async function refresh(reset: boolean) {
    const token = ++generation
    lock(true)
    online.stop()
    if (reset) {
      best = undefined
      scores = []
      opponentName = ''
      imported = undefined
      selected = 'auto'
    }
    if (car.spec.localOnly || customTires()) publicTab = false
    const key = rules(course, car)
    const mode = key.handling === 'sim' ? 'Sim' : 'Arcade'
    const tireSuffix = customTires() ? ' · ' + TIRE_COMPOUNDS[car.tireCompound].shortName : ''
    text('raceMode', mode)
    text('raceVehicle', name(car.spec.id) + ' · ' + mode + tireSuffix)
    const previous = filter.value
    filter.replaceChildren(new Option('All cars', ''))
    for (const v of vehicles) filter.add(new Option(name(v.id), v.id))
    filter.value = reset ? car.spec.id : previous
    el('raceWorld').replaceChildren()
    el('raceList').replaceChildren()
    ghost.replaceChildren()
    let warning = ''
    await pending
    let rows: Score[] = []
    try {
      rows = await board.list(key, undefined, course.maxRunMs)
    } catch (error) {
      warning = errorText(error) + ' You can still race.'
    }
    if (token !== generation) return
    scores = rows.filter(score => score.splitsMs.length === course.gates.length)
    best = scores.find((score) => score.carId === car.spec.id)
    refreshGhost()
    renderRanks()
    if (warning) note(warning)
    lock(false)
    // Loading records temporarily disables the dialog's autofocus target.
    if (dialog.open && (document.activeElement === document.body || document.activeElement === dialog))
      start.focus({ preventScroll: true })
  }

  function show(
    menu = true,
    result?: Ghost,
    reason?: string,
    practiceFinish?: PracticeFinish,
    tougeResult?: TougeResult,
  ) {
    // Changing courses on the result screen must still return to free drive.
    if (!dialog.open) fromMap = menu
    if (menu && !tougeResult) format = 'trial'
    const locked = !unlocked(course)
    for (const [i, { course: c }] of entries.entries()) {
      const scope = c === climb ? 'Public + local' : unlocked(c) ? 'Local only' : 'Locked · Local only'
      selector.options[i].text = c.name + ' · ' + km(c) + ' · ' + scope
    }
    selector.value = course.id
    text('raceIndex', 'Course ' + number(selector.selectedIndex + 1) + ' / ' + number(entries.length))
    el('raceTabs').hidden = localOnly()
    el('raceLocalOnly').hidden = !localOnly()
    el('raceRefresh').hidden = el('raceWorld').hidden = localOnly() || !publicTab
    el('raceList').hidden = !localOnly() && publicTab
    el('racePostSaved').hidden = el('raceDownload').hidden = true
    text('raceNotice', '')
    text('raceNote', '')
    text('raceDescription', entry.description)
    text('raceLock', locked ? 'Drive past the flag on ' + course.start.road.name + ' to unlock this start.' : '')
    el('raceLock').hidden = !locked
    dialog.classList.toggle('raceLocked', locked)
    el('raceDescription').hidden = !menu
    if (drawn !== course) {
      const canvas = el('raceMap') as HTMLCanvasElement
      profile(canvas, course, map)
      canvas.setAttribute('aria-label', course.name + ' · ' +
        course.gates.map((gate, i) => (i === course.gates.length - 1 ? 'Finish' : 'Gate ' + (i + 1)) +
          ' at ' + Math.round(gate.s) + ' m').join(', '))
      drawn = course
    }
    const finished = result?.score
    latestId = finished?.id
    const personal = finished && (!best || finished.timeMs < best.timeMs)
    dialog.dataset.state = tougeResult
      ? tougeResult.outcome === 'win' ? 'touge-win' : 'touge-loss'
      : menu ? 'course' : finished ? 'finish' : practiceFinish ? 'practice' : 'stopped'
    text('raceTitle', course.name)
    text(
      'raceTag',
      tougeResult
        ? tougeResult.outcome === 'win'
          ? tougeResult.reason === 'gap-out'
            ? 'TOUGE VICTORY · GAP-OUT'
            : 'TOUGE VICTORY'
          : 'RIVAL WINS'
        : menu
          ? entry.tag
          : finished
            ? personal
              ? 'New personal best'
              : 'Finish time'
            : practiceFinish ? 'Practice finish · invalid' : 'No time saved',
    )
    text('raceLength', km(course))
    const rise = Math.round(course.rise)
    const highEnd = Math.max(course.start.y, course.gates.at(-1)!.y)
    const peak = course.peak ?? highEnd
    text(
      'raceRise',
      peak - highEnd > 50
        ? (rise >= 0 ? '+' : '') + rise + ' m · ' + Math.round(peak) + ' m peak'
        : (rise > 0 ? '+' : '') + rise + ' m',
    )
    const count = course.gates.length - 1
    text('raceGates', count + (count === 1 ? ' checkpoint' : ' checkpoints'))
    text('raceBack', fromMap ? 'Back to map' : practiceFinish ? 'Free Roam' : 'Free drive')
    text(
      'raceStart',
      locked
        ? 'Get directions'
        : tougeResult
          ? 'Rematch'
          : menu
            ? format === 'touge' && isTougeCourse(course) ? 'Start battle' : 'Start trial'
            : practiceFinish ? 'Retry' : 'Restart',
    )
    el('raceMap').hidden = !!finished
    el('raceResult').hidden = menu
    el('raceRules').hidden = !menu || locked
    const publish = !tougeResult && result && !testing && !localOnly() && !localCar(result.score.carId) && !customTires()
    button('racePublish').hidden = !publish
    button('racePublish').onclick = publish ? () => online.post(result) : null
    el('raceExport').hidden = !finished || !!tougeResult
    el('raceExport').onclick = null
    if (tougeResult) {
      const margin = Math.round(Math.abs(tougeResult.gapM))
      const gapText =
        tougeResult.gapM >= 0
          ? '+' + margin + ' m ahead'
          : '−' + margin + ' m behind'
      const reasonText =
        tougeResult.reason === 'gap-out'
          ? ' · Gap-out knockout'
          : ''
      text('raceFinish', time(tougeResult.elapsedMs))
      text(
        'raceMessage',
        TOUGE_TIERS[tougeResult.difficulty].label +
          ' vs ' + name(tougeResult.rivalCarId) +
          ' · ' + gapText + reasonText,
      )
    } else if (practiceFinish) {
      text('raceFinish', time(practiceFinish.elapsedMs))
      text('raceMessage', practiceFinish.reason + ' · No time saved')
    } else {
      text('raceFinish', finished ? time(finished.timeMs) : (reason ?? ''))
      text('raceMessage', finished ? 'Saving…' : 'Restart from the grid or return to free drive.')
    }
    const splits = el('raceSplits')
    splits.replaceChildren()
    if (result && finished) {
      // Keep All cars if chosen. A filter used to find an opponent
      // should not hide the player's new result.
      if (filter.value) filter.value = car.spec.id
      const line = (values: string[]) => {
        for (const value of values) {
          const field = document.createElement('span')
          field.textContent = value
          if (value.startsWith('+')) field.className = 'slower'
          if (value.startsWith('−')) field.className = 'faster'
          splits.append(field)
        }
      }
      line(['Gate', 'Elapsed', 'vs best'])
      finished.splitsMs.forEach((ms, i) =>
        line([
          i === course.gates.length - 1 ? 'Finish' : number(i + 1),
          time(ms),
          best ? delta(ms - best.splitsMs[i]) : '—',
        ]),
      )
      el('raceExport').onclick = () => download(result)
      if (testing) text('raceMessage', 'Test session · no local rank')
      else {
        const token = generation + 1
        const message = (value: string) => {
          if (token === generation) text('raceMessage', value)
        }
        pending = board
          .save(result, course)
          .then((kept) => message(kept ? 'Saved in this browser' : 'Outside the local top ' + KEEP_PER_CAR))
          .catch((error) => message('Unsaved · ' + errorText(error)))
      }
    }
    renderTougeBox()
    if (!dialog.open) dialog.showModal()
    dialog.querySelector('.raceBody')!.scrollTop = 0
    void refresh(menu)
  }

  function download(run: Ghost) {
    const { handling, carId, timeMs } = run.score
    const link = document.createElement('a')
    link.href = URL.createObjectURL(exportGhost(run))
    link.download = [course.id, handling, carId, timeMs].join('-') + '.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 30000)
  }
  button('raceDownload').onclick = () => void useSaved(download)
  button('racePostSaved').onclick = () => {
    const choice = pick()
    if (!testing && !localOnly() && choice && !localCar(choice.carId)) void useSaved(online.post)
  }
  async function useSaved(action: (run: Ghost) => void) {
    const choice = pick()
    if (!choice || busy) return
    const token = generation
    lock(true)
    try {
      const saved = await board.load(choice, course)
      if (token === generation) action(saved)
    } catch (error) {
      if (token === generation) note(errorText(error))
    } finally {
      if (token === generation) lock(false)
    }
  }
  function back() {
    online.stop()
    generation++
    imported = undefined
    dialog.close()
    if (!fromMap) leave()
  }
  dialog.oncancel = (e) => {
    e.preventDefault()
    back()
  }
  el('raceBack').onclick = back
  el('raceGarage').onclick = garage
  el('raceImport').onclick = () => file.click()
  file.onchange = async () => {
    const upload = file.files?.[0]
    file.value = ''
    if (!upload || busy) return
    const token = generation
    lock(true)
    try {
      const opponent = await importGhost(upload, rules(course, car), course)
      if (token !== generation) return
      imported = opponent
      opponentName = ''
      selected = 'imported'
      refreshGhost()
      renderRanks()
    } catch (error) {
      if (token === generation) note(errorText(error))
    } finally {
      if (token === generation) lock(false)
    }
  }
  start.onclick = async () => {
    if (busy || (el('postDialog') as HTMLDialogElement).open) return
    online.stop()
    if (!unlocked(course)) {
      generation++
      dialog.close()
      if (!fromMap) car.reset(car)
      directions(course)
      return
    }
    if (isTougeCourse(course) && format === 'touge') {
      if (document.hidden) return
      dialog.close()
      launchTouge(course, difficulty)
      return
    }
    const token = generation
    lock(true)
    const choice = pick()
    let opponent: Ghost | undefined
    try {
      opponent = selected === 'imported' ? imported : choice ? await board.load(choice, course) : undefined
    } catch (error) {
      if (token !== generation) return
      selected = 'off'
      refreshGhost()
      renderRanks()
      note(errorText(error) + ' Ghost switched off. Start again to continue.')
      lock(false)
      return
    }
    if (token !== generation) return
    lock(false)
    if (document.hidden) return
    dialog.close()
    launch(course, best, opponent)
  }
  return {
    open(id?: string) {
      format = 'trial'
      const choice = entries.find(e => e.course.id === id)
      if (choice) choose(choice)
      else {
        prefetch?.(course)
        show()
      }
    },
    show,
    active: () => dialog.open,
    restart: () => start.click(),
    changed() {
      // A previous result belongs to the old vehicle, even when two cars
      // share a model name. Keep the return destination of this panel.
      show()
    },
  }
}
