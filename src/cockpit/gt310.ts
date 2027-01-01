import * as T from 'three'
import { mesh, rail, steps, vec } from '../cars/surface'
import { solid } from '../cars/finish'
import { dialArt, mirrorPair, type Spokes, type Dash } from './dials'

// Five overlapping pods in the narrow Carrera dash. The outer scales
// stay passive because there is no oil, coolant or fuel simulation.
export function gt310Gauges(plate: Parameters<typeof dialArt>[0]) {
  const { face, window, label, scale, needle } = dialArt(plate, '#fff8ec', '#ffd929')
  for (const side of [-1, 1]) {
    const x = 126 * side
    face(x, 9, 25, false)
    scale(x, 9, 21, 3.36, 2.7, 10, 5, 4.5, i => (side < 0 ? ['120', '250', '340'] : ['0', '', '5'])[i])
    label(side < 0 ? '°F' : 'bar', x, 14, 5.1)
    face(74 * side, 2, 39, false)
  }
  scale(-74, 2, 36, 2.64, 2.93, 45, 5, 4.7, i => String(25 * i))
  needle(-74, 2, 34, 2.64, 2.93, 225, false)
  label('MPH', -77, -12, 4.8)
  window(-77, 23, 37, 13, '#080b14')
  scale(74, 2, 35, 3.59, 1.02, 8, 4, 4.4, i => ['100', '', '250'][i])
  scale(74, 2, 35, 4.8, 1.15, 8, 4, 4.4, i => ['0', '½', '1'][i])
  label('°F', 65, -9, 4.9)
  label('FUEL', 87, -9, 4.4)
  // Live gear occupies the right-hand multi-function window.
  window(77, 20, 40, 17, '#080b14')
  // Titanium centre dial and yellow hands, as in the 2009 factory
  // catalogue (pp. 58–59). Retain the US speedometer calibration.
  face(0, -3, 54, true, true)
  scale(0, -3, 50, 2.43, 4.46, 45, 5, 8.4, String, 8.4 / 9)
  label('GT3', 0, -23, 12, '#ffffff', 'italic 900')
  label('1/min × 1000', 0, -14, 4.5)
  needle(0, -3, 49, 2.43, 4.46, 9000, true)
  window(0, 17, 55, 21, '#070916')
  label('mph', 18, 18, 5.2)
  return { dx: -5, dy: 17, digits: 18, gx: 77, gy: 20, gearSize: 14, color: '#f2f3ee' }
}

// A small, hand-drawn crest for the wheel pad, rasterised with the other
// local artwork. No remote logo or image texture is loaded.
export function gt310Badge(c: CanvasRenderingContext2D) {
  const gold = '#efa846', black = '#131319'
  const shield = new Path2D('M-134 -155Q0 -179 134 -155L120 44Q106 130 0 175Q-106 130 -120 44Z')
  c.fillStyle = gold
  c.fill(shield)
  c.strokeStyle = black
  c.lineWidth = 10
  c.stroke(shield)
  c.clip(shield)
  c.font = '900 43px Arial'
  c.fillStyle = black
  c.fillText('PORSCHE', 0, -119, 234)
  c.fillRect(-135, -104, 270, 7)
  c.fillRect(-4, -99, 8, 271)
  c.fillRect(-135, 20, 270, 7)
  for (let i = 0; i < 4; i++) {
    c.fillStyle = i % 2 ? '#de2230' : black
    c.fillRect(0, -98 + i * 30, 133, 29)
    c.fillRect(-129, 28 + i * 36, 129, 35)
  }
  c.lineWidth = 8
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      c.save()
      c.translate(s * 80, (s < 0 ? -72 : 50) + i * 31)
      c.stroke(new Path2D('M-32 2Q-3 11 30 -7M-19 4l-6 -13M-3 4l-4 -14M13 1l-4 -13'))
      c.restore()
    }
  }
  c.fillStyle = gold
  const center = new Path2D('M-49 -58H49V20Q49 60 0 76Q-49 60 -49 20Z')
  c.fill(center)
  c.stroke(center)
  c.fillStyle = black
  c.fill(new Path2D('M-13 51L-6 25L-24 10L-36 24L-29 1L-8 6L-7 -24L-32 -19L-13 -40L1 -45L17 -20L13 1L29 -2L38 -23L35 4L22 14L22 45L13 50L6 23L-4 54Z'))
}

