import * as T from 'three'
import { libraryYaw } from '../librarySite'
import { halo } from '../signs'
import type { Batches } from '../batch'
import type { Flat } from '../ground'

// City Street Lights Milpitas. Use the existing surveyed points, height,
// exclusions and collisions. Only change the fixture on these 11 ft LEDs.
const doubles = new Set([4630, 4627, 4625, 4616])
const singles = new Set([4629, 4626, 4622, 4617, 4614, 4613, 4612, 4611, 4609])
export function onNorthMain(id: number) {
  return doubles.has(id) || singles.has(id)
}
const iron = '#242b39',
  rim = '#47505c'

function turn(batch: Batches, name: string, profile: [number, number][], lit = false) {
  if (batch.parts.has(name)) return
  const geo = new T.LatheGeometry(
    profile.map(([r, h]) => new T.Vector2(r, h)),
    document.documentElement.classList.contains('touch-ui') ? 7 : 10,
  )
  batch.parts.set(name, { geo, mat: batch.parts.get(lit ? 'boxLit' : 'box')!.mat })
}

export function mainLight(
  batch: Batches,
  decor: Flat,
  id: number,
  x: number,
  y: number,
  z: number,
  h: number,
) {
  if (!onNorthMain(id)) return false
  const double = doubles.has(id)
  const day = location.search.includes('daylight')
  const add = batch.frame(x, y, z, libraryYaw)
  // A stepped plinth and turned, flared base. Set the 11 ft datum at the lamp.
  turn(batch, 'main-post', [
    [0.17, -0.09],
    [0.17, 0.072],
    [0.154, 0.086],
    [0.145, 0.15],
    [0.134, 0.18],
    [0.115, 0.57],
    [0.083, 0.685],
    [0.107, 0.71],
    [0.107, 0.766],
    [0.061, 0.8],
    [0.049, 2.52],
    [0.088, 2.55],
    [0.091, 2.64],
  ])
  batch.shape('main-post', x, y + 0.14, z, 1, 1, 1, iron)
  const neck = h + 0.14
  add('cylinder', 0, neck - 0.53, 0, 0.121, 0.47, 0.121, iron)
  add('cylinder', 0, 0.25, 0, 0.353, 0.048, 0.353, rim)
  if (double) {
    add('box', 0, neck - 0.344, 0, 0.091, 0.093, 1.39, iron)
    add('cylinder', 0, neck - 0.228, 0, 0.172, 0.146, 0.172, rim)
    add('cylinder', 0, neck - 0.13, 0, 0.091, 0.082, 0.091, iron)
  }
  turn(batch, 'main-cap', [
    [0.215, 0.137],
    [0.286, 0.145],
    [0.293, 0.17],
    [0.285, 0.21],
    [0.243, 0.216],
    [0.197, 0.297],
    [0.147, 0.333],
    [0.061, 0.359],
    [0.042, 0.394],
    [0.055, 0.449],
    [0.009, 0.515],
  ])
  turn(
    batch,
    'main-glass',
    [
      [0.052, -0.254],
      [0.117, -0.227],
      [0.16, -0.166],
      [0.21, -0.039],
      [0.226, 0.097],
      [0.223, 0.151],
    ],
    true,
  )
  const at = (v: number, h: number) => [x + Math.sin(libraryYaw) * v, y + h, z + Math.cos(libraryYaw) * v]
  for (const side of double ? [-1, 1] : [0]) {
    const v = 0.594 * side
    if (side) batch.beam(at(0, neck - 0.68), at(v * 0.85, neck - 0.37), 0.052, iron)
    const [a, b, c] = at(v, neck)
    batch.shape('main-cap', a, b, c, 1, 1, 1, iron)
    batch.shape('main-glass', a, b, c, 1, 1, 1, day ? '#e4dccc' : '#fff2c7')
    for (const s of [-1, 1]) {
      const bend = at(v + s * 0.219, neck - 0.088)
      batch.beam(at(v + s * 0.1, neck - 0.242), bend, 0.029, iron, 'box')
      batch.beam(bend, at(v + s * 0.254, neck + 0.156), 0.029, iron, 'box')
    }
    add('cylinder', 0, neck - 0.26, v, 0.207, 0.125, 0.207, iron)
    add('cylinder', 0, neck + 0.137, v, 0.48, 0.031, 0.48, rim)
    if (!day) halo(batch, a, b, c, 1.76, '#ffca7f', 0.7)
  }
  if (!day) decor.lights.push([x, z, double ? 7.2 : 5.8])
  return true
}
