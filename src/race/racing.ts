import './race.css'
import type { Scene } from 'three'
import type { Terrain, Road } from '../map'
import { dt, type Car } from '../drive'
import { el } from '../hud'
import type { Course, Gate } from './course'
import { raceDiscovery } from './discoveryView'
import { raceCatalog } from './catalog'
import { markers } from './markers'
import { delta, racePanel, time } from './panel'
import type { PracticeFinish } from './practice'
import { Trial } from './trial'
import type { Ghost, GhostPose, Score } from './records'

type Controls = {
  directions: (course: Course) => void
  garage: () => void
  freeze: () => void
  resume: () => void
  stage: (gate: Gate) => void
  pose: () => GhostPose
}

export function racing(scene: Scene, map: Terrain, car: Car, testing: boolean, game: Controls) {
  const files = import.meta.glob<string>('./courses/*.json', { eager: true, query: '?raw', import: 'default' })
  const entries = raceCatalog(map, files)
  const discovery = raceDiscovery(scene, map, car, entries)
  let course: Course
  let panel: ReturnType<typeof racePanel> | undefined
  let visuals: ReturnType<typeof markers>
  let run: Trial | undefined, best: Score | undefined, opponent: Ghost | undefined
  let hudHidden = false
  const countdown = el('raceSignal')
  const hint = el('raceNext')
  const distance = el('raceProgress')
  const timer = el('raceTime')
  const diff = el('raceDelta')
  function launch(chosen: Course, pb?: Score, ghost?: Ghost) {
    if (!discovery.unlocked(chosen)) return
    if (course !== chosen) {
      visuals?.dispose()
      course = chosen
      distance.parentElement!.replaceChildren(distance)
      // Distance ticks use the same gate positions as the on-road markers.
      for (const gate of course.gates.slice(0, -1)) {
        const tick = document.createElement('i')
        tick.style.left = (gate.s / course.length) * 100 + '%'
        distance.parentElement!.append(tick)
      }
      visuals = markers(scene, course)
    }
    if (!run) hudHidden = el('hud').hidden
    run = undefined
    game.stage(course.start)
    best = pb
    opponent = ghost
    run = new Trial(course, car, game.pose())
    visuals.start(opponent)
    el('raceHud').hidden = el('hud').hidden = false
    document.body.classList.add('racing')
    el('nav').setAttribute('aria-label', 'End trial')
    el('nav').querySelector('span')!.textContent = 'End'
    game.resume()
  }
  function restart() {
    if (run) launch(course, best, opponent)
    else panel?.restart()
  }
  function stop(result?: Ghost, reason?: string, practiceFinish?: PracticeFinish) {
    if (!run) return
    game.freeze()
    run = undefined
    opponent = undefined
    visuals.clear()
    document.body.classList.remove('racing')
    el('raceHud').hidden = true
    el('hud').hidden = hudHidden
    el('nav').setAttribute('aria-label', 'Open map')
    el('nav').querySelector('span')!.textContent = 'Map'
    panel!.show(false, result, reason, practiceFinish)
  }
  function open(id?: string) {
    if (!panel) {
      panel = racePanel(
        map,
        entries.filter(({ course }, i) => !i || discovery.courses.includes(course)),
        car,
        testing,
        launch,
        () => {
          // Always return to free drive stationary, even after a fast finish.
          car.reset(car)
          game.resume()
        },
        game.garage,
        discovery.unlocked,
        game.directions,
      )
    }
    panel.open(id)
  }
  function abort(reason: string) {
    if (!run) return false
    stop(undefined, reason)
    return true
  }
  el('mapRace').onclick = () => open()
  return {
    discovery,
    open,
    abort,
    restart,
    active: () => !!run,
    menu: () => !!panel?.active(),
    changed: () => panel?.changed(),
    ticks(elapsed: number) {
      const count = run!.clock.ticks(elapsed)
      if (count < 0) abort('Simulation interrupted')
      return count
    },
    drive() {
      if (!run) return true
      const decision = run.before(car)
      if (decision === 'drive') return true
      if (decision !== 'hold') abort(decision)
      return false
    },
    step(road: Road) {
      if (!run) return
      const { result, invalid, practiceFinish } = run.after(course, game.pose(), road)
      if (result || invalid || practiceFinish) stop(result, invalid, practiceFinish)
    },
    draw() {
      if (!run) return
      const { passed, progress } = run.route
      const gate = course.gates[passed]
      const signal = run.staging ? String(Math.ceil(run.staging * dt)) : run.elapsed < 850 ? 'GO' : ''
      if (countdown.textContent !== signal) countdown.textContent = signal
      timer.textContent = time(run.elapsed)
      const split = run.splits[passed - 1]
      const reason = run.practiceReason
      diff.classList.toggle('practice', !!reason)
      if (reason) {
        diff.textContent = 'Practice · invalid'
        diff.classList.add('slower')
      } else if (best && split) {
        const ms = split - best.splitsMs[passed - 1]
        diff.textContent = 'PB ' + delta(ms)
        diff.classList.toggle('slower', ms > 0)
      } else {
        diff.textContent = best
          ? 'PB ' + time(best.timeMs)
          : split
            ? 'CP ' + time(split)
            : car.handling.toUpperCase()
        diff.classList.remove('slower')
      }
      distance.style.transform = 'scaleX(' + progress / course.length + ')'
      const next =
        passed === course.gates.length - 1 ? 'Finish' : 'Gate ' + (passed + 1) + '/' + (course.gates.length - 1)
      const behind = reason && progress > gate.s + 2
      const metres = Math.ceil(behind ? progress - gate.s : Math.max(0, gate.s - progress))
      const detail = reason ? ' · ' + reason : opponent ? '  /  Ghost ' + time(opponent.score.timeMs) : ''
      hint.textContent = (behind ? 'Return to ' : '') + next + ' · ' + metres + ' m' + detail
      visuals.draw(car, passed, run.elapsed)
      return course
    },
  }
}
