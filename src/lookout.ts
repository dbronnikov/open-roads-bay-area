import { cityHallId } from './civicSite'
import { civicView } from './civicView'
import * as T from 'three'
import { viewpoint } from './viewpoint'
import { el } from './hud'
import type { Terrain, Lot, Road } from './map'
import type { Pose } from './drive'

export function streetCamera(
  map: Terrain,
  camera: T.PerspectiveCamera,
  place: (pose: Pose, road: Road) => void,
  refresh: () => void,
  rail: ReturnType<typeof import('./railView').railCamera>,
) {
  const hall = civicView(camera, refresh)
  const preview = el('preview'),
    toggle = el('viewNow'),
    pin = el('siteIcon')
  let frame: (() => void) | undefined,
    block = false
  function focus(site: Lot) {
    const view = viewpoint(map, site)
    if (!view) return
    const { gx, gz, dx, dz, hit, point, pose } = view
    const { seg } = hit
    place(pose, seg.road)
    const h = site.survey ?? site.height ?? (site.levels ?? 1) * 3.2 + 1
    const base = site.base ?? map.height(gx, gz)
    const radius = Math.max(...site.ring.map(([u, v]) => Math.hypot(u - gx, v - gz)))
    const zoom = Math.max(1, radius / 35)
    const elevation = Math.min(6, Math.max(2.1, h * 0.27))
    const high = h > 10 || hit.d < 11
    const tilt = high ? 0.49 : 0.235
    block = false
    preview.hidden = false
    document.body.classList.add('viewing')
    if (site.osmId === cityHallId) {
      frame = hall.update
      hall.open()
      pin.hidden = el('viewColor').hidden = true
      el('viewName').innerText = 'Milpitas City Hall'
      return
    }
    hall.leave()
    el('viewName').innerText = site.name ?? seg.road.name
    el('viewInfo').innerText = [
      site.survey ? site.survey.toFixed(1) + ' m high' : '',
      site.custom ? 'Landmark' : site.roof != null ? 'Lidar roof' : 'Modeled roof',
      site.rgb != null ? 'Aerial color' : '',
    ]
      .filter(Boolean)
      .join('  ·  ')
    const swatch = el('viewColor')
    swatch.hidden = site.rgb == null
    if (site.rgb != null) swatch.style.backgroundColor = '#' + site.rgb.toString(16).padStart(6, '0')
    frame = () => {
      const [cx, cz] = block ? point(-28 * zoom, -50 * zoom) : [view.cx, view.cz]
      camera.position.set(cx, block ? base + 62 * zoom : map.height(cx, cz) + elevation, cz)
      const eye = Math.hypot(gx - cx, gz - cz)
      camera.fov = block
        ? 46
        : Math.min(89, Math.max(44, Math.atan((h + 2.3) / eye) * (high ? 119 : 100), 64 / camera.aspect))
      camera.lookAt(gx + (block ? 0 : -0.9 * dx), base + (block ? 0 : h * tilt), gz + (block ? 0 : -0.9 * dz))
      camera.updateProjectionMatrix()
      camera.updateMatrixWorld()
      pin.hidden = !block
      if (block) {
        const p = new T.Vector3(gx, base + h, gz).project(camera)
        pin.style.left = (p.x + 1) * 50 + '%'
        pin.style.top = (1 - p.y) * 50 + '%'
      }
      toggle.textContent = block ? 'Street level' : 'See the block'
    }
  }
  function leave() {
    hall.leave()
    rail.leave()
    frame = undefined
    document.body.classList.remove('viewing')
    preview.hidden = true
  }
  toggle.onclick = () => {
    if (hall.active()) hall.next()
    else block = !block
    refresh()
  }
  addEventListener('resize', () => {
    if (frame || rail.active()) refresh()
  })
  return {
    focus,
    leave,
    hall,
    active: () => !!frame || !!rail.active(),
    update: () => (rail.active() ? rail.update() : frame?.()),
  }
}
