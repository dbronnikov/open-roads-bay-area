import type { Batches } from './batch'
import type { Flat } from './ground'
import type { Terrain, Lot } from './map'
import { jainBhawan } from './jainBhawan'
import { sign } from './signs'
import { parkedCar } from './parkingProps'
import { panel, windowArt, type Shop } from './mainStreetArt'

// South Main, from Sinnott Lane to just beyond Corning Avenue. Local +u
// follows a wall to the viewer's right. +v extends out into the forecourt.
type Block = (x: number, z: number, w: number, d: number, yaw: number) => void
const ink = '#29283b',
  trim = '#f4e4c9',
  brass = '#eeb469',
  rubber = '#24212e',
  light = '#ffedbd',
  blue = '#214985',
  red = '#a73839',
  pine = '#225054',
  concrete = '#b9ac9e'

function wallFrame(lot: Lot, start: number, end: number) {
  const ring = lot.plan ?? lot.ring
  const [ax, az] = ring[start],
    [bx, bz] = ring[end]
  const x = (ax + bx) / 2,
    z = (az + bz) / 2
  const w = Math.hypot(bx - ax, bz - az),
    yaw = Math.atan2(az - bz, bx - ax)
  const c = Math.cos(yaw),
    s = Math.sin(yaw)
  const point = (u: number, v: number): [number, number] => [x + c * u + s * v, z - s * u + c * v]
  return { x, z, w, yaw, point }
}

// Decline a refreshed footprint if the source order or the dimensions change.
// The regular building generator remains the fallback for named suites.
function frontage(b: Lot): Shop | undefined {
  if (b.osmId !== 1202989602 && b.osmId !== 1202989603 && b.osmId !== 1445305798) return
  if (b.omitted || b.custom || b.suites?.length) return
  const ring = b.plan ?? b.ring
  const spa = b.osmId === 1445305798
  if (ring.length !== (spa ? 8 : 4)) return
  const { x, z, w, yaw } = wallFrame(b, spa ? 5 : 0, spa ? 4 : 3)
  const fits = (a: number, p: number, width: number) =>
    Math.hypot(x - a, z - p) < 1 && Math.abs(w - width) < 0.5 && Math.sin(yaw) < -0.94
  if (spa && fits(-1821.7, 1205.41, 30.92)) return 'spa'
  if (b.osmId === 1202989602 && fits(-1881.53, 1033.83, 14.89)) return 'tires'
  if (b.osmId === 1202989603 && fits(-1854.63, 1171.82, 10.78)) return 'joes'
}

