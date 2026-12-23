import { cityHall } from './cityHall'
import { cityHallId } from './civicSite'
import * as T from 'three'
import type { Batches } from './batch'
import { landmarkIds, type Lot, type Terrain } from './map'
import { halo, sign } from './signs'
import type { Flat } from './ground'
import { storefronts, type Block } from './storefronts'
import { greatMallShell } from './greatMall'
import { mallGarage } from './mallGarage'
import { milpitasSquare } from './milpitasSquare'

export { landmarkIds }

export function landmarks(batch: Batches, map: Terrain, buildings: Lot[], decor: Flat, block: Block) {
  const height = (x: number, z: number) => map.height(x, z)
  const amber = '#ffcc8a',
    cream = '#e8ccaf',
    slate = '#51445b'
  const material = new Map<string, T.MeshLambertMaterial>()

  // Follow the actual plan, including the mall's deeply recessed perimeter.
  // Put each mesh's origin near its center for scene streaming. The roofs
  // stay level while foundations run below the lowest sampled corner.
  function shell(lot: Lot, h: number, wall: string, belt: string) {
    const us = lot.ring.map((p) => p[0]),
      vs = lot.ring.map((p) => p[1])
    const x = (Math.min(...us) + Math.max(...us)) / 2,
      z = (Math.min(...vs) + Math.max(...vs)) / 2
    const samples = lot.ring.map(([u, v]) => height(u, v))
    const base = Math.min(...samples) - 1.8,
      roof = Math.max(...samples) + h
    const poly = new T.Shape(lot.ring.map(([u, v]) => new T.Vector2(u - x, z - v)))
    function layer(bottom: number, top: number, color: string) {
      if (!material.has(color)) material.set(color, new T.MeshLambertMaterial({ color }))
      const mesh = new T.Mesh(
        new T.ExtrudeGeometry(poly, { depth: top - bottom, bevelEnabled: false }),
        material.get(color),
      )
      mesh.rotation.x = -Math.PI / 2
      mesh.position.set(x, bottom, z)
      batch.attach(mesh)
    }
    layer(base, roof - 1.15, wall)
    layer(roof - 1.15, roof - 0.28, belt)
    layer(roof - 0.28, roof, lot.rgb === undefined ? slate : '#' + lot.rgb.toString(16).padStart(6, '0'))
    return roof
  }

  // Decorate an exterior edge in its local frame. +Z points out of the facade.
  function gallery(
    x: number,
    z: number,
    yaw: number,
    w: number,
    roof: number,
    fascia: string,
    label: string,
    floors = 1,
  ) {
    const y = height(x, z),
      h = roof - y,
      add = batch.frame(x, y, z, yaw)
    const dx = Math.sin(yaw),
      dz = Math.cos(yaw)
    block(x + dx * 0.84, z + dz * 0.84, w, 1.68, yaw)
    const n = Math.max(3, Math.round(w / 3.7)),
      pitch = w / n
    const sill = 0.65,
      rise = (h - 2.3 - sill) / floors
    add('box', 0, (h - 2.3 + sill) / 2, 0.04, w, h - 2.3 - sill, 0.24, '#282a44')
    for (let i = 0; i < n; i++) {
      const u = -w / 2 + pitch * (i + 0.5)
      for (let j = 0; j < floors; j++) {
        const glow = (i + 3 * j) % 5 === 1
        add(
          'box',
          u,
          sill + rise * (j + 0.5),
          0.18,
          pitch - 0.16,
          rise - 0.32,
          0.11,
          glow ? '#f3ac73' : '#495575',
          0,
          true,
        )
        add('box', u, sill + rise * (j + 0.76), 0.25, pitch - 0.13, 0.09, 0.12, glow ? cream : '#2b364c')
      }
      if (i % 3 === 0) add('box', u - pitch * 0.5, (h - 4) / 2, 1.54, 0.43, h, 0.51, cream)
    }
    add('box', 0, h - 2.08, 1.07, w + 0.4, 0.43, 2.45, slate)
    add('box', 0, h - 1.72, 1.12, w + 0.53, 0.48, 2.55, fascia)
    add('box', 0, h - 1.91, 2.43, w + 0.51, 0.093, 0.08, amber, 0, true)
    if (!label) return
    const width = Math.min(w * 0.87, label.length * 1.68)
    const tall = Math.min(3.75, width * 0.24)
    add('box', 0, h - 0.14, 1.6, width + 0.67, tall + 0.5, 1.18, slate)
    sign(batch, x + dx * 2.23, roof - 0.14, z + dz * 2.23, yaw, width, tall, label, fascia, '#fff1b8')
    halo(batch, x + dx * 2.57, roof - 1.82, z + dz * 2.57, 6, amber, 0.32)
  }

  const square = milpitasSquare(batch, map, decor, block)
  for (const lot of buildings) {
    const id = lot.osmId
    if (!landmarkIds.has(id)) continue
    if (id === 158925764) {
      const top = shell(greatMallShell(lot), 10, '#d9b798', '#816b65')
      // Long repeated skylights recall the former assembly plant.
      const roof = batch.frame(-1144, top, 2218, 0.417)
      for (let i = -4; i <= 4; i++) {
        roof('box', 0, 0.57, i * 36, 117, 1.18, 7, '#7a7490')
        roof('gable', 0, 1.13, i * 36, 118, 1.44, 7.35, '#887584')
      }
    } else if (id === 117914878) {
      mallGarage(batch, map, decor)
    } else if (id === 252246859) {
      shell(lot, 9, '#dfb891', '#b78470')
    } else if (id === 174701538) {
      shell(lot, 6.25, '#dbb894', '#856251')
    } else if (id === 158925759) {
      const top = shell(lot, 13, '#856177', '#393958')
      gallery(-1324, 1893, -2.73, 34, top, '#92325c', '', 2)
      gallery(-1359.7, 1950.2, -1.158, 48, top, '#92325c', '', 2)
    } else if (id === cityHallId) {
      cityHall(batch, map, decor, block)
    } else if (id === 394227414) {
      const top = shell(lot, 6.6, '#8194a3', '#4075a5')
      gallery(-621.5, 2747.7, -2.759, 20.5, top, '#22558f', 'MILPITAS', 2)
      gallery(-567.8, 2869, 0.415, 27.8, top, '#22558f', 'TRANSIT CENTER', 2)
      gallery(-617.8, 2803.6, -1.294, 21, top, '#22558f', '', 2)
      const canopy = batch.frame(-593, top, 2814, 0.415)
      for (let i = -3; i <= 3; i++) {
        const h = 1.86 - 0.35 * Math.abs(i)
        canopy('box', 0, h / 2, i * 12, 38, h, 12, '#89b4ca')
        canopy('box', 0, h, i * 12, 42, 0.41, 12.12, '#dcd2c6')
      }
    } else if (square.owns(id)) {
      square.build(lot)
    }
  }
  square.finish()

  storefronts(batch, map, decor, block)
}
