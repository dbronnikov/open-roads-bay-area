import './style.css'
import './mobile.css'
import './map-mobile.css'
import { touchControls, touchSizePicker, useTouchLayout } from './touch'
import { loadCity } from './load'
import * as T from 'three'
import { Car, dt, clamp, angle, lerp, type Controls, type Pose } from './drive'
import { BarrierContact, BarrierGrid } from './barrier'
import { streetCamera } from './lookout'
import { shellCeiling } from './calaverasShellSite'
import { libraryCeiling, libraryChase } from './librarySite'
import { RailPlan } from './railPlan'
import { railway } from './railway'
import { railStation, stationBuildings } from './railStation'
import { trains } from './trains'
import { isRailView, railCamera, type RailView } from './railView'
import { Terrain, type Road } from './map'
import { atlas } from './atlas'
import { atHit } from './navigation'
import { updateSignals, signalInspection } from './controlModels'
import { traffic } from './traffic'
import { ground } from './ground'
import { makeSky } from './sky'
import { loadFoothills } from './foothills'
import { scenery } from './scenery'
import { makeCar } from './roadster'
import { drivingViews } from './cockpit/views'
import { garage, lastVehicle, lastHandling } from './garage'
import { vehicles } from './vehicles'
import { DriveClock, withGamepad } from './drivingInput'
import { driveMenu } from './driveMenu'
import { Motor } from './sound'
import { hud, el } from './hud'
import { effects } from './effects'
import { driver } from './replay'
import { racing } from './race/racing'
import { bayCamera, bayHeading, bayPoint, bayImpact, bayLocal, bayName, inBay, nearBay, onApron } from './playerBay'
import { roofDistance } from './mallGarage'

