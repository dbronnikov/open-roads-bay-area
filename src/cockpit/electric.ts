import * as T from 'three'
import type { Car } from '../drive'
import { mph } from '../vehicles'

// Draw once on the instrument card (millimetres). Only the sweep geometry,
// speed digits, gear and shared radar texture need to move while driving.
export function electricCluster(c: CanvasRenderingContext2D, root: T.Group, rivian: boolean) {
  const ice = '#90dcff', white = '#f4f8fc'
  const label = (s: string, x: number, y: number, size: number, ink = white) => {
    c.font = '600 ' + size + 'px Arial, sans-serif'
    c.fillStyle = ink
    c.fillText(s, x, y)
  }
  const arc = (x: number, r: number, a: number, b: number, width: number, ink: string) => {
    c.lineWidth = width
    c.strokeStyle = ink
    c.beginPath()
    c.arc(x, 0, r, a, b)
    c.stroke()
  }
  // One indexed strip spanning the deceleration and propulsion zones.
  // Move its draw range instead of rebuilding texture pixels each frame.
  function band(x: number, r: number, width: number, zero: number, down: number, up: number) {
    const g = new T.PlaneGeometry(1, 1, 160, 1)
    const p = g.attributes.position
    const rgb = new Float32Array(p.count * 3)
    const color = new T.Color()
    for (let i = 0; i < p.count; i++) {
      const u = (i % 161 - 80) / 80
      const theta = zero + u * (u < 0 ? down : up)
      const radius = r + (i < 161 ? width : -width) / 2
      p.setXYZ(i, (x + radius * Math.cos(theta)) * .001, -radius * Math.sin(theta) * .001, -.0016)
      color.set(u < 0 ? '#61f5b6' : rivian ? '#45acff' : '#56ceff').toArray(rgb, i * 3)
    }
    g.setAttribute('color', new T.BufferAttribute(rgb, 3))
    root.add(new T.Mesh(g, new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide })))
    return (level: number) => {
      const n = Math.round(Math.min(1, Math.max(-1, level)) * 80)
      g.setDrawRange((80 + Math.min(0, n)) * 6, Math.abs(n) * 6)
    }
  }

  let sweep: (level: number) => void
  let pointer: T.Mesh | undefined
  const start = 2.36, span = 4.7
  if (rivian) {
    // MY26 launch software. The navigation tile is left, the vehicle in
    // the middle, and the speed, selector and curved power gauge on the right.
    const sky = c.createLinearGradient(0, -62, 0, 62)
    sky.addColorStop(0, '#132134')
    sky.addColorStop(.34, '#38566d')
    sky.addColorStop(.41, '#263849')
    sky.addColorStop(1, '#0d1016')
    c.fillStyle = sky
    c.fillRect(-54, -62, 99, 124)
    for (const side of [-1, 1]) {
      c.save()
      c.scale(side, 1)
      c.fillStyle = '#a4cad377'
      c.fill(new Path2D('M5 -14 L43 59 L38 59 Z'))
      c.restore()
    }
    // Small rear elevation with glass roof and light bar.
    const shape = (path: string, fill: string) => {
      c.fillStyle = fill
      c.fill(new Path2D(path))
    }
    shape('M-22 21 Q-24 30 0 30 Q24 30 22 21 L16 -1 H-16Z', '#0e131c')
    shape('M-20 6 L-16 -10 Q-14 -13 -10 -13 H10 Q14 -13 16 -10 L20 6 V22 H-20Z', '#9fb8b1')
    shape('M-19 5 L-15 -9 H15 L19 5Z', '#233443')
    shape('M-16 0 L-14 -7 H14 L16 0Z', '#598085')
    shape('M-18 4 H18 V10 H-18Z', '#151e28')
    shape('M-20 20 H20 L17 24 H-17Z', '#0a0f1a')
    c.fillStyle = '#ff5d4d'
    c.fillRect(-20, 10, 40, 2)
    label('R I V I A N', 0, 16, 3)
    label('mph', 74, 23, 10)
    arc(114, 9.5, 0, 2 * Math.PI, 1.1, '#8ca3b7')
    arc(16, 119, -.39, .39, 4, '#405065')
    sweep = band(16, 119, 4, 0, -.39, -.39)
  } else {
    // Audi Virtual Cockpit, navigation between the two digital dials.
    for (const side of [-1, 1]) {
      const x = side * 99
      const bg = c.createRadialGradient(x, 0, 12, x, 0, 48)
      bg.addColorStop(0, '#050712')
      bg.addColorStop(.8, '#0b1a2e')
      bg.addColorStop(1, '#1f486b')
      c.beginPath()
      c.arc(x, 0, 49, 0, Math.PI * 2)
      c.fillStyle = bg
      c.fill()
      arc(x, 50, 0, Math.PI * 2, 1.3, '#7791a6')
      arc(x, 47, start, start + span, 2.4, '#8cc8ef')
      const count = side < 0 ? 30 : 40
      for (let i = 0; i <= count; i++) {
        const theta = start + span * i / count
        arc(x, 43, theta - .013, theta + .013, i % 5 === 0 ? 6 : 2.7, white)
        if (i % 5 === 0 && (side > 0 || i >= 5))
          label(String(side > 0 ? i * 4 : i * 4 - 20), x + Math.cos(theta) * 34, Math.sin(theta) * 34, 6)
      }
    }
    arc(-99, 47, start, start + span / 6, 3.5, '#61f5b6')
    label('CHARGE', -121, 9, 4.5, '#61f5b6')
    label('POWER %', -99, 18, 6, ice)
    label('mph', 99, 18, 7.5, ice)
    label('e-tron', -99, 34, 8)
    sweep = band(-99, 47, 5, start + span / 6, span / 6, span * 5 / 6)
    // Short perimeter pointer leaves the digital speed unobstructed.
    const tip = new T.Shape()
    tip.moveTo(.023, 0)
    tip.lineTo(.049, -.0024)
    tip.lineTo(.049, .0024)
    pointer = new T.Mesh(new T.ShapeGeometry(tip), new T.MeshBasicMaterial({ color: '#ff4629' }))
    pointer.position.set(.099, 0, -.001)
    root.add(pointer)
  }

  let previousSpeed = 0, distance = 0
  return (car: Car) => {
    // Work-energy estimate from successive odometer samples, valid in
    // arcade and simulation alike. Braking shows total slowing, not kWh.
    const v = Math.abs(car.speed), delta = car.odometer - distance
    if (v === 0) sweep(0)
    else if (delta > 0) {
      const accel = (v * v - previousSpeed * previousSpeed) / (2 * delta)
      sweep(accel / (accel >= 0 ? car.spec.launch : car.spec.brake))
    }
    previousSpeed = v
    distance = car.odometer
    if (pointer) pointer.rotation.z = -start - span * Math.min(1, v * mph / 160)
  }
}

