import * as T from 'three'

// Millimetres on the inclined instrument card. Static markings share the
// existing card and bezel batch. Needles and the AP2 sweep are independent
// meshes, with one small upload when a displayed digit changes.
type Ink = CanvasRenderingContext2D
type Bezel = (x: number, y: number, r: number) => void
const tau = Math.PI * 2
const orange = '#ffa044'
const white = '#fcfaff'
const red = '#ff5039'

function legend(c: Ink, s: string, x: number, y: number, size: number, color: string) {
  c.font = 'bold ' + size + 'px Arial, sans-serif'
  c.fillStyle = color
  c.fillText(s, x, y)
}

function ring(c: Ink, x: number, y: number, r: number, a: number, b: number, width: number, color: string) {
  c.strokeStyle = color
  c.lineWidth = width
  c.beginPath()
  c.arc(x, y, r, a, b)
  c.stroke()
}

// Seven individual, bevel-ended cells per digit, subtly leaned forward.
const lit = [0x3f, 0x06, 0x5b, 0x4f, 0x66, 0x6d, 0x7d, 0x07, 0x7f, 0x6f]
const cells = [
  [0, -10, 0],
  [5, -5, 1],
  [5, 5, 1],
  [0, 10, 0],
  [-5, 5, 1],
  [-5, -5, 1],
  [0, 0, 0],
]
function display(c: Ink, s: string, x: number, y: number, height: number, color: string) {
  c.save()
  c.translate(x, y)
  c.scale(height / 23, height / 23)
  c.transform(1, 0, -0.088, 1, 0, 0)
  c.translate((1 - s.length) * 7.6, 0)
  c.fillStyle = color
  for (const digit of s) {
    for (let i = 0; i < 7; i++) {
      if (!(lit[Number(digit)] & (1 << i))) continue
      const [u, v, turn] = cells[i]
      c.save()
      c.translate(u, v)
      if (turn) c.rotate(Math.PI / 2)
      c.beginPath()
      c.moveTo(-4.8, 0)
      c.lineTo(-3.35, -1.53)
      c.lineTo(3.35, -1.53)
      c.lineTo(4.8, 0)
      c.lineTo(3.35, 1.53)
      c.lineTo(-3.35, 1.53)
      c.fill()
      c.restore()
    }
    c.translate(15.2, 0)
  }
  c.restore()
}

// The AP2's 2007 readout has straight fuel and coolant scales in the
// middle-right. Leave these unlit since the simulation has neither signal.
function ap2(root: T.Group, c: Ink) {
  const points: number[] = [],
    indices: number[] = []
  c.save()
  c.shadowColor = '#ff59157a'
  c.shadowBlur = 6
  for (let i = 0; i <= 90; i++) {
    const a = (i - 45) * 0.025
    const x = 129 * Math.sin(a),
      y = 44 - 78 * Math.cos(a)
    const rot = Math.atan2(78 * Math.sin(a), 129 * Math.cos(a))
    const shade = i < 80 ? orange : red
    c.save()
    c.translate(x, y)
    c.rotate(rot)
    c.fillStyle = shade
    c.fillRect(-0.46, -8, 0.92, i % 10 === 0 ? -4 : i % 5 === 0 ? -2.8 : -1)
    if (i < 90) {
      const r = 0.0097 * Math.hypot(129 * Math.cos(a), 78 * Math.sin(a))
      c.fillStyle = i < 80 ? '#452119' : '#9a241d'
      c.fillRect(-r, -6.7, 2 * r, 13.4)
      const offset = points.length / 3
      for (const v of [-6.7, 6.7])
        for (const u of [-r, r])
          points.push(
            (x + u * Math.cos(rot) - v * Math.sin(rot)) / 1000,
            -(y + u * Math.sin(rot) + v * Math.cos(rot)) / 1000,
            -0.002,
          )
      indices.push(offset, offset + 2, offset + 1, offset + 1, offset + 2, offset + 3)
    }
    c.restore()
    if (i % 10 === 0) legend(c, String(i / 10), x + 18 * Math.sin(rot), y - 18 * Math.cos(rot), 10.4, shade)
  }
  legend(c, '×1000 r/min', -60, -4, 6.4, orange)
  legend(c, 'mph', 41, 10, 8.8, orange)
  for (let k = 0; k < 2; k++) {
    const y = 11 + 15 * k
    legend(c, k ? 'E' : 'C', 59, y, 7, orange)
    legend(c, k ? 'F' : 'H', 97, y, 7, k ? orange : red)
    c.fillStyle = '#542b1b'
    for (let j = 0; j < 12; j++) c.fillRect(64 + 2.4 * j, y - 3.6, 1.8, 7.2)
  }
  c.fillStyle = '#733214'
  c.fillRect(-105, 34, 210, 0.7)
  legend(c, 'TRIP', -94, 23, 6.5, orange)
  c.restore()
  const sweep = new T.BufferGeometry()
  sweep.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  sweep.setIndex(indices)
  root.add(new T.Mesh(sweep, new T.MeshBasicMaterial({ color: '#ffac49' })))
  return (rpm: number) => sweep.setDrawRange(0, 6 * Math.round(rpm / 100))
}

