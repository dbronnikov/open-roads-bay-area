import type * as T from 'three'
import { stationPoint } from './railPlan'
import type { RailPoint } from './railTypes'
import { el } from './hud'
import './rail.css'

const views = {
  station: ['Station', 'Milpitas Station', 'BART  /  Transit Center'],
  hall: ['Concourse', 'Milpitas Station', 'Fare gates  /  BART'],
  platform: ['Platform', 'Milpitas Station', 'Platforms 1 & 2  /  BART'],
  follow: ['Follow BART', 'BART', 'Southbound  /  Berryessa'],
  front: ['Track view', 'BART', 'Front of train  /  Southbound'],
  vta: ['Light rail', 'Milpitas light rail', 'VTA  /  Orange Line'],
  yard: ['Freight yard', 'Milpitas Yard', 'Union Pacific'],
} as const
export type RailView = keyof typeof views
export const isRailView = (v: string | null): v is RailView => !!v && Object.hasOwn(views, v)
export const railPlaces: Record<string, RailView> = {
  'Milpitas BART Station': 'station',
  'Milpitas Transit Center': 'station',
  'Milpitas Freight Yard': 'yard',
  'Milpitas Light Rail': 'vta',
}
export function railCamera(
  camera: T.PerspectiveCamera,
  follow: (t: number) => { x: number; y: number; z: number; yaw: number },
  refresh: () => void,
  select: (name: string) => void,
) {
  const parent = el('preview')
  const rail = document.createElement('div')
  rail.id = 'railViews'
  rail.setAttribute('role', 'group')
  rail.setAttribute('aria-label', 'Rail views')
  parent.append(rail)
  const scrub = document.createElement('input')
  scrub.type = 'range'
  scrub.min = '0'
  scrub.max = '289.95'
  scrub.step = '.05'
  scrub.setAttribute('aria-label', 'Position along the BART ride')
  scrub.id = 'railTime'
  rail.append(scrub)
  const options = Object.keys(views) as RailView[]
  let view: RailView | undefined,
    seconds = 0,
    paused = false
  let yaw = 0,
    tilt = 0,
    zoom = 1
  const scene = el('scene')
  let drag: { id: number; x: number; y: number } | undefined
  const reset = () => {
    yaw = tilt = 0
    zoom = 1
    drag = undefined
  }
  scene.addEventListener('pointerdown', (e) => {
    if (!view || drag) return
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY }
    scene.setPointerCapture(e.pointerId)
  })
  scene.addEventListener('pointermove', (e) => {
    if (!view || drag?.id !== e.pointerId) return
    yaw += (e.clientX - drag.x) * 0.006
    tilt = Math.max(-1.05, Math.min(1.05, tilt + (e.clientY - drag.y) * 0.005))
    drag.x = e.clientX
    drag.y = e.clientY
    refresh()
  })
  scene.addEventListener('lostpointercapture', () => {
    drag = undefined
  })
  scene.addEventListener('dblclick', () => {
    if (view) {
      reset()
      refresh()
    }
  })
  scene.addEventListener(
    'wheel',
    (e) => {
      if (!view) return
      e.preventDefault()
      zoom = Math.min(1.45, Math.max(0.44, zoom * Math.exp(0.0015 * e.deltaY)))
      refresh()
    },
    { passive: false },
  )
  const buttons = options.map((key) => {
    const b = document.createElement('button')
    b.type = 'button'
    b.textContent = views[key][0]
    b.onclick = () => {
      show(key)
      refresh()
    }
    rail.append(b)
    return b
  })
  const pause = document.createElement('button')
  pause.type = 'button'
  pause.id = 'stopTrain'
  pause.textContent = 'Pause'
  pause.onclick = () => {
    paused = !paused
    pause.textContent = paused ? 'Play' : 'Pause'
    pause.setAttribute('aria-pressed', String(paused))
    refresh()
  }
  rail.append(pause)
  function show(next: RailView, startTime?: number) {
    reset()
    const place = (key: RailView) =>
      key === 'yard'
        ? 'Milpitas Freight Yard'
        : key === 'vta'
          ? 'Milpitas Light Rail'
          : 'Milpitas BART Station'
    const move = !view || place(view) !== place(next)
    const riding = next === 'front' || next === 'follow'
    const wasRiding = view === 'front' || view === 'follow'
    if (!(riding && wasRiding)) seconds = next === 'platform' ? 3 : next === 'follow' ? 69 : 0
    if (riding && startTime !== undefined && startTime >= 0 && startTime < 290) seconds = startTime
    view = next
    const [, title, label] = views[next]
    document.body.classList.add('viewing', 'rail-view')
    parent.hidden = false
    el('viewName').textContent = title
    el('viewInfo').textContent = label
    el('viewColor').hidden = true
    el('siteIcon').hidden = true
    el('driveNow').textContent = 'Drive'
    scrub.hidden = !riding
    buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(options[i] === view)))
    if (move) select(place(next))
  }
  function leave() {
    if (!view) return
    view = undefined
    paused = false
    pause.textContent = 'Pause'
    pause.setAttribute('aria-pressed', 'false')
    el('driveNow').textContent = 'Drive from here'
    document.body.classList.remove('rail-view')
  }
  scrub.oninput = () => {
    seconds = scrub.valueAsNumber
    refresh()
  }
  function update() {
    if (!view) return
    const shot = (p: RailPoint, q: RailPoint, fov: number) => {
      const orbit = view === 'station' || view === 'yard' || view === 'vta'
      if (orbit) {
        const radius = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])
        const azimuth = Math.atan2(p[0] - q[0], p[2] - q[2]) - yaw
        const elevation = Math.max(0.11, Math.min(1.53, Math.asin((p[1] - q[1]) / radius) + tilt))
        camera.position.set(
          q[0] + radius * Math.cos(elevation) * Math.sin(azimuth),
          q[1] + radius * Math.sin(elevation),
          q[2] + radius * Math.cos(elevation) * Math.cos(azimuth),
        )
      } else camera.position.set(...p)
      camera.lookAt(...q)
      if (!orbit) {
        camera.rotation.reorder('YXZ')
        camera.rotation.y += yaw
        camera.rotation.x += tilt
      }
      camera.fov = Math.min(
        100,
        (fov + Math.max(0, 1.32 - camera.aspect) * (view === 'platform' ? 21 : 36)) * zoom,
      )
    }
    if (view === 'station') {
      shot(stationPoint(-95, 62, 64), stationPoint(0, -32, 22), 49)
    } else if (view === 'hall') {
      shot(stationPoint(-22, -18, 18.1), stationPoint(-4, -34, 20.3), 72)
    } else if (view === 'platform') {
      shot(stationPoint(6.23, 10, 9.48), stationPoint(3, -9, 9.65), 63)
    } else if (view === 'yard') {
      shot([-1440, 24, 1150], [-1452, 10, 1050], 40)
    } else if (view === 'vta') {
      shot([-539, 34, 3017], [-588, 30, 2971], 44)
    } else {
      scrub.value = String(seconds % 290)
      const { x, y, z, yaw } = follow(seconds)
      const dx = Math.sin(yaw),
        dz = -Math.cos(yaw)
      const p = (side: number, lift: number, ahead: number): RailPoint => [
        x + dz * side + dx * ahead,
        y + lift,
        z - dx * side + dz * ahead,
      ]
      // Swap to the boarding side as the train disappears below the
      // concourse. The other camera stays at rail level for the entire ride.
      if (view === 'follow' && z > 2740 && z < 2918) {
        shot(stationPoint(-6.34, 79, 9.53), stationPoint(-2, 51, 9.34), 56)
      } else if (view === 'front' || (z > 2450 && z < 3120) || (z > -2365 && z < -2240)) {
        shot(p(0, 2.58, 11.05), p(0, 1.5, 45), 65)
      } else {
        shot(p(28, 24, 32), p(0, 1.9, -12), 48)
      }
    }
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
  }
  return {
    show,
    leave,
    update,
    active: () => view,
    seconds: () => seconds,
    paused: () => paused,
    tick(dt: number) {
      if (!paused) seconds += dt
    },
    switchView(step: number) {
      show(options[(options.indexOf(view!) + step + options.length) % options.length])
      refresh()
    },
    toggle: () => pause.click(),
  }
}
