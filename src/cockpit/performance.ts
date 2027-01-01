import * as T from 'three'
import { block, mesh, patch, rail, steps, vec } from '../cars/surface'

// All panels face the seated driver (+Z). Coordinates measured from the top
// of the dash roll and the instrument plane, independent of the seat/camera.
export function performanceDash(
  id: 'evo9' | 'z06',
  shell: T.Group,
  deck: number,
  z: number,
  left: number,
  dash: (u: number, t: number) => T.Vector3,
  palette: { dark: T.Material; gap: T.Material; pad: T.Material; steel: T.Material; metal: T.Material },
  vent: (x: number, y: number, z: number, w: number, h: number, edge: boolean) => void,
  rotary: (x: number, y: number, z: number, r: number) => void,
  screen: (x: number, y: number, z: number, w: number, h: number) => void,
) {
  const { dark, gap, pad, steel, metal } = palette
  const evo = id === 'evo9'
  const p = (x: number, y: number, depth: number) => vec(x / 1000, deck + y / 1000, z + depth / 1000)
  const box = (m: T.Material, x: number, y: number, d: number, w: number, h: number, b: number, r = 0) =>
    block(shell, m, p(x, y, d), w / 1000, h / 1000, b / 1000, r / 1000)
  const knob = (x: number, y: number, d: number, r: number) =>
    rotary(x / 1000, deck + y / 1000, z + d / 1000, r / 1000)
  const register = (x: number, y: number, d: number, w: number, h: number) => {
    box(pad, x, y, d - 4, w + 10, h + 11, 23, 8)
    vent(x / 1000, deck + y / 1000, z + d / 1000, w / 1000, h / 1000, false)
    box(gap, x, y - h / 2 - 8, d + 6, 42, 7, 4, 2)
    box(steel, x, y - h / 2 - 8, d + 9, 20, 4, 5, 1)
  }

  // One static, locally drawn sheet for the carbon insert and all legends.
  // Each small plaque uses a cropped region and is merged by batch(shell).
  const sheet = document.createElement('canvas')
  sheet.width = sheet.height = 512
  const c = sheet.getContext('2d')!
  const map = new T.CanvasTexture(sheet)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  const ink = new T.MeshBasicMaterial({ map })
  function plate(x: number, y: number, d: number, w: number, h: number, row: number, rows = 1) {
    const g = new T.PlaneGeometry(w / 1000, h / 1000)
    const uv = g.attributes.uv
    for (let i = 0; i < 4; i++) {
      const u = uv.getX(i),
        v = uv.getY(i)
      uv.setXY(i, (4 + u * 504) / 512, 1 - (row * 32 + 2 + (1 - v) * (rows * 32 - 4)) / 512)
    }
    mesh(shell, g, ink, p(x, y, d))
  }
  function caption(row: number, value: string, color = '#e1e3e9', bg = '#262634', rows = 1) {
    c.fillStyle = bg
    c.fillRect(0, row * 32, 512, 32 * rows)
    c.fillStyle = color
    c.font = 'bold ' + 23 * rows + 'px monospace'
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    // Fit the decal to the actual plaque regardless of the local typeface.
    c.save()
    c.translate(256, (row + 0.5 * rows) * 32)
    c.scale(402 / c.measureText(value).width, 1)
    c.fillText(value, 0, 0)
    c.restore()
  }

  const center = evo ? 0 : 34
  const half = evo ? 138 : 131
  // Carry the fascia's corner radius into the cover and roll its front edge
  // back down inside the surround. The recessed backing stops below the bend.
  const span = steps(28, -1, 1)
  const crest = (u: number, v: number) => {
    const k = Math.abs(u) * 14
    const angle = (Math.max(0, k - 8) * Math.PI) / 12
    const width = (half - 17) * Math.min(1, k / 8) + 22 * Math.sin(angle)
    return p(
      center + Math.sign(u) * width * (1 + 0.07 * (1 - v)),
      (evo ? 25 : 37) - 22 * (1 - Math.cos(angle)) + 3 * (1 - u * u) - 34 * (1 - v) ** 2,
      -107 + 216 * v - 5 * u ** 2,
    )
  }
  patch(shell, pad, span, 8, crest)
  patch(shell, pad, span, 1, (u, t) => {
    const q = crest(u, 1)
    return q.lerp(p(center + (q.x * 1000 - center) * 0.93, -34, 98), t)
  })
  for (const side of [-1, 1]) patch(shell, pad, 8, 1, (v, t) => crest(side, v).add(vec(0, -0.065 * t, 0)))
  rail(
    shell,
    span.map((u) => crest(u, 1)),
    0.003,
    pad,
  )
  box(dark, center, -176, 54, half * 2 + 8, evo ? 318 : 344, 108, 29)
  box(steel, center, -157, 94, half * 2, evo ? 351 : 376, 37, 17)
  box(pad, center, -155, 105, half * 2 - 7, evo ? 342 : 367, 22, 10)
  box(dark, left, -64, 39, 145, 107, 65, 17)
  register(left, -60, 74, 110, evo ? 63 : 73)
  // Slotted demister along the windscreen base.
  for (const side of [-1, 1]) {
    const strip = (v: number) => dash(side * (0.04 + v * 0.57), 0.19)
    rail(shell, steps(12).map(strip), 0.006, gap)
    for (let i = 1; i < 21; i++) block(shell, pad, strip(i / 21), 0.003, 0.013, 0.014, 0)
  }

  if (evo) {
    const red = '#ff754b'
    // Twill against the low-gloss titanium fascia. No MR accessory pod.
    c.fillStyle = '#181922'
    c.fillRect(0, 0, 512, 128)
    const weave = c.createLinearGradient(0, 0, 0, 128)
    weave.addColorStop(0, '#1f2028')
    weave.addColorStop(0.27, '#46454d')
    weave.addColorStop(1, '#222432')
    c.fillStyle = weave
    for (let y = 0; y < 128; y += 4) for (let x = (y / 2) % 8; x < 512; x += 8) c.fillRect(x, y, 4, 4)
    plate(0, -49, 117, 265, 77, 0, 4)
    plate(-672, -57, 53, 192, 72, 0, 4)
    for (let i = 0; i < 3; i++) plate(231 + i * 180, -59, 51, 180, 65, 0, 4)
    // Stylized dusk clock, recessed above the central hazard switch.
    box(gap, 0, 3, 118, 111, 23, 11, 4)
    caption(4, '7:06', '#addfd5', '#0c1c23', 2)
    plate(-7, 3, 124, 49, 14, 4, 2)
    for (const x of [27, 37, 47]) box(steel, x, 1, 125, 6, 6, 3, 1)
    for (const s of [-1, 1]) register(74 * s, -45, 121, 99, 53)
    box(dark, 0, -45, 122, 30, 33, 14, 7)
    caption(6, '△', '#ffdddd', '#b52e32', 2)
    plate(0, -45, 130, 21, 20, 6, 2)

    // Single DIN CD radio, pushbuttons, disc opening and volume encoder.
    box(gap, 0, -121, 122, 201, 60, 18, 4)
    box(dark, 0, -104, 132, 137, 5, 3)
    caption(8, 'FM1   106.5  ST', red, '#281616', 2)
    plate(8, -119, 133, 122, 15, 8, 2)
    for (let i = 0; i < 6; i++) box(pad, (i - 2.5) * 23, -139, 133, 21, 10, 5)
    caption(10, '1    2    3    4    5    6', '#ffb492', '#24232b')
    plate(0, -139, 136, 133, 7, 10)
    knob(-80, -118, 135, 16)
    knob(84, -119, 135, 10)
    box(gap, 0, -171, 117, 190, 24, 6, 3)
    for (const [i, label] of ['A/C', 'FAN', 'MODE'].entries()) {
      const x = (i - 1) * 75
      caption(11 + i, label, red, '#201d25')
      plate(x, -193, 118, 28, 7, 11 + i)
      knob(x, -229, 134, 27)
      for (const t of steps(12, -2.1, 2.1))
        box(metal, x + 30 * Math.sin(t), -229 + 30 * Math.cos(t), 118, 1.7, 3, 2).rotation.z = -t
    }
  } else {
    // C6 option navigation. Preserve the in-game radar and flank it with
    // recessed soft keys. Set the console just clear of both DIC switch rows.
    for (const s of [-1, 1]) {
      register(center + s * 62, -26, 120, 83, 70)
      for (let i = 0; i < 5; i++) {
        const x = center + s * 104,
          y = -97 - 17 * i
        box(dark, x, y, 125, 21, 14, 12, 3)
        box(metal, x, y + 1, 132, 10, 1.7, 1)
      }
      knob(center + s * 105, -190, 136, 13)
      knob(center + s * 74, -243, 134, 23)
      const x = s < 0 ? -603 : -127
      const keys = s < 0 ? ['HUD', 'PAGE', '+   –'] : ['TRIP', 'OPTION', 'RESET']
      box(dark, x, -51, 71, 55, 103, 72, 13)
      for (let i = 0; i < 3; i++) {
        const y = -20 - 28 * i,
          row = (s < 0 ? 0 : 6) + 2 * i
        box(pad, x, y, 105, 43, 24, 17, 6)
        caption(row, keys[i], '#dedee3', '#23232b', 2)
        plate(x, y, 114, 31, 9, row, 2)
      }
    }
    screen(center / 1000, deck - 0.144, z + 0.126, 0.178, 0.116)
    box(dark, center, -19, 124, 28, 31, 15, 6)
    caption(12, '△', '#ffdddd', '#b52e32', 2)
    plate(center, -19, 133, 21, 20, 12, 2)
    box(gap, -127, -130, 106, 46, 53, 28, 12)
    caption(14, 'START', '#a3ecaa')
    caption(15, 'ACC')
    plate(-127, -121, 121, 32, 12, 14)
    plate(-127, -140, 121, 29, 9, 15)
  }
}

