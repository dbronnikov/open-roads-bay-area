import * as T from 'three'
import type { Face } from './face'
import { sat, smooth } from './shape'
import { cuts } from './seam'

// Plate and lettering share an atlas. The badges conform to the curve of the
// trunk, while the number plate sits on the flat mounting bracket in its well.
function markings(f: Face) {
  const sheet = document.createElement('canvas')
  sheet.width = 512
  sheet.height = 640
  const g = sheet.getContext('2d')!
  const map = new T.CanvasTexture(sheet)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  const finish = new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false })
  const ink = '#141322'
  g.fillStyle = ink
  g.beginPath()
  g.roundRect(0, 0, 512, 256, 18)
  g.fill()
  g.strokeStyle = '#ae9370'
  g.lineWidth = 5
  g.beginPath()
  g.roundRect(11, 11, 490, 234, 12)
  g.stroke()
  g.fillStyle = '#fcce69'
  g.textAlign = 'center'
  g.font = 'bold 38px Arial'
  g.fillText('C A L I F O R N I A', 256, 58)
  g.font = 'bold 143px Arial'
  g.fillText('AFTRHRS', 256, 204, 445)
  for (const x of [83, 429])
    for (const y of [27, 229]) {
      g.fillStyle = '#b4b3bb'
      g.beginPath()
      g.arc(x, y, 6, 0, Math.PI * 2)
      g.fill()
    }

  function decal(x: number, y: number, w: number, h: number, row: number, pixels: number, depth: number) {
    const shape = new T.PlaneGeometry(w, h, Math.ceil(w / 0.04), Math.ceil(h / 0.024))
    const { position, uv } = shape.attributes
    const center = f.at(x, y, depth)
    for (let i = 0; i < position.count; i++) {
      const px = position.getX(i),
        py = position.getY(i)
      const p =
        pixels === 256 ? center.clone().add(new T.Vector3(px, py, 0)) : f.at(x + px / f.W, y + py, depth)
      position.setXYZ(i, p.x, p.y, p.z)
      uv.setY(i, 1 - (row + 2 + (1 - uv.getY(i)) * (pixels - 4)) / sheet.height)
    }
    f.body.add(new T.Mesh(shape, finish))
  }
  let row = 296
  function badge(text: string, x: number, y: number, w: number, h: number, italic = true) {
    const sheen = g.createLinearGradient(0, row, 0, row + 80)
    sheen.addColorStop(0.08, '#b9c2d8')
    sheen.addColorStop(0.45, '#ffffff')
    sheen.addColorStop(0.51, '#aca8b6')
    sheen.addColorStop(0.88, '#ffdfc6')
    g.save()
    g.translate(256, row + 65)
    g.font = (italic ? 'italic ' : '') + '900 71px Arial'
    g.scale(460 / g.measureText(text).width, 1)
    g.strokeStyle = ink
    g.lineWidth = 8
    g.strokeText(text, 0, 2)
    g.fillStyle = sheen
    g.fillText(text, 0, 0)
    g.restore()
    decal(x, y, w, h, row, 80, 0.014)
    row += 112
  }
  return { badge, plate: (y: number, z: number) => decal(0, y, 0.334, 0.167, 0, 256, z) }
}

function tailpipe(f: Face, x: number, r: number, oval = 1) {
  const y = f.bottom + 0.046
  const lip = f.at(x, y, 0.071)
  const cutout = Array.from({ length: 17 }, (_, i) => {
    const theta = (i * Math.PI) / 16
    return [x + ((r * oval + 0.017) * Math.cos(theta)) / f.W, y + (r + 0.016) * Math.sin(theta)]
  })
  const half = (r * oval + 0.017) / f.W
  f.poly([...cutout, [x - half, f.bottom + 0.005], [x + half, f.bottom + 0.005]], f.black, 0.02)
  const profile = [[0.97, -0.19], [1, -0.016], [0.98, -0.002], [0.93, 0.003], [0.81, 0.003], [0.79, -0.006]].map(([a, b]) => new T.Vector2(r * a, b))
  const tip = new T.Mesh(new T.LatheGeometry(profile, 24), f.chrome)
  tip.rotation.x = Math.PI / 2
  tip.scale.x = oval
  tip.position.copy(lip)
  f.body.add(tip)
  const throat = new T.Mesh(new T.CircleGeometry(0.81 * r, 24), f.black)
  throat.position.copy(lip)
  throat.position.z -= 0.004
  throat.scale.x = oval
  f.body.add(throat)
}