export function gt310Suede(g: CanvasRenderingContext2D) {
  g.fillStyle = '#34343c'
  g.fillRect(0, 0, 1024, 128)
  let seed = 997
  for (let i = 0; i < 31000; i++) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    g.fillStyle = seed & 1 ? '#fff4df1a' : '#07071865'
    g.fillRect((seed >>> 9) % 1024, (seed >>> 21) % 128, 2, 1)
  }
}

export function gt310Wheel({ pad, puck, mark, black, hide, metal }: Spokes) {
  // The satin spoke covers flow up around the horn pad. Each side narrows
  // where it meets the thumb rest, then ends flush with the Alcantara rim.
  for (const s of [-1, 1]) {
    const wing = [[30, 48], [66, 44], [92, 34], [124, 13], [151, 5], [153, -13], [93, -12], [65, -19], [42, -23]]
    pad(wing, black, 7, 19, 5, s)
    pad(wing, metal, 13, 11, 3, s)
  }
  const bottom = [[-42, -49], [42, -49], [31, -90], [24, -152], [-24, -152], [-31, -90]]
  pad(bottom, hide, 5, 18, 5)
  pad(bottom, metal, 12, 8, 3)
  puck(0, -5, 72, 72, metal, 14, 26, 4)
  puck(0, -5, 68, 68, black, 16, 16, 3)
  puck(0, -5, 65, 65, 0x34353c, 23, 16, 7)
  mark(0, -2, 24, 45)
}

// The 997 cowl sweeps back to -690 mm at the corners. Hold the dash above
// the painted return until it can turn down into the front of the pad.
export function gt310Deck(u: number, t: number) {
  return 0.855 + 0.009 * Math.sin(Math.PI * t) - 0.052 * t ** 4 - 0.006 * u * u
}

