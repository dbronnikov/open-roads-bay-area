import * as T from 'three'
import type { Batches } from '../batch'
import { bucket, type Terrain } from '../map'

// South edge of E Calaveras, Carnegie to Gadsden. City wood-pole lamp
// sites, plus the shorter transverse silhouette in the 2020 3DEP
// returns between 4990 and 4998. The campus study (MUSD, April 2022,
// photos 11–12) shows the overhead run. Curves are visual estimates.
// Three unlit models sit 1.4–1.9 m closer to the boulevard to clear
// generated trees and fences. The two lit posts retain exact lamp bases.
const posts = [
  [255.11, -62.57, 12.0], // 4991
  [307.03, -75.33, 13.0], // 4990
  [344.86, -88.42, 11.2], // 3DEP
  [382.67, -99.00, 12.9], // 4998
  [445.15, -116.06, 13.1], // 4981
] as const

// Replace only a generic shaft. Existing lamp checks, arms, illumination
// and blockers remain independent of the five decorative timber posts.
export const gadsdenShaft = (id: number) => id === 4990 || id === 4981

function timber(batch: Batches) {
  const name = 'gadsden-timber'
  if (!batch.parts.has(name)) {
    // Shared taper with a darker foot and longitudinal weathering.
    const geo = new T.CylinderGeometry(0.108, 0.167, 1, 10, 8).translate(0, 0.5, 0)
    const { position } = geo.attributes
    const color = new T.BufferAttribute(new Float32Array(position.count * 3), 3)
    for (let i = 0; i < position.count; ++i) {
      const t = position.getY(i)
      const grain = Math.sin(74 * position.getX(i) + 41 * position.getZ(i))
      const k = (0.81 + 0.16 * grain) * (t === 0 ? 0.44 : 1)
      color.setXYZ(i, k, k * (0.78 + t * 0.16), k * (0.77 + t * 0.17))
    }
    geo.setAttribute('color', color)
    batch.parts.set(name, { geo, mat: batch.parts.get('oak0')!.mat })
  }
  return name
}

const owners = new Set(posts.map(([x, z]) => bucket(x, z)))

export function gadsdenVerge(key: number, batch: Batches, map: Terrain) {
  if (!owners.has(key)) return
  // Crossarms run across the boulevard. Both adjacent curves use the
  // very same anchor even when the next district streams separately.
  const yaw = Math.atan2(posts[4][0] - posts[0][0], posts[4][1] - posts[0][1])
  const at = (i: number, side: number) => {
    const [x, z, h] = posts[i]
    return [x + side * Math.cos(yaw), map.height(x, z) + h + (side ? 0 : 0.28), z - side * Math.sin(yaw)]
  }
  posts.forEach(([x, z, h], i) => {
    if (bucket(x, z) !== key) return
    const y = map.height(x, z)
    const add = batch.frame(x, y, z, yaw)
    batch.shape(timber(batch), x, y - 0.18, z, 1, h + 0.51, 1, i % 2 ? '#a17e67' : '#8f7059', i)
    add('box', 0, h, 0, 2.48, 0.17, 0.16, '#805e4d')
    for (const side of [-1, 1])
      batch.beam([x, y + h - 0.82, z], at(i, side * 0.87), 0.067, '#665456', 'box')
    if (i === 0) return
    for (const side of [-1.08, 0, 1.08]) {
      const a = at(i - 1, side), b = at(i, side)
      const sag = Math.hypot(b[0] - a[0], b[2] - a[2]) * 0.021
      let prev = a
      for (let n = 1; n <= 12; ++n) {
        const t = n / 12
        const next = a.map((v, j) => v + (b[j] - v) * t)
        next[1] -= 4 * sag * t * (1 - t)
        batch.beam(prev, next, 0.058, '#211e28', 'box')
        prev = next
      }
    }
  })
}
