import type { Batches } from './batch'
import type { Flat } from './ground'
import type { Lot, Terrain } from './map'
import type { Block } from './storefronts'
import { ranchFaces } from './ranchFaces'

// McCarthy Ranch, 172–182 Ranch Dr. Local U follows the 42.78 m lot
// frontage, positive V points into the parking field. Retain the original
// roof mesh, exterior collision, directory approaches and parking layout.
const yaw = 0.86947
const sand = '#dec4a0', cream = '#f1e3c7', stone = '#ab8c73', dark = '#463a3d'
const green = '#406652', glass = '#252839', copper = '#587568', red = '#b63139'

export function mccarthyRanch(batch: Batches, map: Terrain, lot: Lot, decor: Flat, block: Block) {
  const faces = ranchFaces(batch)
  const y = lot.base!
  function frame(x: number, z: number, a: number, base = y) {
    const c = Math.cos(a), s = Math.sin(a)
    const at = (u: number, v: number): [number, number] => [x + c * u + s * v, z - s * u + c * v]
    const add = batch.frame(x, base, z, a)
    function box(u: number, h: number, v: number, w: number, rise: number, d: number, color: string, lit = false) {
      add('box', u, h, v, w, rise, d, color, 0, lit)
    }
    function slope(u: number, h: number, v: number, w: number, d: number, drop: number, color: string) {
      const [px, pz] = at(u, v)
      const obj = batch.obj
      obj.position.set(px, base + h, pz)
      obj.rotation.set(0, a, 0)
      obj.rotateX(Math.atan2(drop, d))
      obj.scale.set(w, 0.098, Math.hypot(drop, d))
      batch.put('box', color)
    }
    function panel(name: Parameters<typeof faces.panel>[0], u: number, h: number, v: number, w: number, rise: number) {
      faces.panel(name, ...at(u, v), base + h, a, w, rise)
    }
    function bay(u: number, w: number, kind: 'glass' | 'doors' | 'dining' | 'blinds') {
      const door = kind === 'doors'
      const bottom = door ? map.height(...at(u, 0.43)) - base + 0.08 : 0.48
      const h = (3.25 + bottom) / 2
      box(u, h, 0.35, w, 3.38 - bottom, 0.15, glass)
      panel(kind, u, h, 0.437, w - 0.15, 3.25 - bottom)
      if (!door) box(u, 0.39, 0.391, w, 0.14, 0.19, stone)
      else {
        for (const k of [-1, 1]) box(u + k * 0.12, 1.18, 0.48, 0.038, 0.56, 0.075, cream)
      }
    }
    function awning(u: number, w: number, h: number, depth: number, cloth: string) {
      slope(u, h + 0.48, 0.32 + depth / 2, w, depth, 0.96, cloth)
      box(u, h - 0.06, depth + 0.32, w, 0.21, 0.077, cloth)
      box(u, h - 0.146, depth + 0.365, w, 0.019, 0.024, cream)
      box(u, h + 0.06, 0.62, w * 0.76, 0.051, 0.15, '#ffdd9c', true)
    }
    function pilaster(u: number) {
      box(u, 2.53, 0.327, 0.47, 6.35, 0.36, cream)
      box(u, 0.22, 0.36, 0.56, 1.89, 0.45, stone)
      box(u, 1.2, 0.36, 0.58, 0.12, 0.48, cream)
      box(u, 3.02, 0.511, 0.18, 0.53, 0.12, dark)
      box(u, 3.04, 0.578, 0.127, 0.33, 0.046, '#ffdb92', true)
    }
    function wall(w: number, end = false) {
      // Stagger the corner laps to avoid coincident cap and sill faces.
      const lap = end ? 0.021 : 0
      box(0, 2.78, 0.054, w, 7.02, 0.48, sand)
      box(0, -0.1 + lap, 0.239, w, 1.13, 0.22, stone)
      box(0, 6.04 + lap, 0.176, w, 0.24, 0.41, cream)
      box(0, 6.26 + lap, 0.078, w + 0.18, 0.19, 0.8, copper)
      box(0, 6.366 + lap, 0.075, w + 0.22, 0.056, 0.85, green)
      block(...at(0, 0.305), w, 0.61, a)
    }
    // Six shallow triangular parapets rising from the same coping.
    // USGS 3DEP 14759800, peak elevations relative to the building apron.
    function peak(u: number, top: number, color: string, cloth: string) {
      box(u, 5.12, 0.242, 8.53, 2.48, 0.72, color)
      add('gable', u, 6.32, 0.214, 0.77, top - 6.32, 8.61, color, Math.PI / 2)
      box(u, 6.32, 0.557, 8.49, 0.1, 0.156, color)
      for (const k of [-1, 1]) {
        const obj = batch.obj
        const [px, pz] = at(u + k * 2.2, 0.231)
        obj.position.set(px, base + (top + 6.32) * 0.5, pz)
        obj.rotation.set(0, a, -k * Math.atan2(top - 6.32, 4.4))
        obj.scale.set(Math.hypot(4.4, top - 6.32) + 0.11, 0.195, 0.974)
        batch.put('box', green)
        pilaster(u + k * 3.91)
      }
      box(u, 4.46, 0.575, 8.5, 0.124, 0.19, cream)
      awning(u, 6.93, 3.32, 1.18, cloth)
    }
    return { add, box, panel, at, bay, peak, awning, pilaster, wall }
  }
  const front = frame(-3168.65, 837.88, yaw)
  const rear = frame(...front.at(-0.08, -19.815), yaw + Math.PI)
  const left = frame(...front.at(-21.43, -9.91), yaw - Math.PI / 2)
  const right = frame(...front.at(21.35, -9.91), yaw + Math.PI / 2)
  for (const f of [front, rear]) f.wall(42.78)
  for (const f of [left, right]) f.wall(19.82, true)
  const grey = '#51535b'
  front.peak(-9.91, 8.09, red, grey)
  front.peak(11.44, 8.15, cream, green)
  rear.peak(10.02, 8.18, red, grey)
  rear.peak(-11.4, 8.1, cream, green)
  left.peak(-0.42, 8.2, red, grey)
  right.peak(0.95, 8.07, cream, green)

  // One 65 ft deep strip. Keep the narrower 18 ft 6 in bay between
  // the wireless store and deli, without restoring its obsolete sign.
  for (const u of [-20.94, -1.74, 4.06, 20.92]) front.pilaster(u)
  for (const [u, w, door] of [
    [-17.32, 6.22, 0], [-9.91, 7.3, 1], [-3.73, 3.2, 1],
    [1.1, 5.24, 1], [5.84, 2.91, 0], [11.44, 7.2, 1], [18.12, 4.83, 0],
  ]) {
    const width = (w - 2.34 * door) / (door ? 2 : 1)
    const tint = u < -6 ? 'glass' : u < 0 ? 'blinds' : 'dining'
    if (!door) front.bay(u, w, tint)
    else {
      front.bay(u, 2.3, 'doors')
      for (const k of [-1, 1]) front.bay(u + (1.17 + width / 2) * k, width, tint)
      decor.lights.push([...front.at(u, 1), 3.17])
    }
  }
  front.awning(-17.32, 6.18, 3.07, 0.69, grey)
  front.awning(18.09, 5.01, 3.07, 0.72, green)
  front.awning(1.11, 5.23, 2.89, 0.94, green)
  front.box(1.14, 5.04, 0.347, 5.11, 1.71, 0.19, green)
  front.panel('sandwich', 1.14, 5.04, 0.467, 4.94, 1.38)
  front.panel('leaf', 11.44, 5.63, 0.641, 7.29, 1.96)
  // Only the front gable is documented. The permit gives no side or rear positions.
  front.panel('verizon', -9.91, 5.61, 0.643, 6.18, 1.67)

  for (const f of [left, right, rear]) {
    for (const u of f === rear ? [-16.9, -11.4, -5.55, 4.17, 10.02, 16.61] : [-6.91, 0.12, 6.82])
      f.bay(u, f === rear ? 4.44 : 3.64, f === left ? 'glass' : 'blinds')
  }
  for (const u of [-21.08, 0, 21.08]) rear.pilaster(u)
  for (const f of [left, right]) for (const u of [-8.99, 8.99]) f.pilaster(u)
  // Follow the slope with shallow joints, pulling the raised walk in
  // behind the first row. No change to the striped or accessible spaces.
  for (let j = 0; j < 18; j++) {
    const u = (j - 8.5) * 2.37
    const depth = j === 9 || j === 10 ? 1.77 : j >= 11 && j <= 14 ? 2.17 : j === 15 ? 1.46 : 1
    const floor = map.height(...front.at(u, depth / 2)) - y
    front.box(u, floor - 0.117, depth / 2, 2.35, 0.38, depth, '#c4b4a2')
  }
  for (const u of [-17, -9.9, -3.7, 1.1, 11.44, 17.5])
    decor.shadows.push([...front.at(u, 0.41), 0.9, -yaw, 2.7])

  // The two covered tables and two smaller settings stop short
  // of the parking polygon. Leave the two restaurant doors clear.
  function table(u: number, v: number, shade = false) {
    const [x, z] = front.at(u, v)
    const floor = map.height(x, z) - y + 0.079
    const add = front.add
    add('cylinder', u, floor + 0.36, v, 0.085, 0.77, 0.085, dark)
    add('cylinder', u, floor + 0.76, v, 0.73, 0.071, 0.73, '#c29965')
    for (const k of [-1, 1]) {
      const offset = u + k * 0.56
      front.box(offset, floor + 0.436, v, 0.376, 0.065, 0.435, dark)
      front.box(offset + k * 0.16, floor + 0.67, v, 0.065, 0.41, 0.43, '#875945')
      for (const side of [-1, 1])
        front.box(offset, floor + 0.225, v + 0.17 * side, 0.29, 0.46, 0.041, dark)
    }
    if (shade) {
      add('cylinder', u, floor + 1.41, v, 0.045, 1.47, 0.045, dark)
      add('hip', u, floor + 2.02, v, 1.69, 0.39, 1.58, '#ad5e3f')
      front.box(u, floor + 1.996, v, 1.7, 0.095, 1.58, '#8b4531')
    }
    block(x, z, 1.56, 0.78, yaw)
    decor.shadows.push([x, z, 0.74])
  }
  table(3.29, 1.26, true)
  table(6, 1.48, true)
  table(8.49, 1.48)
  table(14.32, 1.41)
  for (const u of [4.54, 9.58, 13.25]) {
    const [x, z] = front.at(u, 1.21)
    const h = map.height(x, z) - y
    front.add('cylinder', u, h + 0.26, 1.21, 0.49, 0.5, 0.49, '#af6348')
    front.add('cylinder', u, h + 0.5, 1.21, 0.55, 0.09, 0.55, '#da8a60')
    batch.shape('shrub0', x, y + h + 0.49, z, 0.39, 0.59, 0.4, '#c0d78a')
    block(x, z, 0.54, 0.54, yaw)
  }

  // Small two-sided address monument on the slope at the southwest
  // end. Estimated from the narrow, 2.6 m-wide return cluster.
  const [mx, mz] = front.at(-41.15, -22.26)
  const a = -0.387, grade = map.height(mx, mz)
  const m = frame(mx, mz, a, grade)
  block(mx, mz, 2.86, 1.02, a)
  m.box(0, -0.156, 0, 2.86, 0.96, 1.02, stone)
  m.box(0, 0.37, 0, 2.78, 0.104, 0.89, cream)
  m.box(0, 1.402, 0, 2.43, 2.03, 0.569, dark)
  m.box(0, 2.443, 0, 2.65, 0.104, 0.81, cream)
  m.box(0, 2.541, 0, 2.74, 0.102, 0.84, green)
  for (const k of [-1, 1]) {
    m.box(k * 1.177, 1.36, 0, 0.217, 2.1, 0.742, sand)
    m.box(k * 1.177, 2.315, 0, 0.276, 0.104, 0.81, copper)
    const [x, z] = m.at(k * 1.7, 0)
    batch.shape('shrub0', x, map.height(x, z) - 0.08, z, 0.73, 0.67, 0.69, '#e7df9a', a)
  }
  // The opposite face is not legible in the source photography.
  m.panel('cabinet', 0, 1.42, 0.302, 2.125, 1.84)
  for (const u of [-1.25, -0.5, 0.25, 1]) {
    const [x, z] = m.at(u, 0.71)
    batch.shape('shrub0', x, map.height(x, z) - 0.03, z, 0.57, 0.29, 0.36, '#dcd381', a)
  }
  decor.shadows.push([mx, mz, 0.82, -a, 1.55])
  faces.finish()
}