export function gt310Dash(
  { shell, z, deck, sideX, dark, steel, gap, pad, metal, box, vent, rotary }: Dash,
  screen: (x: number, y: number, z: number, w: number, h: number) => void,
): T.Mesh | undefined {
  const Z = z + 0.101
  const before = shell.children.length
  mirrorPair(shell, dark, pad, vec(0.734, 0.858, -0.513), vec(0.876, 0.929, -0.421), 0.1, 0.056, 0.026, 1)
  const leftMirror = shell.children.slice(before).find(
    (o): o is T.Mesh =>
      o instanceof T.Mesh &&
      o.material instanceof T.MeshBasicMaterial &&
      o.material.vertexColors &&
      (() => {
        o.geometry.computeBoundingBox()
        return (o.geometry.boundingBox?.min.x ?? 0) < 0
      })(),
  )
  for (const s of [-1, 1]) {
    rail(shell, steps(12, -0.42, 0.36).map(v => {
      const u = 0.44 * s + v
      return vec(0.734 * u, 0.879 + 0.021 * v - 0.009 * u * u, -0.813 + 0.149 * u * u + 0.058 * v)
    }), 0.007, dark)
  }
  box(dark, 0, deck - 0.161, Z - 0.045, 0.276, 0.369, 0.115, 0.035)
  box(steel, 0, deck - 0.173, Z - 0.007, 0.249, 0.328, 0.049, 0.018)
  box(gap, 0, deck - 0.161, Z + 0.002, 0.237, 0.3, 0.039, 0.017)
  vent(sideX, deck - 0.08, z + 0.061, 0.112, 0.076)
  // Linked vent frame with the upright hazard key in its central bridge.
  const bridge = deck - 0.04
  const frame = [[-120,-34],[-110,10],[-92,31],[-75,35],[75,35],[92,31],[110,10],[120,-34]]
  const surround = frame.map(([x,y]) => vec(x / 1000, bridge + y / 1000, Z + 0.045))
  rail(shell, surround, 0.0037, metal, true)
  rail(shell, [surround[0], surround[7]], 0.0037, metal)
  box(metal, 0, bridge, Z + 0.039, 0.046, 0.068, 0.016, 0.004)
  box(dark, 0, bridge + 0.012, Z + 0.047, 0.031, 0.026, 0.009, 0.004)
  box(gap, 0, bridge - 0.016, Z + 0.047, 0.028, 0.024, 0.009, 0.004)
  rail(shell, [[-7, 7], [0, 19], [7, 7], [-7, 7]].map(([x, y]) =>
    vec(x * 0.001, bridge + y * 0.001, Z + 0.053)), 0.0013, solid('#db3741'))
  box(metal, 0, bridge - 0.016, Z + 0.052, 0.009, 0.0018, 0.0015, 0)
  box(steel, 0.407, bridge - 0.021, z + 0.052, 0.56, 0.022, 0.028, 0.005)
  box(metal, 0.407, bridge - 0.011, z + 0.068, 0.558, 0.002, 0.003, 0)
  for (const s of [-1, 1]) {
    vent(0.065 * s, bridge, Z + 0.027, 0.085, 0.061, false)
    box(steel, s * 0.097, deck - 0.143, Z + 0.03, 0.03, 0.114, 0.024, 0.009)
    for (let j = 0; j < 4; j++) {
      box(dark, s * 0.097, deck - 0.095 - j * 0.019, Z + 0.041, 0.026, 0.017, 0.009, 0.003)
      box(metal, s * 0.097, deck - 0.095 - j * 0.019, Z + 0.046, 0.012, 0.0015, 0.001, 0)
    }
    rotary(s * 0.097, deck - 0.179, Z + 0.047, 0.014)
  }
  screen(0, deck - 0.14, Z + 0.029, 0.154, 0.113)
  box(pad, 0, deck - 0.219, Z + 0.034, 0.218, 0.033, 0.031, 0.007)
  for (let j = -4; j <= 4; j++) box(dark, j * 0.023, deck - 0.219, Z + 0.049, 0.021, 0.018, 0.006, 0.002)
  // Optional Chrono Plus pod in its parked position. The map below uses
  // the same live radar texture as the game's other PCM-type displays.
  const y = deck + 0.056, depth = z - 0.07
  box(pad, 0, deck + 0.008, depth - 0.044, 0.15, 0.056, 0.14, 0.027)
  mesh(shell, new T.SphereGeometry(0.059, 24, 16), pad, vec(0, y, depth - 0.037)).scale.z = 1.3
  mesh(shell, new T.CylinderGeometry(0.054, 0.054, 0.041, 32), dark, vec(0, y, depth + 0.017)).rotation.x = Math.PI / 2
  mesh(shell, new T.TorusGeometry(0.05, 0.004, 6, 32), metal, vec(0, y, depth + 0.039))
  mesh(shell, new T.CircleGeometry(0.046, 40), gap, vec(0, y, depth + 0.04))
  const white = solid('#ebe6d9')
  for (let i = 0; i < 60; i++) {
    const a = i * Math.PI / 30
    const major = i % 5 === 0, r = major ? 0.037 : 0.04
    box(white, r * Math.sin(a), y + r * Math.cos(a), depth + 0.041, major ? 0.002 : 0.001, major ? 0.009 : 0.003, 0.001, 0).rotation.z = -a
  }
  rail(shell, [vec(0, y - 0.008, depth + 0.043), vec(0, y + 0.034, depth + 0.043)], 0.0016, solid('#ffd929'))
  box(steel, 0, y - 0.014, depth + 0.041, 0.034, 0.014, 0.002, 0.001)
  return leftMirror
}