function dial(root: T.Group, c: Ink, bezel: Bezel, scion: boolean, revs: boolean) {
  const x = revs ? 0 : scion ? -102 : 102
  const r = revs ? 56 : 43
  const ivory = scion && revs
  const max = revs ? (scion ? 9000 : 8000) : 160
  const ink = ivory ? '#191921' : white
  const start = revs ? (scion ? 2.23 : 2.15) : 2.38
  const span = revs ? (scion ? 4.96 : 4.54) : 4.68
  const stop = start + span
  const face = c.createRadialGradient(x, 0, 3, x, 0, r)
  face.addColorStop(0, ivory ? '#faf9f0' : '#21212a')
  face.addColorStop(0.86, ivory ? '#e2e2e2' : '#0a0a11')
  face.addColorStop(1, ivory ? '#8c858c' : '#25262b')
  c.fillStyle = face
  c.beginPath()
  c.arc(x, 0, r, 0, tau)
  c.fill()
  bezel(x, 0, r)
  ring(c, x, 0, r - 3, 0, tau, 0.9, scion ? '#c5442c' : '#81838e')
  const limit = scion ? 7400 : 7500
  if (revs) {
    const a = start + (span * limit) / max
    ring(c, x, 0, r - 7, a, stop, 7, ivory ? '#d61d18' : red)
    for (let u = a; u < stop; u += 0.045) ring(c, x, 0, r - 12, u, u + 0.023, 3, red)
  }
  const major = revs ? 1000 : 20
  for (let n = 0; n <= max; n += revs ? 200 : 5) {
    const a = start + (span * n) / max
    const thick = n % major === 0
    const k = r - (revs ? 17 : 14)
    const tint = revs && n >= limit ? white : ink
    ring(
      c,
      x,
      0,
      r - (thick ? 7 : 5.6),
      a - (thick ? 0.019 : 0.009),
      a + (thick ? 0.019 : 0.009),
      thick ? 7 : 4,
      tint,
    )
    if (thick)
      legend(c, String(revs ? n / 1000 : n), x + k * Math.cos(a), k * Math.sin(a), revs ? 9.4 : 6.8, ink)
  }
  if (!revs)
    for (let k = 40; k <= 240; k += 40) {
      const a = start + (span * k) / (1.609344 * max)
      legend(c, String(k), x + 20 * Math.cos(a), 20 * Math.sin(a), 4.2, scion ? red : '#b5b7be')
    }
  legend(c, revs ? '×1000 r/min' : 'MPH', x, revs ? -16 : 13, revs ? 5.7 : 6.1, ink)
  ring(c, x, 0, 4, 0, tau, 8, '#18191e')
  ring(c, x, 0, 6.8, 0, tau, 1.2, '#7b818e')
  const path = new T.Shape()
  path.moveTo(0.005, -0.0018)
  path.lineTo((r - 4) / 1000, -0.00058)
  path.lineTo((r - 4) / 1000, 0.00058)
  path.lineTo(0.005, 0.0018)
  const needle = new T.Mesh(
    new T.ShapeGeometry(path),
    new T.MeshBasicMaterial({ color: scion ? '#ff3126' : white }),
  )
  needle.position.set(x / 1000, 0, -0.001)
  root.add(needle)
  return (value: number) => {
    needle.rotation.z = -start - span * Math.min(1, value / max)
  }
}

