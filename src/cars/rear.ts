import { rivianRear } from './rivian'
import { etronRear } from './etron'
import { tundraRear } from './tundra'
import { priusRear } from './prius'
import { z06Rear } from './z06'
import { evo9Rear } from './evo9'
import { crownRear } from './crown'
import * as T from 'three'
import type { Face } from './face'
import { sat, smooth } from './shape'

// Where the trunk cut meets the upper edge, in fractions of half-width.
// Bodywork continues this same line forwards across the deck.
// prettier-ignore
const cuts = {
  frs:[.526,.023], s2000:[.464,.045], '135i':[.531,.028], e46:[.55,.033], e90:[.638,.025],
  r1s:[.771,.029], z3m:[.506,.045], prius:[.741,.031], etron:[.764,.034], miata:[.503,.024],
  tundra:[.748,.023],
  z06:[.83,.024],
  evo9:[.532,.031],
  crown:[.681,.033],
}

export function seamX(id: Face['spec']['id']) {
  if (id === 'nsx91') return 0.736
  return id in cuts ? cuts[id as keyof typeof cuts][0] : 0
}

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
type Path = number[][]
function symmetric(path: Path) {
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

function trim(f: Face) {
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

function honda(t: Trim) {
  const { panel, line, lens, optic, pair, well, panelGap, valance, pipes, tail, red, black, chrome, white } = t
  // AP2 clear cover, separate reversing and turn-signal cups and a
  // multi-LED stop lamp. Only the outer red optic uses the brake material.
  pair(() => {
    lens([
      [.446,.074],[.457,.059],[.485,.052],[.706,.04],[.829,.038],[.929,.048],[.966,.071],
      [.966,.171],[.938,.208],[.884,.224],[.801,.231],[.516,.236],[.486,.222],[.463,.177],
    ], t.smoked)
    panel([[.458,.077],[.489,.064],[.773,.05],[.922,.06],[.951,.079],[.948,.178],
      [.887,.21],[.818,.217],[.518,.225],[.482,.196]], t.graphite, .016)
    for (const [x,y,r] of [[.519,.149,.042],[.642,.138,.059]]) {
      t.disk(x,y,r+.006,black,.018)
      t.disk(x,y,r,t.graphite,.02)
      t.ring(x,y,r-.003,chrome,.004,.022)
      t.ring(x,y,r*.73,chrome,.002,.023)
      t.disk(x,y,r*.52,chrome,.024)
      if (x>.6) t.disk(x,y,.018,new T.MeshBasicMaterial({color:'#ed9237'}),.026)
      else t.disk(x,y,.016,white,.026)
    }
    optic(.808,.135,.085)
    t.ring(.808,.135,.083,t.red,.004,.026)
    t.ring(.808,.135,.031,tail,.005,.03)
    panel([[.917,.076],[.958,.082],[.951,.165],[.926,.18],[.91,.173]],red,.023)
    for(const v of [.098,.126]) line([[.925,v],[.948,v]],.005,t.glint,.027)
    line([[.472,.067],[.629,.054],[.803,.047],[.926,.056]],.003,white,.021)
    line([[.464,.045],[.444,.069],[.471,.222],[.506,.247],[.782,.246],[.966,.25]])
  })
  panelGap([[0.319, 0.257], [0.392, 0.249], [0.474, 0.231]])
  // Chrome H on a dark rounded shield.
  const crest = symmetric([[0.038, 0.111], [0.047, 0.119], [0.042, 0.166], [0.036, 0.172]])
  panel(crest, black, 0.015)
  line([...crest, crest[0]], 0.0045, chrome, 0.019)
  pair(() =>
    line([[0.025, 0.113], [0.018, 0.142], [0.022, 0.17]], 0.005, chrome, 0.019),
  )
  line([[-0.018, 0.141], [0.018, 0.141]], 0.005, chrome, 0.019)
  well(0.399, 0.335, false)
  valance(.875,.109,[.323])
  for (const s of [-1, 1]) pipes(s*.686,1,.051,1.37)
  return [.808,.135]
}

function scion(t: Trim) {
  const { panel, line, lens, optic, pair, well, valance, pipes, badge, ring, disk, h, red, black, chrome, white } = t
  pair(() => {
    // Clear wing-shaped housing around the red optic and inner prism.
    lens(
      [
        [0.376, 0.118], [0.389, 0.099], [0.514, 0.073], [0.65, 0.042], [0.826, 0.052], [0.966, 0.088],
        [0.954, 0.17], [0.847, 0.21], [0.73, 0.234], [0.639, 0.242], [0.591, 0.229], [0.541, 0.208],
        [0.438, 0.195], [0.395, 0.178],
      ],
      chrome,
    )
    panel(
      [
        [0.405, 0.123], [0.614, 0.065], [0.807, 0.072], [0.942, 0.097], [0.921, 0.152], [0.78, 0.198],
        [0.61, 0.204], [0.459, 0.178],
      ],
      t.smoked,
      0.016,
    )
    panel([[0.421, 0.122], [0.558, 0.096], [0.538, 0.171], [0.43, 0.16]], white, 0.019)
    line([[0.468, 0.124], [0.553, 0.111]], 0.005, chrome, 0.021)
    // Clear FR-S bowl with a single ruby annulus and small individual emitters.
    optic(.672,.144,.091)
    ring(.672,.144,.092,chrome,.004,.023)
    ring(.672,.144,.038,t.tail,.005,.031)
    disk(.672,.144,.021,red,.032)
    for (const y of [.125,.139,.153])
      line([[.442,y],[.522,y-.012]],.002,t.smoked,.023)
    line([[0.745, 0.082], [0.814, 0.09], [0.933, 0.107]], 0.008, red, 0.021)
    line([[0.757, 0.099], [0.845, 0.109], [0.92, 0.119]], 0.004, t.tail, 0.021)
    line([[0.585, 0.072], [0.526, 0.023]], 0.0038, black, 0.006)
    line([[0.558, 0.214], [0.548, 0.297], [0.52, 0.344], [0.475, 0.364], [0.304, 0.377], [0.0, 0.38]])
    line([[0.561, 0.207], [0.641, 0.244], [0.713, 0.245], [0.923, 0.21]])
  })
  disk(0, 0.096, 0.059, black, 0.01, 0.037)
  ring(0, 0.096, 0.054, chrome, 0.005, 0.017, 0.032)
  line([[-0.034, 0.126], [0.034, 0.067]], 0.004, chrome, 0.012)
  badge('SCION', 0, 0.096, 0.091, 0.026, false)
  badge('FR-S', 0.406, 0.3, 0.121, 0.049)
  well(0.25, 0.327)
  valance(0.879, 0.206, [0.271, 0.431])
  const lamp = symmetric([[0.171, h - 0.131], [0.147, h - 0.071], [0.065, h - 0.064], [0.02, h - 0.023]])
  panel(lamp, black, 0.017)
  pair(() =>
    panel([[0.061, h - 0.118], [0.148, h - 0.118], [0.134, h - 0.082], [0.061, h - 0.08]], white, 0.021),
  )
  panel(
    symmetric([[0.055, h - 0.115], [0.044, h - 0.073], [0.013, h - 0.041]]),
    red,
    0.023,
  )
  for (const s of [-1, 1]) pipes(s * 0.671, 1, 0.062)
  return [0.672, 0.144]
}

function mazda(t: Trim) {
  const { panel, line, lens, optic, pair, well, panelGap, valance, pipes, badge, ring, disk, black, chrome } = t
  pair(() => {
    lens(
      [
        [0.476, 0.13], [0.491, 0.094], [0.536, 0.064], [0.591, 0.05], [0.645, 0.056], [0.704, 0.079],
        [0.787, 0.08], [0.968, 0.047], [0.94, 0.112], [0.879, 0.144], [0.736, 0.18], [0.657, 0.226],
        [0.6, 0.236], [0.543, 0.22], [0.499, 0.194],
      ],
      t.deep,
    )
    panel(
      [[0.685, 0.104], [0.818, 0.091], [0.942, 0.067], [0.901, 0.108], [0.812, 0.127], [0.714, 0.142]],
      chrome,
      0.017,
    )
    line([[0.715, 0.158], [0.822, 0.135], [0.916, 0.107]], 0.005, t.tail, 0.021)
    // Narrow ND wing tapering out of the ring, with the clear centre
    // inset behind a dark reveal and a thin polished rim.
    disk(.606,.144,.088,black,.018)
    ring(.606,.144,.076,t.red,.011,.021)
    ring(.606,.144,.064,t.tail,.011,.024)
    ring(.606,.144,.044,chrome,.004,.025)
    disk(.606,.144,.038,t.smoked,.026)
    disk(.606,.144,.026,t.white,.029)
    line([[.699,.094],[.804,.087],[.958,.055]],.004,t.red,.022)
    line([[.707,.131],[.778,.119],[.905,.092]],.003,t.white,.023)
    line([
      [0.503, 0.024], [0.473, 0.118], [0.478, 0.167], [0.521, 0.217], [0.593, 0.245], [0.772, 0.222],
      [0.94, 0.184],
    ])
    t.reflector(0.84, 0.432, 0.127, -0.051)
  })
  panelGap([[0.23, 0.267], [0.361, 0.257], [0.513, 0.219]])
  disk(0, 0.134, 0.054, black, 0.01, 0.043)
  ring(0, 0.134, 0.05, chrome, 0.005, 0.017, 0.039)
  line([[-0.048, 0.114], [-0.022, 0.124], [0, 0.143], [0.022, 0.124], [0.048, 0.114]], 0.006, chrome, 0.019)
  badge('MX-5', -0.319, 0.211, 0.135)
  badge('SKYACTIV', 0.32, 0.21, 0.132, 0.036, false)
  well(0.411, 0.32, false)
  valance(0.847, 0.106)
  pipes(0.596, 2, 0.043)
  return [0.606, 0.144]
}

function bmw(f: Face, t: Trim) {
  const id = f.spec.id
  const { panel, line, lens, pair, well, panelGap, valance, pipes, badge, ring, disk, red, black, chrome, white, tail, glint, deep, smoked } = t
  const z3 = id === 'z3m',
    cab = id === '135i',
    e46 = id === 'e46'
  const y = z3 ? 0.077 : 0.09
  disk(0, y, 0.046, black, 0.009)
  ring(0, y, 0.045, chrome, 0.003, 0.012)
  disk(0, y, 0.031, white, 0.013)
  const enamel = new T.MeshBasicMaterial({ color: '#388ad8' })
  for (const s of [1, -1]) {
    panel(
      [
        [0, y], [s * 0.035, y], [s * 0.032, y + s * 0.014], [s * 0.022, y + s * 0.024],
        [s * 0.013, y + s * 0.029], [0, y + s * 0.031],
      ],
      enamel,
      0.016,
    )
  }
  if (!cab) {
    const x = z3 ? 0.323 : 0.385,
      dy = z3 ? 0.198 : 0.081
    for (const [i, color] of ['#51b8ee', '#3347a4', '#ef2b3b'].entries()) {
      const x0 = x - 0.076 + 0.016 * i
      panel(
        [[x0, dy + 0.021], [x0 + 0.014, dy + 0.021], [x0 + 0.034, dy - 0.021], [x0 + 0.02, dy - 0.021]],
        new T.MeshBasicMaterial({ color }),
        0.012,
      )
    }
    badge(z3 ? 'M' : 'M3', x + 0.033, dy, z3 ? 0.061 : 0.079, 0.055)
  } else badge('135i', 0.414, 0.092, 0.128, 0.051)
  const plate = z3 ? 0.245 : cab ? 0.277 : 0.255
  well(plate, z3 ? 0.275 : 0.316)
  if (z3) {
    pair(() => {
      // The E36/8 hatch cuts into the top half of each lamp. The
      // outer red section continues around the side of the quarter.
      lens([
        [0.398,0.178],[0.423,0.154],[0.531,0.154],[0.538,0.09],[0.71,0.084],
        [0.856,0.092],[0.967,0.119],[0.967,0.267],[0.832,0.279],[0.432,0.279],[0.401,0.264],
      ])
      panel([[0.55,0.102],[0.721,0.095],[0.847,0.106],[0.899,0.145],[0.55,0.147]],white,0.017)
      line([[0.428,0.195],[0.504,0.195]],0.01,smoked,0.019)
      for (const y of [0.177,0.199,0.222,0.245])
        line([[0.548,y],[0.813,y-0.003],[0.91,y-0.008]],0.0065,tail,0.02)
      line([[0.533,0.001],[0.536,0.09],[0.53,0.151],[0.407,0.155],[0.394,0.275],[0.368,0.332]])
    })
    panelGap([[0.297,0.337],[0.367,0.332]])
    line(symmetric([[0.67,0.352],[0.954,0.323]]),0.004,black,0.007)
    valance(0.838, 0.133, [0.398])
    for (const s of [-1, 1]) pipes(s * 0.612, 2, 0.046)
    return [0.743, 0.209]
  }
  pair(() => {
    if (e46) {
      // Facelift coupe. The clear upper strip moves to the bottom on the
      // smaller segment cut into the boot lid.
      lens([[0.342, 0.152], [0.368, 0.13], [0.531, 0.107], [0.521, 0.243], [0.371, 0.235], [0.347, 0.217]])
      panel([[0.368, 0.19], [0.514, 0.183], [0.507, 0.226], [0.371, 0.217]], white, 0.018)
      line([[0.365, 0.163], [0.509, 0.14]], 0.012, tail, 0.018)
      lens([
        [0.544, 0.106], [0.756, 0.072], [0.946, 0.074], [0.967, 0.091], [0.958, 0.222], [0.785, 0.248],
        [0.532, 0.244],
      ])
      panel([[0.558, 0.116], [0.752, 0.086], [0.951, 0.086], [0.944, 0.137], [0.554, 0.163]], chrome, 0.017)
      line([[0.562, 0.137], [0.751, 0.111], [0.933, 0.108]], 0.012, white, 0.022)
      for (let i = 0; i < 9; i++) {
        const x = 0.567 + i * 0.044
        const y = 0.194 - (x - 0.56) * 0.055
        line([[x, y - 0.017], [x, y + 0.017]], 0.009, tail, 0.019)
        line([[x, y - 0.013], [x, y - 0.009]], 0.004, glint, 0.028)
      }
      line([[0.556, 0.227], [0.77, 0.223], [0.931, 0.204]], 0.004, red, 0.021)
      line([[0.55, 0.033], [0.538, 0.114], [0.526, 0.253], [0.498, 0.378], [0.457, 0.396]])
      line([[0.53, 0.265], [0.803, 0.268], [0.965, 0.232]], 0.0035)
      line([[0.563, 0.417], [0.744, 0.412], [0.95, 0.381]], 0.016, black, 0.009)
      line([[0.563, 0.407], [0.75, 0.403], [0.949, 0.372]], 0.004, smoked, 0.025)
    } else if (cab) {
      lens(
        [
          [0.541, 0.158], [0.632, 0.152], [0.685, 0.102], [0.833, 0.078], [0.951, 0.089], [0.963, 0.204],
          [0.938, 0.243], [0.882, 0.263], [0.569, 0.27], [0.533, 0.247],
        ],
        deep,
      )
      panel([[0.705, 0.111], [0.91, 0.091], [0.945, 0.109], [0.923, 0.135], [0.678, 0.155]], red, 0.017)
      for (let i = 0; i < 3; i++) {
        const y = 0.18 + i * 0.029
        line([[0.568, y], [0.781, y - 0.01], [0.929, y - 0.029]], 0.008, tail, 0.021)
      }
      line([[0.568, 0.18], [0.78, 0.17], [0.912, 0.155]], 0.003, glint, 0.03)
      line([[0.531, 0.028], [0.533, 0.149], [0.526, 0.259], [0.501, 0.39], [0.457, 0.418]])
      line([[0.546, 0.276], [0.816, 0.278], [0.947, 0.253]])
      t.reflector(0.813, 0.557, 0.173, -0.021)
    } else {
      // LCI sedan. The trunk shut line leans in at the bottom. The outer
      // lens rises above the lid segment and wraps around the fender.
      lens([[0.382, 0.143], [0.602, 0.109], [0.549, 0.276], [0.468, 0.268], [0.434, 0.25]])
      lens([
        [0.61, 0.108], [0.634, 0.066], [0.73, 0.057], [0.799, 0.069], [0.921, 0.13],
        [0.966, 0.181], [0.966, 0.264], [0.947, 0.286], [0.557, 0.278],
      ])
      panel([[0.427, 0.16], [0.565, 0.146], [0.56, 0.167], [0.439, 0.178]], white, 0.018)
      panel([[0.619, 0.155], [0.65, 0.081], [0.746, 0.074], [0.898, 0.14], [0.75, 0.145]], deep, 0.018)
      for (let i = 0; i < 6; i++) {
        const x = 0.654 + 0.035 * i
        const y = 0.107 + Math.max(0, x - 0.729) * 0.202
        line([[x, y], [x + 0.013, y]], 0.005, red, 0.023)
        line([[x, y + 0.02], [x + 0.012, y + 0.02]], 0.005, red, 0.023)
      }
      for (let i = 0; i < 3; i++) {
        const y = 0.188 + 0.029 * i
        line([[0.439 + i * 0.013, y + 0.009], [0.564 - i * 0.009, y]], 0.007, tail, 0.02)
        line([[0.603 - 0.01 * i, y], [0.75, y - 0.01], [0.874, y - 0.01], [0.945, y + 0.004]], 0.009, tail, 0.02)
      }
      line([[0.638, 0.025], [0.606, 0.107], [0.551, 0.279], [0.501, 0.364], [0.456, 0.401]])
      line([[0.958, 0.287], [0.97, 0.3]])
      t.reflector(0.827, 0.586, 0.143, -0.009)
    }
  })
  panelGap([[0.366, cab ? 0.43 : e46 ? 0.399 : 0.409], [0.46, cab ? 0.418 : e46 ? 0.396 : 0.401]])
  if (id === 'e90') {
    // Narrow central grille over the quad outlets.
    const opening = symmetric([[0.374, 0.594], [0.405, 0.645], [0.387, 0.668], [0.355, 0.676]])
    panel(opening, black, 0.012)
    line(opening, 0.005, t.graphite, 0.016)
    for (const v of [0.617, 0.642, 0.663])
      line([[-0.37, v], [0.37, v]], 0.0035, t.graphite, 0.017)
    valance(0.729, 0.134)
    for (const s of [-1, 1]) pipes(s * 0.33, 2, 0.042)
    return [0.757, 0.196]
  }
  valance(cab ? 0.84 : e46 ? 0.708 : 0.874, cab ? 0.149 : e46 ? 0.128 : 0.18, e46 ? [] : [0.18, 0.539])
  if (cab) pipes(-0.615, 2, 0.046)
  else for (const s of [-1, 1]) pipes(s * (e46 ? 0.31 : 0.353), 2, 0.046)
  return [0.719, e46 ? 0.183 : 0.172]
}

export function addRear(f: Face): [number, number] {
  if (f.spec.id === 'sti04' || f.spec.id === 'gt310' || f.spec.id === 'nsx91') throw Error('Integrated rear fascia')
  const first = f.body.children.length
  const [seam, endY] = cuts[f.spec.id]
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
  const m = () => bmw(f, t)
  const builders = {
    frs: scion,
    s2000: honda,
    miata: mazda,
    r1s: (trim: Trim) => rivianRear(f, trim),
    etron: (trim: Trim) => etronRear(f, trim),
    tundra: (trim: Trim) => tundraRear(f, trim),
    prius: (trim: Trim) => priusRear(f, trim),
    e46: m,
    e90: m,
    '135i': m,
    z3m: m,
    z06: (trim: Trim) => z06Rear(f, trim),
    evo9: (trim: Trim) => evo9Rear(f, trim),
    crown: (trim: Trim) => crownRear(f, trim),
  }
  const [x, y] = builders[f.spec.id](t)
  t.shade(f.body.children.slice(first))
  return [x, f.top - y]
}