function wall(batch: Batches, map: Terrain, lot: Lot, decor: Flat, block: Block, start: number, end: number) {
  const { x, z, w, yaw, point } = wallFrame(lot, start, end)
  const y = map.height(x, z)
  const add = batch.frame(x, y, z, yaw)
  const box = (
    u: number,
    h: number,
    v: number,
    width: number,
    rise: number,
    depth: number,
    color: string,
    lit = false,
  ) => add('box', u, h, v, width, rise, depth, color, 0, lit)
  function solid(u: number, v: number, width: number, depth: number) {
    block(...point(u, v), width, depth, yaw)
  }
  function ground(u: number, v: number, width: number, depth: number, color: string) {
    const [a, b] = point(u, v)
    decor.paving.push({ x: a, z: b, w: width, d: depth, color, yaw: -yaw })
  }
  // Faded lines ride just above the same terrain grid as the new paving.
  function stripe(u: number, v: number, width: number, depth: number, color: string) {
    const n = Math.ceil(Math.max(width, depth) / 1.5),
      line = Math.min(width, depth)
    function vertex(t: number) {
      const [a, b] = point(u + (width > depth ? width * t : 0), v + (width > depth ? 0 : depth * t))
      return [a, map.height(a, b) - line * 0.32, b]
    }
    for (let j = 0; j < n; j++) batch.beam(vertex(j / n - 0.5), vertex((j + 1) / n - 0.5), line, color, 'box')
  }
  function car(u: number, v: number, seed: number) {
    parkedCar(batch, map, decor, ...point(u, v), -yaw + (seed % 2) * Math.PI, seed)
    solid(u, v, 1.88, 4.6)
  }
  function label(
    u: number,
    h: number,
    v: number,
    width: number,
    rise: number,
    text: string,
    bg: string,
    fg = trim,
  ) {
    const [a, b] = point(u, v)
    sign(batch, a, y + h, b, yaw, width, rise, text, bg, fg, 'bold', false)
  }
  // Address and occupancy records do not establish any business mark.
  function lightPool(u: number, v: number, r: number) {
    decor.lights.push([...point(u, v), r])
  }
  function entry(u: number, number: string, frame: string) {
    // Pair of recessed doors, kick plates, overhead transom and matching pull bars.
    const foot = map.height(...point(u, 0.68)) - y
    box(u, 1.28 + foot, 0.148, 2.44, 2.84, 0.26, ink)
    for (const f of [-1, 1]) {
      const m = u + f * 0.557
      box(m, 1.13 + foot, 0.29, 1.063, 2.23, 0.07, frame)
      box(m, 1.16 + foot, 0.335, 0.946, 1.98, 0.035, '#33465a', true)
      box(m, 1.86 + foot, 0.36, 0.944, 0.57, 0.019, '#806c6f', true)
      box(m, 1.55 + foot, 0.37, 1.01, 0.05, 0.055, frame)
      box(m, 0.15 + foot, 0.362, 1.02, 0.14, 0.061, '#989799')
      box(u + f * 0.154, 1.04 + foot, 0.427, 0.044, 0.61, 0.066, trim)
      for (const h of [0.79, 1.29]) box(u + f * 0.154, h + foot, 0.388, 0.05, 0.041, 0.11, trim)
      box(u + f * 1.25, 1.16 + foot, 0.41, 0.16, 3, 0.78, frame)
    }
    label(u, 2.46 + foot, 0.31, 1.67, 0.37, number, ink, light)
    box(u, foot - 0.09, 0.68, 2.38, 0.247, 0.71, '#564853')
  }
  function glazing(shop: Shop, u: number, width: number, n: number) {
    const [a, b] = point(u, 0.255)
    box(u, 1.49, 0.12, width + 0.19, 2.42, 0.25, ink)
    panel(batch, a, y + 1.49, b, yaw, width, 2.26, windowArt(shop), 512)
    for (let j = 1; j < n; j++) box(u + width * (j / n - 0.5), 1.47, 0.285, 0.073, 2.32, 0.115, ink)
    box(u, 2.16, 0.28, width, 0.069, 0.108, ink)
    box(u, 0.3, 0.302, width + 0.23, 0.13, 0.37, concrete)
  }
  function canopy(u: number, width: number, h: number, d: number, edge: string) {
    box(u, h, d / 2, width, 0.18, d, ink)
    box(u, h, d, width, 0.2, 0.09, edge)
    const lamps = Math.ceil(width / 3)
    for (let j = 0; j < lamps; j++) {
      const a = u + width * ((j + 0.5) / lamps - 0.5)
      box(a, h - 0.107, d - 0.23, 0.86, 0.05, 0.19, light, true)
    }
    decor.shadows.push([...point(u, 0.45), d * 0.74, -yaw, width * 0.49])
    lightPool(u, d, Math.min(4.3, width * 0.6))
  }
  function planter(u: number, v: number, width: number, depth: number) {
    const [a, b] = point(u, v)
    const base = map.height(a, b) - y
    box(u, base - 0.1, v, width, 0.87, depth, concrete)
    box(u, base + 0.34, v, width + 0.07, 0.1, depth + 0.06, trim)
    box(u, base + 0.39, v, width - 0.12, 0.06, depth - 0.13, '#483738')
    solid(u, v, width, depth)
    const n = Math.max(1, Math.floor(width / 0.7))
    for (let j = 0; j < n; j++) {
      const [px, pz] = point(u + width * ((j + 0.5) / n - 0.5), v)
      batch.shape(
        'shrub' + (j % 2),
        px,
        y + base + 0.35,
        pz,
        1,
        0.49 + 0.16 * (j % 3),
        depth * 0.97,
        '#f1ddb1',
        yaw + j,
      )
    }
    decor.shadows.push([a, b, depth * 0.65, -yaw, width * 0.5])
  }
  function post(u: number, v: number) {
    const foot = map.height(...point(u, v)) - y
    add('cylinder', u, foot + 0.4, v, 0.165, 1.04, 0.165, '#e2a637')
    add('cylinder', u, foot + 0.81, v, 0.17, 0.068, 0.17, light, 0, true)
    add('cylinder', u, foot + 0.055, v, 0.27, 0.18, 0.27, ink)
    solid(u, v, 0.22, 0.22)
  }
  function plinth(h: number, stucco: string, color: string) {
    box(0, h / 2 - 0.3, 0.04, w, h + 0.6, 0.14, stucco)
    box(0, 0.02, 0.132, w, 1, 0.071, color)
    box(0, h, 0.09, w + 0.11, 0.13, 0.35, color)
    solid(0, 0.175, w, 0.35)
  }
  return {
    batch,
    map,
    decor,
    add,
    w,
    y,
    yaw,
    point,
    box,
    solid,
    ground,
    stripe,
    car,
    label,
    entry,
    glazing,
    canopy,
    planter,
    post,
    plinth,
    lightPool,
  }
}