// Frame both live navigation maps using one existing radar texture. Crop
// away the circular HUD edge and keep the centre arrow on both screens.
export function navigationGlass(
  plate: T.Mesh,
  panel: T.Group,
  rivian: boolean,
) {
  const w = rivian ? .108 : .088
  const h = rivian ? .119 : .114
  const tile = new T.Mesh(new T.PlaneGeometry(w, h), plate.material)
  tile.position.set(rivian ? -.112 : 0, 0, -.0028)
  panel.add(tile)
  for (const surface of [tile, plate]) {
    const { width, height } = (surface.geometry as T.PlaneGeometry).parameters
    const scale = .853 / Math.hypot(width, height)
    const uv = surface.geometry.attributes.uv
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, .5 + (uv.getX(i) - .5) * scale * width, .5 + (uv.getY(i) - .5) * scale * height)
    }
  }
  // Simplified display chrome with locally drawn glyphs. No mocked ETA,
  // cabin temperature, charge level, route, or driver-assistance status.
  const canvas = document.createElement('canvas')
  canvas.width = 640
  canvas.height = 360
  const c = canvas.getContext('2d')!
  c.lineJoin = c.lineCap = 'round'
  const icons = [
    'M-15 6 L-11 -6 H11 L15 6 V11 H-15Z M-10 3H-7 M7 3H10',
    'M0 -15 L13 12 L0 6 L-13 12Z',
    'M-4 8 V-10 L11 -14 V4 M-4 8 a5 4 0 1 0 -1 3 M11 4 a5 4 0 1 0 -1 3',
    'M-13 10 L-3 -7 L3 3 L8 -5 L16 10Z',
    'M-12 -10H-2V0H-12Z M3 -10H13V0H3Z M-12 5H-2V15H-12Z M3 5H13V15H3Z',
  ]
  c.fillStyle = '#10151dea'
  if (rivian) c.fillRect(0, 311, 640, 49)
  else c.fillRect(0, 0, 56, 360)
  for (let i = 0; i < icons.length; i++) {
    c.save()
    c.translate(rivian ? 198 + i * 61 : 28, rivian ? 335 : 43 + i * 67)
    c.lineWidth = 3
    c.strokeStyle = i === 1 ? '#79e9ff' : '#dfe4e9'
    c.stroke(new Path2D(icons[i]))
    c.restore()
  }
  if (rivian) {
    c.fillStyle = '#10151de0'
    c.beginPath()
    c.roundRect(18, 17, 180, 44, 22)
    c.fill()
    c.font = '22px Arial'
    c.fillStyle = '#ecf3f9'
    c.fillText('Milpitas', 75, 47)
    c.lineWidth = 3
    c.strokeStyle = '#ecf3f9'
    c.stroke(new Path2D('M51 38 a9 9 0 1 1 -18 0 a9 9 0 1 1 18 0 M49 45 l8 8'))
  }
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  const { width, height } = (plate.geometry as T.PlaneGeometry).parameters
  const chrome = new T.Mesh(new T.PlaneGeometry(width, height), new T.MeshBasicMaterial({ map, transparent: true }))
  chrome.position.copy(plate.position)
  chrome.position.z += .001
  plate.parent!.add(chrome)
}
