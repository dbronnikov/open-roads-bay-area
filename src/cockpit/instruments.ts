import { electricCluster } from './electric'
import * as T from 'three'
import { everydayMeters, segmentedSpeed } from './everydayMeters'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { Car } from '../drive'
import { lightweight } from './lightweight'
import { gearLabel, shaftRPM, voiceFor } from '../powertrain'
import { sti04Gauges } from './sti04'
import { gt310Gauges } from './gt310'
import { mph, type Vehicle } from '../vehicles'

type ClusterId = Vehicle['id']
const white = '#fff7ec',
  amber = '#ff963e',
  ice = '#78dfff',
  mint = '#76ffe1'

function canvas(width: number, height: number) {
  const sheet = document.createElement('canvas')
  sheet.width = width
  sheet.height = height
  const map = new T.CanvasTexture(sheet)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 2
  const c = sheet.getContext('2d')!
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  return { map, c }
}

export function instruments(spec: Vehicle) {
  const id = (spec.model === 'Z3 M Coupe' ? 'z3m' : spec.id) as ClusterId
  const wide = id === 'r1s' || id === 'etron',
    hybrid = id === 'prius'
  const evo = id === 'evo9', c6 = id === 'z06'
  const nsx = id === 'nsx91'
  const start = evo ? 2.82 : nsx ? 2.44 : 2.32
  const sweep = nsx ? 4.54 : 4.79
  const classic = id === 'z3m' || id === 'e46'
  const early = id === 'z3m' && spec.year < 2001
  const width = hybrid ? 0.452 : wide ? 0.345 : 0.316,
    height = hybrid ? 0.081 : wide ? 0.133 : 0.135
  const root = new T.Group()
  root.name = 'driver instruments'
  const panel = new T.Mesh(
    new RoundedBoxGeometry(width, height, 0.024, 2, 0.009),
    new T.MeshBasicMaterial({ color: '#161820' }),
  )
  panel.position.z = -0.017
  root.add(panel)

  // Static lithography in a single texture. All distances below are in mm
  // relative to the cluster centre, with positive y down on the drawing.
  const w = width * 1000 - 10,
    h = height * 1000 - 10
  const { c, map } = canvas(Math.round(w * 3), Math.round(h * 3))
  c.scale(3, 3)
  c.translate(w / 2, h / 2)
  const face = new T.Mesh(new T.PlaneGeometry(w / 1000, h / 1000), new T.MeshBasicMaterial({ map }))
  face.position.z = -0.004
  root.add(face)
  const fill = (x: number, y: number, a: number, b: number, r: number, color: string | CanvasGradient) => {
    c.fillStyle = color
    c.beginPath()
    c.roundRect(x, y, a, b, r)
    c.fill()
  }
  const text = (label: string, x: number, y: number, size: number, color: string, weight = 600) => {
    c.font = weight + ' ' + size + 'px Arial, sans-serif'
    c.fillStyle = color
    c.fillText(label, x, y)
  }
  const arc = (x: number, y: number, r: number, a: number, b: number, line: number, color: string) => {
    c.beginPath()
    c.arc(x, y, r, a, b)
    c.lineWidth = line
    c.strokeStyle = color
    c.stroke()
  }
  const grad = c.createLinearGradient(0, -h / 2, 0, h / 2)
  grad.addColorStop(0, wide ? '#263444' : '#1a1b22')
  grad.addColorStop(0.46, wide ? '#101726' : '#090910')
  grad.addColorStop(1, '#020309')
  fill(-w / 2, -h / 2, w, h, 0, grad)

  // Chromed lips project in front of the gauge card. Merge all fixed rings.
  const rings: T.BufferGeometry[] = []
  function bezel(x: number, y: number, r: number) {
    const g = new T.TorusGeometry(r / 1000, 0.00145, 6, 48)
    const normals = g.attributes.normal
    const rgb = []
    for (let i = 0; i < normals.count; i++) {
      const l = evo ? 0.045 + 0.035 * normals.getY(i) : 0.065 + 0.53 * (0.5 + 0.5 * Math.cos(4 * normals.getY(i) + 1.3)) + 0.12 * normals.getZ(i)
      rgb.push(Math.max(0.018, l), Math.max(0.022, l), Math.max(0.032, l * 1.12))
    }
    g.setAttribute('color', new T.Float32BufferAttribute(rgb, 3))
    rings.push(g.translate(x / 1000, -y / 1000, -0.0017))
  }
  const pointers: { mesh: T.Mesh; max: number; rpm: boolean; span: number }[] = []
  const lineColor = evo ? '#ff7950' : id === 'tundra' ? '#d9efff' : id === 'crown' ? '#d6ffd8' : white
  function gauge(x: number, y: number, r: number, max: number, rpm: boolean, light = false) {
    const span = evo ? (rpm ? 3.09 : 3.8) : sweep
    const dark = classic && !early ? '#3b3d47' : '#11131c'
    const ink = light ? '#1c202d' : lineColor
    const fillColor = light ? '#e5e4dd' : dark
    c.fillStyle = fillColor
    c.beginPath()
    c.arc(x, y, r, 0, Math.PI * 2)
    c.fill()
    if (evo || c6) {
      const shade = c.createRadialGradient(x, y, 1, x, y, r)
      shade.addColorStop(0, '#24232d')
      shade.addColorStop(0.68, '#0b0d16')
      shade.addColorStop(0.93, evo ? '#381a1b' : '#232633')
      shade.addColorStop(1, '#06070a')
      c.fillStyle = shade
      c.fill()
      arc(x, y, r - 2, start, start + span, 0.8, evo ? '#bd3827' : '#8ca9ca')
    }
    const groove = r - 4
    arc(x, y, groove, 0, Math.PI * 2, 1, light ? '#a2a6ab' : '#494d5c')
    if (!wide && !nsx) bezel(x, y, r)
    const red = voiceFor(spec).ice?.limit ?? max
    if (rpm) arc(x, y, groove - 1, start + (red / max) * span, start + span, 5, '#ed352f')
    const major = rpm ? 1000 : 20
    const step = nsx && !rpm ? 5 : major / 5
    for (let value = 0; value <= max; value += step) {
      const a = start + (span * value) / max,
        large = value % major === 0
      const k = groove - (large ? 11 : 7)
      c.save()
      c.translate(x, y)
      c.rotate(a)
      c.fillStyle = ink
      c.fillRect(groove - (large ? 6 : 3), large ? -0.76 : -0.31, large ? 6 : 3, large ? 1.52 : 0.62)
      c.restore()
      if (large)
        text(
          String(rpm ? value / 1000 : value),
          x + Math.cos(a) * k,
          y + Math.sin(a) * k,
          r * 0.146,
          ink,
          700,
        )
    }
    if (!rpm && (evo || id === 'crown' || nsx)) {
      const shade = evo ? '#c75d40' : '#86a8ac'
      for (let kph = 40; kph <= max * 1.609; kph += 40) {
        const a = start + (kph * span) / (max * 1.609)
        text(String(kph), x + (r - 23) * Math.cos(a), y + (r - 23) * Math.sin(a), 4.3, shade)
      }
    }
    arc(x, y, r * 0.091, 0, Math.PI * 2, r * 0.054, light ? '#88838a' : '#747884')
    arc(x, y, r * 0.043, 0, Math.PI * 2, r * 0.092, '#191921')
    if (c6 && rpm) {
      text('RPM/1000', x, y - 14, 5.4, ink)
      c.save()
      c.translate(x, y + 15)
      c.transform(1, 0, -0.23, 1, 0, 0)
      text('Z', -8, 0, 10.5, ink, 900)
      text('06', 3, 0, 10.5, '#ff4039', 900)
      c.restore()
    } else if (evo && rpm) text('×1000 r/min', x, y - 15, 5.3, ink)
    else if (nsx) text(rpm ? '×1000 r/min' : 'MPH', x, y - r * 0.27, r * 0.12, ink)
    else text(rpm ? '×1000' : 'MPH', x, y + r * 0.28, r * 0.13, ink)
    const path = new T.Shape()
    path.moveTo(-0.0055, -0.0016)
    path.lineTo((r - 4) / 1000, 0)
    path.lineTo(-0.0055, 0.0016)
    path.closePath()
    const needle = new T.Mesh(
      new T.ShapeGeometry(path),
      new T.MeshBasicMaterial({ color: id === '135i' ? '#fff0ca' : nsx ? '#ff633e' : '#ff4543' }),
    )
    needle.position.set(x / 1000, -y / 1000, -0.001)
    needle.rotation.z = -start
    root.add(needle)
    pointers.push({ mesh: needle, max, rpm, span })
  }

  // Instead of displaying fictitious fuel, range or oil readings, auxiliary
  // circles carry compact model-independent gear and speed readouts.
  function pod(x: number, y: number, r: number) {
    bezel(x, y, r)
    arc(x, y, r - 3, 3.58, 5.845, 1.1, '#aaaeb9')
    for (let i = 0; i < 9; i++) arc(x, y, r - 5, 3.58 + i * 0.28, 3.635 + i * 0.28, 3, white)
  }
  let dx = 0,
    dy = 0,
    digits = 23,
    color = white,
    gx = 0,
    gy = -34,
    gearSize = 12
  if (nsx) {
    // White-on-black US six-dial cluster. The simulator has no fluid
    // or battery telemetry, so those cards have scales only.
    gauge(-49, -14, 46, 9000, true)
    gauge(49, -14, 46, 180, false)
    for (const [i, name] of ['TEMP', 'OIL', 'FUEL', 'V'].entries()) {
      const x = (i < 2 ? -1 : 1) * (i % 2 ? 131 : 116), y = i % 2 ? 22 : -19
      arc(x, y, 19.5, 0, 2 * Math.PI, 1, '#424651')
      for (let n = 0; n <= 8; n++) {
        const a = 3.6 + n * 0.27
        arc(x, y, 15, a, a + 0.07, n % 4 ? 2 : 5, n === (i === 2 ? 0 : 8) ? '#ef392d' : white)
      }
      text(name, x, y + 6, 5, white)
      arc(x, y, 2.2, 0, 2 * Math.PI, 2.4, '#61616a')
    }
    // An unlit door pictogram sits low between the main dials.
    fill(-6, 26, 12, 22, 4, '#313445')
    fill(-5, 31, 10, 11, 2, '#0b1018')
    // Six rollers nest between the tach and the outboard oil gauge.
    fill(-110, 21, 33, 10, 1, '#03040a')
    const counter = canvas(240, 48)
    const plate = new T.Mesh(new T.PlaneGeometry(.031, .008), new T.MeshBasicMaterial({ map: counter.map }))
    // Match the pop-ups. The NA1's overhead red lamps wash both the
    // printed scale and mileage rollers. Leave the needles independent.
    const night =
      typeof location !== 'undefined' &&
      new URLSearchParams(location.search).has('night') &&
      !location.search.includes('daylight')
    if (night) {
      face.material.color.set('#ff805f')
      plate.material.color.copy(face.material.color)
    }
    plate.position.set(-.0935, -.026, -.0024)
    root.add(plate)
    let miles = -1, gear = ''
    return { root, update(car: Car) {
      const v = Math.abs(car.speed)
      gear = car.handling === 'sim' ? car.gearText() : gearLabel(car.spec, car.speed, gear)
      const limit = voiceFor(car.spec).ice?.limit ?? 8000
      const rpm = car.handling === 'sim'
        ? Math.max(0, Math.min(car.redline || limit, car.rpm))
        : shaftRPM(car.spec, v, Math.max(0, Number(gear) - 1) || 0)
      pointers[0].mesh.rotation.z = -start - sweep * Math.min(limit, rpm) / 9000
      pointers[1].mesh.rotation.z = -start - sweep * Math.min(1, v * mph / 180)
      const next = Math.floor(car.odometer / 1609.344)
      if (next === miles) return
      miles = next
      const g = counter.c
      g.font = 'bold 40px monospace'
      const rollers = String(miles % 1000000).padStart(6, '0')
      for (let i = 0; i < 6; i++) {
        g.fillStyle = '#232328'
        g.fillRect(40 * i + 2, 0, 36, 48)
        g.fillStyle = white
        g.fillText(rollers[i], 40 * i + 20, 26)
      }
      counter.map.needsUpdate = true
    } }
  }
  let electric: ReturnType<typeof electricCluster> | undefined
  let extra: ReturnType<typeof everydayMeters>['update']
  let fitted: ReturnType<typeof lightweight> | undefined
  if (id === 's2000' || id === 'miata' || id === 'frs') {
    fitted = lightweight(root, c, bezel, id)
  } else if (id === 'prius' || id === 'crown' || id === 'tundra') {
    const layout = everydayMeters(id, { root, fill, text, gauge, pod })
    ;({ dx, dy, digits, color, gx, gy, gearSize, update: extra } = layout)
  } else if (wide) {
    const rivian = id === 'r1s'
    electric = electricCluster(c, root, rivian)
    dx = rivian ? 74 : 99
    dy = -3
    digits = rivian ? 31 : 25
    gx = rivian ? 114 : -99
    gy = 0
    gearSize = rivian ? 14 : 22
    color = '#f4f8fc'
  } else if (id === 'gt310') {
    ({ dx, dy, digits, gx, gy, gearSize, color } = gt310Gauges({ root, c, bezel, pointers, start }))
  } else if (c6) {
    gauge(-52, -19, 40, 8000, true)
    gauge(52, -19, 40, 200, false)
    // Four auxiliary faceplates. Leave out the pointers for quantities
    // the game doesn't model. Raise the DIC clear of the airbag cover.
    for (const [side, top, bottom] of [[-1, 'PSI', '°F'], [1, 'V', 'FUEL']] as const) {
      pod(side * 118, -10, 20)
      pod(side * 127, 33, 20)
      text(top, side * 118, -6, 5.8, white)
      text(bottom, side * 127, 37, 5.8, white)
    }
    fill(-42, 16, 84, 19, 5, '#0a2428')
    dy = gy = 25
    dx = -19
    gx = 32
    digits = 17
    gearSize = 14
    color = mint
    text('MPH', 10, dy, 7, color)
    fill(21, 18, 1, 14, 0, '#376164')
  } else if (id === 'sti04') {
    ({ dx, dy, digits, gx, gy, gearSize, color } = sti04Gauges({ root, c, bezel, pointers, start }))
  } else if (evo) {
    // CT9A. Black faces, red backlight, and one right-hand instrument
    // combining both secondary scales. The centre LCD keeps the game's MPH.
    gauge(-100, 4, 46, 170, false)
    gauge(0, -1, 52, 9000, true)
    const x = 100, y = 4
    bezel(x, y, 46)
    arc(x, y, 42, 0, 2 * Math.PI, 1, '#5d2929')
    for (const [top, a, b] of [[true, 'C', 'H'], [false, 'E', 'F']] as const) {
      const start = top ? 3.85 : 0.71
      arc(x, y, 36, start, start + 1.72, 1, lineColor)
      for (let i = 0; i <= 8; i++) {
        const t = start + i * 0.215
        arc(x, y, 34, t - 0.018, t + 0.018, i % 4 === 0 ? 6 : 3, lineColor)
      }
      const dy = y + (top ? -1 : 1) * 16
      text(a, x - 20, dy, 6.3, lineColor)
      text(b, x + 20, dy, 6.3, lineColor)
    }
    text('AWD', x, y - 6, 7, lineColor)
    fill(-35, 13, 70, 22, 2, '#381b17')
    dx = -8
    dy = 24
    digits = 19
    gx = x
    gy = y + 9
    gearSize = 14
    color = '#ffab69'
    text('MPH', 23, dy, 7, color)
  } else if (classic) {
    gauge(-51, -9, 47, id === 'e46' ? 180 : early ? 160 : 170, false)
    gauge(51, -9, 47, id === 'e46' ? 9000 : 8000, true)
    pod(-126, 0, 22)
    pod(126, 0, 22)
    gx = 126
    gy = 2
    gearSize = 14
    digits = 20
    dx = -126
    dy = 4
    color = amber
    text('MPH', -126, -10, 6, white)
  } else {
    gauge(-94, 0, 53, id === 'e90' ? 200 : 160, false)
    gauge(94, 0, 53, id === 'e90' ? 9000 : 8000, true)
    color = id === '135i' ? amber : white
    digits = 24
    gx = 0
    gy = -30
    text('MPH', 0, 23, 8, color)
    fill(-24, 35, 48, 1, 0, color)
  }
  if (rings.length)
    root.add(new T.Mesh(mergeGeometries(rings), new T.MeshBasicMaterial({ vertexColors: true })))

  // Only a small readout texture changes when the displayed integer or gear
  // changes. The needle pivots and segmented AP2 bar update without uploads.
  let gear = ''
  if (fitted) {
    const draw = fitted
    return { root, update(car: Car) {
      gear = car.handling === 'sim' ? car.gearText() : gearLabel(car.spec, car.speed, gear)
      draw(Math.abs(car.speed) * mph, revs(car), gear, car.odometer)
    } }
  }
  function revs(car: Car) {
    if (car.handling === 'sim') return Math.max(0, Math.min(car.redline || 9000, car.rpm))
    return shaftRPM(car.spec, Math.abs(car.speed), Math.max(0, Number(gear) - 1) || 0)
  }
  const digital = canvas(256, 96)
  const label = canvas(64, 64)
  const attach = (map: T.Texture, x: number, y: number, a: number, b: number) => {
    const plate = new T.Mesh(
      new T.PlaneGeometry(a / 1000, b / 1000),
      new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false }),
    )
    plate.position.set(x / 1000, -y / 1000, -0.0002)
    root.add(plate)
  }
  attach(digital.map, dx, dy, digits * 2.6, digits * 1.1)
  attach(label.map, gx, gy, gearSize * 1.2, gearSize * 1.2)
  let lastSpeed = -1
  function update(car: Car) {
    const v = Math.abs(car.speed)
    const speed = Math.round(v * mph)
    const next = car.handling === 'sim' ? car.gearText() : gearLabel(car.spec, car.speed, gear)
    if (speed !== lastSpeed) {
      const g = digital.c
      g.clearRect(0, 0, 256, 96)
      g.fillStyle = color
      g.font = '700 92px Arial, sans-serif'
      if (hybrid) segmentedSpeed(g, speed)
      else g.fillText(String(speed), 128, 52)
      digital.map.needsUpdate = true
      lastSpeed = speed
    }
    if (gear !== next) {
      const g = label.c
      g.clearRect(0, 0, 64, 64)
      g.fillStyle = next === 'R' ? '#ff6851' : color
      g.font = '700 58px Arial, sans-serif'
      g.fillText(next, 32, 34)
      label.map.needsUpdate = true
      gear = next
    }
    extra?.(car, gear)
    const rpm = revs(car)
    for (const p of pointers)
      p.mesh.rotation.z = -start - p.span * Math.min(1, (p.rpm ? rpm : v * mph) / p.max)
    electric?.(car)
  }
  return { root, update }
}