// The tail lamps are authored in elevation. Horizontal coordinates are
// fractions of half-width and vertical coordinates are metres down from
// the deck edge. Shape the right side once and project both onto the shell.
export type Path = number[][]
export function symmetric(path: Path) {
  return [
    ...path
      .slice()
      .reverse()
      .map(([x, y]) => [-x, y]),
    ...path,
  ]
}
function inset(path: Path, xScale: number, yScale: number) {
  const xs = path.map((p) => p[0]),
    ys = path.map((p) => p[1])
  const x0 = (Math.min(...xs) + Math.max(...xs)) / 2
  const y0 = (Math.min(...ys) + Math.max(...ys)) / 2
  return path.map(([x, y]) => [x0 + (x - x0) * xScale, y0 + (y - y0) * yScale])
}

export function trim(f: Face) {
  const { top, W, black, chrome, spec, tail } = f
  const unlit = (color: T.ColorRepresentation) => new T.MeshBasicMaterial({ color, side: T.DoubleSide })
  const deep = unlit('#430d21')
  const red = unlit('#af1029')
  const glint = unlit('#ff8572')
  const white = unlit('#ece8d9')
  const smoked = unlit('#535261')
  const graphite = unlit('#252633')
  const shadow = unlit(spec.color)
  const mark = markings(f)
  const h = top - f.bottom
  let wellY = 0
  let dir = 1
  const path = (points: Path) => points.map(([x, y]) => [x * dir, top - y])
  const panel = (a: Path, m: T.Material, d = 0.007) => f.poly(path(a), m, d)
  const line = (a: Path, r = 0.003, m = black, d = 0.007) =>
    f.line(path(a), m === black && r <= 0.004 ? r * 0.79 : r, m, d)
  const ellipse = (x: number, y: number, r: number, ry = r, n = 22) =>
    Array.from({ length: n }, (_, i) => {
      const a = (i * 2 * Math.PI) / n
      return [x + (r * Math.cos(a)) / W, y + ry * Math.sin(a)]
    })
  const disk = (x: number, y: number, r: number, m: T.Material, d = 0.014, ry = r) =>
    panel(ellipse(x, y, r, ry), m, d)
  const ring = (x: number, y: number, r: number, m: T.Material, width: number, d: number, ry = r) => {
    const a = ellipse(x, y, r, ry)
    line([...a, a[0]], width, m, d)
  }

  function lens(a: Path, m: T.Material = red) {
    panel(a, black, 0.009)
    panel(inset(a, 0.974, 0.944), m, 0.013)
  }
  function optic(x: number, y: number, r: number, reverse = false) {
    disk(x, y, r, deep, 0.017)
    ring(x, y, r * 0.81, reverse ? chrome : red, 0.009, 0.021)
    ring(x, y, r * 0.68, tail, 0.012, 0.025)
    disk(x, y, r * 0.44, reverse ? white : red, 0.026)
    disk(x, y, r * 0.29, reverse ? chrome : deep, 0.029)
    const rim = ellipse(x, y, r * 0.95)
    line(rim.slice(13, 19), 0.0029, glint, 0.023)
    for (let i = 0; i < 12; i++) {
      const a = ((i + 0.5) * Math.PI) / 6
      const cx = x + (Math.cos(a) * r * 0.67) / W,
        cy = y + Math.sin(a) * r * 0.67
      line([[cx - 0.003, cy], [cx + 0.003, cy]], 0.003, glint, 0.037)
    }
    const edge = ellipse(x, y, r * 0.71)
    line(edge.slice(12, 19), 0.003, glint, 0.037)
  }
  function pair(draw: () => void) {
    dir = -1
    draw()
    dir = 1
    draw()
  }
  function well(offset: number, half = 0.31, upper = true) {
    const shape = symmetric([
      [half - 0.032, offset - 0.117], [half, offset - 0.109], [half + 0.007, offset - 0.084],
      [half - 0.037, offset + 0.089], [half - 0.06, offset + 0.11],
    ])
    wellY = top - offset
    const bumper = spec.id === 'r1s' || spec.id === 'tundra'
    panel(shape, bumper ? black : shadow, bumper ? 0.018 : 0.007)
    if (!bumper) {
      line(
        symmetric([[half - 0.084, offset + 0.11], [half - 0.057, offset + 0.107], [half - 0.042, offset + 0.093]]),
        0.005,
        f.paint,
        0.01,
      )
      line(
        symmetric([[half - 0.045, offset - 0.116], [half - 0.007, offset - 0.109], [half, offset - 0.084]]),
        0.004,
        shadow,
        0.012,
      )
    }
    const rim = symmetric([[half - 0.04, offset - 0.116], [half - 0.029, offset - 0.112], [half - 0.034, offset - 0.092]])
    if (upper) panel(rim, f.paint, 0.021)
    line([[-half + 0.053, offset - 0.106], [half - 0.053, offset - 0.106]], 0.007, bumper ? graphite : f.paint, 0.023)
    line([[-half + 0.05, offset - 0.095], [half - 0.05, offset - 0.095]], 0.004, black, 0.022)
    for (const side of [-1, 1])
      line([[side * 0.092, offset - 0.094], [side * 0.149, offset - 0.094]], 0.0035, white, 0.024)
    // A plated mounting surface kept clear of the sloping bumper.
    const y = top - offset
    const z = Math.max(...[-0.085, 0, 0.085].map((d) => f.at(0, y + d).z))
    const plate = new T.Mesh(new T.BoxGeometry(0.341, 0.172, 0.036), black)
    plate.position.set(0, y, z + (bumper ? 0.007 : 0.001))
    f.body.add(plate)
    mark.plate(y, plate.position.z - f.at(0, y).z + 0.019)
  }
  function badge(label: string, x: number, y: number, width: number, height = 0.052, italic = true) {
    mark.badge(label, x, top - y, width, height, italic)
  }
  function panelGap(a: Path) {
    line(symmetric(a), 0.0038, black, 0.005)
  }
  function reflector(x: number, y: number, w = 0.14, slope = 0) {
    const p = [
      [x - w / 2, y + 0.006], [x - w / 2 + 0.014, y - 0.016], [x + w / 2, y - 0.016 + slope],
      [x + w / 2 - 0.018, y + 0.016 + slope], [x - w / 2 + 0.009, y + 0.016],
    ]
    lens(p)
    line([[x - w / 2 + 0.024, y - 0.007], [x + w / 2 - 0.02, y - 0.007 + slope]], 0.002, glint, 0.016)
  }
  // Lower valances wrap below the bumper. Layer the cutout, the bevel and a
  // set of vertical strakes, with a separate rolled lip on each metal tip.
  function valance(width: number, rise: number, vanes: number[] = []) {
    const edge = symmetric([[width * 0.57, h - rise], [width * 0.8, h - rise * 0.88], [width * 0.9, h - rise * 0.71], [width, h - 0.027]])
    panel([...edge, [width - 0.023, h - 0.005], [-width + 0.023, h - 0.005]], graphite)
    line(edge, 0.008, black, 0.009)
    line(
      symmetric([[width * 0.53, h - 0.032], [width * 0.82, h - 0.022]]),
      0.009,
      black,
      0.012,
    )
    for (const x of vanes)
      pair(() => {
        panel([[x - 0.011, h - 0.012], [x + 0.007, h - rise * 0.78], [x + 0.03, h - 0.013]], black, 0.014)
        line([[x - 0.01, h - 0.012], [x + 0.006, h - rise * 0.77]], 0.003, smoked, 0.016)
      })
  }
  function pipes(offset: number, count = 1, r = 0.054, oval = 1) {
    for (let n = 0; n < count; n++) {
      const x = offset + ((n - (count - 1) / 2) * (2 * r + 0.013)) / W
      tailpipe(f, x, r, oval)
    }
  }
  function toyota(y: number, hybrid = false) {
    disk(0, y, 0.062, black, 0.009, 0.042)
    if (hybrid) disk(0, y, 0.053, unlit('#247ec6'), 0.012, 0.035)
    ring(0, y, 0.057, chrome, 0.005, 0.017, 0.037)
    ring(0, y, 0.046, chrome, 0.004, 0.018, 0.015)
    ring(0, y, 0.013, chrome, 0.004, 0.02, 0.033)
  }
  // Shade the fixed coloured glass, trim and insets once, then batch into a
  // single draw. Leave the brake emissive material independent for animation.
  function shade(parts: T.Object3D[]) {
    const finish = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide })
    for (const part of parts) {
      if (!(part instanceof T.Mesh)) continue
      const m = part.material
      if (
        !(m instanceof T.MeshBasicMaterial) ||
        m.map ||
        m === tail ||
        m === black ||
        m === chrome ||
        m === f.paint
      )
        continue
      const p = part.geometry.attributes.position
      const colors = new Float32Array(p.count * 3)
      for (let i = 0; i < p.count; i++) {
        const x = Math.abs(p.getX(i) / W),
          y = p.getY(i)
        let light = 1
        if (m === shadow) {
          const t = sat((y - wellY + 0.11) / 0.218)
          light = (0.37 - 0.29 * t - 0.05 * smooth(0.69, 1, t)) * (1 - 0.36 * smooth(0.21, 0.28, x))
        } else if (m === deep || m === red || m === smoked || m === white) {
          const delta = top - y - 0.012 * x
          const sheen = Math.exp(-(((delta - 0.078) / 0.025) ** 2))
          light =
            (0.95 + sheen * 0.83 - 0.43 * smooth(0.11, 0.245, delta)) * (1 - 0.26 * smooth(0.82, 0.96, x))
        } else if (m === graphite) light = 0.29 + 1.1 * smooth(0, 0.22, y - f.bottom)
        const c = m.color
        colors[3 * i] = c.r * light
        colors[3 * i + 1] = c.g * light
        colors[3 * i + 2] = c.b * light
      }
      part.geometry.setAttribute('color', new T.BufferAttribute(colors, 3))
      part.material = finish
    }
  }
  return {
    panel, line, disk, ring, lens, optic, pair, well, badge,
    panelGap, reflector, valance, pipes, toyota, shade, h,
    black, chrome, tail, deep, red, glint, white, smoked, graphite,
  }
}
export type Trim = ReturnType<typeof trim>

export function buildRear(f: Face, builder: (t: Trim) => [number, number]): [number, number] {
  if (f.spec.id === 'sti04' || f.spec.id === 'gt310' || f.spec.id === 'nsx91') throw Error('Integrated rear fascia')
  const first = f.body.children.length
  const [seam, endY] = cuts[f.spec.id as keyof typeof cuts]
  for (const s of [-1, 1]) {
    const x = seam * s
    const start = f.rim(x)
    const points = Array.from({ length: 7 }, (_, i) => [
      x,
      start + 0.002 - ((start + 0.002 - f.top + endY) * i) / 6,
    ])
    f.line(points, 0.0036, f.black, 0.003)
  }
  const t = trim(f)
  const [x, y] = builder(t)
  t.shade(f.body.children.slice(first))
  return [x, f.top - y]
}
