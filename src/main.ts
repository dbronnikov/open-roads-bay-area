import './style.css'
import './mobile.css'
import './map-mobile.css'
import { touchControls, useTouchLayout } from './touch'
import { loadCity } from './load'
import * as T from 'three'
import { Car, dt, clamp, angle, lerp, type Controls, type Pose } from './drive'
import { streetCamera } from './lookout'
import { RailPlan } from './railPlan'
import { railway } from './railway'
import { railStation, stationBuildings } from './railStation'
import { trains } from './trains'
import { isRailView, railCamera, type RailView } from './railView'
import { Terrain, type Road } from './map'
import { atlas } from './atlas'
import { atHit } from './navigation'
import { updateSignals } from './controlModels'
import { traffic } from './traffic'
import { ground } from './ground'
import { makeSky } from './sky'
import { scenery } from './scenery'
import { makeCar } from './roadster'
import { garage, lastVehicle } from './garage'
import { Motor } from './sound'
import { hud, el } from './hud'
import { effects } from './effects'
import { driver } from './replay'
import { roofDistance } from './mallGarage'

async function init() {
  let mobile = useTouchLayout()
  document.documentElement.classList.toggle('touch-ui', mobile)
  const { streets, lots, grid, roofs, parking, rail } = await loadCity()
  const map = new Terrain(streets, grid, parking),
    car = new Car(lastVehicle()),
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
  scene.fog = new T.FogExp2(0xbc95b2, 0.00265)
  const daylight = location.search.includes('daylight')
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
  scene.add(new T.HemisphereLight(0xffeee8, 0x8270ad, daylight ? 2.65 : 1.91))
  const sun = new T.DirectionalLight(0xffd6a8, daylight ? 2.1 : 1.32)
  sun.position.set(9, 6, -2)
  scene.add(sun)
  const sky = makeSky(scene)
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
    terrain = ground(scene, map, city.flats),
    body = makeCar(scene),
    ui = hud(map, car)
  car.reset(map.spawn())
  let yaw = car.yaw,
    zoom = 0,
    wide = false,
    tilt = 0,
    bank = 0,
    vertical = 0
  let paused = false,
    last = performance.now(),
    seconds = 0,
    clock = 0,
    frames = 0,
    resets = 0,
    bumps = 0
  let prev = map.closest(car.x, car.z),
    outside = 0,
    playing = false
  const keys = new Set<string>()
  const query = new URLSearchParams(location.search),
    testing = query.has('test')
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
    vehicle: car.spec.id,
    garage: picker.active(),
    drift: car.drift,
    margin: prev.margin,
    parking: !!prev.seg.road.parking || map.parking!.contains(car.x, car.z),
    street: map.parking?.stationAt(car.x, car.z)?.name ?? prev.seg.road.name,
    paused,
    wide,
    frames,
    seconds,
    resets,
    bumps,
    meters: car.odometer,
    render: renderer.info.render,
    muted: sound.muted,
    controls: input(),
  })
  function place(p: Pose, road?: Road) {
    car.reset(p)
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
  const pause = (value: boolean, nearby = false) => {
    paused = value
    el('pause').hidden = !value
    el('hud').inert = value
    keys.clear()
    touch.clear()
    sound.update(car.speed, false, 0, paused)
    if (paused) navigation.open(nearby)
    else {
      ;(document.activeElement as HTMLElement)?.blur()
      last = performance.now()
      draw()
    }
  }
  const railCam = railCamera(camera, train.follow, draw, (name) => navigation.startAt(name))
  el('preview').addEventListener('pointerdown', () => sound.unlock())
  el('scene').addEventListener('pointerdown', () => {
    if (railCam.active()) sound.unlock()
  })
  const lookout = streetCamera(map, camera, place, draw, railCam)
  function openRail(view: RailView, startTime?: number) {
    navigation.clear()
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
  el('viewMap').onclick = () => {
    lookout.leave()
    pause(true, true)
  }
  const navigation = atlas(
    map,
    car,
    lots,
    (pose, road) => {
      if (pose) {
        place(pose, road)
        if (!prev.seg.road.freeway) ui.toast(map.parking?.stationAt(car.x, car.z)?.name ?? prev.seg.road.name)
      }
      pause(false)
    },
    ui.toast,
    () => atHit(prev),
    (site) => {
      if (site.osmId === 394227414) openRail('station')
      else {
        lookout.focus(site)
        pause(false)
      }
    },
    openRail,
  )
  const radar = (el('radar') as HTMLCanvasElement).getContext('2d')!
  el('resume').onclick = () => pause(false)
  const picker = garage(renderer, car, (choice) => {
    if (choice && choice !== car.spec) {
      car.select(choice)
      sound.select(choice)
      yaw = car.yaw
      trails.reset()
      ui.toast(choice.make + ' ' + choice.model)
    }
    // Back from the map's garage returns to the same search and selection.
    if (!choice && !el('pause').hidden) draw()
    else pause(false)
  })
  function openGarage() {
    sound.unlock()
    keys.clear()
    touch.clear()
    paused = true
    sound.update(car.speed, false, 0, true)
    picker.open()
  }
  el('openGarage').onclick = el('mapGarage').onclick = openGarage
  function toggleCamera() {
    wide = !wide
    el('cameraPad').setAttribute('aria-pressed', String(wide))
    ui.toast(wide ? 'Chase  /  Wide' : 'Chase  /  Close')
  }
  function toggleSound() {
    sound.muted = !sound.muted
    el('soundPad').setAttribute('aria-pressed', String(sound.muted))
    ui.toast(sound.muted ? 'Sound off' : 'Sound on')
  }
  const touch = touchControls({
    ready: () => !paused && !lookout.active(),
    unlock: () => sound.unlock(),
    map: () => pause(true),
    reset: (home) => {
      touch.clear()
      reset(home)
    },
    sound: toggleSound,
    camera: toggleCamera,
  })
  window.addEventListener('resize', () => {
    touch.clear()
    if (testing && !paused && !lookout.active()) draw()
  })
  function releaseInputs() {
    keys.clear()
    touch.clear()
    if (playing && !testing && !lookout.active() && !paused) pause(true)
  }
  addEventListener('blur', releaseInputs)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) releaseInputs()
  })
  renderer.domElement.addEventListener('webglcontextlost', releaseInputs)
  renderer.domElement.addEventListener('webglcontextrestored', () => {
    resize()
    draw()
  })
  const relevant = [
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
  ]
  addEventListener('keydown', (e) => {
    if (picker.active()) return
    if (
      paused &&
      e.code !== 'Escape' &&
      (e.target instanceof HTMLInputElement ||
        (e.target instanceof HTMLButtonElement && ['Space', 'Enter'].includes(e.code)))
    )
      return
    if (lookout.active() && e.target instanceof HTMLButtonElement && e.code === 'Space') return
    if (e.ctrlKey || e.metaKey || e.altKey || !relevant.includes(e.code)) return
    e.preventDefault()
    if (e.repeat) return
    sound.unlock()
    if (e.code === 'KeyT' && !lookout.active()) {
      openRail('station')
      return
    }
    if (lookout.active()) {
      if (lookout.hall.active() && ['KeyC', 'ArrowRight', 'ArrowLeft'].includes(e.code)) {
        lookout.hall.next(e.code === 'ArrowLeft' ? -1 : 1)
        draw()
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
        return
      }
      if (e.code === 'KeyM' || e.code === 'KeyP') {
        lookout.leave()
        pause(true, true)
        return
      }
      resumeDrive()
      if (e.code === 'Escape') return
    }
    if (e.code === 'KeyG') {
      openGarage()
      return
    }
    if (['KeyM', 'Escape', 'KeyP'].includes(e.code)) {
      pause(!paused)
      return
    }
    if (e.code === 'KeyF') toggleSound()
    if (paused) return
    keys.add(e.code)
    if (e.code === 'KeyR') reset(e.shiftKey)
    if (e.code === 'KeyC') toggleCamera()
    if (e.code === 'KeyH') el('hud').hidden = !el('hud').hidden
  })
  addEventListener('keyup', (e) => keys.delete(e.code))
  const down = (a: string, b: string) => keys.has(a) || keys.has(b)
  function input(): Controls {
    return {
      gas: touch.state.gas || down('KeyW', 'ArrowUp'),
      brake: touch.state.brake || down('KeyS', 'ArrowDown'),
      steer: clamp(
        touch.state.steer + Number(down('KeyD', 'ArrowRight')) - Number(down('KeyA', 'ArrowLeft')),
        -1,
        1,
      ),
      hand: touch.state.hand || keys.has('Space'),
    }
  }
  function step(control: Controls) {
    seconds += dt
    const { width, wheelbase, track, length } = car.spec
    const x = car.x,
      z = car.z,
      dx = (Math.sin(car.yaw) * wheelbase) / 2,
      dz = (-Math.cos(car.yaw) * wheelbase) / 2
    const grade = (surface(x + dx, z + dz) - surface(x - dx, z - dz)) / wheelbase
    const oldYaw = car.yaw
    car.step(control, clamp(prev.margin / 2, 0, 1), grade)
    const before = prev
    if (map.freewayReturn(car.x, car.z, before.seg.road)) {
      reset(false, true)
      return
    }
    prev = map.driveHit(car.x, car.z, before.seg.road)
    const clearance = width / 2 + 0.09
    if (prev.seg.road.deck && prev.margin > -clearance) {
      const r = prev.seg.road.width * 0.5 - clearance - 0.04
      car.x = prev.x + ((car.x - prev.x) * r) / prev.d
      car.z = prev.z + ((car.z - prev.z) * r) / prev.d
      const toward = prev.seg.heading + (Math.cos(car.yaw - prev.seg.heading) < 0 ? Math.PI : 0)
      car.yaw += angle(toward - car.yaw) * 0.55
      car.course = car.yaw
      car.speed *= 0.91
      prev = map.driveHit(car.x, car.z, prev.seg.road)
    }
    const nearPad = Math.hypot(car.x - map.data.pad[0], car.z - map.data.pad[1]) < 19
    // Parked objects and storefronts stay solid on pavement. Two end
    // probes plus the center let the nose and tail follow tight turns.
    const parkingLot = !prev.seg.road.deck && (prev.seg.road.parking || map.parking!.contains(car.x, car.z))
    const radius = car.spec.width / 2
    const reach = car.spec.length / 2 - radius
    const fx = Math.sin(car.yaw) * reach,
      fz = -Math.cos(car.yaw) * reach
    const impact = parkingLot
      ? city.collision(car.x, car.z, radius) ||
        city.collision(car.x + fx, car.z + fz, radius) ||
        city.collision(car.x - fx, car.z - fz, radius)
      : (prev.margin > (prev.seg.road.freeway && !prev.seg.road.deck ? -2.5 : 0) || nearPad) &&
        city.collision(car.x, car.z, nearPad ? length * 0.43 : width * 0.52)
    const onTracks =
      prev.margin > 0.3 &&
      !prev.seg.road.deck &&
      map.rail?.occupied(car.x, car.z, radius, map.height(car.x, car.z))
    if (impact || onTracks) {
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
    if (outside > 2.25 || prev.margin > 8.5) reset(!Number.isFinite(prev.d), true)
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
    const back = 6.6 + size + zoom * 2.53 + v * 0.027 + portrait * 0.85,
      tx = x - Math.sin(yaw) * back,
      tz = z + Math.cos(yaw) * back
    const lift = 2.48 + height * 1.6 + zoom * 1.25 + v * 0.004 + portrait * 0.64
    const groundY = map.height(tx, tz)
    // Ease a tall vehicle's wide camera under the garage beams on approach.
    const ceiling = map.parking?.stationAt(tx, tz)
      ? groundY + 4.8
      : groundY + 4.75 + Math.max(0, roofDistance(tx, tz) - 1) * 0.14
    const cy = Math.min(ceiling, Math.max(y + lift - Math.tan(vertical) * back, groundY + 1.12))
    camera.position.set(tx, cy, tz)
    const pitch = Math.atan2(y + 0.85 + height * 0.63 + zoom * 0.15 - cy, back + 2.3)
    // Reserve a little more of the foreground on short screens, especially
    // when the system gesture bar occupies the bottom edge.
    const inset = mobile ? 0.036 + 0.047 * clamp((820 - innerHeight) / 230, 0, 1) : 0
    camera.rotation.set(pitch - inset, -yaw, 0, 'YXZ')
    camera.fov = 48 + v * 0.19 + zoom * 2 + portrait * 21 + (mobile ? 4 * (1 - portrait) : 0)
    camera.updateProjectionMatrix()
    sound.passBy(flow(seconds, car, prev.seg.road))
    trails.draw()
    body(car, y, tilt, bank)
    lookout.update()
    const focus = railCam.active() ? camera.position : undefined
    city.update(focus?.x ?? x, focus?.z ?? z)
    updateSignals(seconds)
    terrain(x, z, car.yaw, car.braking, car.spec, y, focus)
    track(camera.position.x, camera.position.z)
    const trainSound = train(focus ? railCam.seconds() : seconds, camera)
    sound.rail(trainSound, !!focus, railCam.paused())
    sky(camera)
    if (daylight) {
      scene.background = new T.Color('#94b9e8')
      scene.children.find((o) => o.renderOrder === 999)!.visible = false
    }
    renderer.render(scene, camera)
    frames++
    const pad = map.data.pad
    const street =
      Math.hypot(pad[0] - x, pad[1] - z) < 18
        ? 'Game turnaround'
        : (map.parking?.stationAt(x, z)?.name ?? prev.seg.road.name)
    ui.update(
      prev.margin,
      prev.seg.road.parking ? navigation.parkingLabel(x, z, street) : street,
      y,
      mobile,
      prev.seg.road,
    )
    navigation.radar(radar)
  }
  // Keep input and simulation responsive, but spare the GPU when parked.
  let lastMotion = 0,
    lastDraw = 0
  function animate(now: number) {
    const elapsed = Math.min(0.12, (now - last) / 1000)
    last = now
    if (!paused && railCam.active()) {
      railCam.tick(elapsed)
      draw()
    } else if (!paused && lookout.hall.water() && now - lastDraw >= (mobile ? 83 : 50)) {
      // Animate only the visible fountain. Keep the driving simulation paused.
      draw()
      lastDraw = now
    } else if (!paused && !lookout.active()) {
      clock += Math.max(0, elapsed)
      const ctrl = input()
      while (clock >= dt) {
        step(ctrl)
        clock -= dt
      }
      sound.update(car.speed, ctrl.gas, car.drift, false)
      if (
        car.speed ||
        ctrl.gas ||
        ctrl.brake ||
        ctrl.hand ||
        ctrl.steer ||
        Math.abs(zoom - Number(wide)) > 0.001
      )
        lastMotion = now
      if (!mobile || now - lastMotion < 1200 || now - lastDraw >= 125) {
        draw()
        lastDraw = now
      }
    }
    requestAnimationFrame(animate)
  }
  const site = lots.buildings.find((b) => b.osmId === Number(query.get('building')))
  const requestedView = query.get('rail')
  if (isRailView(requestedView))
    openRail(requestedView, query.has('time') ? Number(query.get('time')) : undefined)
  else if (site?.osmId === 394227414 || query.get('place')?.toLowerCase() === 'bart') openRail('station')
  else if (site) lookout.focus(site)
  else if (query.has('place')) navigation.startAt(query.get('place')!)
  draw()
  el('loading').remove()
  if (testing) {
    let replay = driver(map, car)
    Object.assign(window, {
      gameTest: {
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
          else if (!paused) for (let i = 0; i < count; i++) step(input())
          if (show) draw()
          return report()
        },
        replay: (count: number, show = true) => {
          for (let i = 0; i < count && !replay.status().complete; i++) step(replay.next())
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
  el('loadProgress').hidden = true
  const retry = document.createElement('button')
  retry.textContent = 'Reload'
  retry.onclick = () => location.reload()
  el('loading').append(retry)
})
