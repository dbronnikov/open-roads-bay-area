import { cityHall } from './cityHall'
import { cityHallId } from './civicSite'
import * as T from 'three'
import type { Batches } from './batch'
import { landmarkIds, type Lot, type Terrain } from './map'
import { halo, sign } from './signs'
import type { Flat } from './ground'
import { storefronts, type Block } from './storefronts'
import { mallGarage } from './mallGarage'

export { landmarkIds }

export function landmarks(batch: Batches, map: Terrain, buildings: Lot[], decor: Flat, block: Block) {
  const height = (x: number, z: number) => map.height(x, z)
  const amber = '#ffcc8a',
    cream = '#e8ccaf',
    slate = '#51445b'
  const teal = '#24565e',
    red = '#a24551'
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

  for (const lot of buildings) {
    const id = lot.osmId
    if (!landmarkIds.has(id)) continue
    if (id === 158925764) {
      const top = shell(lot, 10, '#d9b798', '#816b65')
      // Long repeated skylights recall the former assembly plant.
      const roof = batch.frame(-1144, top, 2218, 0.417)
      for (let i = -4; i <= 4; i++) {
        roof('box', 0, 0.57, i * 36, 117, 1.18, 7, '#7a7490')
        roof('gable', 0, 1.13, i * 36, 118, 1.44, 7.35, '#887584')
      }
    } else if (id === 117914878) {
      mallGarage(batch, map, decor, sign)
    } else if (id === 252246859) {
      shell(lot, 9, '#dfb891', '#b78470')
    } else if (id === 174701538) {
      shell(lot, 6.25, '#dbb894', '#856251')
    } else if (id === 158925759) {
      const top = shell(lot, 13, '#856177', '#393958')
      gallery(-1324, 1893, -2.73, 34, top, '#92325c', 'CENTURY 20', 2)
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
    } else {
      // Milpitas Square has two main retail strips and three small pavilions.
      const strip = id === 129081203 || id === 129081204
      const top = shell(lot, strip ? 6.8 : 5.45, '#d4ab8d', '#9c4552')
      if (id === 129081204) {
        gallery(-2918.52, 1358.88, -1.1432, 62, top, teal, 'MILPITAS SQUARE')
        gallery(-2995.5, 1333.8, 0.42, 82, top, red, 'TASTY POT')
        gallery(-3000.2, 1308, -2.703, 86, top, teal, '')
      } else if (id === 129081203) {
        gallery(-2853.1, 1636.6, -2.712, 80, top, red, 'SUMIYA BENTO')
        gallery(-2887.4, 1664.6, -1.11, 19, top, teal, 'CLASSIC GUILIN')
      } else {
        const [x, z, title] =
          id === 129081223
            ? ([-2993.3, 1403.7, 'CTBC BANK'] as const)
            : id === 129081224
              ? ([-2945.5, 1505.9, 'MALA TOWN'] as const)
              : ([-2911, 1587, 'ANJAPPAR'] as const)
        gallery(x, z, -1.14, 16.4, top, red, title)
        const awning = batch.frame(x, top, z, -1.14)
        awning('hip', 0, 0.14, -11, 22, 2.16, 31, teal)
        for (const k of [-6, -3, 3, 6]) {
          awning('cylinder', k, -2.7, 2.12, 0.64, 0.8, 0.64, '#ff854f', 0, true)
          awning('cylinder', k, -3.19, 2.12, 0.17, 0.23, 0.17, amber, 0, true)
        }
      }
    }
  }

  storefronts(batch, map, decor, block)

  // Standalone monument signs on the approach roads. These are illustrated
  // additions, not surveyed sign locations or reproductions of business logos.
  function marker(x: number, z: number, yaw: number, w: number, h: number, text: string, bg: string) {
    if (map.closest(x, z).margin < w * 0.5 + 1) return
    const y = height(x, z),
      add = batch.frame(x, y, z, yaw)
    block(x, z, w + 0.34, 1.68, yaw)
    const tall = w > 6,
      panel = w * 0.34
    add('box', 0, 0.18, 0, w + 0.34, 1.74, 1.68, slate)
    for (const s of [-1, 1])
      add('box', s * w * 0.39, h * 0.43, 0, 0.47, h + 0.1, 0.79, tall ? cream : '#986948')
    add('box', 0, h, 0, w + 0.22, panel + 0.21, 0.85, slate)
    add('box', 0, h + panel * 0.5 + 0.22, 0, w + 0.44, 0.19, 1.18, tall ? amber : '#c09168', 0, tall)
    for (const angle of [yaw, yaw + Math.PI])
      sign(
        batch,
        x + 0.46 * Math.sin(angle),
        y + h,
        z + 0.46 * Math.cos(angle),
        angle,
        w,
        panel,
        text,
        bg,
        '#fff0c1',
      )
    if (tall) {
      halo(batch, x, y + h + panel * 0.5, z, 6, amber, 0.33)
      decor.lights.push([x, z, 8])
    }
    decor.shadows.push([x, z, w * 0.51])
  }
  marker(-1096, 166, -0.48, 8, 5.8, 'SAFEWAY', '#992a3f')
  marker(-1408, 237, 1.97, 8, 5.6, 'HASHI|MARKET', '#a12d3a')
  marker(-914, 2113, 2.47, 9.6, 7.35, 'GREAT MALL', red)
  marker(-1324, 2494, -1.13, 10, 7.5, 'GREAT MALL', red)
  marker(-2976, 1490, -0.55, 8.4, 5.5, 'MILPITAS|SQUARE', teal)
  marker(-1428, -1753, 1.7, 7.5, 3.3, 'MILPITAS|HIGH SCHOOL', '#354578')
  marker(-3480, -95, -1.69, 7.1, 4.15, 'McCARTHY|CENTER', '#3d4e6c')
  marker(-2707, -1914, 2.48, 5.8, 2.68, 'DIXON LANDING|PARK', '#305449')
  marker(-103, -488, -0.91, 5.8, 2.68, 'CARDOZA|PARK', '#305449')
  marker(2339, -1164, -0.42, 5.94, 2.56, 'ED LEVIN|COUNTY PARK', '#68472e')
}
