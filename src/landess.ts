import type { Batches } from './batch'
import type { Flat } from './ground'
import { landessArt, type Face } from './landessArt'
import type { Terrain } from './map'
import type { Block } from './storefronts'

// Landess, north of the two westbound curb cuts. Local +u runs right as
// viewed from the lot. +d projects out from the OSM shell. See the v17
// USGS 2020 tile 16009750 for the two tower peaks and the freestanding sign.
const plaster = '#fff3da', coping = '#e4ceac', clay = '#d18b55', sage = '#bbc18a'
const steel = '#506481', dark = '#2c303d', brass = '#ffcb46', light = '#ffe7b6'

function wall(batch: Batches, x: number, y: number, z: number, yaw: number) {
  const c = Math.cos(yaw), s = Math.sin(yaw)
  const pos = (u: number, d: number): [number, number] => [x + c * u + s * d, z - s * u + c * d]
  const add = batch.frame(x, y, z, yaw)
  function box(u: number, v: number, d: number, w: number, h: number, depth: number, color: string, lit = false) {
    add('box', u, v, d, w, h, depth, color, 0, lit)
  }
  function slope(u: number, v: number, d: number, w: number, rise: number, run: number, color: string) {
    const [a, b] = pos(u, d)
    const o = batch.obj
    o.position.set(a, y + v, b)
    o.rotation.set(Math.atan2(rise, run), yaw, 0, 'YXZ')
    o.scale.set(w, .095, Math.hypot(run, rise))
    batch.put('box', color)
  }
  return { box, add, slope, pos }
}

// The west-facing installation in the property gallery has Landess on
// the right. KartaView photo 354049433 (2019-01-27) shows the opposite
// face on the westbound approach. Move the plinth 2.4 m toward the road
// to clear the end of a generated v17 parking row.
function directory(batch: Batches, map: Terrain, art: ReturnType<typeof landessArt>, decor: Flat, block: Block) {
  const x = 689.27, z = 2194.7, yaw = -1.214, y = map.height(x, z)
  const { box, pos } = wall(batch, x, y, z, yaw)
  block(x, z, 4.36, 1.42, yaw)
  box(0, -.07, 0, 4.36, .44, 1.42, '#b8a595')
  box(-.16, 1.14, 0, 3.31, 2.06, .96, '#edac7b')
  for (let i = 0; i < 5; i++) box(1.27, .35 + .4*i, .05, .85, .39, 1.02, i % 2 ? '#937260' : '#b69580')
  box(0, 2.23, 0, 3.78, .25, 1.12, '#bb6742')
  box(-1.61, 4.96, 0, .49, 5.9, 1, '#efa874')
  box(.14, 5.07, 0, 3.08, 5.44, .69, '#835642')
  for (let i = 0; i < 8; i++) {
    box(.15, 2.735 + i * .63, 0, 3.12, .58, 1.03, '#c98a64')
  }
  box(.05, 7.63, 0, 3.65, .2, 1.08, '#db9769')
  box(0, 8.46, 0, 3.38, 1.64, .86, '#58778e')
  box(0, 9.33, 0, 4.11, .24, 1.26, '#e4a06d')
  // The property gallery documents the west face only.
  const [westX, westZ] = pos(.14, .55)
  art.face('street', westX, y + 5.82, westZ, yaw, 3.08, 6.63)
  for (const side of [1, -1]) {
    for (const u of [-1.65, -1.07, .95, 1.56]) {
      const [a, b] = pos(u, .77 * side)
      batch.shape('shrub0', a, map.height(a, b), b, .79, .57, .71, '#ccdf9c', u)
    }
  }
  decor.shadows.push([x, z, 2.27, -yaw, .9])
}

