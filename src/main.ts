import './style.css'
import './mobile.css'
import './map-mobile.css'
import { lockTouchViewportZoom, touchControls, touchSizePicker, useTouchLayout } from './touch'
import { loadCity } from './load'
import { attachCorridorToTerrain } from './corridor'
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
import { traffic, type TrafficDensity } from './traffic'
import { ground } from './ground'
import { makeSky } from './sky'
import { loadFoothills } from './foothills'
import { scenery } from './scenery'
import { makeCar, preloadVehicle } from './roadster'
import { drivingViews, preloadDrivingView, onMirrorContextRestored } from './cockpit/views'
import { garage, lastVehicle, lastHandling } from './garage'
import { resolveCarTire } from './cars/registry'
import { isTireCompoundId, TIRE_COMPOUNDS } from './tires'
import { vehicles } from './vehicles'
import { DriveClock, withGamepad } from './drivingInput'
import { driveMenu } from './driveMenu'
import { Motor } from './sound'
import { hud, el } from './hud'
import { telemetry } from './telemetry'
import { effects } from './effects'
import { createWeather } from './weather'
import { lookdevUniforms, setupDrivingLookdev } from './lookdev'
import { createDrivingPostFx } from './postfx'
import type { Weather } from './surfacePhysics'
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
  const shiftParam = query.get('shift')
  const shiftKey = 'open-roads.transmission'
  const readTransmission = (): 'auto' | 'manual' => {
    if (shiftParam === 'manual' || shiftParam === 'auto') return shiftParam
    try {
      return localStorage.getItem(shiftKey) === 'manual' ? 'manual' : 'auto'
    } catch {
      return 'auto'
    }
  }
  const weatherKey = 'open-roads.weather'
  const weatherOrder: readonly Weather[] = ['dry', 'wet', 'rain']
  const weatherLabel = (w: Weather) => (w === 'dry' ? 'Dry' : w === 'wet' ? 'Wet' : 'Rain')
  const readWeather = (): Weather => {
    const param = query.get('weather')
    if (param === 'dry' || param === 'wet' || param === 'rain') return param
    try {
      const saved = localStorage.getItem(weatherKey)
      if (saved === 'dry' || saved === 'wet' || saved === 'rain') return saved
    } catch {
      // Storage may be unavailable in private browsing.
    }
    return 'dry'
  }
  let chosenWeather: Weather = readWeather()
  const trafficKey = 'open-roads.traffic'
  const trafficOrder: readonly TrafficDensity[] = ['off', 'light', 'normal', 'heavy']
  const trafficLabel = (d: TrafficDensity) =>
    d === 'off' ? 'Off' : d === 'light' ? 'Light' : d === 'heavy' ? 'Heavy' : 'Normal'
  const readTraffic = (): TrafficDensity => {
    const param = query.get('traffic')
    if (param === 'off' || param === 'light' || param === 'normal' || param === 'heavy') return param
    try {
      const saved = localStorage.getItem(trafficKey)
      if (saved === 'off' || saved === 'light' || saved === 'normal' || saved === 'heavy') return saved
    } catch {
      // Storage may be unavailable in private browsing.
    }
    return 'normal'
  }
  let chosenTraffic: TrafficDensity = readTraffic()
  const vehicle = vehicles.find(v => v.id === query.get('car')) ?? lastVehicle()
  let mobile = useTouchLayout()
  document.documentElement.classList.toggle('touch-ui', mobile)
  lockTouchViewportZoom()
  const [{ streets, lots, grid, roofs, parking, rail, stream, corridorLoaded, loadSierra }, hills] = await Promise.all([
    loadCity(),
    loadFoothills(),
    preloadVehicle(vehicle),
    preloadDrivingView(vehicle, query.get('view')),
  ])
  const tireParam = query.get('tire')
  const initialTire = isTireCompoundId(tireParam) ? tireParam : resolveCarTire(vehicle).compound
  const map = new Terrain(streets, grid, parking),
    car = new Car(vehicle, handling === 'arcade' || handling === 'sim' ? handling : lastHandling(), initialTire),
    sound = new Motor()
  car.transmission = readTransmission()
  car.weather = chosenWeather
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
  const camera = new T.PerspectiveCamera(49, 1, 0.08, 5500)
  let postFx: ReturnType<typeof createDrivingPostFx>
  const resize = () => {
    mobile = useTouchLayout()
    document.documentElement.classList.toggle('touch-ui', mobile)
    const w = Math.max(1, innerWidth),
      h = Math.max(1, innerHeight)
    const ratio = mobile
      ? Math.min(devicePixelRatio, 1.8, Math.sqrt(1060000 / (w * h)))
      : Math.min(devicePixelRatio, 1.6, 2500 / w)
    renderer.setDrawingBufferSize(w, h, ratio)
    postFx?.resize(w, h, ratio)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
  }
  resize()
  window.addEventListener('resize', resize)
  const hemi = new T.HemisphereLight(night ? 0x6c86c4 : 0xffe0da, 0x5a4b78, 1.0)
  scene.add(hemi)
  const sun = new T.DirectionalLight(night ? 0x9fb8ff : 0xffc78e, 2.0)
  scene.add(sun)
  const lookdev = setupDrivingLookdev(renderer, scene, sun, hemi, { daylight, night, mobile })
  postFx = createDrivingPostFx(renderer, { daylight, night, mobile })
  const sky = makeSky(scene, hills, daylight, night)
  const weatherFx = createWeather(scene, sun, hemi, night, daylight, (wetness, envScale, overcast, fogColor) => {
    lookdev.setWeather(wetness, envScale, overcast, fogColor)
  })
  const flow = traffic(scene, map)
  map.rail = new RailPlan(rail, map)
  const track = railway(scene, map, map.rail)
  railStation(scene, map, rail.lines)
  const train = trains(scene, rail.lines)
  let activeRoofs: Uint16Array = roofs
  const trails = effects(scene, map),
    city = scenery(
      scene,
      map,
      { ...lots, buildings: lots.buildings.filter((l) => !stationBuildings.has(l.osmId)) },
      activeRoofs,
    ),
    deckRails = new BarrierGrid(),
    contact = new BarrierContact(),
    terrain = ground(scene, map, city.flats, deckRails, !!stream),
    body = makeCar(scene, () => draw(), { preset: lookdev.preset, envMap: lookdev.envMap }),
    ui = hud(map, car),
    tele = telemetry(car)
  const shadowDir = new T.Vector3()
  let lastControl: Controls = { gas: false, brake: false, steer: 0, hand: false }
  car.reset(map.spawn())
  const mirrorParam = query.get('mirror')
  const mirrorKey = 'open-roads.mirrors'
  const readMirrors = () => {
    if (mirrorParam === '1') return true
    if (mirrorParam === '0') return false
    try {
      return localStorage.getItem(mirrorKey) === '1'
    } catch {
      return false
    }
  }
  let liveMirror = readMirrors()
  const views = drivingViews(car, query.get('view'), () => !mobile && liveMirror, () => draw())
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
  let pendingShiftUp = false,
    pendingShiftDown = false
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
    tire: car.tireCompound,
    stockTires: car.isStockTires(),
    rpm: Math.round(car.rpm),
    gear: car.handling === 'sim' ? car.gearText() : undefined,
    transmission: car.transmission,
    clutch: car.clutch,
    revLimiter: car.revLimiter,
    revBlip: car.revBlip,
    assists: car.assists,
    weather: car.weather,
    traffic: chosenTraffic,
    trafficStats: flow.stats(),
    surfaceKind: car.surfaceKind,
    brakeTempFront: car.brakeTempFront,
    brakeTempRear: car.brakeTempRear,
    brakeFade: car.brakeFade,
    hydroplane: car.hydroplane,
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
    mirrors: !mobile && liveMirror,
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
  let sierraReady = corridorLoaded
  let sierraTask: Promise<void> | null = null
  const ensureSierra = () => {
    if (sierraReady) return Promise.resolve()
    if (!sierraTask) {
      sierraTask = loadSierra()
        .then((mount) => {
          const prevLotsLen = lots.buildings.length
          activeRoofs = attachCorridorToTerrain(map, lots, activeRoofs, mount)
          terrain.enableCorridor()
          city.enableCorridor(activeRoofs, lots.buildings.slice(prevLotsLen))
          sierraReady = true
          navigation.refreshCorridor()
          race.refreshCatalog()
        })
        .catch((err) => {
          console.error('Could not load Sierra corridor', err)
          sierraTask = null
        })
    }
    return sierraTask
  }
  let pendingJump: Promise<void> | null = null
  const jumpPlace = (p: Pose, road?: Road, after?: () => void) => {
    const needTiles = stream && !stream.hasCoverage(p.x, p.z)
    const needSierra = !sierraReady && p.x > 800
    if (!needTiles && !needSierra) {
      place(p, road)
      after?.()
      const task = city.preload(p.x, p.z).then(() => {
        if (pendingJump === task) pendingJump = null
      })
      pendingJump = task
      return
    }
    const tasks: Promise<unknown>[] = [city.preload(p.x, p.z)]
    if (needTiles) tasks.push(stream.ensure(p.x, p.z))
    if (needSierra) tasks.push(ensureSierra())
    const task = Promise.all(tasks).then(() => {
      place(p, road)
      after?.()
      draw(true)
      if (pendingJump === task) pendingJump = null
    })
    pendingJump = task
  }
  function place(p: Pose, road?: Road) {
    if (race.abort('Position changed')) return
    car.reset(p)
    sound.reset()
    contact.reset()
    tele.reset()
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
    const target = spawn ? map.spawn() : map.safe(car.x, car.z, car.yaw, prev.seg.road)
    if (stream && !stream.hasCoverage(target.x, target.z)) {
      jumpPlace(target, spawn ? undefined : prev.seg.road, () => {
        resets++
        ui.toast(auto ? 'Back on the road' : 'Reset  /  ' + prev.seg.road.name)
      })
      return
    }
    place(target, spawn ? undefined : prev.seg.road)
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
      if (!sierraReady) void ensureSierra()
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
  const railCam = railCamera(camera, train.follow, () => draw(), (name) => navigation.startAt(name, false))
  el('preview').addEventListener('pointerdown', () => sound.unlock())
  el('scene').addEventListener('pointerdown', () => {
    if (railCam.active()) sound.unlock()
  })
  const lookout = streetCamera(map, camera, place, () => draw(), railCam)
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
        jumpPlace(pose, road, () => {
          if (resume && !prev.seg.road.freeway)
            ui.toast(map.parking?.stationAt(car.x, car.z)?.name ?? prev.seg.road.name)
          if (resume) pause(false)
        })
        return
      }
      if (resume) pause(false)
    },
    ui.toast,
    () => atHit(prev),
    (site) => {
      if (site.osmId === 394227414) {
        openRail('station')
        return
      }
      const cx = site.ring.reduce((s, p) => s + p[0], 0) / site.ring.length
      const cz = site.ring.reduce((s, p) => s + p[1], 0) / site.ring.length
      const show = () => {
        lookout.focus(site, true)
        pause(false)
        el('preview').focus({ preventScroll: true })
      }
      if ((stream && !stream.hasCoverage(cx, cz)) || (!sierraReady && cx > 800)) {
        void Promise.all([
          stream ? stream.ensure(cx, cz) : Promise.resolve(),
          !sierraReady && cx > 800 ? ensureSierra() : Promise.resolve(),
          city.preload(cx, cz),
        ]).then(show)
        return
      }
      show()
      void city.preload(cx, cz).then(() => draw(true))
    },
    openRail,
  )
  // Warm terrain macro-tiles and district chunks when the user previews a map result
  // so clicking Start here / View building opens immediately with full geometry.
  el('matches').addEventListener('click', () => {
    const label = el('placeName').textContent?.trim().toLowerCase()
    if (!label) return
    const b = lots.buildings.find((l) => l.name?.toLowerCase() === label)
    let tx = b?.ring.length ? b.ring.reduce((s, p) => s + p[0], 0) / b.ring.length : undefined
    let tz = b?.ring.length ? b.ring.reduce((s, p) => s + p[1], 0) / b.ring.length : undefined
    if (tx === undefined || tz === undefined) {
      const biz = lots.directory?.businesses.find((d) => d.name.toLowerCase() === label)
      const ctr = biz ? undefined : lots.directory?.centers.find((d) => d.name.toLowerCase() === label)
      const found = biz ?? ctr
      tx = found?.x
      tz = found?.z
    }
    if (tx === undefined || tz === undefined) return
    stream?.prefetch(tx, tz)
    void city.preload(tx, tz)
    if (!sierraReady && tx > 800) void ensureSierra()
  })
  const radar = (el('radar') as HTMLCanvasElement).getContext('2d')!
  el('resume').onclick = () => pause(false)
  const picker = garage(renderer, car, (choice, mode, tire) => {
    if (choice && (choice !== car.spec || mode !== car.handling || (tire && tire !== car.tireCompound))) {
      contact.reset()
      const parked = inBay(car, car.spec)
      car.select(choice, mode, tire)
      // A longer replacement can extend into the workbench or door jamb.
      if (bayImpact(car, car.spec)) {
        const [x, z] = bayPoint(0, parked ? 5 : -7)
        place({ x, z, yaw: bayHeading + Math.PI / 2 })
      }
      sound.select(choice)
      yaw = car.yaw
      trails.reset()
      const tireLabel =
        car.handling === 'sim' && !car.isStockTires()
          ? ' · ' + TIRE_COMPOUNDS[car.tireCompound].shortName
          : ''
      ui.toast(choice.model + (car.handling === 'sim' ? '  /  Sim' + tireLabel : '  /  Arcade'))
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
    ensureCorridor: ensureSierra,
    prefetchCourse: (course) => {
      if (!stream) return
      if (!stream.hasCoverage(course.start.x, course.start.z)) stream.prefetch(course.start.x, course.start.z)
      for (const gate of course.gates) {
        if (!stream.hasCoverage(gate.x, gate.z)) stream.prefetch(gate.x, gate.z)
      }
      if (course.start.x > 800 && !sierraReady) void ensureSierra()
    },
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
      if (stream && !stream.hasCoverage(gate.x, gate.z)) {
        return Promise.all([
          stream.ensure(gate.x, gate.z),
          !sierraReady && gate.x > 800 ? ensureSierra() : Promise.resolve(),
        ]).then(() => place(gate, gate.road))
      }
      if (!sierraReady && gate.x > 800) void ensureSierra()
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
  function toggleTransmission() {
    car.transmission = car.transmission === 'manual' ? 'auto' : 'manual'
    pendingShiftUp = pendingShiftDown = false
    car.clutch = 0
    car.revLimiter = false
    car.revBlip = false
    try {
      localStorage.setItem(shiftKey, car.transmission)
    } catch {
      // Storage may be unavailable in private browsing.
    }
    ui.toast(car.transmission === 'manual' ? 'Transmission: Manual' : 'Transmission: Auto')
    if (testing) draw()
  }
  function cycleWeather() {
    chosenWeather = weatherOrder[(weatherOrder.indexOf(chosenWeather) + 1) % weatherOrder.length]
    try {
      localStorage.setItem(weatherKey, chosenWeather)
    } catch {
      // Storage may be unavailable in private browsing.
    }
    const label = weatherLabel(chosenWeather)
    if (race.active()) {
      car.weather = 'dry'
      ui.toast(`Weather: ${label} (after trial)`)
    } else {
      car.weather = chosenWeather
      ui.toast(`Weather: ${label}`)
    }
    if (testing) draw()
  }
  function cycleTraffic() {
    chosenTraffic = trafficOrder[(trafficOrder.indexOf(chosenTraffic) + 1) % trafficOrder.length]
    try {
      localStorage.setItem(trafficKey, chosenTraffic)
    } catch {
      // Storage may be unavailable in private browsing.
    }
    const label = trafficLabel(chosenTraffic)
    if (race.active()) {
      ui.toast(`Traffic: ${label} (after race)`)
    } else {
      ui.toast(`Traffic: ${label}`)
    }
    if (testing) draw()
  }
  function toggleTelemetry() {
    tele.toggle()
    ui.toast(tele.enabled() ? 'Telemetry  /  On' : 'Telemetry  /  Off')
  }
  function toggleMirrors() {
    if (mobile) return
    liveMirror = !liveMirror
    try {
      localStorage.setItem(mirrorKey, liveMirror ? '1' : '0')
    } catch {
      // Storage may be unavailable in private browsing.
    }
    ui.toast(liveMirror ? 'Cockpit mirrors  /  On' : 'Cockpit mirrors  /  Off')
    draw()
  }
  const gamepadActions = {
    camera: toggleCamera,
    map: () => pause(!paused),
    reset: (home: boolean) => reset(home),
    assists: toggleAssists,
    get manual() {
      return car.transmission === 'manual'
    },
    shiftUp: () => {
      pendingShiftUp = true
    },
    shiftDown: () => {
      pendingShiftDown = true
    },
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
    transmission: () => car.transmission,
    toggleTransmission,
    weather: () => chosenWeather,
    cycleWeather,
    traffic: () => chosenTraffic,
    cycleTraffic,
    telemetry: () => tele.enabled(),
    toggleTelemetry,
    mirrors: () => !mobile && liveMirror,
    toggleMirrors,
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
    tele.resize()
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
    onMirrorContextRestored()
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
    'KeyU',
    'KeyO',
    'KeyN',
    'KeyX',
    'KeyE',
    'KeyQ',
    'ShiftLeft',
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
    if (e.code === 'KeyO') cycleWeather()
    if (e.code === 'KeyN') cycleTraffic()
    if (e.code === 'KeyU') toggleTelemetry()
    if (e.code === 'KeyE') pendingShiftUp = true
    if (e.code === 'KeyQ') pendingShiftDown = true
    if (e.code === 'KeyH') el('hud').hidden = !el('hud').hidden
  })
  addEventListener('keyup', (e) => keys.delete(e.code))
  const down = (a: string, b: string) => keys.has(a) || keys.has(b)
  function input(): Controls {
    const digital: Controls = {
      gas: touch.state.gas || down('KeyW', 'ArrowUp'),
      brake: touch.state.brake || down('KeyS', 'ArrowDown'),
      steer: clamp(
        touch.state.steer + Number(down('KeyD', 'ArrowRight')) - Number(down('KeyA', 'ArrowLeft')),
        -1,
        1,
      ),
      hand: touch.state.hand || keys.has('Space'),
      clutch: keys.has('ShiftLeft') || undefined,
    }
    return paused || lookout.active() ? digital : withGamepad(digital, gamepadActions)
  }
  function step(control: Controls) {
    lastControl = control
    // Fair racing: force dry road physics while a trial is active (including countdown).
    car.weather = race.active() ? 'dry' : chosenWeather
    if (stream && !stream.move(car.x, car.z, car.yaw, car.speed)) return
    if (!sierraReady && car.x > 800) void ensureSierra()
    if (!race.drive()) return
    seconds += dt
    const { width, wheelbase, track, length } = car.spec
    const x = car.x,
      z = car.z,
      dx = (Math.sin(car.yaw) * wheelbase) / 2,
      dz = (-Math.cos(car.yaw) * wheelbase) / 2
    const grade = (surface(x + dx, z + dz) - surface(x - dx, z - dz)) / wheelbase
    const oldYaw = car.yaw
    const stepCtrl =
      pendingShiftUp || pendingShiftDown
        ? { ...control, shiftUp: control.shiftUp || pendingShiftUp, shiftDown: control.shiftDown || pendingShiftDown }
        : control
    pendingShiftUp = pendingShiftDown = false
    const off = clamp(prev.margin / 2, 0, 1)
    const bankAngle = map.roadBank(prev.seg, prev.t, car.yaw)
    car.step(stepCtrl, off, grade, surface, bankAngle)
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
    trails.step(car, prev.seg.road, off)
    if (control.gas || control.brake) playing = true
    const a = 1 - Math.exp(-dt * 8)
    // Critically short chase lag and a velocity bias preserve the view through a slide.
    const slipDelta = angle(car.course - car.yaw)
    const absSlip = Math.abs(slipDelta)
    const slideCam =
      car.speed > 2.5
        ? clamp((absSlip - 0.11) / 0.24, 0, 1) * clamp((1.35 - absSlip) / 0.35, 0, 1)
        : 0
    const target = car.yaw + slipDelta * lerp(0.34, 0.58, slideCam)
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
  function draw(flushTiles = false) {
    const { x, z } = car,
      y = surface(x, z),
      v = Math.abs(car.speed)
    // A narrow screen needs more horizontal visibility and clear space
    // below the rear bumper for the player's thumbs.
    const portrait = clamp((1.1 - camera.aspect) * 1.6, 0, 1)
    // Leave room to see over tall roofs, pickup beds, and 10m buses.
    const height = car.spec.height - 1.27
    const longExtra = Math.max(0, car.spec.length - 6.5) * 0.32
    const size = (car.spec.length - 4.12) * 0.61 + height * 0.7 + longExtra
    // Road holds the chase lens and nominal follow position steady at speed.
    // Keep all local clearance limits and the fitted driver views.
    const road = roadFeel && !lookout.active() && (views.mode() === 'chase' || views.mode() === 'wide')
    const follow = road
      ? 6.15 + size + zoom * 2.98 + portrait * 1.25
      : 6.6 + size + zoom * 2.53 + v * 0.027 + portrait * 0.85
    const distance = libraryChase(x, z, follow)
    const backRaw = prev.seg.road.deck ? distance : map.driveways.chase(x, z, yaw, distance)
    // Prevent extra-long vehicles (e.g. 10m school bus) from ever clipping the rear chase camera.
    const back = car.spec.length > 6.2 ? Math.max(backRaw, car.spec.length * 0.5 + 1.45) : backRaw,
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
    const minHeight = car.spec.height > 2.3 ? Math.max(groundY + 1.12, y + car.spec.height + 0.55) : groundY + 1.12
    const cy = Math.min(
      ceiling,
      shellCeiling(tx, tz, groundY),
      libraryCeiling(tx, tz),
      Math.max(y + lift - Math.tan(vertical) * back, minHeight),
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
    sound.passBy(
      flow.update(seconds, car, prev.seg.road, {
        density: race.active() ? (chosenTraffic === 'off' ? 'off' : 'normal') : chosenTraffic,
        suppressCanyon: race.active(),
      }),
    )
    trails.draw()
    const reflect = views.draw(body(car, y, tilt, bank), camera, lookout.active())
    lookout.update()
    const focus = railCam.active() ? camera.position : undefined
    city.update(focus?.x ?? x, focus?.z ?? z)
    updateSignals(seconds)
    terrain(x, z, car.yaw, car.braking, car.spec, y, focus, flushTiles)
    track(camera.position.x, camera.position.z)
    const trainSound = train(focus ? railCam.seconds() : seconds, camera)
    sound.rail(trainSound, !!focus, railCam.paused())
    lookdevUniforms.uTime.value = seconds
    sky(camera)
    weatherFx.update(camera, race.active() ? 'dry' : chosenWeather, seconds, lastWeatherDt)
    lastWeatherDt = 0
    if (focus || lookout.active()) {
      camera.getWorldDirection(shadowDir)
      lookdev.updateShadow(
        camera.position.x,
        map.height(camera.position.x, camera.position.z),
        camera.position.z,
        shadowDir.x,
        shadowDir.z,
      )
    } else {
      lookdev.updateShadow(x, y, z, Math.sin(yaw), -Math.cos(yaw))
    }
    const course = race.draw()
    race.discovery.draw(prev, !course && !paused && !lookout.active() && !el('hud').hidden)
    reflect?.(renderer, scene, camera, sky, mobile, frames)
    if (postFx) postFx.render(scene, camera, renderer.toneMappingExposure)
    else renderer.render(scene, camera)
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
    navigation.radar(radar, course, race.rival())
    tele.update({ ...lastControl, clutch: car.clutch })
  }
  // Keep input and simulation responsive, but spare the GPU when parked.
  let lastMotion = 0,
    lastDraw = 0,
    lastWeatherDt = 0
  function animate(now: number) {
    const racing = race.active()
    // Both clocks use the same monotonic timestamp. Race timing must see
    // the complete gap so it can invalidate a run after a long suspension.
    const elapsed = Math.max(0, (now - last) / 1000)
    last = Math.max(last, now)
    lastWeatherDt += elapsed
    if (!paused && railCam.active()) {
      railCam.tick(Math.min(0.12, elapsed))
      draw()
    } else if (!paused && lookout.hall.water() && now - lastDraw >= (mobile ? 83 : 50)) {
      // Animate only the visible fountain. Keep the driving simulation paused.
      draw()
      lastDraw = now
    } else if (!paused && !lookout.active()) {
      const ctrl = input()
      const activeWeather: Weather = racing ? 'dry' : chosenWeather
      car.weather = activeWeather
      const count = racing ? race.ticks(elapsed) : clock.ticks(elapsed)
      for (let i = 0; i < count && !paused; i++) step(ctrl)
      const peakSlip = car.handling === 'sim' ? Math.max(car.drift, ...car.wheels.map((w) => w.skid)) : car.drift
      const realAudio =
        car.handling === 'sim'
          ? {
              rpm: car.rpm,
              gear: car.gear,
              load: car.throttleLoad,
              shiftCut: car.shiftCut,
              revBlip: car.revBlip,
              revLimiter: car.revLimiter,
            }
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
        activeWeather,
        car.surfaceKind,
        {
          elevation: surface(car.x, car.z),
          x: car.x,
          daylight: lookdevUniforms.uDaylight.value,
          night: lookdevUniforms.uNight.value,
        },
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
  else if (site) {
    const cx = site.ring.reduce((s, p) => s + p[0], 0) / site.ring.length
    const cz = site.ring.reduce((s, p) => s + p[1], 0) / site.ring.length
    if (stream && !stream.hasCoverage(cx, cz)) await stream.ensure(cx, cz)
    if (!sierraReady && cx > 800) await ensureSierra()
    await city.preload(cx, cz)
    lookout.focus(site)
  } else if (query.has('creek')) lookout.creek(query.get('creek')!)
  else if (query.has('place')) navigation.startAt(query.get('place')!)
  if (pendingJump) await pendingJump
  const initFocus = railCam.active()
    ? camera.position
    : lookout.active() && site?.ring.length
      ? { x: site.ring[0][0], z: site.ring[0][1] }
      : car
  if (stream && !stream.hasCoverage(initFocus.x, initFocus.z)) await stream.ensure(initFocus.x, initFocus.z)
  if (!sierraReady && initFocus.x > 800) await ensureSierra()
  await city.preload(initFocus.x, initFocus.z)
  draw(true)
  el('hud').inert = paused
  el('credit').inert = false
  el('loading').remove()
  if (lookout.active() && !railCam.active()) el('preview').focus({ preventScroll: true })
  if (testing) {
    let replay = driver(map, car)
    Object.assign(window, {
      gameTest: {
        stream: stream?.report,
        ensureRegion: async (x: number, z: number) => {
          if (stream && !stream.hasCoverage(x, z)) await stream.ensure(x, z)
          if (!sierraReady && x > 800) await ensureSierra()
          await city.preload(x, z)
        },
        signalInspection,
        // Inspection cameras live only in the existing ?test replay harness.
        inspection: (x: number, z: number, yaw: number) => {
          place({ x, z, yaw })
          draw(true)
          return report()
        },
        detail: (x: number, z: number, h: number, tx: number, tz: number, th: number, magnification = 1) => {
          draw()
          camera.position.set(x, map.height(x, z) + h, z)
          camera.lookAt(tx, map.height(tx, tz) + th, tz)
          camera.zoom = magnification
          camera.updateProjectionMatrix()
          lookdev.updateShadow(tx, map.height(tx, tz), tz, tx - x, tz - z)
          sky(camera)
          if (postFx) postFx.render(scene, camera, renderer.toneMappingExposure)
          else renderer.render(scene, camera)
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
        setMirrors: (on: boolean) => {
          liveMirror = on
          return report()
        },
        setTraffic: (d: TrafficDensity) => {
          chosenTraffic = d
          draw()
          return report()
        },
        draw: () => draw(true),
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
