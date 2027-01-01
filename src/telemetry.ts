import './telemetry.css'
import type { Car, Controls } from './drive'
import { clamp } from './drive'
import { el } from './hud'
import { TIRE_COMPOUNDS } from './tires'

export type TelemetryControlSample = Pick<Controls, 'gas' | 'brake' | 'steer' | 'throttle' | 'pressure'> & {
  clutch?: number
}

const STORAGE_KEY = 'open-roads.telemetry'
const G = 9.81
const TRAIL_LEN = 20
const MAX_G = 1.5
const FRAME_MS = 1000 / 30

// Logical drawing coordinate space (scaled crisply to element CSS size × DPR).
const LW = 260
const LH = 236

function readInitialEnabled(): boolean {
  try {
    const param = new URLSearchParams(location.search).get('telemetry')
    if (param === '1' || param === 'true' || param === 'on') return true
    if (param === '0' || param === 'false' || param === 'off') return false
    return localStorage.getItem(STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

function saveEnabled(on: boolean) {
  try {
    localStorage.setItem(STORAGE_KEY, on ? '1' : '0')
  } catch {
    // Private browsing or quota errors must not interrupt driving.
  }
}

function mixHex(a: [number, number, number], b: [number, number, number], t: number): string {
  const k = clamp(t, 0, 1)
  const r = Math.round(a[0] + (b[0] - a[0]) * k)
  const g = Math.round(a[1] + (b[1] - a[1]) * k)
  const bl = Math.round(a[2] + (b[2] - a[2]) * k)
  return `rgb(${r},${g},${bl})`
}

function slipColor(skid: number): string {
  const emerald: [number, number, number] = [56, 217, 150]
  const amber: [number, number, number] = [255, 188, 85]
  const crimson: [number, number, number] = [255, 77, 90]
  return skid < 0.5 ? mixHex(emerald, amber, skid * 2) : mixHex(amber, crimson, (skid - 0.5) * 2)
}

function rotorColor(temp: number): string {
  const cool: [number, number, number] = [74, 85, 104]
  const warm: [number, number, number] = [255, 154, 60]
  const hot: [number, number, number] = [255, 59, 48]
  if (temp < 0.45) return mixHex(cool, warm, temp / 0.45)
  return mixHex(warm, hot, (temp - 0.45) / 0.55)
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rad = Math.min(r, w / 2, h / 2)
  g.beginPath()
  g.moveTo(x + rad, y)
  g.arcTo(x + w, y, x + w, y + h, rad)
  g.arcTo(x + w, y + h, x, y + h, rad)
  g.arcTo(x, y + h, x, y, rad)
  g.arcTo(x, y, x + w, y, rad)
  g.closePath()
}

export function telemetry(car: Car) {
  const canvas = document.createElement('canvas')
  canvas.id = 'simTelemetry'
  canvas.setAttribute('aria-label', 'Live driving telemetry')
  canvas.setAttribute('role', 'img')
  el('hud').append(canvas)

  const g = canvas.getContext('2d')!
  let on = readInitialEnabled()
  canvas.hidden = !on

  let lastDraw = -Infinity
  let lastVehicle = car.spec.id
  let peakG = 0
  let cssW = 0
  let cssH = 0
  let dpr = 1
  const trailX = new Float32Array(TRAIL_LEN)
  const trailY = new Float32Array(TRAIL_LEN)
  let trailHead = 0
  let trailCount = 0

  function syncSize() {
    if (!on || canvas.hidden) return
    const rect = canvas.getBoundingClientRect()
    const w = Math.max(120, Math.round(rect.width || LW))
    const h = Math.max(110, Math.round(rect.height || LH))
    const nextDpr = Math.min(window.devicePixelRatio || 1, 2)
    if (w !== cssW || h !== cssH || nextDpr !== dpr) {
      cssW = w
      cssH = h
      dpr = nextDpr
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
    }
  }

  function resize() {
    cssW = 0
    syncSize()
  }

  window.addEventListener('resize', resize)

  function reset() {
    peakG = 0
    trailHead = 0
    trailCount = 0
    lastDraw = -Infinity
  }

  function setEnabled(next: boolean, persist = true) {
    on = next
    canvas.hidden = !on
    if (persist) saveEnabled(on)
    if (on) {
      cssW = 0
      syncSize()
      reset()
      draw(performance.now())
    }
  }

  function toggle() {
    setEnabled(!on)
    return on
  }

  function isVisible() {
    if (!on) return false
    const hudEl = el('hud')
    if (hudEl.hidden || hudEl.inert) return false
    if (document.body.classList.contains('viewing')) return false
    if (document.getElementById('garage')?.hasAttribute('open')) return false
    if (document.getElementById('driveMenu')?.hasAttribute('open')) return false
    const pauseEl = document.getElementById('pause')
    if (pauseEl && !pauseEl.hidden) return false
    return true
  }

  function drawHeader(sim: boolean) {
    g.fillStyle = '#ffbc55'
    g.font = '600 8.5px "IBM Plex Mono", monospace'
    g.textBaseline = 'middle'
    g.textAlign = 'left'
    g.fillText(sim ? 'SIM TELEMETRY' : 'TELEMETRY', 12, 13)

    let badgeX = LW - 11
    const manual = car.transmission === 'manual'
    const rawGear = sim ? car.gearText() : Math.abs(car.speed) < 0.05 ? 'N' : car.speed < 0 ? 'R' : 'D'
    const gearText = manual && /^\d+$/.test(rawGear) ? `M${rawGear}` : rawGear

    // Gear chip
    g.font = '700 10px "IBM Plex Mono", monospace'
    const gearW = Math.max(22, g.measureText(gearText).width + 10)
    badgeX -= gearW
    roundRect(g, badgeX, 5.5, gearW, 15, 4)
    g.fillStyle = manual ? '#ffbc55' : '#ffbc5529'
    g.fill()
    g.fillStyle = manual ? '#151719' : '#ffbc55'
    g.textAlign = 'center'
    g.fillText(gearText, badgeX + gearW / 2, 13.5)

    // Optional compact condition pill (surface / weather / hydroplane)
    const hydro = clamp(car.hydroplane, 0, 1)
    let cond = ''
    let condBg = '#60ffe322'
    let condFg = '#60ffe3'
    if (hydro > 0.12) {
      cond = 'HYDRO'
      condBg = '#4db8ff33'
      condFg = '#8cd3ff'
    } else if (car.weather === 'rain') {
      cond = 'RAIN'
      condBg = '#57b5ff2b'
      condFg = '#8cd3ff'
    } else if (car.weather === 'wet') {
      cond = 'WET'
      condBg = '#57b5ff24'
      condFg = '#9ad8ff'
    } else if (car.surfaceKind !== 'asphalt') {
      cond = car.surfaceKind.slice(0, 6).toUpperCase()
      condBg = '#ff9a7c28'
      condFg = '#ffb59c'
    }
    if (cond) {
      g.font = '600 8px "IBM Plex Mono", monospace'
      const cw = g.measureText(cond).width + 8
      badgeX -= cw + 5
      roundRect(g, badgeX, 6, cw, 14, 3.5)
      g.fillStyle = condBg
      g.fill()
      g.fillStyle = condFg
      g.textAlign = 'center'
      g.fillText(cond, badgeX + cw / 2, 13.5)
    }

    // Header divider
    g.strokeStyle = '#fff4dc22'
    g.lineWidth = 1
    g.beginPath()
    g.moveTo(10, 24)
    g.lineTo(LW - 10, 24)
    g.stroke()
  }

  function drawFrictionCircle() {
    const cx = 66
    const cy = 79
    const radius = 44
    const gx = car.lateral / G
    const gy = car.longitudinal / G
    const gMag = Math.hypot(gx, gy)
    if (gMag > peakG && Number.isFinite(gMag)) peakG = Math.min(gMag, 9.99)

    // Store ring buffer sample
    trailX[trailHead] = gx
    trailY[trailHead] = gy
    trailHead = (trailHead + 1) % TRAIL_LEN
    if (trailCount < TRAIL_LEN) trailCount++

    // Background circle
    g.beginPath()
    g.arc(cx, cy, radius, 0, Math.PI * 2)
    g.fillStyle = '#0c0e1099'
    g.fill()

    // Concentric rings: 0.5G, 1.0G, 1.5G
    const rings = [0.5, 1.0, 1.5]
    for (const rG of rings) {
      const r = (rG / MAX_G) * radius
      g.beginPath()
      g.arc(cx, cy, r, 0, Math.PI * 2)
      g.strokeStyle = rG === 1.0 ? '#fff4dc48' : '#fff4dc20'
      g.lineWidth = rG === 1.0 ? 1 : 0.75
      g.stroke()
    }

    // Crosshairs
    g.strokeStyle = '#fff4dc1c'
    g.lineWidth = 0.75
    g.beginPath()
    g.moveTo(cx - radius, cy)
    g.lineTo(cx + radius, cy)
    g.moveTo(cx, cy - radius)
    g.lineTo(cx, cy + radius)
    g.stroke()

    // 1.0G ring label
    g.fillStyle = '#c8c6c099'
    g.font = '600 7px "IBM Plex Mono", monospace'
    g.textAlign = 'center'
    g.textBaseline = 'top'
    g.fillText('1.0G', cx, cy + (1.0 / MAX_G) * radius - 9)

    // Trail (oldest to newest)
    for (let i = 0; i < trailCount; i++) {
      const idx = (trailHead - trailCount + i + TRAIL_LEN) % TRAIL_LEN
      const t = (i + 1) / trailCount
      const sx = trailX[idx]
      const sy = trailY[idx]
      const mag = Math.hypot(sx, sy)
      const k = mag > 1.55 ? 1.55 / mag : 1
      const px = cx + ((sx * k) / MAX_G) * radius
      const py = cy - ((sy * k) / MAX_G) * radius
      g.beginPath()
      g.arc(px, py, 1.4 + t * 1.4, 0, Math.PI * 2)
      g.fillStyle = `rgba(255, 188, 85, ${(t * 0.55).toFixed(3)})`
      g.fill()
    }

    // Live G dot
    const liveK = gMag > 1.55 ? 1.55 / gMag : 1
    const dx = cx + ((gx * liveK) / MAX_G) * radius
    const dy = cy - ((gy * liveK) / MAX_G) * radius
    g.beginPath()
    g.arc(dx, dy, 4.2, 0, Math.PI * 2)
    g.fillStyle = gMag > 1.0 ? '#ff5e5a' : '#ffbc55'
    g.fill()
    g.lineWidth = 1.2
    g.strokeStyle = '#fffaf0'
    g.stroke()

    // Peak & live readout beneath circle
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.font = '600 8px "IBM Plex Mono", monospace'
    g.fillStyle = '#c8c6c0'
    g.fillText(`${gMag.toFixed(2)}G  PK ${peakG.toFixed(2)}`, cx, 134)
  }

  function drawWheels(sim: boolean) {
    const cx = 192
    const cy = 79
    const halfTrack = 31
    const halfBase = 26
    const tw = 22
    const th = 34

    // Subtle chassis frame
    g.strokeStyle = '#fff4dc28'
    g.lineWidth = 1.2
    g.beginPath()
    g.moveTo(cx - halfTrack + tw / 2, cy - halfBase)
    g.lineTo(cx + halfTrack - tw / 2, cy - halfBase)
    g.moveTo(cx - halfTrack + tw / 2, cy + halfBase)
    g.lineTo(cx + halfTrack - tw / 2, cy + halfBase)
    g.moveTo(cx, cy - halfBase)
    g.lineTo(cx, cy + halfBase)
    g.stroke()

    const totalStatic = car.spec.mass * G
    const chassis = car.getChassis()
    const frontBias = sim ? chassis.frontBias : 0.52
    const staticLoads = [
      (totalStatic * frontBias) / 2,
      (totalStatic * frontBias) / 2,
      (totalStatic * (1 - frontBias)) / 2,
      (totalStatic * (1 - frontBias)) / 2,
    ]
    const bFront = clamp(car.brakeTempFront, 0, 1)
    const bRear = clamp(car.brakeTempRear, 0, 1)
    const brakeTemps = [bFront, bFront, bRear, bRear]
    const coords: [number, number, string, number][] = [
      [cx - halfTrack, cy - halfBase, 'FL', -1],
      [cx + halfTrack, cy - halfBase, 'FR', 1],
      [cx - halfTrack, cy + halfBase, 'RL', -1],
      [cx + halfTrack, cy + halfBase, 'RR', 1],
    ]

    for (let i = 0; i < 4; i++) {
      const w = car.wheels[i]
      const [wx, wy, label, side] = coords[i]
      const loadRatio = sim
        ? clamp(w.load / Math.max(1, staticLoads[i] * 1.85), 0, 1)
        : clamp(0.5 + (i < 2 ? -car.longitudinal : car.longitudinal) * 0.025, 0.1, 1)
      const skid = sim ? clamp(w.skid, 0, 1) : clamp(car.drift * (i >= 2 ? 1 : 0.4), 0, 1)
      const offset = sim ? clamp(w.offset, -0.1, 0.1) : 0
      const steerVisual = i < 2 ? clamp(sim ? w.steer : car.wheel, -0.55, 0.55) * 0.65 : 0

      // Brake rotor glow strip on the inner side of each wheel
      const rotorX = side < 0 ? wx + tw / 2 + 2.5 : wx - tw / 2 - 5.5
      g.fillStyle = rotorColor(brakeTemps[i])
      roundRect(g, rotorX, wy - th * 0.34, 3, th * 0.68, 1.5)
      g.fill()

      // Tire body rotated gently for front Ackermann angle
      g.save()
      g.translate(wx, wy)
      if (steerVisual) g.rotate(steerVisual)
      roundRect(g, -tw / 2, -th / 2, tw, th, 4)
      g.fillStyle = '#0c0e10cc'
      g.fill()

      // Vertical normal load fill clipped inside tire silhouette
      const fillH = Math.max(2, loadRatio * (th - 2))
      g.save()
      roundRect(g, -tw / 2 + 1, -th / 2 + 1, tw - 2, th - 2, 3)
      g.clip()
      g.fillStyle = slipColor(skid)
      g.globalAlpha = 0.88
      g.fillRect(-tw / 2 + 1, th / 2 - 1 - fillH, tw - 2, fillH)
      g.restore()

      // Tire outline
      roundRect(g, -tw / 2, -th / 2, tw, th, 4)
      g.strokeStyle = skid > 0.65 ? '#ff7c84' : '#fff4dc55'
      g.lineWidth = 1
      g.stroke()
      g.restore()

      // Suspension travel tick on the outer side of each wheel
      const tickX = side < 0 ? wx - tw / 2 - 7 : wx + tw / 2 + 3
      const trackTop = wy - th * 0.38
      const trackH = th * 0.76
      g.fillStyle = '#fff4dc24'
      g.fillRect(tickX + 1.5, trackTop, 1.2, trackH)
      const normTravel = clamp(0.5 - offset / 0.16, 0, 1)
      g.fillStyle = '#fffaf0'
      g.fillRect(tickX - 0.5, trackTop + normTravel * trackH - 1, 5.2, 2)

      // Corner label
      g.font = '600 7px "IBM Plex Mono", monospace'
      g.fillStyle = '#c8c6c0bb'
      g.textAlign = side < 0 ? 'right' : 'left'
      g.textBaseline = 'middle'
      g.fillText(label, side < 0 ? wx - tw / 2 - 9.5 : wx + tw / 2 + 9.5, wy)
    }

    // Brake fade / hot hint under wheel diagram
    const maxTemp = Math.max(bFront, bRear)
    const fade = car.brakeFade
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.font = '600 8px "IBM Plex Mono", monospace'
    if (maxTemp > 0.72 || fade < 0.98) {
      g.fillStyle = '#ff6b5e'
      g.fillText(`BRK ${Math.round(maxTemp * 100)}%`, cx, 134)
    } else if (maxTemp > 0.02) {
      g.fillStyle = '#c8c6c0'
      g.fillText(`BRK ${Math.round(maxTemp * 100)}%`, cx, 134)
    } else {
      g.fillStyle = '#c8c6c099'
      g.fillText('LOAD · SLIP', cx, 134)
    }
  }

  function drawBar(label: string, y: number, value: number, color: string, bipolar = false) {
    const lx = 12
    const bx = 42
    const bw = LW - bx - 42
    const bh = 7
    g.font = '600 8px "IBM Plex Mono", monospace'
    g.fillStyle = '#c8c6c0'
    g.textAlign = 'left'
    g.textBaseline = 'middle'
    g.fillText(label, lx, y + bh / 2)

    roundRect(g, bx, y, bw, bh, 3)
    g.fillStyle = '#0c0e10aa'
    g.fill()

    if (bipolar) {
      const mid = bx + bw / 2
      const v = clamp(value, -1, 1)
      const w = Math.abs(v) * (bw / 2 - 1)
      g.fillStyle = color
      if (v >= 0) roundRect(g, mid, y + 1, w, bh - 2, 2)
      else roundRect(g, mid - w, y + 1, w, bh - 2, 2)
      g.fill()
      g.fillStyle = '#fff4dc66'
      g.fillRect(mid - 0.5, y - 0.5, 1, bh + 1)
      g.fillStyle = '#fffaf0cc'
      g.textAlign = 'right'
      g.fillText(`${v >= 0 ? '+' : ''}${Math.round(v * 100)}%`, LW - 11, y + bh / 2)
    } else {
      const v = clamp(value, 0, 1)
      if (v > 0.01) {
        roundRect(g, bx + 1, y + 1, Math.max(2, (bw - 2) * v), bh - 2, 2)
        g.fillStyle = color
        g.fill()
      }
      g.fillStyle = '#fffaf0cc'
      g.textAlign = 'right'
      g.fillText(`${Math.round(v * 100)}%`, LW - 11, y + bh / 2)
    }
  }

  function drawInputsAndRpm(sim: boolean, now: number, ctrl?: TelemetryControlSample) {
    // Divider
    g.strokeStyle = '#fff4dc1c'
    g.lineWidth = 1
    g.beginPath()
    g.moveTo(10, 146)
    g.lineTo(LW - 10, 146)
    g.stroke()

    const throttle = ctrl ? (ctrl.gas ? (ctrl.throttle ?? 1) : 0) : sim ? car.throttleLoad : 0
    const brake = ctrl ? (ctrl.brake ? (ctrl.pressure ?? 1) : 0) : car.brakePressure
    const clutch = clamp(ctrl?.clutch ?? car.clutch, 0, 1)
    const steer = clamp(car.rack, -1, 1)

    drawBar('THR', 155, throttle, '#38d996')
    drawBar('BRK', 168, brake, '#ff5e5a')
    drawBar('CLU', 181, clutch, '#64c8ff')
    drawBar('STR', 194, steer, '#ffbc55', true)

    // RPM + shift-light LED strip
    const rpmY = 211
    const bx = 12
    const bw = LW - 24
    const rpmFrac = sim && car.redline > 0 ? clamp(car.rpm / car.redline, 0, 1.05) : clamp(Math.abs(car.speed) / Math.max(1, car.spec.topSpeed), 0, 1)
    const atRedline = sim && car.redline > 0 && (rpmFrac > 0.92 || car.revLimiter)
    const flashOn = atRedline && Math.floor(now / 70) % 2 === 0

    // Segmented shift-light LEDs
    const leds = 14
    const gap = 2.5
    const ledW = (bw - gap * (leds - 1)) / leds
    for (let i = 0; i < leds; i++) {
      const thresh = 0.25 + (i / (leds - 1)) * 0.72
      const lit = rpmFrac >= thresh
      let col = '#fff4dc18'
      if (flashOn) {
        col = i % 2 === 0 ? '#ffffff' : '#ff3b47'
      } else if (lit) {
        if (i >= leds - 3) col = '#ff3b47'
        else if (i >= leds - 6) col = '#ffbc55'
        else col = '#38d996'
      }
      roundRect(g, bx + i * (ledW + gap), rpmY, ledW, 7, 1.5)
      g.fillStyle = col
      g.fill()
    }

    // Bottom numeric line: RPM + optional hydroplane bar
    g.font = '600 8.5px "IBM Plex Mono", monospace'
    g.textBaseline = 'middle'
    g.textAlign = 'left'
    g.fillStyle = atRedline ? (flashOn ? '#ffffff' : '#ff6b72') : '#fffaf0e0'
    g.fillText(sim ? `${Math.round(car.rpm)} RPM` : `${Math.round(Math.abs(car.speed) * 2.23694)} MPH`, bx, 226.5)

    const hydro = clamp(car.hydroplane, 0, 1)
    g.textAlign = 'right'
    if (hydro > 0.05) {
      g.fillStyle = '#8cd3ff'
      g.fillText(`HYDRO ${Math.round(hydro * 100)}%`, LW - 12, 226.5)
    } else if (car.revLimiter) {
      g.fillStyle = '#ff6b72'
      g.fillText('LIMITER', LW - 12, 226.5)
    } else {
      g.fillStyle = '#c8c6c099'
      const tireTag = sim ? ` · ${TIRE_COMPOUNDS[car.tireCompound].badge}` : ''
      g.fillText(car.spec.drive + tireTag + (car.assists ? ' · AST' : ' · RAW'), LW - 12, 226.5)
    }
  }

  function draw(now: number, ctrl?: TelemetryControlSample) {
    if (!isVisible()) return
    syncSize()
    if (cssW <= 0 || cssH <= 0) return

    if (lastVehicle !== car.spec.id) {
      lastVehicle = car.spec.id
      reset()
    }

    const scaleX = (cssW * dpr) / LW
    const scaleY = (cssH * dpr) / LH
    g.setTransform(scaleX, 0, 0, scaleY, 0, 0)
    g.clearRect(0, 0, LW, LH)

    const sim = car.handling === 'sim'
    drawHeader(sim)
    drawFrictionCircle()
    drawWheels(sim)
    drawInputsAndRpm(sim, now, ctrl)
  }

  function update(ctrl?: TelemetryControlSample, now = performance.now(), force = false) {
    if (!isVisible()) return
    if (!force && now - lastDraw < FRAME_MS) return
    lastDraw = now
    draw(now, ctrl)
  }

  return {
    canvas,
    enabled: () => on,
    setEnabled,
    toggle,
    resize,
    update,
    reset,
  }
}
