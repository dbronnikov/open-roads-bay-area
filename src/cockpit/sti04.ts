import * as T from 'three'
import { mesh, rail, steps, vec } from '../cars/surface'
import { solid } from '../cars/finish'
import { dialArt, mirrorPair, type Spokes, type Dash } from './dials'

// US MY04. A single large central tach, amber-red night print and a
// separate right-hand mph dial. Auxiliary scales have no invented readings.
export function sti04Gauges(plate: Parameters<typeof dialArt>[0]) {
  const ink = '#ff5546'
  const { face, window, label, scale, needle, disk } = dialArt(plate, ink, '#ff4231')
  const pink = '#ff3979'
  // Subaru US owner's manual, UGF051BB. The outer pods sit below
  // the central tach and carry one LCD each at six o'clock.
  face(-101, 12, 48)
  face(101, 12, 48)
  face(0, -8, 52)
  const from = 2.55, span = 4.32
  scale(0, -8, 48, from, span, 90, 10, 9, String, 7 / 9)
  needle(0, -8, 46, from, span, 9000, true)
  label('×1000 r/min', 0, -33, 5.3)
  disk(0, -23, 3, '#51182a')
  label('STi', 0, 14, 14, pink, 'italic 900')
  scale(101, 12, 44, 2.55, 4.32, 32, 4, 6.6, i => String(i * 20))
  for (let kph = 40; kph <= 240; kph += 40) {
    const a = 2.55 + 4.32 * kph / 257.5
    label(String(kph), 101 + 22 * Math.cos(a), 12 + 22 * Math.sin(a), 4, '#dd705b')
  }
  needle(101, 12, 42, 2.55, 4.32, 160, false)
  label('MPH', 101, 24, 5)
  window(101, 36, 34, 15, '#31151d')
  scale(-115, 12, 25, 2.38, 1.52, 4, 2, 5.7, i => ['E', '', 'F'][i])
  scale(-87, 12, 25, -0.76, 1.52, 4, 2, 5.7, i => ['H', '', 'C'][i])
  label('DCCD', -101, -17, 5.1)
  for (let j = 0; j < 6; j++) window(-101, -9 + j * 6.3, 6.6, 4.7, '#8b353b')
  for (const x of [-115, -87]) disk(x, 12, 4, '#373340')
  window(-101, 38, 24, 15, '#270d18')
  return { dx: 101, dy: 36, digits: 13, gx: -101, gy: 38, gearSize: 13, color: '#ff9875' }
}

export function sti04Badge(c: CanvasRenderingContext2D) {
  c.fillStyle = '#fb2767'
  c.transform(1, 0, -0.2, 1, 0, 0)
  c.fill(new Path2D('M-163 66H-66Q-33 66 -33 36V14Q-33 -10 -61 -10H-120V-33H-36V-65H-131Q-163 -65 -163 -37V-8Q-163 18 -133 18H-74V34H-163Z'))
  c.fill(new Path2D('M-25 -65H115V-31H66V66H26V-31H-25Z M126 -65H168V-35H126Z M126 -22H168V66H126Z'))
}

export function sti04Wheel({ pad, puck, mark, hide, black, dark, metal }: Spokes) {
  for (const s of [-1, 1]) {
    pad([[34, 18], [106, 15], [136, 23], [156, 31], [155, -21], [111, -25], [52, -41]], hide, 7, 24, 6, s)
  }
  pad([[-38, -41], [38, -41], [24, -150], [-24, -150]], hide, 8, 24, 6)
  pad([[-24, -65], [24, -65], [17, -135], [-17, -135]], black, 10, 5, 3)
  // Cruise lever is carried by the rotating wheel.
  pad([[49, -37], [119, -53], [116, -67], [44, -52]], black, -14, 13, 3)
  pad([[95, -43], [134, -45], [128, -70], [95, -69]], hide, -10, 16, 4)
  for (let y = -62; y <= -50; y += 6) pad([[103, y], [122, y], [122, y + 1], [103, y + 1]], dark, -9, 1, 0.3)
  // UG3034BA, the broad curved upper pad flows into all three spokes.
  const side = [[0, 58], [34, 54], [71, 42], [101, 27], [103, -20],
    [82, -24], [68, -51], [45, -74], [33, -94], [28, -111], [0, -114]]
  const padShape = [...side, ...side.slice(1, -1).reverse().map(([x,y]) => [-x,y])]
  pad(padShape, black, 12, 29, 6)
  pad(padShape, hide, 19, 17, 4)
  puck(0, -5, 42, 42, black, 20, 5)
  puck(0, -5, 38, 38, 0x262632, 23, 6, 3)
  puck(0, -5, 29, 29, metal, 25, 5, 2)
  puck(0, -5, 26, 26, black, 26, 4)
  mark(0, -4, 27, 49)
}