export function seasons(batch: Batches, map: Terrain, decor: Flat, block: Block) {
  const x = 670.47, z = 2110.27, yaw = .31822562, y = map.height(x, z)
  const { box, add, slope, pos } = wall(batch, x, y, z, yaw)
  const art = landessArt(batch)
  function face(id: Face, u: number, v: number, d: number, w: number, h: number) {
    const [a, b] = pos(u, d)
    art.face(id, a, y + v, b, yaw, w, h)
  }
  function solid(u: number, w: number, d: number) {
    block(...pos(u, d / 2), w, d, yaw)
  }
  function lamp(u: number, h: number, d: number) {
    box(u, h, d, .35, 1.08, .23, dark)
    box(u, h, d + .12, .24, .92, .05, light, true)
    for (const offset of [-.27, .27]) box(u, h + offset, d + .16, .32, .04, .04, steel)
  }
  function glass(u: number, w: number, type: number, door = false) {
    const [a, b] = pos(u, .42)
    const foot = map.height(a, b) - y + (door ? .02 : .18)
    batch.shape('display' + type, a, y + (foot + 3.11) / 2, b, w, 3.11 - foot, 1, '#d6e0e8', yaw)
    box(u, .04, .39, w, door ? .05 : .28, .1, '#96745d')
    box(u, 2.48, .437, w, .064, .069, dark)
    box(u - w * .5, 1.56, .425, .08, 3.14, .1, dark)
  }
  function sail(u: number, w: number, color: string) {
    slope(u, 3.79, 1.62, w, .92, 1.48, color)
    box(u, 3.24, 2.35, w, .21, .085, color)
    box(u, 3.11, 2.325, w, .045, .09, '#664944')
    box(u, 3.2, 1.34, Math.min(2, w * .61), .075, .18, light, true)
  }
  function trellis(u: number, w: number, v: number, d: number) {
    box(u, v, d, w, .23, .21, steel)
    const n = Math.ceil(w / 1.14)
    for (let i = 0; i < n; ++i) box(u + ((i + .5) / n - .5) * w, v, (d + .43) / 2, .11, .17, d - .43, steel)
  }

  // The 116.63 m wall is split at the original mapped entrance. Keep the
  // existing roof and wall collisions. The new walk ends ahead of the stalls.
  box(-3.27, 1.52, .105, 116.58, 3.96, .53, dark)
  solid(-3.27, 116.58, .6)
  for (const [l, r] of [[-61.58, -30], [-30, 0], [0, 27], [27, 55]]) {
    const [a, b] = pos((l + r) / 2, 1.65)
    decor.paving.push({ x: a, z: b, w: r - l, d: 3.3, yaw: -yaw, color: '#ad8d7b' })
    box((l + r) / 2, -.096, 1.67, r - l - .014, .324, 3.12, '#ba947c')
    box((l + r) / 2, -.075, 3.25, r - l - .02, .287, .12, '#d8bf9d')
  }
  box(.85, -.058, 3.27, 9.6, .265, .13, '#efb132')
  function bay(l: number, r: number, height: number, paint: string, shade: string, type: number) {
    const u = (l + r) / 2, w = r - l
    box(u, (height + 3.1) / 2, -.39, w, height - 3.1, 2.03, paint)
    box(u, height - .21, -.17, w, .44, 1.71, coping)
    box(u, height - .48, .69, w, .065, .085, plaster)
    box(u, 3.2, .57, w, .18, .57, '#634f46')
    const n = Math.ceil(w / 4.25), pitch = (w - .5) / n
    for (let j = 0; j < n; ++j) {
      const door = j === Math.floor(n / 2)
      glass(l + .25 + (j + .5) * pitch, pitch - .025, door ? 3 : type, door)
    }
    box(l + .1, 1.37, .27, .46, 3.85, .64, paint)
    box(l + .1, .22, .31, .53, .8, .7, '#936e56')
    if (shade) sail(u, w - .81, shade)
    decor.lights.push([...pos(u, 1.76), 4.48])
  }

  // Lower west wing, projecting restaurant portal, then the two small
  // storefronts immediately left of the clerestory.
  bay(-61.58, -51, 7.56, clay, '#478b68', 9)
  bay(-51, -41, 7.57, '#d4a064', '#408966', 1)
  bay(-41, -30, 7.16, '#e3c5af', '', 8)
  trellis(-35.5, 11.2, 4.08, 2.55)
  box(-35.5, 4.1, 2.67, 11.3, .27, .16, '#92413e')
  face('dining', -35.5, 5.62, .715, 6.24, 1.54)
  bay(-30, -19.15, 8.76, clay, '#75aed7', 9)
  box(-24.56, 5.88, .68, 9.3, 2.45, .14, '#cd9e8c')
  face('tea', -24.56, 5.88, .78, 5.58, 1.37)
  bay(-19.15, -11.32, 8.71, sage, '', 10)
  trellis(-15.23, 7.87, 4.16, 2.23)
  face('sandwich', -15.23, 5.88, .707, 4.8, 1.2)
  bay(-11.32, -5.24, 8.57, sage, brass, 6)
  trellis(-8.22, 6.16, 5.21, 2.22)
  for (const u of [-11.12, -5.54]) box(u, 2.34, .54, .57, 5.45, .86, clay)
  for (const u of [-40.54, -29.62, -19.15, -11.25]) lamp(u, 3.72, .95)

  function tower(u: number, w: number, height: number, depth: number, color: string) {
    const d = 1.16 - depth / 2
    box(u, (height + 5.62) / 2, d, w - .62, height - 8.18, depth - .78, color)
    box(u, height - .74, d, w - .78, 1.21, depth - .89, '#526278')
    for (let j = -2; j <= 2; ++j) box(u + j * (w - .85) / 5, height - .71, .74, .077, 1.14, .1, '#a8ada9')
    box(u, height - .23, d, w, .16, depth, '#813f31')
    box(u, height - .08, d, w + .09, .18, depth + .08, '#cbd3d0')
    box(u, height - 1.29, d, w - .43, .11, depth - .69, '#b1b4ac')
  }
  tower(-7.59, 7.96, 12.86, 7.96, '#c2543a')
  box(-7.94, 10.29, .81, .72, 2.54, .09, '#2e3948')
  for (const h of [9.09, 10.33, 11.55]) box(-7.94, h, .87, .72, .065, .046, '#949e9a')
  face('address', -10.09, 11.05, .842, 1.69, .94)

  // Offset second roof and the right-hand lineup. The last tower and
  // unconfirmed tenant faces stay unlettered.
  bay(6.98, 19.39, 8.83, sage, '', 9)
  box(13.18, 5.99, .62, 12.5, 2.91, .56, clay)
  for (const u of [10.1, 16.23]) sail(u, 5.45, brass)
  for (const u of [7.12, 19.14]) box(u, 2.26, .52, .55, 5.14, .65, clay)
  face('bakery', 13.7, 5.94, .938, 5.88, 1.56)
  // Circular relief beside the bakery name.
  const [discX, discZ] = pos(10.26, 1.01)
  batch.obj.position.set(discX, y + 5.97, discZ)
  batch.obj.rotation.set(Math.PI / 2, yaw, 0, 'YXZ')
  batch.obj.scale.set(1.26, .23, 1.26)
  batch.put('cylinder', '#ffda79')
  bay(19.39, 26.21, 8.83, sage, '#dc4548', 8)
  bay(26.21, 32.2, 8.83, sage, '#5076a6', 10)
  bay(32.2, 40.26, 8.83, sage, '#d74143', 1)
  bay(40.26, 49.82, 8.04, plaster, '', 6)
  tower(45.07, 10.16, 11.34, 7.14, plaster)
  trellis(45.05, 9.52, 4.37, 2.29)
  box(45.07, 6.94, .78, 9.54, .16, .11, '#dec29e')
  for (const u of [40.52, 49.62]) box(u, 3.35, .54, .45, 7.29, .84, plaster)
  bay(49.82, 55, 8.19, plaster, '#c07457', 2)
  for (const u of [19.38, 26.21, 32.2, 40.23, 49.87]) lamp(u, 3.85, .78)

  // Portal. Shorten the actual projection to protect v17's head-in bays.
  const mid = .87
  box(mid, 9.15, 1.18, 12.22, 4.34, 3.14, plaster)
  box(mid, 11.21, 1.17, 12.27, .44, 3.26, coping)
  box(mid, 10.97, 2.81, 12.33, .076, .12, '#fffaed')
  box(mid, 6.24, 1.51, 8.24, 1.53, 2.06, '#153854')
  face('market', mid, 9.02, 2.79, 8.07, 1.64)
  face('seasons', mid, 6.21, 2.582, 8.1, 1.43)
  box(mid, 4.33, .14, 8.33, 2.62, .65, '#34364a')
  for (let j = -1; j <= 1; j++) glass(mid + j * 2.71, 2.67, j ? 7 : 3, !j)
  for (let i = -2; i <= 2; i++) {
    const u = mid + i * 1.56
    box(u, 4.14, .54, 1.5, 1.99, .11, '#52637a')
    box(u, 4.03, 1.96, .09, .11, 2.85, steel)
    box(u, 5.44, 1.83, .34, .06, .34, light, true)
  }
  box(mid, 4.12, 2.32, 10.54, .14, 2.19, steel)
  box(mid, 4.11, 3.38, 10.57, .29, .19, '#556f93')
  box(mid, 4.02, 3.49, 10.54, .044, .046, '#abb9c7')
  for (const u of [-2.95, 4.67]) {
    const [a, b] = pos(u, 2.54), [c, d] = pos(u, 3.34)
    batch.beam([a, y + 5.49, b], [c, y + 4.12, d], .046, steel)
  }
  for (const side of [-1, 1]) {
    const u = mid + side * 5.09
    solid(u, 2.04, 2.78)
    box(u, 3.31, 1.245, 2.04, 7.45, 3, plaster)
    box(u, .22, 1.3, 2.12, .98, 3.02, '#8e7264')
    box(u, .71, 1.3, 2.14, .08, 3.06, '#b5987f')
    box(u, 2.38, 2.82, 1.71, .79, .19, side < 0 ? '#153455' : '#ae1b2c')
    face(side < 0 ? 'bank' : 'noodle', u, 2.38, 2.95, 1.66, .69)
    lamp(u, 5.99, 2.86)
    decor.lights.push([...pos(u, 3.16), 5.15])
    // Paired protective posts, inset inside the walk.
    const bollard = mid + side * 2.6
    add('cylinder', bollard, .47, 2.51, .34, 1.01, .34, '#b39f8b')
    add('cylinder', bollard, .94, 2.51, .36, .12, .36, '#e5ca9f')
    block(...pos(bollard, 2.51), .36, .36)
  }
  directory(batch, map, art, decor, block)
  art.finish()
}

