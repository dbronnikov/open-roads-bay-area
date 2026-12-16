import { gearLabel } from './sound'
import { mph as toMph } from './vehicles'
import type { Car } from './drive'
import type { Road, Terrain } from './map'
import { highwayLabel, streetLabel } from './navigation'
export const el = (id: string) => document.getElementById(id)!
const ctx = (id: string) => (el(id) as HTMLCanvasElement).getContext('2d')!
const mint = '#62ffdf'
export function hud(map: Terrain, car: Car) {
  const dial = ctx('dial')
  let toastTime = 0
  function toast(text: string) {
    toastTime = performance.now() + 1750
    el('toast').textContent = text
  }
  const speed = el('speed'),
    unit = el('unit'),
    gear = el('gear')
  let lastMph = -1,
    lastGear = '',
    lastSlide = false
  function meter() {
    const v = Math.abs(car.speed),
      mph = Math.round(v * toMph)
    const label = gearLabel(car.spec, car.speed, lastGear)
    const fraction = Math.min(1, v / car.spec.topSpeed)
    const slide = car.drift > 0.39
    if (mph === lastMph && label === lastGear && slide === lastSlide) return
    lastMph = mph
    lastGear = label
    lastSlide = slide
    speed.textContent = String(mph)
    gear.textContent = label
    const g = dial,
      from = 2.57,
      to = 2 * Math.PI + 0.572,
      da = to - from
    g.clearRect(0, 0, 520, 430)
    g.save()
    g.translate(260, 247)
    const bg = g.createRadialGradient(0, 0, 20, 0, 0, 203)
    bg.addColorStop(0, '#14142ac4')
    bg.addColorStop(0.87, '#1919338a')
    bg.addColorStop(1, '#17173200')
    g.fillStyle = bg
    g.fillRect(-212, -212, 424, 424)
    function arc(r: number, w: number, col: string, a = from, b = to) {
      g.beginPath()
      g.arc(0, 0, r, a, b)
      g.lineWidth = w
      g.strokeStyle = col
      g.stroke()
    }
    arc(192, 3, '#efe6ff80')
    arc(199, 9, slide ? '#ff809a' : mint, from, from + da * Math.max(0.015, fraction))
    for (let i = 0; i <= 50; i++) {
      const a = from + (i / 50) * da,
        lit = i / 50 <= fraction
      arc(
        174,
        i % 5 ? 13 : 24,
        i >= 43 ? '#ff7c91' : lit ? mint : i % 5 ? '#b6b5d4ac' : '#f6f5ff',
        a - 0.012,
        a + 0.012,
      )
    }
    g.restore()
    unit.textContent = car.drift > 0.39 ? 'SLIDE' : 'MPH'
    unit.style.color = car.drift > 0.39 ? '#ffa0b5' : ''
  }
  const setText = (id: string, value: string) => {
    const target = el(id)
    if (target.textContent !== value) target.textContent = value
  }
  function update(margin: number, name: string, elevation: number, mobile: boolean, road: Road) {
    meter()
    const heading = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][
      ((Math.round((car.yaw * 4) / Math.PI) % 8) + 8) % 8
    ]
    setText('street', streetLabel(road.freeway ? highwayLabel(map, road) : name))
    setText('meta', heading + '   /   ' + Math.round(elevation) + ' M ELEV.')
    el('guide').style.opacity = car.odometer > 40 ? '0' : '1'
    if (performance.now() > toastTime)
      setText('toast', margin > 1 ? (mobile ? 'Off road  ·  Tap reset' : 'Off road  ·  R to reset') : '')
  }
  return { toast, update }
}