// Tinted mirrors use a simple horizon gradient. No second scene pass and no
// simulated vehicles are drawn in the glass.
export function performanceMirrors(shell: T.Group, dark: T.Material, evo: boolean) {
  const tint = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide })
  return (sign: number, center: T.Vector3): T.Mesh | undefined => {
    const power = (x: number) => Math.sign(x) * Math.abs(x) ** (evo ? 0.59 : 0.78)
    const angles = steps(28, 0, Math.PI * 2)
    const outline = (a: number, k: number, depth: number) => {
      const x = k * power(Math.cos(a))
      const y = k * power(Math.sin(a))
      return center
        .clone()
        .add(vec(sign * x * 0.107, y * (evo ? 0.059 : 0.056) + 0.006 * x, depth + 0.027 * x))
    }
    patch(shell, dark, angles, [0, 0.1, 0.35, 0.65, 0.83, 1], (a, k) =>
      outline(a, Math.sqrt(k * (2 - k)), -0.095 + 0.098 * k),
    )
    rail(
      shell,
      angles.map((a) => outline(a, 1, 0.003)),
      0.008,
      dark,
    )
    const glass = patch(shell, tint, angles, 7, (a, k) => outline(a, k, 0.011 - 0.008 * k * k))
    const geo = glass.geometry
    const colors = []
    const shade = new T.Color()
    const coordinates = geo.getAttribute('position')
    for (let i = 0; i < coordinates.count; i++) {
      const u = (sign * (coordinates.getX(i) - center.x)) / 0.107
      const v = (coordinates.getY(i) - center.y) / 0.057
      const horizon = Math.exp(-(((v - 0.134 - 0.095 * u) / 0.318) ** 2))
      const fade = 0.61 + 0.34 * v + 0.19 * u
      shade.setRGB(
        0.096 * fade + 0.079 * horizon,
        0.123 * fade + 0.048 * horizon,
        0.229 * fade + 0.053 * horizon,
      )
      colors.push(shade.r, shade.g, shade.b)
    }
    geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    return glass
  }
}
