import { localOnly } from '../vehicles'
import { el } from '../hud'
import { driverName } from './driver'
import { exportGhost, importGhost, type Ghost, type RaceKey, type Score } from './ghost'
import type { Course } from './course'

type Entry = Pick<Score, 'id' | 'carId' | 'timeMs'> & {
  driver: string
  mine: number
  place: number
  shared: number
}

const storage = 'mah-climb-driver-v1'
const button = (id: string) => el(id) as HTMLButtonElement
const label = (parent: HTMLElement, value: string, tag = 'span') => {
  const child = document.createElement(tag)
  child.textContent = value
  parent.append(child)
  return child
}
function driverKey(create = false) {
  try {
    let value = localStorage.getItem(storage)
    if (value && /^[a-f0-9]{64}$/.test(value)) return value
    if (!create) return ''
    value = Array.from(crypto.getRandomValues(new Uint8Array(32)), n => n.toString(16).padStart(2, '0')).join('')
    localStorage.setItem(storage, value)
    return value
  } catch {
    if (create) throw Error('Allow browser storage to manage your public times.')
    return ''
  }
}

const raceId = (key: RaceKey) => [key.segmentId, key.courseVersion, key.rulesVersion, key.handling].join('/')
async function request(key: RaceKey, method = 'GET', id = '', params = {}, body?: Blob, secret = driverKey()) {
  const query = new URLSearchParams({ race: raceId(key), handling: key.handling, ...params })
  const url = '/api/racing/v1' + (id ? '/' + encodeURIComponent(id) : '') + '?' + query
  let response: Response
  try {
    response = await fetch(url, {
      method, body, cache: 'no-store', mode: 'same-origin', redirect: 'error',
      signal: AbortSignal.timeout(12000),
      headers: secret ? { 'x-mah-driver': secret } : {},
    })
  } catch {
    throw Error('Public board unavailable. Try again when online.')
  }
  if (!response.headers.get('content-type')?.includes('application/json'))
    throw Error('Public board unavailable. Try again later.')
  if (!response.ok) throw Error((await response.json()).error || 'Could not reach the board.')
  return response
}
const reason = (error: unknown) => error instanceof Error ? error.message : 'Could not reach the board.'

export function publicBoard(
  course: Course,
  key: () => RaceKey,
  name: (id: string) => string,
  time: (ms: number) => string,
  switchBoard: (carId: string) => void,
  choose: (ghost: Ghost, driver: string) => void,
) {
  const list = el('raceWorld')
  const notice = el('raceNotice')
  const confirm = el('postDialog') as HTMLDialogElement
  const share = el('postGhost') as HTMLInputElement
  const send = button('postConfirm')
  let epoch = 0
  function stop() { epoch++ }
  function display(message: string) {
    list.replaceChildren()
    label(list, message, 'div').className = 'raceEmpty'
  }
  function prompt(row: Entry | Ghost) {
    if ('score' in row && localOnly(row.score.carId)) return
    let secret: string
    try { secret = driverKey(true) }
    catch (error) { notice.textContent = reason(error); return }
    const posting = 'score' in row
    const score = posting ? row.score : row
    const scope = key()
    const mode = scope.handling === 'sim' ? 'Sim' : 'Arcade'
    const summary = time(score.timeMs) + ' · ' + name(score.carId) + ' · ' + mode
    el('postTitle').textContent = posting ? 'Post to public leaderboard?' : 'Remove public time?'
    el('postSummary').textContent = summary
    el('postDetails').textContent = posting
      ? 'Your run is sent for course checks. Your nickname, car and time will be public for 30 days. Only your fastest post per car counts. Remove it from this browser.'
      : 'This removes your public time and any shared ghost. Your local runs stay in this browser.'
    el('postError').textContent = ''
    share.checked = false
    el('postOption').hidden = !posting
    send.textContent = posting ? 'Post publicly' : 'Remove'
    send.disabled = false
    button('postCancel').disabled = false
    confirm.showModal()
    if (posting) void driverName(secret).then(driver => {
      if (confirm.open) el('postSummary').textContent = driver + ' · ' + summary
    })
    confirm.oncancel = e => { if (send.disabled) e.preventDefault() }
    button('postCancel').onclick = () => confirm.close()
    send.onclick = async () => {
      if (send.disabled) return
      send.disabled = button('postCancel').disabled = true
      el('postError').textContent = posting ? 'Checking run…' : 'Removing…'
      try {
        if (secret !== driverKey()) throw Error('Browser data changed. Reopen the board.')
        if (posting) {
          await request(scope, 'POST', '', { ghost: share.checked ? '1' : '0' }, exportGhost(row), secret)
        } else {
          await request(scope, 'DELETE', row.id, {}, undefined, secret)
        }
        confirm.close()
        switchBoard(posting ? score.carId : '')
        notice.textContent = posting ? 'Posted ' + time(score.timeMs) + ' to the public board.' : 'Public time removed.'
        list.scrollIntoView({ block: 'nearest' })
      } catch (error) {
        el('postError').textContent = reason(error)
        send.disabled = button('postCancel').disabled = false
      }
    }
  }
  async function show(car: string) {
    const token = ++epoch, scope = key()
    notice.textContent = ''
    if (localOnly(car)) return display('Times for this car stay in this browser. Choose Local to see your runs.')
    display('Loading times…')
    try {
      const response = await request(scope, 'GET', '', car ? { car } : {})
      const { scores, race } = await response.json() as { scores: Entry[], race: string }
      if (token !== epoch) return
      if (race !== raceId(scope)) throw Error('Course changed. Reload the game.')
      const ranked = scores.filter(entry => !localOnly(entry.carId))
      if (!ranked.length) {
        display('No public times yet. Finish a run and choose Post time.')
        return
      }
      list.replaceChildren()
      for (const entry of ranked) {
        const row = document.createElement('div')
        row.className = 'worldRow' + (entry.mine ? ' myScore' : '')
        label(row, String(entry.place).padStart(2, '0'))
        const details = label(row, entry.driver + (entry.mine ? ' · You' : ''), 'div')
        label(details, name(entry.carId), 'small')
        label(row, time(entry.timeMs), 'strong')
        if (entry.shared || entry.mine) {
          const actions = document.createElement('div')
          actions.className = 'worldActions'
          row.append(actions)
          if (entry.shared) {
            const race = label(actions, 'Race ghost', 'button') as HTMLButtonElement
            race.onclick = async () => {
              race.disabled = true
              notice.textContent = 'Loading ghost…'
              try {
                const file = await (await request(scope, 'GET', entry.id)).blob()
                const opponent = await importGhost(file, scope, course)
                if (token !== epoch) return
                if (opponent.score.carId !== entry.carId || opponent.score.timeMs !== entry.timeMs)
                  throw Error('Ghost does not match this time.')
                choose(opponent, entry.driver)
                notice.textContent = 'Ghost ready · ' + entry.driver + ' · ' + time(entry.timeMs)
              } catch (error) {
                if (token === epoch) notice.textContent = reason(error)
              } finally { race.disabled = false }
            }
          }
          if (entry.mine) label(actions, 'Remove', 'button').onclick = () => prompt(entry)
        }
        list.append(row)
      }
    } catch (error) {
      if (token === epoch) display(reason(error) + ' Local times are still available.')
    }
  }
  return { show, stop, post: (run: Ghost) => prompt(run) }
}
