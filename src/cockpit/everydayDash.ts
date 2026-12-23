import * as T from 'three'
import { matte, solid } from '../cars/finish'
import { block, mesh, patch, rail, steps, vec } from '../cars/surface'

// Dash fittings in the driver's frame. Only the static legends use a
// texture atlas. The map remains the same radar canvas as the HUD.
type Fittings = {
  shell: T.Group
  dark: T.Material
  steel: T.Material
  pad: T.Material
  metal: T.Material
  gap: T.Material
  sideX: number
  x: number
  y: number
  W: number
  deck: number
  z: number
  vent: (x: number, y: number, z: number, w: number, h: number, edge?: boolean) => void
  roundVent: (x: number, y: number, z: number, r: number) => void
  rotary: (x: number, y: number, z: number, r: number) => void
  screen: (x: number, y: number, z: number, w: number, h: number) => void
}
export function everydayDash(id: 'prius' | 'crown' | 'tundra', parts: Fittings) {
  const { shell, dark, steel, pad, metal, gap, sideX, x, y, W, deck, z, vent, roundVent, rotary, screen } =
    parts
  const box = (m: T.Material, X: number, Y: number, Z: number, w: number, h: number, d: number, r = 0.004) =>
    block(shell, m, vec(X, deck + Y, z + Z), w, h, d, r)
  const strip = (m: T.Material, r: number, pts: number[][]) =>
    rail(
      shell,
      pts.map(([a, b, c]) => vec(a, deck + b, z + c)),
      r,
      m,
      true,
    )
  const sheet = document.createElement('canvas')
  sheet.width = sheet.height = 512
  const c = sheet.getContext('2d')!
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  const map = new T.CanvasTexture(sheet)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  const ink = new T.MeshBasicMaterial({ map, alphaTest: 0.32 })
  let row = 0
  const mark = (label: string, X: number, Y: number, Z: number, w: number, h: number, color = '#d3d7e3') => {
    const col = (row % 2) * 256,
      top = Math.floor(row++ / 2) * 32
    c.fillStyle = color
    c.font = 'bold 27px Arial'
    const width = Math.min(250, Math.ceil(c.measureText(label).width) + 4)
    c.fillText(label, col + 128, top + 17, 246)
    const plane = new T.PlaneGeometry(w, h)
    const uv = plane.attributes.uv
    for (let i = 0; i < uv.count; i++)
      uv.setXY(i, (col + 128 + (uv.getX(i) - 0.5) * width) / 512, 1 - (top + 32 * (1 - uv.getY(i))) / 512)
    mesh(shell, plane, ink, vec(X, deck + Y, z + Z))
  }
  if (id === 'prius') {
    // The recessed pod rises from the entire upper pad. The left end
    // tapers into a brow above the column and the right into the dash.
    const arch = (u: number, v: number) =>
      vec(
        -0.067 + 0.724 * u,
        deck + 0.122 - 0.153 * u * u - 0.089 * v * v,
        z - 0.094 - 0.258 * v + 0.026 * u * u,
      )
    patch(shell, pad, steps(56, -1, 1), 12, arch)
    patch(shell, dark, steps(56, -1, 1), 3, (u, v) => arch(u, 0).add(vec(0, -0.011 * v, -0.152 * v)))
    rail(
      shell,
      steps(56, -1, 1).map((u) => arch(u, 0)),
      0.006,
      steel,
    )
    box(gap, -0.084, 0.041, -0.206, 0.643, 0.11, 0.04, 0.019)
    const lower = matte('#bca894'),
      brushed = matte('#787786')
    box(lower, 0, -0.227, 0.028, 1.76 * W, 0.36, 0.061, 0.027)
    box(lower, -W * 0.923, -0.236, 0.25, 0.117, 0.347, 0.704, 0.033)
    // Continuous upper vent slot with twin thumb sliders.
    box(gap, 0.268, -0.025, 0.042, 0.909, 0.029, 0.027, 0.011)
    box(steel, 0.268, -0.023, 0.056, 0.842, 0.002, 0.003, 0)
    for (const s of [-1, 1]) {
      box(metal, 0.01 + s * 0.074, -0.024, 0.061, 0.033, 0.005, 0.006, 0.002)
      box(dark, s * 0.147, -0.024, 0.062, 0.004, 0.026, 0.004, 0)
      vent(s * Math.abs(sideX), deck - 0.088, z + 0.07, 0.086, 0.098, false)
    }
    // Sculpted flying bridge with a pronounced left cheek.
    const consoleEdge = (s: number, t: number) =>
      vec(
        0.018 + s * (0.174 - 0.035 * t) + (s < 0 ? 0.046 * Math.sin(t * Math.PI) : 0),
        deck - 0.039 - t * 0.456,
        z + 0.086 + 0.238 * t * t,
      )
    patch(shell, brushed, 8, 24, (u, t) => consoleEdge(-1, t).lerp(consoleEdge(1, t), u))
    for (const s of [-1, 1]) {
      rail(
        shell,
        steps(22).map((t) => consoleEdge(s, t)),
        0.006,
        metal,
      )
      patch(shell, lower, 1, 24, (u, t) =>
        consoleEdge(s, t).add(vec(0.029 * s * u, -0.016 * u, -u * (0.05 + 0.263 * t * t))),
      )
    }
    screen(0.021, deck - 0.109, z + 0.106, 0.193, 0.129)
    for (const s of [-1, 1]) {
      const X = 0.021 + s * 0.114
      rotary(X, deck - 0.066, z + 0.102, 0.015)
      const keys = s < 0 ? ['AUDIO', 'AM', 'FM', 'DISC', 'USB'] : ['SEEK', 'TRACK', 'MAP', 'APPS', 'SETUP']
      keys.forEach((key, i) => {
        const Y = -0.093 - 0.016 * i
        box(pad, X, Y, 0.114, 0.031, 0.014, 0.012, 0.002)
        mark(key, X, Y, 0.121, 0.019, 0.006)
      })
    }
    mesh(shell, new T.CircleGeometry(0.019, 24), solid('#14396d'), vec(-0.116, deck - 0.176, z + 0.131))
    mesh(shell, new T.TorusGeometry(0.019, 0.002, 6, 24), metal, vec(-0.116, deck - 0.176, z + 0.132))
    mark('POWER', -0.116, -0.174, 0.134, 0.029, 0.007, '#a1daff')
    box(dark, 0.022, -0.196, 0.131, 0.174, 0.03, 0.012)
    mark('AUTO     A/C      ◀ ▮▮▮ ▶', 0.022, -0.196, 0.139, 0.115, 0.012, '#a2ebad')
    for (let i = -3; i <= 3; i++) box(steel, 0.022 + i * 0.03, -0.224, 0.144, 0.028, 0.015, 0.014, 0.002)
    // Blue shift knob and hazard sit low on the bridge.
    mesh(
      shell,
      new T.TorusGeometry(0.047, 0.007, 6, 32),
      metal,
      vec(0.014, deck - 0.275, z + 0.161),
    ).rotation.x = -0.655
    strip(steel, 0.013, [
      [0.014, -0.275, 0.161],
      [0.014, -0.235, 0.186],
    ])
    mesh(shell, new T.SphereGeometry(0.026, 18, 10), matte('#324eae'), vec(0.014, deck - 0.228, z + 0.19))
    mark('R N D', 0.014, -0.225, 0.217, 0.031, 0.01)
    mark('△', 0.107, -0.259, 0.167, 0.023, 0.022, '#ff4b4a')
    return
  }
  if (id === 'crown') {
    const tan = matte('#aa9077')
    box(tan, 0, -0.296, 0.026, 1.75 * W, 0.261, 0.086, 0.031)
    // Long burl-patterned applique. Generated grain avoids repetitive
    // geometric stripes and can be released along with the dashboard.
    const grain = document.createElement('canvas')
    grain.width = 1024
    grain.height = 96
    const paint = grain.getContext('2d')!,
      pixels = paint.createImageData(1024, 96)
    for (let j = 0; j < 96; j++)
      for (let i = 0; i < 1024; i++) {
        const u = i / 13,
          v = j / 9 + 0.2 * Math.sin(u * 0.72) + 0.11 * Math.sin(u * 1.06 + j * 0.11)
        const tone =
          1 +
          0.144 * Math.sin(v * 8 + Math.sin(u) + Math.cos(v * 12 + u * 0.32)) +
          0.065 * Math.sin(v * 34 + u * 0.7) +
          0.14 * Math.cos(v * 0.8 + u * 0.25) +
          0.23 * Math.exp(-((j - 9) ** 2) / 23)
        const at = (j * 1024 + i) * 4
        pixels.data[at] = 141 * tone
        pixels.data[at + 1] = 79 * tone
        pixels.data[at + 2] = 50 * tone
        pixels.data[at + 3] = 255
      }
    paint.putImageData(pixels, 0, 0)
    const veneer = new T.CanvasTexture(grain)
    veneer.colorSpace = T.SRGBColorSpace
    box(
      new T.MeshStandardMaterial({ map: veneer, roughness: 0.38 }),
      0,
      -0.111,
      0.043,
      1.78 * W,
      0.113,
      0.032,
      0.01,
    )
    // Interrupt the upper bright strip at the cluster. Continuing it
    // behind the tilted meter would cut across both gauge faces.
    for (const [a, b] of [[-0.87 * W, x - 0.18], [x + 0.18, 0.87 * W]])
      box(metal, (a + b) / 2, -0.054, 0.059, b - a, 0.003, 0.005, 0.001)
    box(metal, 0, -0.167, 0.059, 1.74 * W, 0.003, 0.005, 0.001)
    box(dark, 0, -0.132, 0.073, 0.402, 0.232, 0.04, 0.027)
    for (const X of [sideX, -0.148, 0.148]) vent(X, deck - 0.096, z + 0.098, 0.073, 0.119, false)
    box(gap, 0, -0.088, 0.098, 0.212, 0.116, 0.021)
    box(pad, 0, -0.063, 0.11, 0.117, 0.021, 0.004)
    mark('FM  1     S T E R E O', 0, -0.063, 0.114, 0.099, 0.013, '#8aefcc')
    box(steel, 0, -0.041, 0.11, 0.134, 0.003, 0.003, 0)
    for (const s of [-1, 1]) {
      rotary(s * 0.083, deck - 0.069, z + 0.112, 0.015)
      mark(s < 0 ? 'VOL' : 'TUNE', s * 0.083, -0.095, 0.113, 0.02, 0.007)
    }
    for (let i = 0; i < 6; i++) {
      const X = (i - 2.5) * 0.025
      box(pad, X, -0.12, 0.112, 0.023, 0.014, 0.005, 0.002)
      mark(String(i + 1), X, -0.12, 0.116, 0.005, 0.007)
    }
    mark('AM     FM      CD      AUX', 0, -0.094, 0.113, 0.106, 0.008)
    // EATC control head and fluted thumb rollers.
    box(gap, 0, -0.194, 0.099, 0.21, 0.079, 0.02)
    box(pad, 0, -0.176, 0.111, 0.095, 0.023, 0.005)
    mark('AUTO   A/C', 0, -0.176, 0.116, 0.067, 0.011, '#8aefcc')
    for (const s of [-1, 1]) {
      if (s > 0)
        for (let k = -3; k <= 3; k++) box(steel, s * 0.084, -0.177 + 0.005 * k, 0.114, 0.026, 0.002, 0.008, 0)
      else {
        mark('▲', -0.084, -0.169, 0.115, 0.015, 0.012, '#ff6664')
        mark('▼', -0.084, -0.186, 0.115, 0.015, 0.012, '#75aaff')
      }
      mark(s < 0 ? 'TEMP' : 'FAN', s * 0.084, -0.205, 0.115, 0.022, 0.008)
    }
    for (let i = 0; i < 6; i++) box(steel, (i - 2.5) * 0.032, -0.221, 0.112, 0.03, 0.013, 0.005, 0.002)

    // Column selector, O/D push button and top-mounted flasher.
    strip(steel, 0.011, [
      [x, y - deck - 0.045, 0.117],
      [x + 0.122, y - deck - 0.044, 0.154],
      [x + 0.222, y - deck + 0.018, 0.18],
    ])
    box(dark, x + 0.216, y - deck + 0.017, 0.18, 0.11, 0.034, 0.039, 0.016).rotation.z = 0.38
    mark('O/D', x + 0.224, y - deck + 0.02, 0.202, 0.023, 0.008)
    box(pad, x, y - deck + 0.044, 0.197, 0.045, 0.024, 0.042, 0.008)
    mark('△', x, y - deck + 0.045, 0.221, 0.015, 0.013, '#fc584e')
    return
  }
  // SR5 double-rail silver surround, circular end register and 8-inch
  // center audio with flanking keys. Keep the screen in its own plane.
  box(steel, 0, -0.127, 0.057, 0.43, 0.344, 0.06, 0.027)
  box(dark, 0, -0.124, 0.075, 0.403, 0.316, 0.039, 0.024)
  box(pad, 0, 0.026, 0.064, 0.38, 0.046, 0.09, 0.021)
  box(steel, 0, -0.153, 0.101, 0.236, 0.024, 0.017)
  mark('T U N D R A', 0, -0.153, 0.112, 0.127, 0.014, '#d4d4d7')
  roundVent(sideX, deck - 0.071, z + 0.083, 0.068)
  for (const s of [-1, 1]) {
    vent(s * 0.164, deck - 0.078, z + 0.101, 0.06, 0.174, false)
    strip(metal, 0.005, [
      [s * 0.121, -0.16, 0.118],
      [s * 0.126, 0.008, 0.118],
      [s * 0.181, 0.014, 0.118],
      [s * 0.198, -0.011, 0.118],
      [s * 0.202, -0.163, 0.118],
    ])
    const X = s * 0.104
    rotary(X, deck - 0.025, z + 0.112, 0.016)
    const keys = s < 0 ? ['HOME', 'MENU', 'AUDIO', 'MAP'] : ['SEEK', 'TRACK', 'PHONE', 'APPS']
    keys.forEach((key, i) => {
      const Y = -0.062 - 0.024 * i
      box(pad, X, Y, 0.116, 0.028, 0.021, 0.01, 0.003)
      mark(key, X, Y, 0.122, 0.02, 0.007)
    })
  }
  screen(0, deck - 0.079, z + 0.107, 0.18, 0.119)
  mark('△', 0.098, -0.154, 0.112, 0.019, 0.019, '#ff4f44')
  for (const i of [-1, 0, 1]) {
    const X = i * 0.092
    rotary(X, deck - 0.206, z + 0.117, 0.032)
    for (let k = -4; k <= 4; k++) {
      const a = k * 0.37
      box(
        metal,
        X + 0.038 * Math.sin(a),
        -0.206 + 0.038 * Math.cos(a),
        0.109,
        0.002,
        0.005,
        0.002,
        0,
      ).rotation.z = -a
    }
    mark(['TEMP', 'FAN', 'MODE'][i + 1], X, -0.208, 0.136, 0.033, 0.009)
  }
  rotary(-0.164, deck - 0.213, z + 0.119, 0.025)
  mark('2WD  4H  4L', -0.164, -0.18, 0.112, 0.058, 0.008)
}
