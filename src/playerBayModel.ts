import type { Batches } from './batch'

// Original detached workshop. Local +v runs from the apron to the bench.
// The left door as seen from the road (+u) is permanently closed.
export function playerBayModel(
  batch: Batches,
  point: (u: number, v: number) => [number, number],
  yaw: number,
  base: number,
) {
  const [x, z] = point(0, 0)
  const add = batch.frame(x, base, z, yaw)
  const cream = '#ffdfb3',
    clay = '#bd6547',
    ink = '#302c40',
    pine = '#2d585b'
  const mint = '#62ffe1',
    brass = '#e49a54',
    glow = '#ffdf9d'
  function box(u: number, y: number, v: number, w: number, h: number, d: number, c: string, lit = false) {
    add('box', u, y, v, w, h, d, c, 0, lit)
  }
  function slope(u: number, y: number, v: number, w: number, h: number, d: number, angle: number, c: string) {
    const [a, b] = point(u, v)
    const o = batch.obj
    o.position.set(a, base + y, b)
    o.rotation.set(0, yaw, angle, 'YXZ')
    o.scale.set(w, h, d)
    batch.put('box', c)
  }

  // The slab, full-height wall returns and lintel match the collision shell.
  // Layer the finish 6 mm above the physics plane and graded terrain.
  // Keeping the two opaque surfaces apart avoids flicker on the approach.
  const slab = 0.026
  box(2.2, slab - 0.45, 5.2, 11.2, 0.9, 10.4, '#78727a')
  for (const u of [-3.2, 3.2, 7.6]) {
    // Recess the glass and wall lining behind the inside edges of the two
    // door jambs to maintain the full six metres between the returns.
    const lining = u === 7.6 ? 0 : 0.08
    const centre = u + Math.sign(u) * lining * 0.5
    box(centre, 2.31, 5.2, 0.4 - lining, 3.18, 10.4, '#dfb483')
    box(centre, 0.36, 5.2, 0.4 - lining, 0.72, 10.4, '#796371')
    // Cedar trim, bronze lanterns and amber glass.
    box(u, 1.8, -0.049, 0.396, 3.57, 0.101, pine)
    box(u, 2.56, -0.14, 0.25, 0.58, 0.12, ink)
    box(u, 2.56, -0.195, 0.17, 0.43, 0.085, glow, true)
    box(u, 2.86, -0.16, 0.32, 0.08, 0.23, brass)
    if (u !== 7.6) {
      box(Math.sign(u) * 3.045, 1.8, 0.134, 0.09, 3.57, 0.28, pine)
      for (const y of [0.48, 0.79, 1.1]) {
        slope(u, y, -0.11, 0.34, 0.132, 0.028, Math.sign(u) * 0.5, brass)
      }
    }
  }
  box(2.2, 1.95, 10.19, 11.18, 3.9, 0.38, '#cb936b')
  box(2.2, 0.36, 10.39, 11.22, 0.72, 0.1, '#796371')
  // High windows keep the outside readable from both approaches.
  for (const side of [-1, 1]) {
    const end = 2.2 + 5.61 * side
    for (const v of [0.13, 10.22]) box(end, 1.9, v, 0.09, 3.78, 0.175, pine)
    for (const v of [2.66, 7.62]) {
      box(end, 2.62, v, 0.09, 1.02, 2.84, cream)
      box(end + side * 0.04, 2.62, v, 0.05, 0.868, 2.68, ink)
      for (const i of [-1, 0, 1]) {
        box(
          end + side * 0.07,
          2.62,
          v + i * 0.866,
          0.021,
          0.746,
          0.807,
          side < 0 ? glow : '#53808a',
          side < 0,
        )
      }
    }
    const rear = 2.2 + side * 2.78
    box(rear, 2.61, 10.407, 2.8, 0.96, 0.09, cream)
    box(rear, 2.61, 10.449, 2.65, 0.816, 0.036, ink)
    for (const i of [-1, 0, 1]) box(rear + i * 0.852, 2.61, 10.472, 0.798, 0.71, 0.027, glow, true)
  }
  box(2.2, 3.84, 5.2, 11.67, 0.17, 10.93, '#9e7c72')
  box(2.2, 3.65, 0.095, 11.2, 0.4, 0.46, pine)
  box(2.2, 3.85, -0.21, 11.71, 0.17, 0.12, cream)
  box(0, 3.6, -0.144, 5.99, 0.056, 0.035, mint, true)

  // A low mission tile roof, painted bargeboards and louvred attic vent.
  add('gable', 2.2, 3.9, 5.2, 10.4, 1.87, 11.2, '#aa6749', Math.PI / 2)
  const pitch = Math.atan2(1.87, 5.6),
    span = 5.84
  for (const side of [-1, 1]) {
    const u = 2.2 + (side * span) / 2
    slope(u, 4.929, 5.2, span / Math.cos(pitch), 0.175, 10.92, -side * pitch, clay)
    slope(u, 4.82, -0.205, span / Math.cos(pitch), 0.176, 0.176, -side * pitch, cream)
    box(2.2 + side * 5.82, 3.88, 5.2, 0.098, 0.17, 10.94, pine)
  }
  box(2.2, 5.91, 5.2, 0.27, 0.17, 10.95, '#934635')
  for (let i = 0; i < 7; i++) box(2.2, 4.12 + 0.22 * i, -0.009, 9.74 - 1.32 * i, 0.026, 0.024, '#884f44')
  box(2.2, 4.65, -0.046, 1.44, 0.69, 0.08, cream)
  box(2.2, 4.65, -0.091, 1.29, 0.555, 0.045, ink)
  for (let i = -1; i <= 1; i++) box(2.2, 4.65 + i * 0.144, -0.125, 1.24, 0.067, 0.051, pine)

  // Panelled shut door with a row of clerestory windows and a pull handle.
  box(5.4, 1.73, 0.088, 4, 3.46, 0.176, ink)
  for (let i = 0; i < 5; i++) {
    const y = 0.38 + i * 0.677
    box(5.4, y, -0.017, 3.96, 0.652, 0.044, '#8b998c')
    for (let j = 0; j < 4; j++) {
      const u = 3.97 + j * 0.955
      box(u, y, -0.048, 0.866, 0.455, 0.026, i === 4 ? ink : '#667877')
      box(u, y, -0.067, 0.775, 0.37, 0.026, i === 4 ? '#ffc98e' : '#99a493', i === 4)
    }
  }
  box(5.4, 0.72, -0.093, 0.38, 0.069, 0.092, ink)

  // Tracks and door sections stowed flat overhead. Even the light fittings
  // remain above the 3.45 m clear opening.
  box(0, 3.62, 1.85, 5.88, 0.1, 3.46, '#717280')
  for (let i = 0; i <= 5; i++) box(0, 3.545, 0.15 + i * 0.68, 5.8, 0.056, 0.066, '#49495b')
  for (const side of [-1, 1]) {
    box(side * 3.002, 3.55, 1.94, 0.18, 0.1, 3.86, ink)
    for (const v of [1.94, 5.25, 8.5]) {
      box(side * 1.74, 3.62, v, 0.44, 0.277, 1.6, ink)
      box(side * 1.74, 3.475, v, 0.346, 0.027, 1.47, '#fff1cb', true)
    }
    // Warm wall wash and a low stripe lead the eye to the far end.
    box(side * 3.07, 2.2, 5.1, 0.032, 2.9, 9.74, '#b57e5e', true)
    box(side * 3.06, 0.85, 5.1, 0.023, 1.64, 9.73, '#314858', true)
    box(side * 3.047, 1.55, 5.1, 0.02, 0.067, 9.73, brass, true)
    box(side * 3.06, 3.45, 5.1, 0.042, 0.23, 9.78, ink)
    if (side < 0) {
      // Sunset reflections on the inside face of the window glass.
      for (const v of [2.66, 7.62]) {
        box(-3.047, 2.62, v, 0.05, 1.02, 2.84, ink)
        for (const i of [-1, 0, 1]) {
          box(-3.022, 2.62, v + i * 0.892, 0.022, 0.85, 0.82, '#81506d', true)
          box(-3.012, 2.38, v + i * 0.892, 0.016, 0.37, 0.82, '#f39171', true)
        }
      }
    }
    // Painted stand-off lines and a pair of aiming marks at the car centre.
    box(side * 1.64, slab + 0.004, 4.47, 0.085, 0.009, 7.64, '#f0dba9', true)
    box(side * 1.94, slab + 0.005, 5, 0.51, 0.011, 0.151, mint, true)
    for (const v of [1.1, 1.78]) {
      add('box', side * 0.38, slab + 0.005, v, 0.882, 0.011, 0.135, mint, side * 0.47, true)
    }
  }
  box(0, slab + 0.004, 8.23, 3.28, 0.009, 0.14, '#f0dba9', true)
  box(0, slab + 0.004, 0.13, 5.95, 0.009, 0.115, '#4a424e', true)

  // Shallow relief on the far wall. Nothing projects farther than 17 cm.
  function relief(u: number, y: number, w: number, h: number, offset: number, color: string) {
    box(u, y, 10.005 - offset / 2, w, h, offset, color, true)
  }
  relief(0, 1.87, 5.98, 3.7, 0.017, '#213849')
  relief(0, 1.57, 5.96, 0.08, 0.031, brass)
  relief(0, 1.15, 5.6, 0.123, 0.165, '#eea666')
  for (const side of [-1, 1]) {
    const u = side * 1.83
    // Drawers, tool boards and upper cabinets.
    relief(u, 0.62, 1.76, 0.945, 0.124, side > 0 ? '#bd4640' : '#397577')
    for (let i = 0; i < 4; i++) {
      relief(u, 0.34 + i * 0.213, 1.61, 0.038, 0.15, ink)
      relief(u, 0.38 + i * 0.213, 0.79, 0.033, 0.165, cream)
    }
    relief(u, 1.87, 1.74, 1.17, 0.065, '#915337')
    relief(u, 2.84, 1.9, 0.75, 0.116, '#437374')
    relief(u, 2.84, 0.024, 0.75, 0.145, ink)
    for (const i of [-1, 1]) relief(u + i * 0.099, 2.71, 0.034, 0.247, 0.16, cream)
    relief(u, 2.429, 1.69, 0.051, 0.14, glow)
    for (let i = 0; i < 5; i++) {
      const a = u - 0.577 + i * 0.286
      if (side > 0) {
        // Silver spanners on hooks.
        relief(a, 1.91 + i * 0.055, 0.055, 0.63 - i * 0.11, 0.098, '#c9d4da')
        relief(a, 2.21, 0.144, 0.105, 0.111, '#e8dccd')
        relief(a, 2.25, 0.063, 0.074, 0.124, '#915337')
      } else {
        // Oil tins and a small parts shelf.
        relief(a, 1.841, 0.19, 0.446, 0.12, i % 2 ? '#d46239' : '#ecc463')
        relief(a, 2.098, 0.095, 0.072, 0.124, ink)
        relief(a, 1.895, 0.18, 0.083, 0.149, cream)
      }
    }
    if (side < 0) relief(u, 1.575, 1.62, 0.081, 0.165, '#dea261')
  }

  // Enamel bay number. Positive u is on the driver's left looking inward.
  relief(0, 2.23, 1.55, 1.52, 0.072, '#ec9a53')
  relief(0, 2.23, 1.42, 1.39, 0.092, '#243747')
  for (const u of [0.075, 0.505, -0.335]) relief(u, 2.23, 0.135, 0.87, 0.106, cream)
  for (const y of [1.847, 2.613]) relief(0.29, y, 0.438, 0.122, 0.108, cream)
  relief(-0.328, 1.847, 0.416, 0.122, 0.11, cream)
  relief(-0.246, 2.585, 0.207, 0.122, 0.11, cream)
}