type Wall = ReturnType<typeof wall>

function rack(f: Wall, u: number, v: number) {
  const { add, box, solid } = f
  const base = f.map.height(...f.point(u, v)) - f.y
  box(u, base + 0.073, v, 2.36, 0.22, 0.83, ink)
  for (const side of [-1, 1]) box(u + side * 1.1, base + 0.72, v, 0.075, 1.43, 0.073, '#9b9da4')
  for (let j = -1; j <= 1; j++)
    for (let k = 0; k < 5; k++) {
      const x = u + j * 0.723,
        h = base + 0.31 + k * 0.224
      add('cylinder', x, h, v, 0.705, 0.21, 0.705, rubber)
      add('cylinder', x, h + 0.031, v, 0.715, 0.032, 0.715, '#393643')
      if ((k + j) % 3 === 0) box(x, h, v + 0.35, 0.143, 0.104, 0.04, k === 1 ? brass : trim)
    }
  solid(u, v, 2.34, 0.84)
}

function serviceDoor(f: Wall, u: number, w: number, h: number, accent: string, open: boolean) {
  const { box } = f
  box(u, h * 0.5 - 0.13, 0.146, w + 0.32, h + 0.39, 0.28, ink)
  for (const k of [-1, 1]) {
    box(u + k * (w / 2 + 0.07), h * 0.5 - 0.12, 0.31, 0.117, h + 0.34, 0.235, '#a29b95')
    box(u + k * (w / 2 + 0.17), 0.37, 0.35, 0.125, 1.07, 0.19, accent)
  }
  if (open) {
    // The partly raised shutter exposes a lit workbench, tool chest and shelves.
    box(u, h * 0.47, 0.3, w, h * 0.94, 0.017, '#3b3743', true)
    box(u, h * 0.48, 0.316, w, 0.14, 0.02, accent, true)
    for (const side of [-1, 1]) {
      box(u + side * w * 0.33, h * 0.44, 0.36, 0.15, h * 0.82, 0.1, '#73778a')
      box(u + side * w * 0.21, h * 0.864, 0.435, w * 0.28, 0.057, 0.13, '#e6f6ff', true)
    }
    box(u - 0.15, 0.4, 0.42, w * 0.47, 0.81, 0.24, '#962b35')
    for (let j = 0; j < 5; j++) box(u - 0.15, 0.16 + j * 0.13, 0.55, w * 0.4, 0.037, 0.055, '#c9aeb2')
    box(u, 1.04, 0.49, w * 0.55, 0.1, 0.43, '#b8aba5')
    for (let i = 0; i < 8; i++) {
      const x = u + (i - 3.5) * 0.21,
        h = 0.22 + 0.07 * (i % 3)
      box(x, 1.09 + h * 0.5, 0.47, 0.135, h, 0.14, [blue, red, brass, trim][i % 4])
      box(x, 1.11 + h, 0.47, 0.081, 0.056, 0.081, ink)
    }
    // Pegboard, hanging spanners and a ledge light seen through the shutter.
    box(u, 1.99, 0.336, w * 0.51, 0.72, 0.065, '#262836')
    for (let i = -4; i <= 4; i++) {
      const x = u + i * 0.232,
        h = 0.26 + (i + 4) * 0.031
      box(x, 2.21 - h / 2, 0.39, 0.046, h, 0.04, '#c5c6c8')
      box(x, 2.18, 0.391, 0.106, 0.067, 0.042, '#bbbcc0')
    }
    box(u, 2.38, 0.451, w * 0.51, 0.06, 0.28, '#f1ecd5', true)
  }
  const bottom = open ? h * 0.902 : -0.18
  box(u, (h + bottom) / 2, 0.32, w, h - bottom, 0.045, '#cac6ba')
  for (let k = h - 0.19; k > bottom; k -= 0.25) box(u, k, 0.35, w, 0.038, 0.036, '#87808a')
  if (!open) {
    for (let i = 0; i < 4; i++) {
      const x = u + (i - 1.5) * w * 0.211
      box(x, h * 0.633, 0.38, w * 0.18, 0.41, 0.051, ink)
      box(x, h * 0.633, 0.414, w * 0.16, 0.318, 0.03, '#617188', true)
    }
  }
  box(u, h + 0.17, 0.45, w + 0.53, 0.18, 0.69, accent)
  box(u, h + 0.096, 0.68, 1.37, 0.061, 0.19, light, true)
}

