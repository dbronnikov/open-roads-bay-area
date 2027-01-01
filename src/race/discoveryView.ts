import './discovery.css'
import * as T from 'three'
import type { Car } from '../drive'
import type { Hit, Terrain } from '../map'
import type { Course } from './course'
import { createDiscovery } from './discovery'

type Pin = { course: Course; u: number; v: number }
type Context = CanvasRenderingContext2D
const ink = '#15191c'

// Use the same small checkered emblem on the atlas and in the world.
// Locked starts have a separate lock badge so color is never the only cue.
function flag(g: Context, known: boolean) {
  g.save()
  g.fillStyle = known ? '#90edce' : '#ffbf58'
  g.strokeStyle = ink
  g.lineWidth = 2
  g.beginPath()
  g.roundRect(-12, -12, 24, 24, 7)
  g.fill()
  g.stroke()
  g.fillStyle = ink
  g.fillRect(-7, -7, 2, 15)
  for (let row = 0; row < 3; row++)
    for (let col = 0; col < 4; col++)
      if ((row + col) % 2 === 0) g.fillRect(-5 + 3 * col, -7 + 3 * row, 3, 3)
  if (!known) {
    g.beginPath()
    g.arc(8, 8, 7, 0, Math.PI * 2)
    g.fill()
    g.fillStyle = g.strokeStyle = '#fff6e5'
    g.beginPath()
    g.arc(8, 6.7, 2, Math.PI, 2 * Math.PI)
    g.stroke()
    g.fillRect(4.5, 7, 7, 5)
  }
  g.restore()
}

function material(known: boolean) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const g = canvas.getContext('2d')!
  g.translate(64, 64)
  g.scale(4, 4)
  flag(g, known)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  return new T.SpriteMaterial({ map, depthWrite: false, toneMapped: false })
}

export function raceDiscovery(scene: T.Scene, map: Terrain, car: Car, entries: readonly { course: Course }[]) {
  const state = createDiscovery(map, entries.map(e => e.course))
  const pins: Pin[] = []
  const portrait = matchMedia('(orientation: portrait)')
  const markers = state.courses.map(course => {
    const marker = new T.Sprite()
    marker.visible = false
    scene.add(marker)
    return { marker, course }
  })
  let locked: T.SpriteMaterial | undefined, ready: T.SpriteMaterial | undefined
  const button = document.createElement('button')
  button.id = 'nearbyRace'
  button.hidden = true
  button.type = 'button'
  button.setAttribute('aria-haspopup', 'dialog')
  button.setAttribute('aria-keyshortcuts', 'B')
  button.innerHTML = '<kbd>B</kbd><span>Racing<strong></strong></span>'
  document.querySelector('#hud aside')!.prepend(button)
  function sync(catalog: readonly Course[]) {
    state.sync(catalog)
    for (const course of state.courses) {
      if (markers.some(m => m.course.id === course.id)) continue
      const marker = new T.Sprite()
      marker.visible = false
      scene.add(marker)
      markers.push({ marker, course })
    }
  }
  return {
    ...state,
    sync,
    button,
    draw(hit: Hit, free: boolean) {
      const near = free && state.nearby(car, hit)
      if (near && button.dataset.id !== near.id) {
        button.dataset.id = near.id
        button.querySelector('strong')!.textContent = near.name
      }
      if (button.hidden === !!near) button.hidden = !near
      for (const { marker, course } of markers) {
        const { x, y, z, yaw, road } = course.start
        const d = Math.hypot(car.x - x, car.z - z)
        marker.visible = free && d > 5 && d < 125 && (d > 24 || !!hit.seg.road.deck === !!road.deck)
        if (!marker.visible) continue
        // On phones the side of the road can be behind the pause controls.
        const side = portrait.matches ? 1.45 : road.width / 2
        marker.position.set(x + side * Math.cos(yaw), y + 2.6, z + side * Math.sin(yaw))
        marker.material = state.unlocked(course) ? (ready ??= material(true)) : (locked ??= material(false))
        marker.scale.setScalar(Math.max(1.45, d * 0.055))
      }
    },
    paintPins(g: Context, coord: (x: number, z: number) => readonly [number, number],
      clear: (x: number, y: number, halfW: number, halfH: number) => boolean,
      label: (x: number, y: number, text: string, a: number, color: string, size: number) => void) {
      pins.length = 0
      for (const course of state.courses) {
        const [x, y] = coord(course.start.x, course.start.z)
        for (const dy of [-19, 19, -40, 40]) {
          const u = Math.round(x), v = Math.round(y + dy)
          if (!clear(u, v, 14, 14)) continue
          pins.push({ u, v, course })
          g.save()
          g.beginPath()
          g.moveTo(x, y)
          g.lineTo(u, v)
          g.strokeStyle = ink
          g.lineWidth = 5
          g.stroke()
          g.strokeStyle = state.unlocked(course) ? '#90edce' : '#ffbf58'
          g.lineWidth = 2
          g.stroke()
          g.translate(u, v)
          flag(g, state.unlocked(course))
          g.restore()
          break
        }
      }
      for (const { u, v, course } of pins) label(u, v - 27, course.name, 0, '#fff3d9', 12)
    },
    pinAt(x: number, y: number) {
      return pins.find(p => Math.hypot(x - p.u, y - p.v) < 17)?.course
    },
  }
}
export type DiscoveryView = ReturnType<typeof raceDiscovery>
