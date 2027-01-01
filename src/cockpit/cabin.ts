import { navigationGlass } from './electric'
import * as T from 'three'
import type { Car } from '../drive'
import { type Design, mix } from '../cars/shape'
import { batch, block, mesh, rail, patch, steps, vec } from '../cars/surface'
import { finishes, matte, solid } from '../cars/finish'
import { everydayDash } from './everydayDash'
import { steering } from './steering'
import { performanceDash, performanceMirrors } from './performance'
import { gt310Dash, gt310Deck } from './gt310'
import { sti04Dash } from './sti04'
import { instruments } from './instruments'
import { driverMirror, type MirrorPass } from './rearview'
export { onMirrorContextRestored } from './rearview'
import type { Seat } from './fit'
import { getCarDefinition, type CockpitConfig } from '../cars/registry'
import type { CockpitInstance } from './hood'

let glbCockpitModule: typeof import('./glbCockpit') | undefined

function glbCockpitWrapper(
  d: Design,
  cfg: CockpitConfig,
  seat: Seat,
  liveMirror: () => boolean,
  onReady?: () => void,
): CockpitInstance {
  if (glbCockpitModule?.isGlbCockpitLoaded(d.spec.id)) {
    return glbCockpitModule.buildGlbCockpit(d.spec, cfg, seat, liveMirror)
  }
  const root = new T.Group()
  root.name = `cockpit-glb-pending-${d.spec.id}`
  let active: CockpitInstance | undefined
  let lastCar: Car | undefined
  let disposed = false

  void import('./glbCockpit')
    .then(async (mod) => {
      glbCockpitModule = mod
      await mod.preloadGlbCockpit(d.spec.id, cfg.glbUrl!)
      if (disposed) return
      const built = mod.buildGlbCockpit(d.spec, cfg, seat, liveMirror)
      active = built
      root.add(built.root)
      if (lastCar) built.update(lastCar)
      onReady?.()
    })
    .catch((err) => {
      if (disposed) return
      console.warn(`GLB cockpit failed for "${d.spec.id}", falling back to procedural cabin:`, err)
      const fallback = proceduralCockpit(d, seat, liveMirror)
      active = fallback
      root.add(fallback.root)
      if (lastCar) fallback.update(lastCar)
      onReady?.()
    })

  return {
    root,
    update(car: Car) {
      lastCar = car
      active?.update(car)
    },
    reflect: (renderer, scene, front, sky, mobile, frame) => {
      active?.reflect?.(renderer, scene, front, sky, mobile, frame)
    },
    angle: () => active?.angle() ?? 0,
    dispose() {
      disposed = true
      active?.dispose?.()
      active = undefined
      root.removeFromParent()
    },
  }
}

// Original cabin meshes in the same local coordinates as the body. There is
// no full-screen overlay. Pillars, trim and gauges share the road depth buffer.
export function cockpit(
  d: Design,
  seat: Seat,
  liveMirror: () => boolean = () => false,
  onReady?: () => void,
): CockpitInstance {
  const cfg = getCarDefinition(d.spec.id)?.cockpit
  if (cfg?.glbUrl) {
    return glbCockpitWrapper(d, cfg, seat, liveMirror, onReady)
  }
  return proceduralCockpit(d, seat, liveMirror)
}