function workshop(side: Wall, tires: boolean) {
  const { box, w, post, ground, solid, label } = side
  const accent = tires ? blue : red
  side.plinth(4.32, '#dcd1bd', accent)
  const n = tires ? 6 : 5,
    pitch = (w - 5.5) / n
  for (let j = 0; j < n; j++) {
    const u = 5 + (j + 0.5) * pitch - w / 2
    serviceDoor(side, u, pitch - 0.96, 3.23, accent, j === 0 || (!tires && j === 2))
    box(u - pitch / 2, 1.95, 0.19, 0.28, 4.19, 0.31, trim)
    if (j === 0 || j === n - 1) post(u - pitch * 0.45, 1.19)
  }
  // Existing access lanes run outside these apron slabs.
  solid(0, 0.37, w, 0.73)
  ground(0, tires ? 5.59 : 1.91, w, tires ? 11.2 : 3.86, '#77747a')
  for (let i = 0; i < n; i++) ground(5 + i * pitch - w / 2, 1.37, 0.048, 2.75, '#625e65')
  const first = 2.53 - w / 2
  side.entry(first, tires ? '312  ·  1' : '400', accent)
  side.canopy(first, 4.62, 2.89, 1.4, accent)
  if (tires) {
    rack(side, first + 2.54, 1.13)
    // Faded edge of the row facing the bays, leaving the aisle open.
    ground(0, 13.1, w, 4.6, '#545465')
    for (let j = 0; j <= 13; j++) side.stripe(-18.2 + j * 2.8, 13.08, 0.109, 4.46, '#cbc2ac')
    side.stripe(0, 15.21, 36.4, 0.12, trim)
    for (const [i, j] of [1, 2, 5, 8, 11].entries()) side.car(-16.8 + j * 2.8, 13.02, 312 + i)
    for (const u of [-19.3, 19.3]) side.planter(u, 14.33, 1.32, 1.63)
  } else {
  }
}

function tireOutlet(f: Wall) {
  const { box, w, canopy, ground, glazing, entry, post } = f
  f.plinth(4.47, '#e8e2ce', blue)
  ground(0, 2.5, w, 5.16, '#a89c91')
  for (let i = -6; i <= 6; i += 2) ground(i, 2, 0.037, 3.95, '#867b78')
  for (const u of [-7.14, -2.99, 1.57, 7.13]) {
    box(u, 1.89, 0.24, 0.41, 4.52, 0.42, trim)
    box(u, 0.13, 0.29, 0.43, 1.23, 0.43, blue)
    box(u, 0.84, 0.285, 0.43, 0.078, 0.44, brass)
  }
  serviceDoor(f, -5.06, 3.17, 2.87, blue, false)
  glazing('tires', -0.7, 3.91, 3)
  glazing('tires', 5.79, 2, 2)
  entry(3.27, '312  ·  1', blue)
  canopy(2.03, 9.89, 2.87, 1.39, blue)
  box(0, 3.78, 0.18, w, 0.99, 0.214, blue)
  box(0, 4.39, 0.24, w, 0.1, 0.19, '#ffce45', true)
  post(-6.82, 0.82)
  post(-3.29, 0.82)
  rack(f, -0.94, 0.92)
  f.planter(6.38, 0.98, 1.52, 0.81)
  f.solid(0.08, 0.38, w - 0.52, 0.74)
}