async function init() {
  const query = new URLSearchParams(location.search),
    testing = query.has('test')
  const handling = query.get('handling')
  const feelParam = query.get('feel')
  const feelKey = 'open-roads.cameraFeel'
  const readCameraFeel = (): 'road' | 'classic' => {
    if (feelParam === 'road' || feelParam === 'classic') return feelParam
    try {
      return localStorage.getItem(feelKey) === 'road' ? 'road' : 'classic'
    } catch {
      return 'classic'
    }
  }
  let roadFeel = readCameraFeel() === 'road'
  const vehicle = vehicles.find(v => v.id === query.get('car')) ?? lastVehicle()
  let mobile = useTouchLayout()
  document.documentElement.classList.toggle('touch-ui', mobile)
  const [{ streets, lots, grid, roofs, parking, rail }, hills] = await Promise.all([loadCity(), loadFoothills()])
  const map = new Terrain(streets, grid, parking),
    car = new Car(vehicle, handling === 'arcade' || handling === 'sim' ? handling : lastHandling()),
    sound = new Motor()
  sound.select(car.spec)
  const renderer = new T.WebGLRenderer({
    alpha: true,
    canvas: el('scene'),
    antialias: true,
    powerPreference: 'high-performance',
  })
  renderer.setClearAlpha(1)
  const scene = new T.Scene()
  const daylight = location.search.includes('daylight')
  const night = !daylight && query.has('night')
  scene.fog = new T.FogExp2(night ? 0x333753 : 0xbc95b2, 0.00265)
  if (night) {
    renderer.toneMapping = T.LinearToneMapping
    renderer.toneMappingExposure = 0.57
  }
  const camera = new T.PerspectiveCamera(49, 1, 0.08, 5500)
  const resize = () => {
    mobile = useTouchLayout()
    document.documentElement.classList.toggle('touch-ui', mobile)
    const w = Math.max(1, innerWidth),
      h = Math.max(1, innerHeight)
    const ratio = mobile
      ? Math.min(devicePixelRatio, 1.8, Math.sqrt(1060000 / (w * h)))
      : Math.min(devicePixelRatio, 1.6, 2500 / w)
    renderer.setDrawingBufferSize(w, h, ratio)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
  }
  resize()
  window.addEventListener('resize', resize)
  scene.add(new T.HemisphereLight(night ? 0xb0ccff : 0xffeee8, 0x8270ad, daylight ? 2.65 : night ? 1.45 : 1.91))
  const sun = new T.DirectionalLight(night ? 0xd8dfff : 0xffd6a8, daylight ? 2.1 : night ? 0.77 : 1.32)
  sun.position.set(9, 6, -2)
  scene.add(sun)
  const sky = makeSky(scene, hills, daylight, night)
  if (daylight) {
    scene.background = new T.Color('#94b9e8')
    const dome = scene.children.find((o) => o.renderOrder === 999)
    if (dome) dome.visible = false
  }
  const flow = traffic(scene, map)
  map.rail = new RailPlan(rail, map)
  const track = railway(scene, map, map.rail)
  railStation(scene, map, rail.lines)
  const train = trains(scene, rail.lines)
  const trails = effects(scene, map),
    city = scenery(
      scene,
      map,
      { ...lots, buildings: lots.buildings.filter((l) => !stationBuildings.has(l.osmId)) },
      roofs,
    ),
    deckRails = new BarrierGrid(),
    contact = new BarrierContact(),
    terrain = ground(scene, map, city.flats, deckRails),
    body = makeCar(scene),
    ui = hud(map, car)
  car.reset(map.spawn())
  const views = drivingViews(car, new URLSearchParams(location.search).get('view'))
  let yaw = car.yaw,
    zoom = 0,
    wide = views.mode() === 'wide',
    tilt = 0,
    bank = 0,
    vertical = 0
  let mapOpener: HTMLElement | null = null
  let paused = false,
    last = performance.now(),
    seconds = 0,
    clock = new DriveClock(),
    frames = 0,
    resets = 0,
    bumps = 0,
    railHits = 0,
    railSteps = 0,
    impactNormal = 0
  let prev = map.closest(car.x, car.z),
    outside = 0,
    playing = false
  const keys = new Set<string>()
  const surface = (x: number, z: number) => map.roadHeight(x, z, prev.seg.road)
  const report = () => ({
    railView: railCam.active() ?? null,
    railSeconds: railCam.seconds(),
    x: car.x,
    z: car.z,
    y: surface(car.x, car.z),
    deck: prev.seg.road.deck ?? false,
    way: prev.seg.road.way,
    yaw: car.yaw,
    speed: car.speed,
    course: car.course,
    railHits,
    railSteps,
    impactNormal,
    vehicle: car.spec.id,
    handling: car.handling,
    rpm: Math.round(car.rpm),
    gear: car.handling === 'sim' ? car.gearText() : undefined,
    assists: car.assists,
    wheel: car.wheel,
    spin: car.spin,
    longitudinal: car.longitudinal,
    lateral: car.lateral,
    garage: picker.active(),
    drift: car.drift,
    margin: prev.margin,
    driveway: map.driveways.contains(car.x, car.z),
    playerBay: { local: bayLocal(car.x, car.z), inside: inBay(car, car.spec), eye: camera.position.toArray() },
    parking: !!prev.seg.road.parking || map.parking!.contains(car.x, car.z),
    street: map.parking?.stationAt(car.x, car.z)?.name ?? prev.seg.road.name,
    paused,
    wide,
    ...views.report(),
    frames,
    seconds,
    resets,
    bumps,
    meters: car.odometer,
    render: renderer.info.render,
    muted: sound.muted,
    cameraFeel: roadFeel ? 'road' : 'classic',
    controls: input(),
  })
  function place(p: Pose, road?: Road) {
    if (race.abort('Position changed')) return
    car.reset(p)
    sound.reset()
    contact.reset()
    yaw = car.yaw
    tilt = bank = outside = vertical = 0
    trails.reset()
    prev = map.driveHit(car.x, car.z, road)
    const { wheelbase, track } = car.spec
    const roll = (a: number, length: number) => {
      const dx = (Math.sin(a) * length) / 2,
        dz = (-Math.cos(a) * length) / 2
      return Math.atan((surface(car.x + dx, car.z + dz) - surface(car.x - dx, car.z - dz)) / length)
    }
    vertical = tilt = roll(yaw, wheelbase)
    bank = roll(yaw + Math.PI / 2, track)
    city.update(car.x, car.z)
  }
  function reset(spawn: boolean, auto = false) {
    if (race.abort('Car reset')) return
    const back = !spawn && map.freewayReturn(car.x, car.z, prev.seg.road, 6)
    if (back) {
      place(back, back.road)
      resets++
      ui.toast('Map edge  /  Returning on ' + back.road.ref?.replace(' ', '-'))
      return
    }
    if (spawn) navigation.clear()
    place(
      spawn ? map.spawn() : map.safe(car.x, car.z, car.yaw, prev.seg.road),
      spawn ? undefined : prev.seg.road,
    )
    resets++
    ui.toast(auto ? 'Back on the road' : 'Reset  /  ' + prev.seg.road.name)
  }
  const pause = (value: boolean, nearby: boolean | 'building' = false) => {
    if (value && race.abort('Trial paused')) return
    paused = value
    el('pause').hidden = !value
    // Only the map needs manual focus return. Native dialogs handle it themselves.
    if (value) {
      const active = document.activeElement
      mapOpener = active instanceof HTMLElement && el('hud').contains(active) ? active : null
    }
    el('hud').inert = value
    keys.clear()
    touch.clear()
    sound.update(car.speed, false, 0, paused)
    if (paused) {
      navigation.open(nearby)
      if (!el('pause').contains(document.activeElement)) el('resume').focus({ preventScroll: true })
    } else {
      if (!race.active() && !lookout.active()) mapOpener?.focus({ preventScroll: true })
      mapOpener = null
      const active = document.activeElement
      if (active instanceof HTMLButtonElement && el('hud').contains(active) && !active.matches(':focus-visible'))
        active.blur()
      last = performance.now()
      draw()
    }
  }
  const railCam = railCamera(camera, train.follow, draw, (name) => navigation.startAt(name, false))
  el('preview').addEventListener('pointerdown', () => sound.unlock())
  el('scene').addEventListener('pointerdown', () => {
    if (railCam.active()) sound.unlock()
  })
  const lookout = streetCamera(map, camera, place, draw, railCam)
  function openRail(view: RailView, startTime?: number) {
    navigation.clear()
    if (paused) {
      paused = false
      el('pause').hidden = true
      el('hud').inert = false
      keys.clear()
      touch.clear()
      ;(document.activeElement as HTMLElement)?.blur()
    }
    railCam.show(view, startTime)
    sound.update(car.speed, false, 0, true)
    last = performance.now()
    draw()
  }
  function resumeDrive() {
    lookout.leave()
    last = performance.now()
    draw()
  }
  el('driveNow').onclick = () => {
    sound.unlock()
    resumeDrive()
  }
  function viewerMap() {
    const restore = lookout.fromMap()
    lookout.leave()
    pause(true, restore ? 'building' : true)
    if (!restore) el('resume').focus({ preventScroll: true })
  }
  el('viewMap').onclick = viewerMap
  const navigation = atlas(
    map,
    car,
    lots,
    (pose, road, resume = true) => {
      if (pose) {
        place(pose, road)
        if (resume && !prev.seg.road.freeway)
          ui.toast(map.parking?.stationAt(car.x, car.z)?.name ?? prev.seg.road.name)
      }
      if (resume) pause(false)
    },
    ui.toast,
    () => atHit(prev),
    (site) => {
      if (site.osmId === 394227414) openRail('station')
      else {
        lookout.focus(site, true)
        pause(false)
        el('preview').focus({ preventScroll: true })
      }
    },
    openRail,
  )
  const radar = (el('radar') as HTMLCanvasElement).getContext('2d')!
  el('resume').onclick = () => pause(false)
  const picker = garage(renderer, car, (choice, mode) => {
    if (choice && (choice !== car.spec || mode !== car.handling)) {
      contact.reset()
      const parked = inBay(car, car.spec)
      car.select(choice, mode)
      // A longer replacement can extend into the workbench or door jamb.
      if (bayImpact(car, car.spec)) {
        const [x, z] = bayPoint(0, parked ? 5 : -7)
        place({ x, z, yaw: bayHeading + Math.PI / 2 })
      }
      sound.select(choice)
      yaw = car.yaw
      trails.reset()
      ui.toast(choice.model + (car.handling === 'sim' ? '  /  Sim' : '  /  Arcade'))
    }
    if (race.menu()) {
      if (choice) race.changed()
      return
    }
    if (menu.dialog.open) {
      if (!choice) return draw()
      menu.dialog.close()
    }
    // Back from the map's garage returns to the same search and selection.
    if (!choice && !el('pause').hidden) draw()
    else pause(false)
  })
  const race = racing(scene, map, car, testing, {
    garage: openGarage,
    directions(course) {
      if (el('pause').hidden) pause(true)
      navigation.raceRoute(course)
    },
    freeze() {
      paused = true
      keys.clear()
      touch.clear()
      sound.update(car.speed, false, 0, true)
    },
    stage(gate) {
      sound.unlock()
      navigation.clear()
      place(gate, gate.road)
    },
    pose: () => ({ x: car.x, y: surface(car.x, car.z), z: car.z, yaw: car.yaw, tilt, bank }),
    resume() {
      pause(false)
      // Drawing the staged scene can compile shaders on first use.
      last = performance.now()
    },
  })
  navigation.raceStarts(race.discovery, race.open)
  race.discovery.button.onclick = () => {
    if (paused || race.active() || lookout.active()) return
    const near = race.discovery.nearby(car, prev)
    if (!near) return
    pause(true)
    race.open(near.id)
  }
  function openGarage() {
    if (race.abort('Garage opened')) return
    sound.unlock()
    keys.clear()
    touch.clear()
    paused = true
    sound.update(car.speed, false, 0, true)
    picker.open()
  }
  el('openGarage').onclick = el('mapGarage').onclick = openGarage
  function toggleCamera() {
    const label = views.cycle()
    wide = views.mode() === 'wide'
    ui.toast(label)
    if (testing) draw()
  }
  function toggleSound() {
    sound.muted = !sound.muted
    el('soundPad').setAttribute('aria-pressed', String(sound.muted))
    ui.toast(sound.muted ? 'Sound off' : 'Sound on')
  }
  function toggleFeel() {
    roadFeel = !roadFeel
    try {
      localStorage.setItem(feelKey, roadFeel ? 'road' : 'classic')
    } catch {
      // Private browsing can disallow storage. The session still works.
    }
    ui.toast(roadFeel ? 'Camera feel  /  Road' : 'Camera feel  /  Classic')
    draw()
  }
  function toggleAssists() {
    car.assists = !car.assists
    ui.toast(car.assists ? 'Assists: Sport' : 'Assists: Off (Sim)')
  }
  const gamepadActions = {
    camera: toggleCamera,
    map: () => pause(!paused),
    reset: (home: boolean) => reset(home),
    assists: toggleAssists,
  }
  const sizeDialog = touchSizePicker(() => {
    if (!menu.dialog.open) pause(false)
  })
  const menu = driveMenu(car, sound, {
    freeze: () => {
      keys.clear()
      touch.clear()
      paused = true
      sound.update(car.speed, false, 0, true)
    },
    pause,
    garage: openGarage,
    audio: toggleSound,
    feel: () => (roadFeel ? 'road' : 'classic'),
    toggleFeel,
    size: sizeDialog,
  })
  const touch = touchControls({
    ready: () => !paused && !lookout.active(),
    unlock: () => sound.unlock(),
    map: () => {
      if (!race.abort('Trial ended')) pause(true)
    },
    restartTrial: () => {
      if (race.active()) race.restart()
    },
    exitTrial: () => race.abort('Trial ended'),
    reset: (home) => {
      touch.clear()
      if (!home && race.active()) race.restart()
      else reset(home)
    },
    sound: toggleSound,
    camera: toggleCamera,
    size: () => {
      // A trial must never suspend while the results clock is running.
      if (race.abort('Controls opened')) return
      keys.clear()
      touch.clear()
      paused = true
      sound.update(car.speed, false, 0, true)
      sizeDialog.showModal()
    },
  })
  window.addEventListener('resize', () => {
    touch.clear()
    if (!mobile && sizeDialog.open) sizeDialog.close()
    if (menu.dialog.open && !picker.active()) draw()
    if (testing && !paused && !lookout.active()) draw()
  })
  function releaseInputs() {
    keys.clear()
    touch.clear()
    if (race.abort('Focus lost')) return
    if (playing && !testing && !lookout.active() && !paused) pause(true)
  }
  addEventListener('blur', releaseInputs)
  addEventListener('pagehide', () => race.abort('Page hidden'))
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) releaseInputs()
  })
  renderer.domElement.addEventListener('webglcontextlost', (e) => {
    e.preventDefault()
    releaseInputs()
  })
  renderer.domElement.addEventListener('webglcontextrestored', () => {
    resize()
    draw()
  })
  const relevant = [
    'KeyB',
    'KeyW',
    'KeyA',
    'KeyS',
    'KeyD',
    'ArrowLeft',
    'ArrowRight',
    'ArrowUp',
    'ArrowDown',
    'Space',
    'KeyC',
    'KeyR',
    'KeyF',
    'KeyH',
    'KeyM',
    'KeyG',
    'Escape',
    'KeyP',
    'KeyT',
    'KeyX',
  ]
  addEventListener('keydown', (e) => {
    if (picker.active() || sizeDialog.open || menu.dialog.open) return
    if (e.code === 'Space' && (e.target === el('driveOpen') || e.target === race.discovery.button)) return
    if (race.menu()) {
      if (e.target instanceof HTMLSelectElement) return
      if (e.code === 'KeyR' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) race.restart()
      return
    }
    if (
      paused &&
      e.code !== 'Escape' &&
      (e.target instanceof HTMLInputElement ||
        (e.target instanceof HTMLButtonElement && ['Space', 'Enter'].includes(e.code)))
    )
      return
    if (lookout.active() && e.target instanceof HTMLButtonElement && e.code === 'Space') return
    if (e.target instanceof HTMLInputElement && e.target.type === 'range' && e.key.startsWith('Arrow')) return
    if (e.ctrlKey || e.metaKey || e.altKey || !relevant.includes(e.code)) return
    e.preventDefault()
    if (e.repeat) return
    sound.unlock()
    if (race.active()) {
      if (e.code === 'KeyR' && !e.shiftKey) return race.restart()
      if (e.code === 'Escape') return race.abort('Trial ended')
      if (e.code === 'KeyH') return
      if (['KeyT', 'KeyB'].includes(e.code)) return race.abort('Left the trial')
    }
    if (e.code === 'KeyB' && !lookout.active()) {
      const near = !paused ? race.discovery.nearby(car, prev) : undefined
      if (!paused) pause(true)
      race.open(near?.id)
      return
    }
    if (e.code === 'KeyT' && !lookout.active()) {
      openRail('station')
      return
    }
    if (lookout.active()) {
      if (!railCam.active() && ['KeyC', 'ArrowRight', 'ArrowLeft'].includes(e.code)) {
        lookout.next(e.code === 'ArrowLeft' ? -1 : 1)
        return
      }
      if (railCam.active()) {
        if (e.code === 'KeyF') {
          toggleSound()
          return
        }
        if (e.code === 'Space') {
          railCam.toggle()
          return
        }
        if (e.code === 'KeyC' || e.code === 'ArrowRight' || e.code === 'ArrowLeft' || e.code === 'KeyT') {
          railCam.switchView(e.code === 'ArrowLeft' ? -1 : 1)
          return
        }
      }
      if (e.code === 'KeyH') {
        el('preview').hidden = !el('preview').hidden
        if (!railCam.active()) el('preview').focus({ preventScroll: true })
        return
      }
      if (e.code === 'KeyM' || e.code === 'KeyP' || (e.code === 'Escape' && lookout.fromMap())) {
        viewerMap()
        return
      }
      resumeDrive()
      if (e.code === 'Escape') return
    }
    if (e.code === 'KeyG') {
      openGarage()
      return
    }
    if (e.code === 'KeyP' && !paused && !race.active()) return menu.open()
    if (['KeyM', 'Escape', 'KeyP'].includes(e.code)) {
      pause(!paused)
      return
    }
    if (e.code === 'KeyF') toggleSound()
    if (paused) return
    // Once driving resumes, Space should brake even if a HUD button had focus.
    if (
      e.target instanceof HTMLButtonElement &&
      el('hud').contains(e.target) &&
      (e.code.startsWith('Arrow') || ['KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(e.code))
    ) e.target.blur()
    keys.add(e.code)
    if (e.code === 'KeyR') reset(e.shiftKey)
    if (e.code === 'KeyC') toggleCamera()
    if (e.code === 'KeyX') toggleAssists()
    if (e.code === 'KeyH') el('hud').hidden = !el('hud').hidden
  })
  addEventListener('keyup', (e) => keys.delete(e.code))
  const down = (a: string, b: string) => keys.has(a) || keys.has(b)
  function input(): Controls {
    const digital = {
      gas: touch.state.gas || down('KeyW', 'ArrowUp'),
      brake: touch.state.brake || down('KeyS', 'ArrowDown'),
      steer: clamp(
        touch.state.steer + Number(down('KeyD', 'ArrowRight')) - Number(down('KeyA', 'ArrowLeft')),
        -1,
        1,
      ),
      hand: touch.state.hand || keys.has('Space'),
    }
    return paused || lookout.active() ? digital : withGamepad(digital, gamepadActions)
  }
  function step(control: Controls) {
    if (!race.drive()) return
    seconds += dt
    const { width, wheelbase, track, length } = car.spec
    const x = car.x,
      z = car.z,
      dx = (Math.sin(car.yaw) * wheelbase) / 2,
      dz = (-Math.cos(car.yaw) * wheelbase) / 2
    const grade = (surface(x + dx, z + dz) - surface(x - dx, z - dz)) / wheelbase
    const oldYaw = car.yaw
    car.step(control, clamp(prev.margin / 2, 0, 1), grade, surface)
    const before = prev
    if (map.freewayReturn(car.x, car.z, before.seg.road)) {
      reset(false, true)
      return
    }
    prev = map.driveHit(car.x, car.z, before.seg.road)
    contact.candidates.length = 0
    const road = prev.seg.road
    deckRails.collectDecks(car, map, prev.seg, contact.candidates)
    if (!road.deck) city.collectRails(car.x, car.z, contact)
    const strike = contact.resolve(car)
    if (strike >= 0) {
      railSteps++
      if (strike > 1.2) {
        railHits++
        impactNormal = strike
        sound.bump()
      }
      prev = map.driveHit(car.x, car.z, before.seg.road)
    }
    const nearPad = map.data.padRadius > 0 && Math.hypot(car.x - map.data.pad[0], car.z - map.data.pad[1]) < 19
    // Parked objects and storefronts stay solid on pavement. Two end
    // probes plus the center let the nose and tail follow tight turns.
    // On a direct approach to a Great Mall column the nose can reach
    // concrete while the centre is still on the curb outside the slab.
    // Widen only the obstacle query near driveways. The drivable patch
    // itself ends at the concrete, even when only a bumper reaches it.
    const parkingLot =
      !prev.seg.road.deck &&
      (prev.seg.road.parking || map.parking!.contains(car.x, car.z) ||
        roofDistance(car.x, car.z) < 3.5 || map.driveways.contains(car.x, car.z, car.spec.length / 2))
    const radius = car.spec.width / 2
    const reach = car.spec.length / 2 - radius
    const fx = Math.sin(car.yaw) * reach,
      fz = -Math.cos(car.yaw) * reach
    let obstacle: ReturnType<typeof city.collide> = null
    let armX = 0,
      armZ = 0
    if (parkingLot) {
      for (const [ax, az] of [
        [0, 0],
        [fx, fz],
        [-fx, -fz],
      ]) {
        const hit = city.collide(car.x + ax, car.z + az, radius)
        if (hit && (!obstacle || hit.depth > obstacle.depth)) {
          obstacle = hit
          armX = ax
          armZ = az
        }
      }
    } else if (prev.margin > (prev.seg.road.freeway && !prev.seg.road.deck ? -2.5 : 0) || nearPad) {
      obstacle = city.collide(car.x, car.z, nearPad ? length * 0.43 : width * 0.52)
    }
    const onTracks =
      !race.active() &&
      prev.margin > 0.3 &&
      !prev.seg.road.deck &&
      map.rail?.occupied(car.x, car.z, radius, map.height(car.x, car.z))
    if (obstacle) {
      const impactSpeed = car.resolveCollision(obstacle.nx, obstacle.nz, obstacle.depth, armX, armZ)
      if (impactSpeed > 1.2) {
        bumps++
        sound.bump()
      }
      prev = map.driveHit(car.x, car.z, before.seg.road)
    } else if (onTracks || (!road.deck && bayImpact(car, car.spec))) {
      car.yaw = oldYaw
      car.x = x
      car.z = z
      if (Math.abs(car.speed) > 1.2) {
        bumps++
        sound.bump()
      }
      car.speed *= -0.18
      car.course = car.yaw
      prev = before
    }
    if (prev.margin > 0.5) outside += dt
    else outside = 0
    // A missed corner should cost a few seconds, not the entire climb.
    if (outside > 2.25 || prev.margin > 8.5) {
      reset(!Number.isFinite(prev.d), true)
      if (paused) return
    }
    trails.step(car, prev.seg.road)
    if (control.gas || control.brake) playing = true
    const a = 1 - Math.exp(-dt * 8)
    // Critically short chase lag and a velocity bias preserve the view through a slide.
    const target = car.yaw + angle(car.course - car.yaw) * 0.34
    yaw += angle(target - yaw) * a
    zoom = lerp(zoom, wide ? 1 : 0, a)
    tilt = lerp(tilt, Math.atan(grade), a)
    const side = track / wheelbase
    const across = surface(x - dz * side, z + dx * side) - surface(x + dz * side, z - dx * side)
    bank = lerp(bank, Math.atan(across / track), a)
    vertical = lerp(vertical, tilt, 1 - Math.exp(-dt * 4.5))
    if (!race.active() && !paused && !lookout.active()) {
      const found = race.discovery.step(car, prev, x, z)
      if (found) ui.toast(found.course.name + (found.saved ? ' unlocked' : ' unlocked for this session'))
    }
    race.step(prev.seg.road)
  }
  function draw() {
    const { x, z } = car,
      y = surface(x, z),
      v = Math.abs(car.speed)
    // A narrow screen needs more horizontal visibility and clear space
    // below the rear bumper for the player's thumbs.
    const portrait = clamp((1.1 - camera.aspect) * 1.6, 0, 1)
    // Leave room to see over tall roofs and behind the pickup bed.
    const height = car.spec.height - 1.27
    const size = (car.spec.length - 4.12) * 0.61 + height * 0.7
    // Road holds the chase lens and nominal follow position steady at speed.
    // Keep all local clearance limits and the fitted driver views.
    const road = roadFeel && !lookout.active() && (views.mode() === 'chase' || views.mode() === 'wide')
    const follow = road
      ? 6.15 + size + zoom * 2.98 + portrait * 1.25
      : 6.6 + size + zoom * 2.53 + v * 0.027 + portrait * 0.85
    const distance = libraryChase(x, z, follow)
    const back = prev.seg.road.deck ? distance : map.driveways.chase(x, z, yaw, distance),
      tx = x - Math.sin(yaw) * back,
      tz = z + Math.cos(yaw) * back
    const lift = road
      ? 2.1 + height * 1.7 + zoom * 1.63 + portrait * 0.95
      : 2.48 + height * 1.6 + zoom * 1.25 + v * 0.004 + portrait * 0.64
    const groundY = map.height(tx, tz)
    // Ease a tall vehicle's wide camera under the garage beams on approach.
    const ceiling = map.parking?.stationAt(tx, tz)
      ? groundY + 4.8
      : groundY + 4.75 + Math.max(0, roofDistance(tx, tz) - 1) * 0.14
    const cy = Math.min(
      ceiling,
      shellCeiling(tx, tz, groundY),
      libraryCeiling(tx, tz),
      Math.max(y + lift - Math.tan(vertical) * back, groundY + 1.12),
    )
    const boom = nearBay(x, z) ? bayCamera(car, tx, tz, cy) : undefined
    camera.position.set(boom?.x ?? tx, boom?.y ?? cy, boom?.z ?? tz)
    const pitch = Math.atan2(y + 0.85 + height * 0.63 + zoom * 0.15 - camera.position.y, back * (boom?.t ?? 1) + 2.3)
    // Reserve a little more of the foreground on short screens, especially
    // when the system gesture bar occupies the bottom edge.
    const inset = mobile ? 0.036 + 0.047 * clamp((820 - innerHeight) / 230, 0, 1) : 0
    camera.rotation.set(pitch - inset, -yaw, 0, 'YXZ')
    const lens = road ? 50 + zoom * 5 : 48 + v * 0.19 + zoom * 2
    camera.fov = lens + portrait * 21 + (mobile ? 4 * (1 - portrait) : 0)
    camera.far = 5500 + 6500 * T.MathUtils.smoothstep(y, 115, 400)
    camera.updateProjectionMatrix()
    sound.passBy(flow(seconds, car, prev.seg.road))
    trails.draw()
    views.draw(body(car, y, tilt, bank), camera, lookout.active())
    lookout.update()
    const focus = railCam.active() ? camera.position : undefined
    city.update(focus?.x ?? x, focus?.z ?? z)
    updateSignals(seconds)
    terrain(x, z, car.yaw, car.braking, car.spec, y, focus)
    track(camera.position.x, camera.position.z)
    const trainSound = train(focus ? railCam.seconds() : seconds, camera)
    sound.rail(trainSound, !!focus, railCam.paused())
    sky(camera)
    const course = race.draw()
    race.discovery.draw(prev, !course && !paused && !lookout.active() && !el('hud').hidden)
    renderer.render(scene, camera)
    frames++
    const pad = map.data.pad
    const street =
      map.data.padRadius && Math.hypot(pad[0] - x, pad[1] - z) < 18
        ? 'Game turnaround'
        : (map.parking?.stationAt(x, z)?.name ?? prev.seg.road.name)
    ui.update(
      prev.margin,
      onApron(x, z)
        ? inBay(car, car.spec) && Math.abs(car.speed) < 0.03
          ? 'Parked · Bay 01'
          : bayName
        : prev.seg.road.parking
          ? navigation.parkingLabel(x, z, street)
          : !prev.seg.road.deck && map.driveways.parked(car)
            ? 'Parked · Driveway'
            : street,
      y,
      mobile,
      prev.seg.road,
    )
    navigation.radar(radar, course)
  }
  // Keep input and simulation responsive, but spare the GPU when parked.
  let lastMotion = 0,
    lastDraw = 0
  function animate(now: number) {
    const racing = race.active()
    // Both clocks use the same monotonic timestamp. Race timing must see
    // the complete gap so it can invalidate a run after a long suspension.
    const elapsed = Math.max(0, (now - last) / 1000)
    last = Math.max(last, now)
    if (!paused && railCam.active()) {
      railCam.tick(Math.min(0.12, elapsed))
      draw()
    } else if (!paused && lookout.hall.water() && now - lastDraw >= (mobile ? 83 : 50)) {
      // Animate only the visible fountain. Keep the driving simulation paused.
      draw()
      lastDraw = now
    } else if (!paused && !lookout.active()) {
      const ctrl = input()
      const count = racing ? race.ticks(elapsed) : clock.ticks(elapsed)
      for (let i = 0; i < count && !paused; i++) step(ctrl)
      const peakSlip = car.handling === 'sim' ? Math.max(car.drift, ...car.wheels.map((w) => w.skid)) : car.drift
      const realAudio =
        car.handling === 'sim'
          ? { rpm: car.rpm, gear: car.gear, load: car.throttleLoad, shiftCut: car.shiftCut }
          : undefined
      sound.update(
        car.speed,
        ctrl.gas,
        peakSlip,
        paused,
        ctrl.gas ? (ctrl.throttle ?? 1) : 0,
        ctrl.brake ? (ctrl.pressure ?? 1) : 0,
        views.mode() === 'cockpit',
        realAudio,
      )
      if (
        car.speed ||
        ctrl.gas ||
        ctrl.brake ||
        ctrl.hand ||
        ctrl.steer ||
        Math.abs(zoom - Number(wide)) > 0.001
      )
        lastMotion = now
      if (racing || !mobile || now - lastMotion < 1200 || now - lastDraw >= 125) {
        draw()
        lastDraw = now
      }
    }
    requestAnimationFrame(animate)
  }
  const buildingParam = query.get('building')
  const site = buildingParam ? lots.buildings.find((b) => b.osmId === Number(buildingParam)) : undefined
  const requestedView = query.get('rail')
  if (isRailView(requestedView)) openRail(requestedView, query.has('time') ? Number(query.get('time')) : undefined)
  else if (site?.osmId === 394227414 || query.get('place')?.toLowerCase() === 'bart') openRail('station')
  else if (site) lookout.focus(site)
  else if (query.has('creek')) lookout.creek(query.get('creek')!)
  else if (query.has('place')) navigation.startAt(query.get('place')!)
  draw()
  el('hud').inert = paused
  el('credit').inert = false
  el('loading').remove()
  if (lookout.active() && !railCam.active()) el('preview').focus({ preventScroll: true })
  if (testing) {
    let replay = driver(map, car)
    Object.assign(window, {
      gameTest: {
        signalInspection,
        // Inspection cameras live only in the existing ?test replay harness.
        inspection: (x: number, z: number, yaw: number) => {
          place({ x, z, yaw })
          draw()
          return report()
        },
        detail: (x: number, z: number, h: number, tx: number, tz: number, th: number, magnification = 1) => {
          draw()
          camera.position.set(x, map.height(x, z) + h, z)
          camera.lookAt(tx, map.height(tx, tz) + th, tz)
          camera.zoom = magnification
          camera.updateProjectionMatrix()
          sky(camera)
          renderer.render(scene, camera)
          camera.zoom = 1
          camera.updateProjectionMatrix()
        },
        approach: (node: number, from: number, metres: number) => {
          const control = map.data.controls!.find((c) => c.node === node && c.from === from)
          if (!control?.bar) throw Error('Missing controlled approach')
          const {
            heading: yaw,
            bar: [x, z],
          } = control
          place({ x: x - Math.sin(yaw) * metres, z: z + Math.cos(yaw) * metres, yaw })
          draw()
          return report()
        },
        followRoute: () => {
          const points = navigation.routePoints()
          if (!points) throw Error('Choose a destination on the map first')
          replay = driver(map, car, points)
          return points.length
        },
        report,
        draw,
        advance: (count: number, show = true) => {
          if (railCam.active()) railCam.tick(count * dt)
          else if (!paused) for (let i = 0; i < count && !paused; i++) step(input())
          if (show) draw()
          return report()
        },
        replay: (count: number, show = true) => {
          for (let i = 0; i < count && !paused && !replay.status().complete; i++) step(replay.next())
          if (show) draw()
          return { ...report(), ...replay.status() }
        },
      },
    })
  } else {
    last = performance.now()
    requestAnimationFrame(animate)
  }
}
init().catch((e) => {
  console.error(e)
  el('loadStatus').textContent = 'Check your connection and WebGL 2, then reload.'
  el('loadStatus').classList.add('mah-feedback')
  el('loadProgress').hidden = true
  const retry = document.createElement('button')
  retry.classList.add('mah-action')
  retry.setAttribute('aria-describedby', 'loadStatus')
  retry.textContent = 'Reload'
  retry.onclick = () => location.reload()
  el('loading').append(retry)
})