function proceduralCockpit(d: Design, seat: Seat, liveMirror: () => boolean = () => false): CockpitInstance {
  let reflect: MirrorPass | undefined
  const { id, W, H, cowl, header, boxy, open, tall, waist } = d
  const { left, height, aft, reach, drop, diameter, cluster, tilt } = seat
  const z3 = id === 'z3m',
    rivian = id === 'r1s',
    audi = id === 'etron',
    bmw = d.spec.make === 'BMW'
  const nsx = id === 'nsx91'
  const honda = id === 's2000',
    toyota = id === 'prius',
    mazda = id === 'miata',
    truck = id === 'tundra'
  const root = new T.Group(),
    shell = new T.Group()
  root.add(shell)
  const dark = matte('#13121c'),
    gap = solid('#080911'),
    pad = matte(rivian ? '#383c46' : audi ? '#252839' : '#2a2932')
  const metal = matte('#afaeb6'),
    steel = matte('#575c66'),
    thread = matte('#817b80')
  const accent = matte(
    z3
      ? '#50435f'
      : honda
        ? '#1c1d26'
        : mazda
          ? '#292632'
          : rivian
            ? '#785544'
            : truck
              ? '#777884'
              : bmw
                ? '#4c4b54'
                : '#333848',
  )
  const light = solid(rivian ? '#79cbee' : audi ? '#69dbff' : bmw ? '#ff8c39' : '#fc474c')
  const x = -left
  const y = height - drop,
    z = aft - cluster
  const center = toyota ? -0.084 : x
  const deck = height - (nsx ? 0.25 : rivian ? 0.332 : truck ? 0.328 : toyota ? 0.305 : 0.267)
  const faceZ = z - 0.046
  const box = (
    material: T.Material,
    X: number,
    Y: number,
    Z: number,
    w: number,
    h: number,
    b: number,
    r = 0.006,
  ) => block(shell, material, vec(X, Y, Z), w, h, b, r)
  const bar = (p: number[][], r: number, material: T.Material) =>
    rail(
      shell,
      p.map(([x, y, z]) => vec(x, y, z)),
      r,
      material,
      true,
    )
  const circle = (X: number, Y: number, Z: number, r: number, width: number, material: T.Material) => {
    return mesh(shell, new T.TorusGeometry(r, width, 6, 36), material, vec(X, Y, Z))
  }
  function roundVent(X: number, Y: number, Z: number, r: number) {
    mesh(shell, new T.CircleGeometry(r, 36), gap, vec(X, Y, Z))
    circle(X, Y, Z, r, 0.008, dark)
    circle(X, Y, Z + 0.006, r, 0.004, metal)
    circle(X, Y, Z + 0.004, r * 0.8, 0.002, steel)
    for (let k = -2; k <= 2; k++)
      box(steel, X, Y + k * r * 0.266, Z + 0.003, r * (1.56 - 0.135 * k * k), 0.003, 0.009, 0)
    box(metal, X, Y, Z + 0.011, r * 0.6, 0.007, 0.01, 0.003)
  }
  function vent(X: number, Y: number, Z: number, width: number, h: number, edge = true) {
    if (edge) box(steel, X, Y, Z - 0.004, width + 0.012, h + 0.011, 0.021, 0.009)
    box(gap, X, Y, Z, width, h, 0.019, 0.007)
    for (let j = 1; j < 6; j++)
      box(pad, X, Y - h / 2 + (j * h) / 6, Z + 0.011, width - 0.012, 0.004, 0.012, 0)
    for (let j = 1; j < 4; j++)
      box(dark, X - width / 2 + (j * width) / 4, Y, Z + 0.013, 0.003, h - 0.008, 0.005, 0)
    if (!rivian) box(metal, X, Y, Z + 0.02, 0.027, 0.006, 0.012, 0.002)
  }
  // Dash roll, lower knee pad and stitched edge. The deck tapers towards the
  // windshield base instead of extending into the nose of the exterior.
  const dash = (u: number, t: number) => {
    const back = faceZ - 0.056 * u * u
    if (id === 'gt310') return vec(u * W * 0.963, gt310Deck(u, t), mix(cowl + 0.076 * u * u, back, t))
    const Y = mix(waist + 0.013, deck, t) - 0.026 * u * u + 0.021 * Math.sin(t * Math.PI)
    return vec(u * W * 0.963, Y, mix(cowl + 0.076 * u * u, back, t))
  }
  const us = steps(32, -1, 1)
  patch(shell, pad, us, 9, dash)
  patch(shell, dark, us, 6, (u, v) => {
    const p = dash(u, 1)
    return p.add(vec(0, -0.49 * v, 0.032 * Math.sin(v * Math.PI)))
  })
  rail(
    shell,
    us.map((u) => dash(u, 1)),
    0.019,
    pad,
  )
  rail(
    shell,
    us.map((u) => dash(u, 0.93).add(vec(0, 0.003, 0))),
    0.0016,
    thread,
  )
  box(dark, 0, deck - 0.254, z - 0.053, 1.78 * W, 0.432, 0.162, 0.036)
  if (nsx) {
    // Round the corners of the black glovebox door into the knee bolster.
    box(gap, .444, deck - .158, z - .004, .544, .208, .09, .044)
    box(pad, .444, deck - .158, z + .001, .534, .198, .094, .044)
    box(dark, .432, deck - .105, z + .049, .106, .038, .014, .007)
    box(pad, .432, deck - .099, z + .056, .09, .015, .009, .004)
  } else {
    box(accent, 0, deck - 0.106, z + 0.024, 1.76 * W, rivian ? 0.123 : 0.071, 0.029, 0.012)
    box(metal, 0, deck - 0.146, z + 0.037, 1.74 * W, 0.006, 0.008, 0.003)
  }
  // The US cars are all left-hand drive. Put the actual wheel on a tilted
  // shaft, and spin it around its own axis, independently of the stalks.
  const column = new T.Group(),
    rim = steering(d.spec)
  column.position.set(x, y, aft - reach)
  column.rotation.x = -tilt
  rim.scale.setScalar(diameter / 0.36)
  column.add(rim)
  root.add(column)
  box(
    dark,
    x,
    y - 0.046,
    z + (cluster - reach) / 2 - 0.024,
    0.113,
    0.085,
    cluster - reach + 0.066,
    0.039,
  ).rotation.x = -tilt
  for (const sign of [-1, 1]) {
    bar(
      [
        [x, y - 0.04, z + 0.079],
        [x + sign * 0.145, y - 0.019, z + 0.103],
        [x + sign * 0.216, y + 0.01, z + 0.151],
      ],
      0.011,
      dark,
    )
    box(pad, x + sign * 0.195, y + 0.008, z + 0.141, 0.074, 0.029, 0.036, 0.014).rotation.y = -sign * 0.39
    box(steel, x + sign * 0.211, y + 0.008, z + 0.148, 0.005, 0.031, 0.036, 0.002)
  }
  // Hooded binnacles, the Prius center strip, and freestanding EV displays.
  const panel = instruments(d.spec)
  const gy = toyota ? deck + 0.039 : height - cluster * (rivian ? 0.415 : truck ? 0.424 : 0.409)
  const gz = toyota ? z - 0.151 : z + 0.066
  panel.root.position.set(center, gy, gz)
  panel.root.rotation.x = -0.108
  root.add(panel.root)
  const bw = rivian || audi ? 0.354 : toyota ? 0.458 : 0.327
  const bh = toyota ? 0.09 : 0.144
  box(gap, center, gy, gz - 0.027, bw + 0.009, bh + 0.008, 0.035, 0.016).rotation.x = -0.108
  if (rivian || audi || toyota) {
    box(steel, center, gy, gz - 0.033, bw + 0.015, bh + 0.014, 0.036, 0.017).rotation.x = -0.108
  } else {
    const cover = (u: number, v: number) => {
      if (nsx) return vec(
        x + u * (.195 + .019 * v),
        gy + .013 + .083 * Math.sqrt(1 - u ** 6) - .061 * v * v,
        gz + .031 - .218 * v + .036 * u * u,
      )
      const height = truck ? 0.071 : z3 || id === 'e46' ? 0.092 : 0.08
      return vec(
        x + u * (bw * 0.55 + 0.019 * v),
        gy + 0.014 + height * Math.sqrt(1 - u * u) - 0.048 * v * v,
        gz + 0.049 - 0.169 * v + 0.027 * u * u,
      )
    }
    const edge = steps(34, -Math.PI / 2, Math.PI / 2).map(Math.sin)
    patch(shell, pad, edge, 8, cover)
    rail(
      shell,
      edge.map((u) => cover(u, 0)),
      0.009,
      dark,
    )
    rail(
      shell,
      edge.map((u) => cover(u, 0.091).add(vec(0, 0.003, 0))),
      0.0017,
      thread,
    )
    box(dark, x, gy - 0.106, gz - 0.106, bw + 0.052, 0.145, 0.172, 0.038)
  }
  // Reuse the game's live radar on the large center displays. The image is
  // sampled at a lower rate than the driving gauges, including on mobile.
  let map: T.CanvasTexture | undefined,
    lastUpload = -Infinity
  function screen(X: number, Y: number, Z: number, w: number, h: number) {
    const radar = document.getElementById('radar') as HTMLCanvasElement
    map = new T.CanvasTexture(radar)
    map.colorSpace = T.SRGBColorSpace
    map.minFilter = T.LinearFilter
    map.generateMipmaps = false
    box(steel, X, Y, Z - 0.007, w + 0.01, h + 0.011, 0.026, 0.012)
    box(gap, X, Y, Z, w, h, 0.021, 0.009)
    const plate = mesh(
      shell,
      new T.PlaneGeometry(w - 0.022, h - 0.022),
      new T.MeshBasicMaterial({ map }),
      vec(X, Y, Z + 0.012),
    )
    if (rivian || audi) return navigationGlass(plate, panel.root, rivian)
    const ratio = (h - 0.022) / (w - 0.022)
    map.repeat.set(0.912, 0.912 * ratio)
    map.offset.set(0.044, 0.5 - 0.456 * ratio)
    plate.renderOrder = 1
  }
  function rotary(X: number, Y: number, Z: number, r: number) {
    mesh(shell, new T.CylinderGeometry(r, r, 0.031, 24), dark, vec(X, Y, Z)).rotation.x = Math.PI / 2
    circle(X, Y, Z + 0.014, r, 0.0024, metal)
    box(light, X, Y + r * 0.674, Z + 0.016, 0.003, r * 0.33, 0.003, 0)
  }
  const sideX = -W * 0.755
  const vy = deck - 0.064,
    vz = z + 0.061
  if (nsx) {
    // NA1. The high climate controls and cassette fascia recline together
    // into the tunnel. Keep this assembly separate until it is tilted.
    const stack = new T.Group()
    const key = (m: T.Material, x: number, y: number, z: number, w: number, h: number, depth: number, r = .002) =>
      block(stack, m, vec(x, y, z), w, h, depth, r)
    const lcd = solid('#ff9966')
    key(pad, 0, -.13, -.061, .295, .407, .133, .045)
    key(dark, 0, -.119, -.022, .26, .34, .073, .019)
    key(gap, 0, -.132, .008, .228, .285, .021, .01)
    for (const s of [-1, 1]) {
      const X = .058 * s
      key(gap, X, .012, .016, .108, .055, .016, .006)
      for (let j = -2; j <= 2; j++) key(pad, X, .012 + j * .009, .023, .101, .004, .019, 0)
      for (let j = -1; j <= 1; j++) key(dark, X + .025 * j, .012, .026, .003, .048, .008, 0)
      key(steel, X, .012, .036, .028, .006, .008)
      for (const Y of [-.052, -.166]) {
        const R = Y === -.052 ? .015 : .0115
        mesh(stack, new T.CylinderGeometry(R, R, .016, 24), pad, vec(.084 * s, Y, .027)).rotation.x = Math.PI / 2
        mesh(stack, new T.TorusGeometry(R, .001, 5, 24), steel, vec(.084 * s, Y, .034))
        key(lcd, .084 * s, Y + R * .68, .035, .002, .005, .002, 0)
      }
    }
    for (const Y of [-.052, -.166]) {
      key(dark, 0, Y, .02, .12, .033, .011)
      for (let i = 0; i < 9; i++) {
        key(lcd, -.047 + i * .009, Y - .006, .027, .006, .002, .001, 0)
        if (i < 5) key(lcd, -.047 + i * .009, Y + .003, .027, .006, .006, .001, 0)
      }
      for (let j = -3; j <= 3; j++) {
        key(pad, .03 * j, Y - .042, .023, .027, .019, .012)
        key(thread, .03 * j, Y - .042, .03, .013, .002, .001, 0)
      }
    }
    key(pad, 0, -.127, .021, .186, .024, .009)
    key(gap, 0, -.127, .026, .127, .012, .003)
    // Recess the clock between the lips of the ledge above the twin vents.
    key(pad, 0, .056, -.01, .229, .035, .055, .009)
    key(gap, 0, .055, .018, .094, .024, .003, .001)
    for (const s of [-1, 1]) key(dark, 0, .055 + s * .013, .02, .101, .003, .009, .001)
    const display = document.createElement('canvas')
    display.width = 256
    display.height = 64
    const c = display.getContext('2d')!
    c.fillStyle = '#130e18'
    c.fillRect(0, 0, 256, 64)
    c.font = 'bold 47px monospace'
    c.fillStyle = '#ffa372'
    c.textAlign = 'center'
    c.fillText('1:18', 128, 49)
    const map = new T.CanvasTexture(display)
    map.colorSpace = T.SRGBColorSpace
    mesh(stack, new T.PlaneGeometry(.084, .02), new T.MeshBasicMaterial({ map }), vec(0, .055, .020))
    stack.position.set(-.009, deck - .021, z + .065)
    stack.rotation.set(-.34, -.102, 0, 'YXZ')
    stack.updateMatrix()
    for (const child of [...stack.children]) {
      child.applyMatrix4(stack.matrix)
      shell.add(child)
    }
    // Gathered leather boot, five-speed lever and tunnel under the raked cassette deck.
    // Static detail. The driving controls and gearbox do not depend on this assembly.
    const tunnel = deck - .323
    box(dark, 0, tunnel - .091, -.044, .328, .184, .871, .036)
    box(pad, 0, tunnel - .023, -.21, .302, .067, .498, .027)
    box(dark, 0, tunnel + .009, -.318, .202, .008, .109, .004)
    box(gap, -.016, tunnel + .006, -.14, .136, .018, .176, .009)
    box(pad, -.029, tunnel + .018, .196, .241, .088, .341, .031)
    const ring = steps(32, 0, 2 * Math.PI)
    const rubber = (a: number, t: number) => {
      const fold = .004 * Math.sin(7 * Math.PI * t + 1.2 * Math.sin(5 * a)) * Math.sin(Math.PI * t)
      const section = (q: number) => Math.sign(q) * Math.abs(q) ** (.34 + .66 * t)
      return vec(
        -.016 + (mix(.062, .012, t) + fold) * section(Math.cos(a)),
        tunnel + .016 + .084 * t,
        -.14 + (mix(.082, .012, t) + fold) * section(Math.sin(a)) - .008 * t,
      )
    }
    patch(shell, pad, ring, 15, rubber)
    rail(shell, ring.map(a => rubber(a, 0)), .0025, dark)
    for (const a of [.78, 2.36, 3.93, 5.50])
      rail(shell, steps(15).map(t => rubber(a, t)), .0013, dark)
    mesh(shell, new T.CylinderGeometry(.012, .013, .037, 18), steel, vec(-.016, tunnel + .117, -.148))
    mesh(shell, new T.SphereGeometry(.025, 20, 12), dark, vec(-.016, tunnel + .155, -.148)).scale.y = 1.19
    const knob = (u: number, v: number) =>
      vec(-.016 + u, tunnel + .155 + .03 * Math.sqrt(1 - (u * u + v * v) / .025 ** 2), -.148 + v)
    for (const k of [-1,0,1]) rail(shell,steps(8,-.008,.008).map(t => knob(.009*k,t)), .00055, thread)
    rail(shell,steps(8,-.009,.009).map(t => knob(t,0)), .00055, thread)
    box(gap, 0, .194, -.211, 1.65, .058, 1.29, 0)
    box(gap, -.43, .346, -.779, .736, .346, .15, .014)
    box(dark, -.836, .32, -.211, .137, .236, 1.29, .02)
    for (const p of [-.535, -.381, -.256]) {
      const gas = p > -.30
      bar([[p,.434,-.674],[p,.3,-.572]], .008, steel)
      box(dark,p,.31,-.566,gas ? .043 : .067,gas ? .122 : .066,.024).rotation.x = -.45
    }
    box(pad,-.756,.554,-.176,.085,.084,.466,.029)
    box(dark,-.717,.572,-.249,.049,.053,.157,.02)
    for (const k of [0,1]) box(steel,-.713,.60,-.28+.052*k,.023,.008,.034,.003)
    box(dark,-.762,.659,-.327,.061,.073,.182,.022)
    bar([[-.728,.66,-.375],[-.722,.66,-.268]], .009, steel)
    // Passenger-side handbrake pivots behind the lever. Positive Z is aft.
    box(gap, .118, tunnel + .007, .027, .052, .018, .199, .009)
    bar([[.118,tunnel+.005,.118],[.118,tunnel+.036,.04],[.118,tunnel+.054,-.079]], .013, dark)
    bar([[.118,tunnel+.037,.039],[.118,tunnel+.054,-.079]], .016, pad)
    box(steel, .118,tunnel+.055,-.083,.017,.016,.013,.004)
    vent(sideX, vy, vz, .112, .075, false)
    const X = x + .199
    box(dark, X, gy - .018, gz + .023, .056, .113, .079, .022)
    for (const side of [-1, 1]) box(pad, X, gy + .023 * side, gz + .068, .041, .034, .019, .006)
    const Y = gy + .022, Z = gz + .079
    bar([[X-.01,Y-.007,Z],[X,Y+.009,Z],[X+.01,Y-.007,Z],[X-.01,Y-.007,Z]], .0017, light)
    for (let i = -1; i <= 1; i++) box(thread, X + .006 * i, gy - .023, Z, .002, .011, .002, 0)
  } else if (rivian) {
    // The Quad's dark wood extends into the driver's door.
    const grain = matte('#4d3830')
    box(accent, sideX - .086, deck - .114, z + .279, .069, .092, .51, .01)
    box(light, sideX - .056, deck - .171, z + .279, .012, .003, .51, 0)
    for (let i = 0; i < 19; i++) {
      const X = steps(22, -W * 0.854, W * 0.854)
      rail(
        shell,
        X.map((t) => vec(t, deck - 0.158 + i * 0.006 + 0.003 * Math.sin(7 * t + i * 0.26), z + 0.039)),
        i % 3 ? 0.0008 : .0014,
        i % 5 ? grain : thread,
      )
    }
    box(light, 0, deck - 0.174, z + 0.043, 1.74 * W, 0.002, 0.007, 0)
    box(gap, 0, deck - .029, z + .037, 1.71 * W, .019, .022)
    box(steel, 0, deck - .042, z + .048, 1.7 * W, .004, .006, .001)
    screen(0.006, deck - 0.018, z + 0.088, 0.352, 0.206)
    vent(sideX, deck - 0.112, vz, 0.13, 0.069, false)
    for (const sign of [-1, 1]) vent(sign * 0.11, deck - 0.186, vz, 0.192, 0.055, false)
  } else if (id === 'sti04') {
    const lens = sti04Dash({ shell, deck, z, sideX, dark, gap, metal, steel, pad, light, box, vent, rotary }, roundVent)
    if (lens) reflect = driverMirror(root, lens, vec(-0.903, 1, -0.616), 0.19, liveMirror)
  } else if (id === 'gt310') {
    const lens = gt310Dash({ shell, deck, z, sideX, dark, gap, metal, steel, pad, light, box, vent, rotary }, screen)
    if (lens) reflect = driverMirror(root, lens, vec(-0.876, 0.929, -0.411), 0.19, liveMirror)
  } else if (z3) {
    // S52 and S54 share the original center vent pair, inset radio, and
    // three chrome-trimmed auxiliary instruments beneath the radio.
    box(accent, 0, deck - 0.197, z + 0.058, 0.287, 0.441, 0.077, 0.033)
    box(pad, 0, deck - 0.014, z + 0.052, 0.301, 0.136, 0.101, 0.046)
    for (const s of [-1, 1]) vent(s * 0.063, deck - 0.006, z + 0.104, 0.108, 0.071)
    vent(sideX, vy, vz, 0.099, 0.086)
    box(gap, 0, deck - 0.122, z + 0.103, 0.224, 0.059, 0.018)
    box(light, 0.018, deck - 0.113, z + 0.114, 0.114, 0.008, 0.004)
    for (let i = -3; i <= 3; i++) box(steel, i * 0.022, deck - 0.136, z + 0.114, 0.017, 0.009, 0.005, 0.001)
    rotary(-0.089, deck - 0.121, z + 0.116, 0.017)
    for (const i of [-1, 0, 1]) {
      const X = i * 0.081,
        Y = deck - 0.205,
        Z = z + 0.119
      mesh(shell, new T.CircleGeometry(0.031, 24), gap, vec(X, Y, Z))
      circle(X, Y, Z, 0.031, 0.004, metal)
      bar(
        [
          [X, Y, Z + 0.002],
          [X + i * 0.013, Y + 0.019, Z + 0.002],
        ],
        0.0016,
        light,
      )
      rotary(X, deck - 0.291, Z, 0.027)
    }
  } else if (id === 'z06' || id === 'evo9') {
    performanceDash(id, shell, deck, z, 1000 * sideX, dash, { dark, gap, pad, steel, metal }, vent, rotary, screen)
  } else if (id === 'crown' || id === 'tundra' || id === 'prius') {
    everydayDash(id, {shell,dark,steel,pad,metal,gap,sideX,x,y,W,deck,z,vent,roundVent,rotary,screen})
  } else if (audi) {
    // The 2019 virtual cockpit is recessed under its own hood, within
    // a continuous faceted band that connects the vents and MMI displays.
    const brow = [
      [x - .233, deck - .012, gz + .014], [x - .195, gy + .07, gz + .035],
      [x - .151, gy + .09, gz + .037], [x + .151, gy + .09, gz + .037],
      [x + .195, gy + .07, gz + .035], [x + .233, deck - .012, gz + .014],
    ]
    const edge = brow.map(([X,Y,Z]) => vec(X,Y,Z))
    patch(shell, pad, edge.map((_, i) => i), 5, (i, t) =>
      edge[i].clone().add(vec(0, -.041 * t * t, -.17 * t)))
    rail(shell, edge, .011, dark)
    rail(shell, edge.map(p => p.clone().add(vec(0, -.009, .007))), .002, steel)
    box(gap, .24, deck - .127, z + .043, .844, .221, .041, .019)
    vent(sideX, vy, vz, .136, .047)
    for (const sign of [-1, 1]) vent(sign * .073, deck - .034, vz + .012, .135, .035, false)
    box(gap, 0, deck - .033, vz + .024, .025, .036, .01, .001)
    const red = solid('#f34a41')
    bar([[-.007,deck-.04,vz+.03],[0,deck-.026,vz+.03],[.007,deck-.04,vz+.03],[-.007,deck-.04,vz+.03]],.001,red)
    screen(-.018, deck - .142, z + .081, .253, .141)
    box(steel, -.018, deck - .277, z + .101, .251, .114, .035)
    box(gap, -.018, deck - .277, z + .108, .243, .106, .033)
    for (const sign of [-1, 1]) {
      box(light, -.018 + sign * .076, deck - .25, z + .126, .041, .003, .004)
      for (let i = 0; i < 4; i++)
        box(steel, -.018 + sign * (.026 + i * .024), deck - .281, z + .126, .016, .015, .003)
    }
    box(light, .245, deck - .063, vz+.014, .796, .002, .003)
    box(metal, .245, deck - .059, vz+.012, .798, .004, .005)
    box(light, sideX, vy-.039, vz+.003, .177, .002, .004)
  } else if (honda) {
    // 2007 black cabin. Both switch pods belong to the driver's binnacle.
    // The stereo is behind a flip-down cover, leaving the upper dash clear.
    const l = x - 0.282, r = x + 0.282
    for (const X of [l, r]) {
      box(pad, X, deck - 0.112, vz - 0.036, 0.147, 0.303, 0.113, 0.041)
      box(gap, X, deck - 0.139, vz + 0.016, 0.118, 0.202, 0.032, 0.014)
      roundVent(X, deck - 0.025, vz + 0.037, 0.046)
    }
    const Z = vz + 0.038
    for (let i = 0; i < 3; i++) {
      const Y = deck - 0.092 - i * 0.032
      box(steel, l - 0.021, Y, Z, 0.054, 0.026, 0.021, 0.005)
      box(thread, l - 0.021, Y, Z + 0.011, 0.021, 0.003, 0.002, 0)
    }
    box(pad, l + 0.028, deck - 0.124, Z, 0.028, 0.087, 0.025, 0.01)
    for (const k of [-1, 1]) box(metal, l + 0.028, deck - 0.124 + k * 0.03, Z + 0.014, 0.011, 0.002, 0.003, 0)
    box(metal, l + 0.028, deck - 0.094, Z + 0.014, 0.002, 0.011, 0.003, 0)
    const startY = deck - 0.204
    circle(l, startY, Z + 0.01, 0.024, 0.004, metal)
    mesh(shell, new T.CircleGeometry(0.023, 32), solid('#d31822'), vec(l, startY, Z + 0.011))
    // Upper mode selector, lower temperature and the vertical fan rocker.
    for (const level of [0.112, 0.187]) {
      const X = r + 0.018, Y = deck - level
      rotary(X, Y, Z + 0.007, 0.024)
      for (let i = -3; i <= 3; i++) {
        if (!i) continue
        const a = 0.67 * i
        box(i === 3 && level > 0.15 ? light : thread, X + 0.018 * Math.sin(a), Y + 0.018 * Math.cos(a), Z + 0.023, 0.0025, 0.003, 0.002, 0)
      }
    }
    box(steel, r - 0.033, deck - 0.148, Z, 0.026, 0.109, 0.022)
    for (let j=0; j<6; j++) box(pad, r - 0.033, deck - 0.116 - j*0.012, Z + 0.012, 0.013, 0.005, 0.004, 0)
    vent(0.139, deck - 0.068, vz - 0.005, 0.212, 0.047, false)
    box(gap, 0.126, deck - 0.194, vz, 0.216, 0.137, 0.044, 0.015)
    box(steel, 0.126, deck - 0.192, vz + 0.022, 0.203, 0.117, 0.017, 0.008)
    box(dark, 0.126, deck - 0.147, vz + 0.031, 0.064, 0.008, 0.006, 0.002)
    const badge = document.createElement('canvas')
    badge.width = 384
    badge.height = 192
    const ctx = badge.getContext('2d')!
    ctx.textAlign = 'center'
    ctx.fillStyle = '#cfd4df'
    ctx.font = 'italic 700 81px Arial'
    ctx.fillText('S2000', 192, 79)
    ctx.font = 'bold 38px Arial'
    ctx.fillStyle = '#fff7ef'
    ctx.fillText('ENGINE', 192, 139)
    ctx.fillText('START', 192, 179)
    const stamp = new T.CanvasTexture(badge)
    stamp.colorSpace = T.SRGBColorSpace
    const legends = new T.MeshBasicMaterial({ map: stamp, alphaTest: 0.25 })
    for (const engine of [false, true]) {
      const plate = new T.PlaneGeometry(engine ? 0.043 : 0.109, engine ? 0.02 : 0.027)
      const uv = plate.attributes.uv
      for (let i = 0; i < uv.count; i++) uv.setXY(i,
        engine ? 0.25 + uv.getX(i) * 0.5 : uv.getX(i),
        (engine ? 0 : 0.5) + uv.getY(i) * 0.5)
      mesh(shell, plate, legends, engine ? vec(l, startY, Z + 0.012) : vec(0.126, deck - 0.198, vz + 0.032))
    }
  } else if (mazda || id === 'frs') {
    const dialY = deck - (mazda ? 0.162 : 0.206)
    const Z = vz + 0.032
    if (mazda) {
      roundVent(sideX, vy + 0.009, vz, 0.051)
      roundVent(-0.099, vy + 0.009, vz, 0.051)
      screen(0.042, deck + 0.048, z + 0.076, 0.198, 0.115)
      // Slim passenger slot and hazard key beneath the freestanding screen.
      box(dark, 0.195, vy + 0.012, vz - 0.009, 0.453, 0.069, 0.046, 0.019)
      vent(0.202, vy + 0.012, vz + 0.008, 0.327, 0.037, false)
      box(steel, 0.005, vy + 0.011, vz + 0.02, 0.044, 0.04, 0.015)
      bar([[-0.006,vy+0.005,vz+0.03],[0.005,vy+0.022,vz+0.03],[0.016,vy+0.005,vz+0.03],[-0.006,vy+0.005,vz+0.03]], 0.0017, light)
      box(thread, 0.199, deck - 0.093, vz + 0.01, 0.421, 0.004, 0.004, 0)
      box(dark, 0.042, dialY, vz, 0.271, 0.108, 0.062, 0.036)
    } else {
      roundVent(sideX, vy, vz, 0.052)
      box(steel, 0, deck - 0.127, vz - 0.021, 0.304, 0.318, 0.062, 0.026)
      box(dark, 0, deck - 0.122, vz - 0.01, 0.282, 0.307, 0.059, 0.023)
      for (const sign of [-1, 1]) vent(sign * 0.068, deck - 0.013, vz + 0.024, 0.115, 0.053, false)
      box(gap, 0, deck - 0.099, Z, 0.237, 0.095, 0.022)
      box(steel, 0.022, deck - 0.088, Z + 0.011, 0.16, 0.044, 0.005, 0)
      box(pad, 0.022, deck - 0.088, Z + 0.014, 0.155, 0.04, 0.004, 0)
      box(light, 0.022, deck - 0.087, Z + 0.017, 0.079, 0.004, 0.002, 0)
      rotary(-0.083, deck - 0.101, Z + 0.013, 0.023)
      for (let i = -3; i <= 3; i++) box(steel, 0.022 + 0.023*i, deck - 0.128, Z + 0.012, 0.019, 0.012, 0.006, 0.002)
    }
    for (const i of [-1, 0, 1]) {
      const X = (mazda ? 0.042 : 0) + i * 0.082
      rotary(X, dialY, Z + 0.01, 0.032)
      circle(X, dialY, Z + 0.026, 0.027, 0.002, steel)
      for (let j = -3; j <= 3; j++) {
        if (!j) continue
        const a = j * 0.69
        box(metal, X + 0.021 * Math.sin(a), dialY + 0.021 * Math.cos(a), Z + 0.026, 0.003, 0.003, 0.002, 0)
      }
    }
  } else {
    const nav = id === 'e90'
    vent(sideX, vy, vz, 0.109, 0.061)
    if (nav) {
      box(pad, 0, deck - 0.005, z - 0.011, 0.312, 0.185, 0.172, 0.056)
      screen(0, deck + 0.013, z + 0.078, 0.249, 0.117)
    }
    const level = deck - (id === 'e90' ? 0.108 : 0.043)
    for (const sign of [-1, 1]) vent(sign * 0.071, level, vz, 0.118, 0.057)
    box(dark, 0, level, z + 0.071, 0.021, 0.053, 0.021)
    box(light, 0, level + 0.01, z + 0.083, 0.011, 0.01, 0.003)
    if (!nav) {
      box(gap, 0, level - 0.092, vz, 0.23, 0.058, 0.021)
      box(light, 0, level - 0.085, vz + 0.012, 0.132, 0.009, 0.003)
      for (const sign of [-1, 1]) rotary(sign * 0.094, level - 0.092, vz + 0.021, 0.016)
    }
    for (const i of [-1, 1]) rotary(i * 0.082, level - 0.17, vz + 0.034, 0.023)
  }

  const sport = honda || mazda || id === 'frs'
  const bodyPaint = sport ? matte(d.spec.color) : pad
  const mirror = sport ? finishes(d).glass : undefined
  const doorPaint = mazda ? bodyPaint : pad
  const performanceMirror = id === 'z06' || id === 'evo9' ? performanceMirrors(shell, dark, id === 'evo9') : null
  const edgeWidth = boxy ? 0.922 : 0.892
  for (const s of [-1, 1]) {
    // Physical A-pillars rise from the cowl to the exterior roof header.
    const base = vec(s * W * edgeWidth, waist - 0.021, cowl + 0.121)
    const edge = vec(s * W * d.roofWidth, H - (open ? 0.085 : 0.064), header + (nsx ? 0.15 : 0.063))
    const points = steps(15).map((t) =>
      base
        .clone()
        .lerp(edge, t)
        .add(vec(0, 0.018 * Math.sin(t * Math.PI), -0.029 * Math.sin(t * Math.PI))),
    )
    rail(shell, points, nsx ? .032 : open ? 0.038 : tall ? 0.064 : 0.052, dark)
    rail(
      shell,
      points.map((p) => p.clone().add(vec(-s * 0.017, -0.002, 0.015))),
      nsx ? .022 : open ? 0.026 : tall ? 0.054 : 0.043,
      pad,
    )
    box(dark, s * W * 0.931, waist - 0.18, aft - 0.36, 0.134, 0.396, 1.208, 0.053)
    bar(
      [
        [base.x, waist, cowl + 0.059],
        [s * W * 0.888, waist, z],
        [s * W * 0.89, waist + 0.025, aft + 0.218],
      ],
      0.037,
      doorPaint,
    )
    bar(
      [
        [s * W * 0.872, waist - 0.095, z - 0.12],
        [s * W * 0.847, waist - 0.089, aft - 0.4],
        [s * W * 0.852, waist - 0.085, aft],
      ],
      nsx ? .006 : 0.012,
      nsx ? pad : metal,
    )
    if (id === 'gt310') continue // gt310Dash includes its own mirrors and wipers.
    if (id === 'sti04') continue // sti04Dash includes its own mirrors and wipers.
    const outer = s * W * 1.055
    bar(
      [
        [base.x, waist, base.z],
        [outer, waist + 0.086, base.z + 0.071],
      ],
      0.021,
      dark,
    )
    if (mirror) {
      // A convex insert sampling the game's sky shader. This is decorative
      // glass, with no second scene render or simulated following vehicles.
      const exponent = honda ? 0.79 : mazda ? 0.86 : 0.66
      const curve = (u: number) => Math.sign(u) * Math.abs(u) ** exponent
      const loop = (a: number, scale: number, depth: number) => {
        const p = curve(Math.cos(a)) * scale, q = curve(Math.sin(a)) * scale
        return vec(outer + s * p * (mazda ? 0.098 : 0.108),
          waist + 0.114 + (0.059 - 0.006*p)*q + (honda ? 0.004 : 0.009)*p,
          base.z + 0.126 + 0.022*p + depth)
      }
      const around = steps(32, 0, 2*Math.PI)
      patch(shell, mazda ? dark : bodyPaint, around, 7, (a,t) =>
        loop(a, 0.02 + Math.sin(1.76*t), -0.078*Math.cos(t*Math.PI/2)))
      patch(shell, gap, around, 2, (a,t) => loop(a, 0.02 + Math.sin(1.76) - 0.13 * t, t * 0.006))
      const lens = patch(shell, mirror, around, 5, (a,t) => loop(a, 0.89*t+0.001, 0.006 + 0.006*(1-t*t)))
      if (s < 0) reflect = driverMirror(root, lens, loop(0, 0, 0.012), 0.19, liveMirror)
    } else if (performanceMirror) {
      const lens = performanceMirror(s, vec(outer, waist + 0.114, base.z + 0.128))
      if (s < 0 && lens) reflect = driverMirror(root, lens, vec(outer, waist + 0.114, base.z + 0.139), 0.19, liveMirror)
    } else if (nsx) {
      const angles = steps(24, 0, 2 * Math.PI)
      const pod = (a: number, t: number, depth = 0) => {
        const soft = (q: number) => Math.sign(q) * Math.abs(q) ** 0.73
        const u = t * soft(Math.cos(a))
        return vec(outer + s * 0.112 * u, waist + 0.107 + 0.058 * t * soft(Math.sin(a)) + 0.008 * u,
          base.z + 0.13 + 0.028 * u + depth)
      }
      patch(shell, matte(d.spec.color), angles, 7, (a, t) => pod(a, Math.sqrt(1 - (1 - t) ** 2), -0.111 * (1 - t)))
      patch(shell, dark, angles, [0, 1], (a, t) => pod(a, t))
      const lens = patch(shell, steel, angles, [0, 0.88], (a, t) => pod(a, t, 0.004))
      if (s < 0) reflect = driverMirror(root, lens, pod(0, 0, 0.004), 0.19, liveMirror)
    } else {
      box(dark, outer, waist + 0.114, base.z + 0.083, 0.233, 0.129, 0.086, 0.041)
      box(steel, outer, waist + 0.114, base.z + 0.13, 0.202, 0.104, 0.019, 0.009)
      if (s < 0) {
        const origin = vec(outer, waist + 0.114, base.z + 0.1405)
        const deco = steel.clone()
        deco.side = T.FrontSide
        const lens = mesh(shell, new T.PlaneGeometry(0.184, 0.086), deco, origin)
        reflect = driverMirror(root, lens, origin, 0.19, liveMirror)
      }
    }
    if (rivian || audi) {
      // Park the two blades at the windshield base, with their pivots
      // underneath the cowl trim rather than above the road sightline.
      const span = audi ? .22 : .268
      const blade = steps(10, -span, span).map(k =>
        vec(s * (span + .035) + k, waist + (audi ? .011 : .018) + .033 * k,
          cowl + .046 + .069 * (s * .31 + k) ** 2))
      rail(shell, blade, .005, dark)
      rail(shell, [blade[5], blade[7].clone().add(vec(0, -.009, .003)),
        blade[10].clone().add(vec(-.012, -.046, .016))], .004, dark)
      continue
    }
    const wiper = steps(12, -0.274, 0.274).map((k) =>
      vec(s * 0.304 + k, waist + 0.021 + 0.022 * (k + 0.24), cowl + 0.045 + 0.05 * (s * 0.31 + k) ** 2),
    )
    rail(shell, wiper, 0.007, dark)
  }
  const brow = nsx ? header + 0.086 : header
  bar(
    [
      [-W * d.roofWidth, H - 0.072, brow + 0.06],
      [0, H - 0.014, brow],
      [W * d.roofWidth, H - 0.072, brow + 0.06],
    ],
    nsx ? 0.026 : 0.042,
    dark,
  )
  if (!open) box(pad, 0, H + 0.014, (aft + brow) / 2 + 0.135, W * 1.74, 0.087, aft - brow + 0.27, 0.048)
  batch(shell)
  function update(car: Car) {
    rim.rotation.z = -car.wheel * (tall ? 15.9 : 13.72)
    const now = performance.now()
    if (map && now - lastUpload > 100) {
      map.needsUpdate = true
      lastUpload = now
    }
    panel.update(car)
  }
  return { root, update, reflect, angle: () => rim.rotation.z }
}