function joes(f: Wall) {
  const { w, box, canopy, ground, glazing, entry } = f
  f.plinth(4.7, '#ede0c0', '#534248')
  ground(0, 1.94, w + 0.28, 4.21, '#b8a99b')
  // Horizontal painted courses wrap the office, with room below the sign
  // for a shallow sheet-metal hood and its exposed steel stays.
  for (const y of [0.67, 0.82]) box(0, y, 0.159, w, 0.071, 0.144, red)
  for (const u of [-5.14, 5.14]) {
    box(u, 1.83, 0.25, 0.43, 4.78, 0.44, trim)
    box(u, 1.97, 0.5, 0.26, 2.14, 0.12, red)
    box(u, 2.11, 0.59, 0.153, 0.66, 0.12, light, true)
    box(u, 2.47, 0.59, 0.23, 0.08, 0.19, ink)
    box(u, 1.75, 0.59, 0.23, 0.08, 0.19, ink)
  }
  glazing('joes', -1.99, 5.32, 4)
  entry(2.31, '400', ink)
  box(4.2, 1.65, 0.21, 0.93, 1.92, 0.22, ink)
  for (let i = 0; i < 9; i++) box(4.2, 0.88 + i * 0.177, 0.35, 0.86, 0.105, 0.1, '#96857f')
  canopy(0, w - 0.47, 2.99, 1.26, red)
  for (const u of [-4.5, 4.5]) {
    const [x, z] = f.point(u, 0.21),
      [a, b] = f.point(u, 1.21)
    f.batch.beam([x, f.y + 3.54, z], [a, f.y + 3.07, b], 0.045, ink)
  }

  f.planter(-3.34, 0.95, 2.91, 0.77)
  f.post(4.56, 0.94)
  f.solid(0, 0.36, w, 0.72)
}

function spa(f: Wall) {
  const { w, box, canopy, ground, glazing, entry, planter, solid } = f
  f.plinth(3.57, '#e1c7ab', '#8f715c')
  // The long forecourt steps back from Main. Keep the north driveway clear.
  ground(0, 13.56, w - 0.15, 20.2, '#565564')
  ground(0, 26.2, 11.88, 7.2, '#565564')
  ground(0, 1.73, w, 3.55, '#b9ac9c')
  for (let i = -7; i <= 7; i++) {
    const u = i * 2.04
    box(u, f.map.height(...f.point(u, 3.46)) - f.y - 0.052, 3.46, 2.038, 0.245, 0.23, '#e3d4bd')
  }
  for (let j = -5; j <= 5; j++) ground(j * 2.75, 1.76, 0.054, 3.3, '#958880')
  for (const fwd of [-1, 1]) {
    f.stripe(fwd * 2.14, 6.33, 0.125, 5.65, '#cfbe95')
    for (let j = 1; j <= 4; j++) f.stripe(fwd * (2.14 + 2.79 * j), 6.33, 0.13, 5.65, '#cfbe95')
    f.stripe(fwd * 7.73, 3.66, 11.28, 0.13, '#cfbe95')
    for (let j = 0; j < 4; j++) {
      const u = fwd * (3.54 + j * 2.79)
      const b = f.map.height(...f.point(u, 4.24)) - f.y
      box(u, b + 0.047, 4.24, 1.61, 0.146, 0.185, concrete)
      solid(u, 4.24, 1.61, 0.185)
      for (const s of [-1, 1]) box(u + s * 0.57, b + 0.125, 4.24, 0.22, 0.025, 0.204, brass)
    }
    box(fwd * 14.59, 1.88, 0.34, 1.56, 4.89, 0.81, '#e6d9c0')
    box(fwd * 14.59, 4.37, 0.46, 1.89, 0.21, 1.26, pine)
    for (let j = 0; j < 7; j++) {
      const u = fwd * (11.36 + j * 0.338)
      box(u, 1.57, 0.24, 0.215, 3.43, 0.44, '#87513e')
      box(u, 1.59, 0.475, 0.083, 3.29, 0.056, '#bb8256')
    }
    glazing('spa', fwd * 8.95, 3.98, 3)
    glazing('spa', fwd * 4.25, 4.49, 3)
    planter(fwd * 12.55, 1.25, 3.3, 1.54)
    planter(fwd * 6.73, 1.12, 1.6, 0.97)
    for (const u of [1.61, 6.71, 11.13]) {
      box(fwd * u, 1.61, 0.285, 0.36, 3.79, 0.67, '#efd8ab')
      box(fwd * u, 1.79, 0.65, 0.24, 0.85, 0.15, pine)
      box(fwd * u, 1.8, 0.74, 0.16, 0.64, 0.06, light, true)
    }
    // Curbs and planted beds follow the outer parking boundary.
    for (const v of [6.3, 10.9, 15.5]) planter(fwd * 14.68, v, 1.23, 4.47)
    // Curb returns either side of the opening in the South Main sidewalk.
    for (const x of [7.54, 10.62, 13.7]) {
      const a = fwd * x
      box(a, f.map.height(...f.point(a, 23.61)) - f.y - 0.06, 23.61, 3.07, 0.38, 0.25, concrete)
    }
  }
  f.car(-9.12, 6.85, 412)
  f.car(11.91, 6.85, 415)
  // The wheel stops and walk terminate the paved area at the front door.
  solid(0, 3.51, w - 0.48, 0.23)
  entry(0, '412', pine)
  canopy(0, 27.55, 2.95, 1.94, pine)
  box(0, 3.68, 0.23, 15.6, 1.56, 0.48, '#dcb487')
  box(0, 4.48, 0.27, 16, 0.16, 0.88, pine)
  solid(0, 0.445, w, 0.91)
  // Low monument facing Main, behind the sidewalk and outside the curb cut.
  const u = 10.76,
    v = 24.85,
    base = f.map.height(...f.point(u, v)) - f.y
  planter(u, v, 4.92, 1.66)
  box(u, base + 1.53, v, 4.49, 1.39, 0.52, '#e9d4a9')
  box(u, base + 2.28, v, 4.74, 0.146, 0.75, pine)
  for (const k of [-1, 1]) box(u + k * 1.64, base + 0.6, v, 0.32, 1.2, 0.45, pine)
  f.label(u, base + 1.06, v + 0.291, 1.21, 0.34, '412', pine, light)
  f.lightPool(u, v + 0.48, 2.7)
}