export function lightweight(root: T.Group, c: Ink, bezel: Bezel, id: 'frs' | 's2000' | 'miata') {
  const honda = id === 's2000',
    scion = id === 'frs'
  const sweep = honda ? ap2(root, c) : dial(root, c, bezel, scion, true)
  const speedo = honda ? undefined : dial(root, c, bezel, scion, false)
  if (scion) {
    // Separate upper fuel and lower coolant scales. No false readings.
    bezel(102, 0, 43)
    for (const s of [-1, 1]) {
      const y = 6 * s
      for (let j = 0; j <= 12; j++) {
        const a = s * (0.58 + j * 0.165)
        ring(c, 102, y, 29, a - 0.021, a + 0.021, j % 3 ? 3 : 6, j === 0 && s === 1 ? red : white)
      }
      legend(c, s < 0 ? 'E' : 'C', 74, y + s * 10, 7, white)
      legend(c, s < 0 ? 'F' : 'H', 130, y + s * 10, 7, white)
    }
    c.fillStyle = '#16161e'
    c.beginPath()
    c.roundRect(-35, 6, 70, 20, 5)
    c.fill()
    legend(c, 'MPH', 25, 15, 6.5, red)
    legend(c, 'TRIP', 86, 0, 6.2, red)
  } else if (!honda) {
    bezel(-102, 0, 43)
    ring(c, -102, 0, 38, 0, tau, 1, '#535564')
    c.fillStyle = '#a3a9b9'
    for (const v of [-13, 13]) c.fillRect(-132, v, 60, 0.85)
    legend(c, 'MPH', -102, -22, 7, white)
    legend(c, 'mi', -87, 22, 7, white)
  }
  const layer = document.createElement('canvas')
  const w = honda ? 161 : scion ? 165 : 148,
    h = honda ? 52 : 48
  const x = honda ? -16 : scion ? 45 : -65,
    y = honda ? 6 : scion ? 14 : 8
  layer.width = 2 * w
  layer.height = 2 * h
  const g = layer.getContext('2d')!
  g.scale(2, 2)
  g.translate(w / 2 - x, h / 2 - y)
  g.textBaseline = 'middle'
  g.textAlign = 'center'
  const map = new T.CanvasTexture(layer)
  map.colorSpace = T.SRGBColorSpace
  const ink = new T.Mesh(
    new T.PlaneGeometry(w / 1000, h / 1000),
    new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false }),
  )
  ink.position.set(x / 1000, -y / 1000, -0.002)
  root.add(ink)
  let last = -1,
    shift = '',
    trip = -1
  return (velocity: number, rpm: number, gear: string, meters: number) => {
    sweep(rpm)
    speedo?.(velocity)
    const mph = Math.round(velocity),
      miles = Math.floor(meters / 160.9344)
    if (mph === last && gear === shift && miles === trip) return
    last = mph
    shift = gear
    trip = miles
    const distance = (miles / 10).toFixed(1)
    g.clearRect(x - w / 2, y - h / 2, w, h)
    if (honda) {
      display(g, String(mph), -5, 2, 37, orange)
      legend(g, gear, -66, 9, 15, gear === 'R' ? red : orange)
      legend(g, distance, -67, 23, 9, orange)
    } else if (scion) {
      display(g, String(mph), 0, 14, 15, '#ff6347')
      legend(g, gear, -25, 14, 14, '#ff6347')
      legend(g, distance, 111, 0, 9, red)
    } else {
      legend(g, String(mph), -102, 1, 22, white)
      legend(g, distance, -110, 22, 8, white)
      legend(g, gear, 0, 17, 15, white)
    }
    map.needsUpdate = true
  }
}
