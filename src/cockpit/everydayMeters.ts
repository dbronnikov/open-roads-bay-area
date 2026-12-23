import * as T from 'three'
import type { Car } from '../drive'

// Screen coordinates in millimetres. The speed glyphs and the selector
// are separate so gear changes never need to upload the entire meter.
type Meter = {
  fill: (x: number, y: number, w: number, h: number, radius: number, color: string) => void
  text: (s: string, x: number, y: number, size: number, color: string) => void
  gauge: (x: number, y: number, r: number, max: number, rpm: boolean) => void
  pod: (x: number, y: number, r: number) => void
  root: T.Group
}
export function everydayMeters(id: 'prius' | 'tundra' | 'crown', { fill, text, gauge, pod, root }: Meter) {
  let update: ((car: Car, gear: string) => void) | undefined
  if (id === 'prius') {
    // Gen III combination meter. Recessed VFD at left, steering/shift
    // indicators in the gap and the Hybrid System Indicator to the right.
    const color = '#adffff',
      line = '#487b84',
      blue = '#95dcff'
    fill(-221, -35, 442, 70, 4, '#08151a')
    fill(-217, -31, 134, 62, 4, '#061014')
    fill(-82, -31, 54, 62, 4, '#050911')
    fill(-27, -31, 205, 62, 4, '#0b222c')
    text('READY', -196, -21, 8, '#88f7ac')
    text('MPH', -101, 8, 10, color)
    for (let i = 0; i < 11; i++) fill(-209, 23 - i * 3.4, 9, 1.8, 0, line)
    text('F', -195, -10, 6, blue)
    text('E', -195, 23, 6, blue)
    text('R', -68, -18, 9, line)
    text('N', -68, -2, 9, line)
    text('D', -68, 14, 9, line)
    fill(-53, -16, 21, 32, 2, '#23535d')
    text('HYBRID SYSTEM INDICATOR', 75, -21, 9, blue)
    fill(-15, -9, 30, 18, 1, '#326883')
    fill(17, -9, 109, 18, 1, '#3e7470')
    fill(128, -9, 37, 18, 1, '#58717b')
    fill(-13, -7, 26, 14, 1, '#112a34')
    fill(19, -7, 105, 14, 1, '#143537')
    fill(130, -7, 33, 14, 1, '#182531')
    fill(71, -9, 1, 18, 0, line)
    text('CHG', 0, 19, 8, blue)
    text('ECO', 72, 19, 8, color)
    text('PWR', 146, 19, 8, blue)
    text('TRIP', 198, -13, 8, blue)
    text('mi', 198, 21, 7, blue)
    const band = new T.Mesh(new T.PlaneGeometry(0.001, 0.009), new T.MeshBasicMaterial({ color }))
    root.add(band)
    const trip = document.createElement('canvas')
    trip.width = 160
    trip.height = 64
    const g = trip.getContext('2d')!
    const map = new T.CanvasTexture(trip)
    map.colorSpace = T.SRGBColorSpace
    const plate = new T.Mesh(new T.PlaneGeometry(0.04, 0.016), new T.MeshBasicMaterial({ map }))
    plate.position.set(0.198, -0.003, -0.001)
    root.add(plate)
    let oldTrip = -1,
      previous = 0,
      metres = 0,
      load = 0
    update = (car) => {
      const tenths = Math.floor(car.odometer / 160.9344)
      if (oldTrip !== tenths) {
        oldTrip = tenths
        g.fillStyle = '#08151a'
        g.fillRect(0, 0, 160, 64)
        g.fillStyle = color
        g.textAlign = 'center'
        g.font = 'bold 48px monospace'
        g.fillText((tenths / 10).toFixed(1), 80, 50, 152)
        map.needsUpdate = true
      }
      // The game has no HV battery model. Approximate the light bar
      // from work per metre in both driving modes, even under test clocks.
      const v = Math.abs(car.speed),
        ds = car.odometer - metres
      if (ds > 0 && ds < 4) {
        const a = (v * v - previous * previous) / (2 * ds)
        load += 0.44 * (T.MathUtils.clamp(a / (a < 0 ? 4 : 3.4), -1, 1) - load)
      } else if (ds !== 0 || v !== previous) load = 0
      if (v < 0.1) load = 0
      previous = v
      metres = car.odometer
      const width = load < 0 ? load * 26 : load * 144
      band.scale.x = Math.abs(width)
      band.visible = Math.abs(width) > 0.7
      band.position.set(((load < 0 ? 13 : 19) + width * 0.5) * 0.001, 0, -0.001)
      band.material.color.set(load < 0 ? blue : load > 0.75 ? '#f9e2b3' : color)
    }
    return { dx: -151, dy: 2, digits: 42, gx: -42.5, gy: 0, gearSize: 18, color, update }
  }
  if (id === 'crown') {
    gauge(-87, 1, 50, 120, false)
    gauge(87, 1, 50, 7000, true)
    const color = '#a1f7c4'
    fill(-34, -48, 68, 29, 3, '#09241f')
    text('MPH', 20, -34, 7, color)
    // Unlit secondary scales. The simulation has no coolant or fuel sensor.
    for (const s of [-1, 1]) {
      const x = s * 17
      pod(x, -2, 14)
      text(s === 1 ? 'C' : 'E', x - 7, 0, 5, '#e4e1c9')
      text(s === 1 ? 'H' : 'F', x + 7, 0, 5, '#e4e1c9')
    }
    fill(-34, 13, 68, 18, 2, '#070d17')
    for (const [i, letter] of [...'PRND21'].entries()) text(letter, -27.5 + 11 * i, 20, 9, '#f5f3ed')
    const selector = new T.Mesh(
      new T.PlaneGeometry(0.008, 0.003),
      new T.MeshBasicMaterial({ color: '#ff6128' }),
    )
    selector.position.set(0, -0.027, -0.001)
    root.add(selector)
    update = (_, gear) => {
      selector.position.x = gear === 'R' ? -0.0165 : gear === 'N' ? -0.0055 : 0.0055
    }
    return { dx: -8, dy: -34, digits: 21, gx: 0, gy: 44, gearSize: 12, color, update }
  }
  // Tundra SR5. Twin black main dials, auxiliary crescents and a blue
  // multipurpose screen. No simulated oil, voltage or coolant readings.
  const color = '#e4f7ff'
  gauge(-84, 3, 44, 7000, true)
  gauge(84, 3, 44, 120, false)
  for (const s of [-1, 1]) {
    pod(133 * s, -32, 13)
    pod(133 * s, 32, 13)
    text(s < 0 ? 'OIL' : 'V', 133 * s, -30, 6, color)
    text(s < 0 ? 'C   H' : 'E   F', 133 * s, 34, 5, color)
  }
  fill(-37, -49, 74, 95, 4, '#283947')
  fill(-35, -47, 70, 91, 2, '#081a2d')
  fill(-32, -24, 64, 1, 0, '#4082b2')
  fill(-32, 27, 64, 1, 0, '#4082b2')
  text('MPH', 0, 19, 8, color)
  text('P  R  N  D  S', 0, 35, 7, '#6395ac')
  return { dx: 0, dy: -3, digits: 27, gx: 0, gy: -34, gearSize: 14, color, update }
}

// The US liftback speed readout uses segmented blue-white numerals.
export function segmentedSpeed(g: CanvasRenderingContext2D, speed: number) {
  const letters = String(speed)
  for (let i = 0; i < letters.length; i++) {
    const mask = [63, 6, 91, 79, 102, 109, 125, 7, 127, 111][Number(letters[i])]
    const x = 128 + (i - (letters.length - 1) * 0.5) * 60
    for (const [j, [dx, dy, w, h]] of [
      [-18, 3, 36, 9],
      [19, 8, 10, 36],
      [19, 51, 10, 36],
      [-18, 84, 36, 9],
      [-29, 51, 10, 36],
      [-29, 8, 10, 36],
      [-18, 43, 36, 9],
    ].entries())
      if (mask & (1 << j)) {
        g.beginPath()
        g.roundRect(x + dx, dy, w, h, 4)
        g.fill()
      }
  }
}