// Jain Bhawan replaces the complete fallback shell before the perimeter
// pass. The three storefronts below keep the baked roofs and replace trim.
export function southMain(batch: Batches, map: Terrain, b: Lot, decor: Flat, block: Block) {
  if (b.osmId === 743777611) return jainBhawan(batch, map, b, decor, block)
  const shop = frontage(b)
  if (!shop) return false
  const edge = (a: number, z: number) => wall(batch, map, b, decor, block, a, z)
  switch (shop) {
    case 'tires':
    case 'joes': {
      const tires = shop === 'tires'
      const front = edge(0, 3)
      if (tires) tireOutlet(front)
      else joes(front)
      workshop(edge(3, 2), tires)
      // High glazing on the narrow, non-customer side faces Sinnott Lane
      // or the neighboring lot. Avoid encroaching on either access road.
      const rear = edge(1, 0)
      rear.plinth(4.19, '#d6cabb', tires ? blue : red)
      for (let k = 0; k < 7; k++) {
        const u = rear.w * ((k + 0.5) / 7 - 0.5)
        rear.box(u, 2.87, 0.156, 3.84, 1.11, 0.084, ink)
        for (const j of [-1, 0, 1])
          rear.box(u + j * 1.24, 2.86, 0.212, 1.15, 0.94, 0.046, j ? '#58627c' : '#a78878', true)
      }
      return true
    }
    case 'spa': {
      spa(edge(5, 4))
      const rear = edge(1, 0)
      rear.plinth(3.84, '#d7bfa5', pine)
      for (const u of [-7.9, -2.6, 2.6, 7.9]) rear.glazing('spa', u, 3.76, 3)
      return true
    }
  }
}

// Register just the two missing aprons and their curb cuts once, before
// streaming. They add no network nodes, lane edges, parking rows or POIs.
// Coordinates follow the local wall frames above, including the offset
// from the storefront to the edge of the walkway.
export function mainStreetAprons(map: Terrain, lots: Lot[]) {
  const surfaces = map.parking?.surfaces
  if (!surfaces) return
  const apron = (b: Lot, start: number, end: number, bounds: Lot['ring']) => {
    const { point } = wallFrame(b, start, end)
    const p = bounds.map(([u, v]) => point(u, v))
    const xs = p.map((q) => q[0]),
      zs = p.map((q) => q[1])
    surfaces.add([p], Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs))
  }
  for (const b of lots) {
    const shop = frontage(b)
    if (shop === 'tires')
      apron(b, 3, 2, [
        [-29.3, 2.8],
        [-22, 2.8],
        [-22, 1.36],
        [21.74, 1.36],
        [21.74, 15.38],
        [-22, 15.38],
        [-22, 11.2],
        [-29.3, 11.2],
      ])
    if (shop === 'spa')
      apron(b, 5, 4, [
        [-13.87, 3.6],
        [13.87, 3.6],
        [13.87, 23.5],
        [5.94, 23.5],
        [5.94, 30.1],
        [-5.94, 30.1],
        [-5.94, 23.5],
        [-13.87, 23.5],
      ])
  }
}
