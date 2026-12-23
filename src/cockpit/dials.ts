import * as T from 'three'
import { patch, rail, steps, vec } from '../cars/surface'

// Local interfaces to the stock cabin builders. Keep the rim on its actual
// steering column and the gauge needles on the game's existing update loop.
export interface Spokes {
  pad: (points: number[][], shade: number, front: number, depth: number, bevel: number, side?: number) => void
  puck: (x: number, y: number, w: number, h: number, shade: number, front: number, depth: number, b?: number) => void
  mark: (x: number, y: number, z: number, size: number, index?: number) => void
  black: number
  hide: number
  metal: number
  dark: number
}

export interface Dash {
  shell: T.Group
  deck: number
  z: number
  sideX: number
  gap: T.Material
  dark: T.Material
  pad: T.Material
  metal: T.Material
  steel: T.Material
  light: T.Material
  box: (material: T.Material, x: number, y: number, z: number, w: number, h: number, d: number, r?: number) => T.Mesh
  vent: (x: number, y: number, z: number, w: number, h: number, edge?: boolean) => void
  rotary: (x: number, y: number, z: number, r: number) => void
}

// Mirror faces have a dark skyline tint only. A second, rear-facing city
// render would double the cost of the cockpit camera.
export function mirrorPair(
  shell: T.Group, dark: T.Material, pad: T.Material,
  mount: T.Vector3, centre: T.Vector3, width: number, height: number, rake: number, power: number,
) {
  const glass = new T.MeshBasicMaterial({ vertexColors: true })
  const angles = steps(28, 0, 2 * Math.PI)
  const f = (x: number) => Math.sign(x) * Math.abs(x) ** power
  for (const s of [-1, 1]) {
    const root = vec(s * mount.x, mount.y, mount.z)
    const hub = vec(s * centre.x, centre.y, centre.z)
    rail(shell, [root, root.clone().lerp(hub, 0.5).add(vec(0, -0.014, -0.02)), hub.clone().add(vec(0, 0, -0.04))], 0.028, dark, true)
    const point = (a: number, r: number) => {
      const x = r * f(Math.cos(a)), y = r * f(Math.sin(a))
      return hub.clone().add(vec(s * x * width, y * height + 0.008 * x, rake * x))
    }
    patch(shell, pad, angles, 6, (a, t) =>
      point(a, Math.sqrt(1 - t * t)).add(vec(0, 0, -0.097 * t)))
    rail(shell, angles.map(a => point(a, 1)), 0.008, dark)
    const face = patch(shell, glass, angles, [0, 0.5, 1], point)
    const verts = face.geometry.attributes.position
    const colors = []
    for (let i = 0; i < verts.count; i++) {
      const y = (verts.getY(i) - centre.y) / height
      const t = 0.5 + 0.43 * Math.tanh(y * 3) + 0.06 * y
      colors.push(0.026 + 0.129 * t, 0.027 + 0.081 * t, 0.047 + 0.184 * t)
    }
    face.geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  }
}

interface Plate {
  root: T.Group
  c: CanvasRenderingContext2D
  bezel: (x: number, y: number, r: number) => void
  pointers: { mesh: T.Mesh; max: number; rpm: boolean; span: number }[]
  start: number
}

// Dimensions here are millimetres on the 306 × 125 mm gauge print.
// Each movable needle can have its own angular zero and range.
export function dialArt({ root, c, pointers, start, bezel }: Plate, ink: string, accent: string) {
  function disk(x: number, y: number, r: number, color: string | CanvasGradient) {
    c.fillStyle = color
    c.beginPath()
    c.arc(x, y, r, 0, Math.PI * 2)
    c.fill()
  }
  function window(x: number, y: number, w: number, h: number, color: string) {
    c.fillStyle = color
    c.beginPath()
    c.roundRect(x - w / 2, y - h / 2, w, h, 2)
    c.fill()
  }
  function label(t: string, x: number, y: number, size: number, color = ink, style = 'bold') {
    c.font = style + ' ' + size + 'px Arial, sans-serif'
    c.fillStyle = color
    c.fillText(t, x, y)
  }
  function face(x: number, y: number, r: number, raised = true, titanium = false) {
    const shade = c.createRadialGradient(x, y - r * 0.24, r * 0.23, x, y, r)
    shade.addColorStop(0, titanium ? '#727780' : '#242531')
    shade.addColorStop(0.72, titanium ? '#565961' : '#101218')
    shade.addColorStop(0.95, titanium ? '#373a43' : '#060612')
    shade.addColorStop(1, '#3b414b')
    disk(x, y, r + 1, '#686b74')
    disk(x, y, r, shade)
    if (raised) bezel(x, y, r)
  }
  function scale(
    x: number, y: number, r: number, from: number, span: number, divisions: number,
    major: number, size: number, lettering: (i: number) => string, red = Infinity,
  ) {
    if (red < 1) {
      c.lineWidth = 5
      c.strokeStyle = '#ee1929'
      c.beginPath()
      c.arc(x, y, r - 2.5, from + span * red, from + span)
      c.stroke()
    }
    for (let i = 0; i <= divisions; i++) {
      const a = from + span * (i / divisions)
      const full = i % major === 0
      const w = full ? 1.55 : 0.76
      const h = full ? 0.135 * r : 0.069 * r
      c.save()
      c.translate(x, y)
      c.rotate(a)
      c.fillStyle = i / divisions > red ? '#fff2de' : ink
      c.fillRect(r - h, -w / 2, h, w)
      c.restore()
      const k = 0.84 * r - 0.58 * size
      if (full) label(lettering(i / major), x + k * Math.cos(a), y + k * Math.sin(a), size)
    }
  }
  function needle(x: number, y: number, r: number, from: number, span: number, max: number, rpm: boolean) {
    disk(x, y, 6, '#50525e')
    disk(x, y, 5.2, '#0a0b15')
    const path = new T.Shape()
    path.moveTo(-0.007, -0.0017)
    path.lineTo(0.001 * r, -0.00055)
    path.lineTo(0.001 * r, 0.00055)
    path.lineTo(-0.007, 0.0017)
    path.closePath()
    const mesh = new T.Mesh(new T.ShapeGeometry(path), new T.MeshBasicMaterial({ color: accent }))
    mesh.geometry.rotateZ(start - from)
    mesh.position.set(x / 1000, -y / 1000, -0.001)
    root.add(mesh)
    pointers.push({ mesh, max, rpm, span })
  }
  return { face, disk, window, label, scale, needle }
}
