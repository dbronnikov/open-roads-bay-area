import { cityHallId } from './civicSite'
import { civicView } from './civicView'
import { bridges } from './berryessaPlan'
import { libraryView } from './libraryView'
import { libraryId } from './librarySite'
import * as T from 'three'
import { campusBuildings, campusById } from './campusSites'
import { viewpoint } from './viewpoint'
import { el } from './hud'
import type { Terrain, Lot, Road } from './map'
import type { Pose } from './drive'
import './exterior.css'

export function streetCamera(
  map: Terrain,
  camera: T.PerspectiveCamera,
  place: (pose: Pose, road: Road) => void,
  refresh: () => void,
  rail: ReturnType<typeof import('./railView').railCamera>,
) {
  const hall = civicView(camera, refresh)
  const library = libraryView(camera)
  const preview = el('preview'),
    toggle = el('viewNow'),
    previous = el('viewPrev'),
    pin = el('siteIcon')
  let frame: (() => void) | undefined,
    block = false
  let pair: string[]
  // Update the controls only when the shot changes, never on an animation frame.
  function describe() {
    const tour = hall.active() ? hall : frame === library.update ? library : undefined
    const names = tour?.names ?? pair
    const i = tour?.index() ?? Number(block)
    const name = names[i]
    const current = name === 'See the block' ? 'Block view'
      : name === 'Look upstream' ? 'Upstream'
      : name === 'Look downstream' ? 'Downstream' : name
    el('shotName').textContent = current
    const number = (n: number) => String(n).padStart(2, '0')
    el('shotCount').textContent = number(i + 1) + ' / ' + number(names.length)
    previous.hidden = names.length < 3
    previous.setAttribute('aria-label', 'Previous view, ' + names[(i + names.length - 1) % names.length])
    const next = names[(i + 1) % names.length]
    toggle.textContent = next
    toggle.setAttribute('aria-label', 'Next view, ' + next)
  }
  function show(name: string) {
    block = false
    pin.hidden = el('viewColor').hidden = true
    el('viewName').textContent = name
    document.body.classList.add('viewing', 'exterior')
    preview.hidden = false
    describe()
  }
  // Only a map-origin visit creates a Back step. Never rewrite a deep link.
  let visit: number | undefined
  function back() {
    el('viewMap').click()
  }
  function focus(site: Lot, fromMap = false) {
    const view = viewpoint(map, site)
    if (!view) return
    if (fromMap) {
      visit = performance.now()
      history.pushState({ ...history.state, exteriorVisit: visit }, '')
      addEventListener('popstate', back)
      el('viewMap').querySelector('kbd')!.textContent = 'Esc'
    }
    const { gx, gz, dx, dz, hit, point, pose } = view
    const { seg } = hit
    const campus = campusById.get(site.osmId)
    if (campus) {
      const street = map.closest(campus.x, campus.z, 0)
      const yaw = street.seg.heading
      const offset = street.seg.road.dir ? 0 : Math.min(2, street.seg.road.width * 0.2)
      place({ x: street.x + offset * Math.cos(yaw), z: street.z + offset * Math.sin(yaw), yaw }, street.seg.road)
    } else place(pose, seg.road)
    const h = site.survey ?? site.height ?? (site.levels ?? 1) * 3.2 + 1
    const base = site.base ?? map.height(gx, gz)
    const radius = Math.max(...site.ring.map(([u, v]) => Math.hypot(u - gx, v - gz)))
    const zoom = Math.max(1, radius / 35)
    const elevation = Math.min(6, Math.max(2.1, h * 0.27))
    const high = h > 10 || hit.d < 11
    const tilt = high ? 0.49 : 0.235
    if (site.osmId === cityHallId) {
      frame = hall.update
      hall.open()
      show('Milpitas City Hall')
      return
    }
    hall.leave()
    if (site.osmId === libraryId) {
      frame = library.update
      library.open()
      show('Milpitas Public Library')
      return
    }
    pair = ['Street level', campus?.alternate?.label ?? 'See the block']
    show(campus?.name ?? site.name ?? seg.road.name)
    el('viewInfo').innerText = [
      site.survey ? site.survey.toFixed(1) + ' m high' : '',
      site.custom ? 'Landmark' : site.roof != null ? 'Lidar roof' : 'Modeled roof',
      site.rgb != null ? 'Aerial color' : '',
    ]
      .filter(Boolean)
      .join('  ·  ')
    const swatch = el('viewColor')
    const illustrated = campusBuildings.has(site.osmId)
    if (illustrated) el('viewInfo').innerText = 'Illustrated exterior'
    swatch.hidden = illustrated || site.rgb == null
    if (site.rgb != null) swatch.style.backgroundColor = '#' + site.rgb.toString(16).padStart(6, '0')
    frame = () => {
      const [cx, cz] = block ? point(-28 * zoom, -50 * zoom) : [view.cx, view.cz]
      camera.position.set(cx, block ? base + 62 * zoom : map.height(cx, cz) + elevation, cz)
      const eye = Math.hypot(gx - cx, gz - cz)
      camera.fov = block
        ? 46
        : Math.min(89, Math.max(44, Math.atan((h + 2.3) / eye) * (high ? 119 : 100), 64 / camera.aspect))
      camera.lookAt(gx + (block ? 0 : -0.9 * dx), base + (block ? 0 : h * tilt), gz + (block ? 0 : -0.9 * dz))
      const roadView = block ? campus?.alternate : campus
      if (roadView) {
        const [x, z, lift] = roadView.eye, [tx, tz, rise] = roadView.aim
        camera.position.set(x, map.height(x, z) + lift, z)
        camera.lookAt(tx, map.height(tx, tz) + rise, tz)
        camera.fov = Math.min(95, Math.max(roadView.fov, (campus?.alternate ? 32 : 58) / camera.aspect))
      }
      camera.updateProjectionMatrix()
      camera.updateMatrixWorld()
      pin.hidden = !block || !!roadView
      if (block && !roadView) {
        const p = new T.Vector3(gx, base + h, gz).project(camera)
        pin.style.left = (p.x + 1) * 50 + '%'
        pin.style.top = (1 - p.y) * 50 + '%'
      }
    }
  }
  // Public sidewalk overlook. The ordinary Drive control returns to
  // the existing street lane. No off-road spawn or route is created.
  function creek(key: string) {
    const b = bridges.find((v) => v.name.split(' ')[0].toLowerCase() === key.toLowerCase())
    if (!b) return
    const road = map.closest(b.x, b.z, 0).seg.road
    if (road.way !== b.way) return
    hall.leave()
    const side = b === bridges[0] ? -1 : 1
    place({ x: b.x + side * 2 * b.s, z: b.z + side * 2 * b.c, yaw: side * Math.PI / 2 - b.yaw }, road)
    preview.setAttribute('aria-label', 'Creek view')
    pair = ['Look downstream', 'Look upstream']
    if (side > 0) pair.reverse()
    show('Berryessa Creek')
    el('viewInfo').textContent = b.name + ' · Wet-season flow is estimated'
    frame = () => {
      const d = block ? -side : side
      const point = (u: number, v: number) => [b.x + u * b.c + d * v * b.s, b.z - u * b.s + d * v * b.c]
      const [x, z] = point(-4.6, b.edge - 1.18)
      const [tx, tz] = point(camera.aspect < 1 ? -1.15 : .35, 17.5)
      const y = map.height(x, z)
      camera.position.set(x, y + 1.95, z)
      camera.lookAt(tx, y - 1.54, tz)
      camera.fov = camera.aspect < 1 ? 76 : 61
      camera.updateProjectionMatrix()
      camera.updateMatrixWorld()
    }
  }
  function leave() {
    if (visit !== undefined) {
      removeEventListener('popstate', back)
      if (history.state?.exteriorVisit === visit) history.back()
      visit = undefined
      el('viewMap').querySelector('kbd')!.textContent = 'M'
    }
    preview.setAttribute('aria-label', 'Building view')
    hall.leave()
    rail.leave()
    frame = undefined
    document.body.classList.remove('viewing', 'exterior')
    previous.hidden = true
    preview.hidden = true
  }
  function next(step: number) {
    if (hall.active()) hall.next(step)
    else if (frame === library.update) library.next(step)
    else block = !block
    describe()
    refresh()
  }
  previous.onclick = () => next(-1)
  toggle.onclick = () => next(1)
  addEventListener('resize', () => {
    if (frame || rail.active()) refresh()
  })
  return {
    focus,
    fromMap: () => visit !== undefined,
    next,
    hall,
    creek,
    leave,
    active: () => !!frame || !!rail.active(),
    update: () => (rail.active() ? rail.update() : frame?.()),
  }
}
