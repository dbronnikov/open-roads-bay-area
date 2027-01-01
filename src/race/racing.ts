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
import { RaceClock, Trial } from './trial'
import { TougeBattle, tougeVisuals, type TougeDifficulty, type TougeResult } from './touge'
import type { Ghost, GhostPose, Score } from './records'
import { vehicles } from '../vehicles'

type Controls = {
  directions: (course: Course) => void
  garage: () => void
  freeze: () => void
  resume: () => void
  stage: (gate: Gate) => Promise<void> | void
  pose: () => GhostPose
  ensureCorridor?: () => Promise<void>
  prefetchCourse?: (course: Course) => void
}

export function racing(scene: Scene, map: Terrain, car: Car, testing: boolean, game: Controls) {
  const files = import.meta.glob<string>('./courses/*.json', { eager: true, query: '?raw', import: 'default' })
  let entries = raceCatalog(map, files)
  const expectedCount = 1 + Object.keys(files).length
  const discovery = raceDiscovery(scene, map, car, entries)
  function refreshCatalog() {
    const next = raceCatalog(map, files)
    if (next.length === entries.length && next.every((e, i) => e.course.id === entries[i].course.id)) return
    entries = next
    discovery.sync(entries.map((e) => e.course))
  }
  let course: Course
  let panel: ReturnType<typeof racePanel> | undefined
  let visuals: ReturnType<typeof markers>
  let rivalFx: ReturnType<typeof tougeVisuals> | undefined
  let run: Trial | undefined, best: Score | undefined, opponent: Ghost | undefined
  let battle: TougeBattle | undefined
  const tougeClock = new RaceClock()
  let stageToken = 0
  let hudHidden = false
  const clockBox = el('raceClock')
  const countdown = el('raceSignal')
  const hint = el('raceNext')
  const distance = el('raceProgress')
  const timer = el('raceTime')
  const diff = el('raceDelta')
  const rivalName = (id: string) => {
    const spec = vehicles.find((v) => v.id === id)
    return spec ? spec.model : id
  }
  function prepareCourse(chosen: Course) {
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
  }
  function resetHudClasses() {
    clockBox.classList.remove('touge')
    diff.classList.remove('practice', 'slower', 'faster', 'ahead', 'behind', 'touge')
  }
  function launch(chosen: Course, pb?: Score, ghost?: Ghost) {
    if (!discovery.unlocked(chosen)) return
    const token = ++stageToken
    prepareCourse(chosen)
    if (!run && !battle) hudHidden = el('hud').hidden
    rivalFx?.dispose()
    rivalFx = undefined
    battle = undefined
    run = undefined
    resetHudClasses()
    const begin = () => {
      if (token !== stageToken) return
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
    const ready = game.stage(course.start)
    if (ready && typeof ready.then === 'function') {
      void ready.then(begin, (err) => {
        if (token === stageToken) console.error(err)
      })
    } else {
      begin()
    }
  }
  function launchTouge(chosen: Course, difficulty: TougeDifficulty) {
    if (!discovery.unlocked(chosen)) return
    const token = ++stageToken
    prepareCourse(chosen)
    if (!run && !battle) hudHidden = el('hud').hidden
    rivalFx?.dispose()
    rivalFx = undefined
    run = undefined
    battle = undefined
    best = undefined
    opponent = undefined
    resetHudClasses()
    const begin = () => {
      if (token !== stageToken) return
      clockBox.classList.add('touge')
      const nextBattle = new TougeBattle(map, course, car, difficulty)
      if (!nextBattle.grid.staggered) void game.stage(nextBattle.grid.player)
      battle = nextBattle
      visuals.start()
      rivalFx = tougeVisuals(scene, battle.rivalSpec)
      el('raceHud').hidden = el('hud').hidden = false
      document.body.classList.add('racing')
      el('nav').setAttribute('aria-label', 'End battle')
      el('nav').querySelector('span')!.textContent = 'End'
      game.resume()
    }
    const ready = game.stage(course.start)
    if (ready && typeof ready.then === 'function') {
      void ready.then(begin, (err) => {
        if (token === stageToken) console.error(err)
      })
    } else {
      begin()
    }
  }
  function restart() {
    if (battle) launchTouge(course, battle.difficulty)
    else if (run) launch(course, best, opponent)
    else panel?.restart()
  }
  function stop(result?: Ghost, reason?: string, practiceFinish?: PracticeFinish, tougeResult?: TougeResult) {
    stageToken++
    if (!run && !battle) return
    game.freeze()
    run = undefined
    battle = undefined
    opponent = undefined
    rivalFx?.dispose()
    rivalFx = undefined
    visuals.clear()
    resetHudClasses()
    document.body.classList.remove('racing')
    el('raceHud').hidden = true
    el('hud').hidden = hudHidden
    el('nav').setAttribute('aria-label', 'Open map')
    el('nav').querySelector('span')!.textContent = 'Map'
    panel!.show(false, result, reason, practiceFinish, tougeResult)
  }
  let opening = false
  function open(id?: string) {
    stageToken++
    if (!panel && game.ensureCorridor && entries.length < expectedCount) {
      if (opening) return
      opening = true
      const token = stageToken
      void game.ensureCorridor().finally(() => {
        opening = false
        refreshCatalog()
        if (token === stageToken) openPanel(id)
      })
      return
    }
    refreshCatalog()
    openPanel(id)
  }
  function openPanel(id?: string) {
    if (!panel) {
      panel = racePanel(
        map,
        entries.filter(({ course }, i) => !i || discovery.courses.includes(course)),
        car,
        testing,
        launch,
        launchTouge,
        () => {
          // Always return to free drive stationary, even after a fast finish.
          car.reset(car)
          game.resume()
        },
        game.garage,
        discovery.unlocked,
        game.directions,
        game.prefetchCourse,
      )
    }
    panel.open(id)
  }
  function abort(reason: string) {
    if (!run && !battle) return false
    stop(undefined, reason)
    return true
  }
  el('mapRace').onclick = () => open()
  return {
    discovery,
    open,
    refreshCatalog,
    abort,
    restart,
    active: () => !!(run || battle),
    menu: () => !!panel?.active(),
    changed: () => panel?.changed(),
    rival(): { x: number; z: number; yaw: number } | undefined {
      if (!battle) return undefined
      const p = battle.rivalPose()
      return { x: p.x, z: p.z, yaw: p.yaw }
    },
    ticks(elapsed: number) {
      const count = (battle ? tougeClock : run!.clock).ticks(elapsed)
      if (count < 0) abort('Simulation interrupted')
      return count
    },
    drive() {
      if (battle) {
        const decision = battle.before(car)
        if (decision === 'drive') return true
        if (decision !== 'hold') abort(decision)
        return false
      }
      if (!run) return true
      const decision = run.before(car)
      if (decision === 'drive') return true
      if (decision !== 'hold') abort(decision)
      return false
    },
    step(road: Road) {
      if (battle) {
        const { result, invalid } = battle.step(car, road)
        if (result || invalid) stop(undefined, invalid, undefined, result)
        return
      }
      if (!run) return
      const { result, invalid, practiceFinish } = run.after(course, game.pose(), road)
      if (result || invalid || practiceFinish) stop(result, invalid, practiceFinish)
    },
    draw() {
      if (battle) {
        const signal = battle.staging ? String(Math.ceil(battle.staging * dt)) : battle.elapsed < 850 ? 'GO' : ''
        if (countdown.textContent !== signal) countdown.textContent = signal
        timer.textContent = time(battle.elapsed)
        const gap = Math.round(battle.gap)
        diff.classList.add('touge')
        diff.classList.remove('practice')
        if (gap > 0) {
          diff.textContent = '+' + gap + ' m AHEAD'
          diff.classList.add('faster', 'ahead')
          diff.classList.remove('slower', 'behind')
        } else if (gap < 0) {
          diff.textContent = '−' + Math.abs(gap) + ' m BEHIND'
          diff.classList.add('slower', 'behind')
          diff.classList.remove('faster', 'ahead')
        } else {
          diff.textContent = 'EVEN'
          diff.classList.remove('faster', 'slower', 'ahead', 'behind')
        }
        const passed = battle.gateIndex
        const gate = course.gates[passed]
        const progress = battle.progress
        distance.style.transform = 'scaleX(' + progress / course.length + ')'
        const next =
          passed === course.gates.length - 1 ? 'Finish' : 'Gate ' + (passed + 1) + '/' + (course.gates.length - 1)
        const metres = Math.ceil(Math.max(0, gate.s - progress))
        hint.textContent = next + ' · ' + metres + ' m · vs ' + rivalName(battle.rivalSpec.id)
        visuals.draw(car, passed, battle.elapsed)
        rivalFx?.draw(battle.rival, battle.rivalPose())
        return course
      }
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