// 1549–1561 Landess, opposite the east aisle. Keep v17's six shop windows,
// paved aprons, doors and their colliders. Fit a continuous higher gallery
// over the rising walk and a return around the short Landess-facing end.
export function eastGallery(batch: Batches, map: Terrain, decor: Flat, block: Block) {
  const yaw = -1.26521564, span = 55.54, y = 30.55
  const { box, pos } = wall(batch, 732.16, y, 2115.52, yaw)
  const u = span / 2
  box(u, 5.05, .6, span, 1.74, 2.03, '#e8c396')
  box(u, 5.9, .93, span, .24, 2.81, '#eaceaa')
  box(u, 4.39, 1.4, span, .79, 3.18, '#c59872')
  box(u, 4.84, 2.94, span, .16, .19, '#f4dcaf')
  box(u, 3.98, 1.51, span, .19, 3.26, '#80564b')
  for (let j = 0; j <= 6; ++j) {
    const t = .29 + j * (span - .58) / 6
    const [x, z] = pos(t, 2.51)
    const grade = map.height(x, z) - y
    box(t, (grade + 3.81) / 2, 2.51, .43, 4.21 - grade, .46, plaster)
    box(t, grade + .26, 2.51, .53, 1.08, .56, '#a97b5e')
    box(t, 3.71, 2.51, .72, .42, .71, '#e6c29a')
    block(x, z, .53, .56, yaw)
    if (j < 6) {
      box(t + 4.56, 3.86, 2.05, 1.89, .07, .31, light, true)
      decor.lights.push([...pos(t + 4.56, 2.05), 4.34])
    }
  }
  const end = wall(batch, 748.87, y, 2168.49, .2444)
  end.box(6.25, 2.64, .17, 12.49, 6.67, .38, '#e6c598')
  end.box(6.25, 5.97, .15, 12.54, .21, .73, '#f6deb6')
  end.box(6.25, 4.45, .38, 12.5, .97, .17, '#cda07e')
  end.box(6.25, 4.02, .45, 12.53, .16, .23, '#865c4f')
  for (const t of [.31, 6.22, 12.1]) {
    end.box(t, 1.77, .38, .62, 4.66, .28, '#f5d9b4')
    end.box(t, .36, .42, .7, 1.43, .32, '#a57961')
  }
  block(...end.pos(6.25, .29), 12.53, .58, .2444)
}