export function sti04Dash(
  { shell, deck, z, sideX, dark, gap, metal, steel, pad, light, box, vent, rotary }: Dash,
  roundVent: (x: number, y: number, z: number, r: number) => void,
): T.Mesh | undefined {
  const Z = z + 0.112
  const before = shell.children.length
  mirrorPair(shell, dark, pad, vec(0.735, 0.954, -0.7), vec(0.903, 1, -0.626), 0.112, 0.066, 0.033, 0.747)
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
    rail(shell, steps(16, -0.411, 0.34).map(v => {
      const u = v + 0.448 * s
      return vec(0.75 * u, 0.947 + 0.036 * v - 0.014 * u * u, -1.07 + 0.218 * u * u + 0.046 * v)
    }), 0.008, dark)
  }
  const ring = (x: number, y: number, depth: number, radius: number, mat: T.Material) =>
    mesh(shell, new T.TorusGeometry(radius, 0.0029, 6, 32), mat, vec(x, y, depth))
  roundVent(sideX, deck - 0.059, z + 0.081, 0.049)
  box(pad, 0, deck - 0.146, Z - 0.055, 0.291, 0.366, 0.107, 0.031)
  box(metal, 0, deck - 0.169, Z - 0.015, 0.246, 0.31, 0.039, 0.016)
  box(steel, 0, deck - 0.029, Z, 0.26, 0.111, 0.027, 0.011)
  for (const s of [-1, 1]) {
    vent(0.067 * s, deck - 0.024, Z + 0.015, 0.094, 0.061, false)
    rail(shell, [[19, 8], [101, 8], [111, 2], [118, -49], [115, -58], [19, -58]].map(([x,y]) =>
      vec(s * x / 1000, deck + y / 1000, Z + 0.031)), 0.004, dark)
  }
  box(metal, 0, deck - 0.071, Z + 0.02, 0.241, 0.005, 0.009, 0.002)
  box(gap, 0, deck - 0.025, Z + 0.017, 0.03, 0.057, 0.019, 0.005)
  box(solid('#94253a'), 0, deck - 0.01, Z + 0.024, 0.024, 0.021, 0.012, 0.004)
  rail(shell, [[-7, -15], [0, -4], [7, -15], [-7, -15]].map(([x, y]) =>
    vec(x * 0.001, deck + y * 0.001, Z + 0.031)), 0.001, light)
  for (let i = 0; i < 3; i++) box(steel, 0, deck - 0.043 + i * 0.0045, Z + 0.027, 0.016, 0.002, 0.002, 0)
  // DIN blanking panel, three climate wheels and narrow pull-out tray.
  box(gap, 0, deck - 0.095, Z + 0.008, 0.205, 0.015, 0.013, 0.004)
  box(steel, 0, deck - 0.094, Z + 0.014, 0.187, 0.01, 0.01, 0.003)
  box(gap, 0, deck - 0.161, Z + 0.007, 0.203, 0.104, 0.019, 0.005)
  box(pad, 0, deck - 0.161, Z + 0.013, 0.196, 0.097, 0.009, 0.004)
  for (const i of [-1, 0, 1]) {
    const x = i * 0.074
    ring(x, deck - 0.256, Z + 0.009, 0.033, dark)
    rotary(x, deck - 0.256, Z + 0.02, 0.026)
  }
  // Dash-top clock recess with unlit LCD segments.
  box(steel, 0, deck + 0.021, z - 0.105, 0.191, 0.081, 0.136, 0.033)
  box(metal, 0, deck + 0.032, z - 0.047, 0.152, 0.043, 0.018, 0.008)
  box(gap, 0, deck + 0.033, z - 0.04, 0.136, 0.03, 0.017, 0.007)
  for (const i of [-2, -1, 1, 2]) box(steel, i * 0.013, deck + 0.033, z - 0.031, 0.009, 0.003, 0.002, 0)
  return leftMirror
}
