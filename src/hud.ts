import './hud.css'
import { inSierraBay, sierraAisle } from './sierraParking'
import { gearLabel } from './sound'
import { mph as toMph } from './vehicles'
import { clamp, type Car } from './drive'
import type { Road, Terrain } from './map'
import { highwayLabel, streetLabel } from './navigation'
export const el = (id: string) => document.getElementById(id)!
const ctx = (id: string) => (el(id) as HTMLCanvasElement).getContext('2d')!
export function hud(map: Terrain, car: Car) {
  const dial = ctx('dial')
  el('hud').classList.add('drive-hud')
  const dash = el('dash')
  const vehicle = document.createElement('span')
  vehicle.id = 'hudVehicle'
  dash.append(vehicle)
  dash.setAttribute('role', 'group')
  dash.setAttribute('aria-label', 'Driving instruments')
  dial.canvas.setAttribute('aria-hidden', 'true')
  const streetName = el('street')
  const location = streetName.closest('aside')!
  location.querySelector('.pin')?.setAttribute('aria-hidden', 'true')
  let toastTime = 0
  function toast(text: string) {
    toastTime = performance.now() + 1750
    el('toast').textContent = text
  }
  const speed = el('speed'),
    unit = el('unit'),
    gear = el('gear')
  gear.setAttribute('role', 'group')
  gear.setAttribute('aria-label', 'Gear')
  const metaEl = el('meta')
  const metaTextNode = document.createTextNode('')
  metaEl.textContent = ''
  metaEl.append(metaTextNode)
  let lastMph = -1,
    lastGear = '',
    lastSlide = false,
    lastVehicle = '',
    lastFrac = -1,
    lastManual = false,
    lastShiftAlert = false,
    lastShiftFlash = false,
    lastMeta = '',
    lastPillsKey = ''
  function meter() {
    const { spec } = car
    if (lastVehicle !== spec.id) {
      lastVehicle = spec.id
      vehicle.textContent = spec.year + ' ' + spec.make + ' ' + spec.model
    }
    const v = Math.abs(car.speed),
      mph = Math.round(v * toMph)
    const sim = car.handling === 'sim'
    const manual = sim && car.transmission === 'manual'
    const label = sim ? car.gearText() : gearLabel(spec, car.speed, lastGear)
    const useRpm = sim && label !== 'D' && car.gear > 0 && car.redline > 0
    const fraction = useRpm
      ? clamp((car.rpm - 750) / (car.redline - 750), 0, 1)
      : Math.min(1, v / spec.topSpeed)
    const slide = car.drift > 0.39
    const shiftAlert =
      manual && car.gear > 0 && car.redline > 0 && (car.revLimiter || car.rpm / car.redline > 0.92)
    const shiftFlash = shiftAlert && Math.floor(performance.now() / 90) % 2 === 0
    if (
      mph === lastMph &&
      label === lastGear &&
      slide === lastSlide &&
      manual === lastManual &&
      shiftAlert === lastShiftAlert &&
      shiftFlash === lastShiftFlash &&
      Math.abs(fraction - lastFrac) < 0.008
    )
      return
    if (mph !== lastMph) speed.textContent = String(mph)
    if (label !== lastGear) gear.textContent = label
    if (manual !== lastManual || label !== lastGear) {
      gear.classList.toggle('manual-gear', manual && /^\d+$/.test(label))
      dash.classList.toggle('manual-mode', manual)
    }
    if (shiftAlert !== lastShiftAlert || shiftFlash !== lastShiftFlash) {
      dash.classList.toggle('shift-alert', shiftAlert)
      dash.classList.toggle('shift-flash', shiftFlash)
    }
    if (slide !== lastSlide) {
      unit.textContent = slide ? 'SLIDE' : 'MPH'
      dash.classList.toggle('sliding', slide)
    }
    lastMph = mph
    lastGear = label
    lastSlide = slide
    lastManual = manual
    lastShiftAlert = shiftAlert
    lastShiftFlash = shiftFlash
    lastFrac = fraction
    const g = dial,
      from = 2.45,
      da = 3 * Math.PI - 2 * from,
      accent = shiftAlert ? (shiftFlash ? '#fffaf0' : '#ff3b30') : slide ? '#ff9372' : '#ffbc55'
    g.clearRect(0, 0, 520, 430)
    g.save()
    g.translate(260, 216)
    const bg = g.createRadialGradient(0, 0, 30, 0, 0, 213)
    bg.addColorStop(0, '#101214ef')
    bg.addColorStop(0.94, '#15181bea')
    bg.addColorStop(1, '#15181b00')
    g.fillStyle = bg
    g.fillRect(-214, -214, 428, 428)
    // The arc measures speed relative to this car's limit, not engine rpm.
    function arc(r: number, w: number, col: string, a = from, b = from + da) {
      g.beginPath()
      g.arc(0, 0, r, a, b)
      g.lineWidth = w
      g.strokeStyle = col
      g.stroke()
    }
    arc(202, 8, '#ffffff3d')
    arc(202, 10, accent, from, from + da * fraction)
    for (let i = 0; i <= 40; i++) {
      const a = from + (i / 40) * da
      const major = i % 4 === 0
      const width = major ? 0.014 : 0.009
      const tick = i / 40 <= fraction ? accent : major ? '#fff9ed' : '#b3b6b9'
      arc(major ? 178 : 182, major ? 20 : 12, tick, a - width, a + width)
    }
    g.restore()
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
    const parked = road.way === sierraAisle && Math.abs(car.speed) < 0.03 && inSierraBay(car)
    const street = parked ? 'Parked · Sierra Vista' : streetLabel(road.freeway ? highwayLabel(map, road) : name)
    if (streetName.textContent !== street) {
      streetName.textContent = street
      location.classList.toggle('parked', street.startsWith('Parked · '))
    }
    const mode = car.handling === 'sim' ? (car.assists ? 'SIM   /   ' : 'SIM · OFF   /   ') : ''
    const metaText = mode + heading + '   /   ' + Math.round(elevation) + (mode && mobile ? ' M' : ' M ELEV.')
    if (metaText !== lastMeta) {
      metaTextNode.data = metaText
      lastMeta = metaText
    }
    const weatherTag = car.weather === 'rain' ? 'RAIN' : car.weather === 'wet' ? 'WET' : ''
    const brakeHot =
      Math.max(car.brakeTempFront, car.brakeTempRear) > 0.72 || car.brakeFade < 0.98
    const pillsKey = weatherTag + '|' + (brakeHot ? 'HOT' : '')
    if (pillsKey !== lastPillsKey) {
      lastPillsKey = pillsKey
      for (const old of metaEl.querySelectorAll('.meta-pill')) old.remove()
      if (weatherTag) {
        const pill = document.createElement('span')
        pill.className = 'meta-pill ' + (weatherTag === 'RAIN' ? 'meta-rain' : 'meta-wet')
        pill.textContent = weatherTag
        metaEl.append(pill)
      }
      if (brakeHot) {
        const pill = document.createElement('span')
        pill.className = 'meta-pill meta-hot'
        pill.textContent = 'BRAKE HOT'
        metaEl.append(pill)
      }
    }
    el('guide').style.opacity = car.odometer > 40 ? '0' : '1'
    if (performance.now() > toastTime)
      setText('toast', margin > 1 ? (mobile ? 'Off road  ·  Tap reset' : 'Off road  ·  R to reset') : '')
  }
  return { toast, update }
}
