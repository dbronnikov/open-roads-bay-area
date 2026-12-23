import * as T from 'three'
import type { Batches } from './batch'
import type { Flat } from './ground'
import { bucket, type Terrain } from './map.ts'

// SR 237 eastbound, either side of the McCarthy Boulevard exit.
// Legends and arrow order: KartaView 181315271, 181315297, 580270666,
// 580270742. Support lines: Santa Clara County 2026 orthophoto. The
// two skins are drawn in metres, with no external images or fonts.
function guideFace(span: boolean, width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(width * 96)
  canvas.height = Math.round(height * 96)
  const g = canvas.getContext('2d')!
  g.scale(canvas.width / width, canvas.height / height)
  const green = '#006949', white = '#fffef5'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  function box(x: number, y: number, w: number, h: number, r: number, color: string) {
    g.beginPath()
    g.roundRect(x, y, w, h, r)
    g.fillStyle = color
    g.fill()
  }
  function text(label: string, x: number, y: number, w: number, h: number, color = white) {
    g.save()
    g.font = 'bold 100px Arial, sans-serif'
    g.translate(x, y)
    g.scale(w / g.measureText(label).width, h / 72)
    g.fillStyle = color
    g.fillText(label, 0, 4)
    g.restore()
  }
  function shield(x: number, y: number, interstate: boolean) {
    g.save()
    g.translate(x, y)
    g.scale(0.011, 0.011)
    const outline = new Path2D(interstate
      ? 'M-48 -44 Q-22 -36 0 -48 Q22 -36 48 -44 C65 4 38 39 0 51 C-38 39 -65 4 -48 -44Z'
      : 'M-50 31 Q-66 -21 0 -46 Q66 -21 50 31 Q0 43 -50 31Z')
    g.strokeStyle = white
    g.lineWidth = 4
    if (interstate) {
      g.fillStyle = '#134381'
      g.fill(outline)
      g.fillStyle = '#b82a38'
      g.fill(new Path2D('M-48 -44 Q-22 -36 0 -48 Q22 -36 48 -44 L52 -21 H-52 Z'))
      g.fillStyle = white
      g.fillRect(-52, -22, 104, 3)
      text('INTERSTATE', 0, -31, 80, 11)
    }
    g.stroke(outline)
    text(interstate ? '880' : '237', 0, interstate ? 4 : 3, 85, 38)
    g.restore()
  }
  function arrow(x: number, right = false, dark = false) {
    g.save()
    g.translate(x, height - 0.42)
    if (right) g.rotate(-Math.PI * 0.75)
    g.fillStyle = dark ? '#171921' : white
    g.fill(new Path2D(right
      ? 'M-.095 -.32 H.095 V-.02 H.25 L0 .34 L-.25 -.02 H-.095Z'
      : 'M-.09 -.24 H.09 V-.024 L.36 -.17 V-.024 L0 .25 L-.36 -.024 V-.17 L-.09 -.024Z'))
    g.restore()
  }
  function border(x: number, w: number) {
    box(x + 0.025, 0.025, w - 0.05, height - 0.05, 0.16, white)
    box(x + 0.077, 0.077, w - 0.154, height - 0.154, 0.11, green)
  }
  const base = g.createLinearGradient(0, 0, 0, height)
  base.addColorStop(0, '#8f999d')
  base.addColorStop(1, '#545a68')
  g.fillStyle = base
  g.fillRect(0, 0, width, height)
  if (span) {
    border(0, 3.62)
    text('EXPRESS LANE', 1.81, 0.36, 3.15, 0.275)
    shield(0.75, 1.18, true)
    text('NORTH', 2.38, 0.9, 1.65, 0.3)
    text('Oakland', 2.43, 1.44, 1.96, 0.38)
    arrow(1.81)
    border(3.62, 4.66)
    shield(4.49, 0.81, true)
    text('Oakland', 6.59, 0.56, 2.68, 0.41)
    text('San Jose', 6.59, 1.25, 2.68, 0.41)
    arrow(5.96)
    arrow(7.57, true)
    border(14.55, 3.98)
    box(16.81, 0.04, 1.68, 0.52, 0.1, white)
    box(16.85, 0.075, 1.60, 0.44, 0.06, green)
    text('EXIT 9A', 17.65, 0.29, 1.32, 0.25)
    text('McCarthy', 16.54, 1.08, 3.28, 0.45)
    text('Blvd', 16.17, 1.87, 1.53, 0.43)
    arrow(17.82, true)
    g.translate(8.28, 0)
  }
  border(0, span ? 6.27 : width)
  text('EAST', 0.8, 0.43, 1.17, 0.32)
  shield(0.8, 1.28, false)
  text('Calaveras Blvd', 3.83, 0.58, 4.36, 0.44)
  text('Milpitas', 3.83, 1.28, 2.52, 0.45)
  box(span ? 3.24 : 2.62, height - 0.73, span ? 2.44 : 1.53, 0.61, 0.07, '#ffbe13')
  text('ONLY', span ? 3.97 : 3.38, height - 0.42, 1.22, 0.34, '#19191c')
  arrow(span ? 1.79 : 1.52, !span)
  arrow(span ? 5.12 : 5.23, !span, span)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  return new T.MeshBasicMaterial({ map })
}

export function coyoteSigns(batch: Batches, map: Terrain, key: number, decor: Flat) {
  // The two luminaires at the exit and the first one beyond the cantilever.
  for (const [x, z] of [[-4034, 1486.5], [-3978, 1483.9], [-3646.7, 1437.5]]) {
    if (key !== bucket(x, z)) continue
    const y = map.height(x, z)
    batch.shape('cylinder', x, y, z, 0.61, 0.75, 0.61, '#978e89')
    batch.shape('cylinder', x, y + 5.39, z, 0.16, 10.15, 0.16, '#8c8e99')
    const a = [x - 0.25, y + 11.31, z - 2.7]
    batch.beam([x, y + 10.2, z], a, 0.094, '#93929c')
    batch.beam(a, [x - 0.4, y + 11.48, z - 4.1], 0.078, '#9b9da5')
    batch.shape('box', x - 0.4, y + 11.46, z - 4.1, 0.38, 0.14, 0.87, '#646774')
    batch.shape('box', x - 0.4, y + 11.38, z - 4.1, 0.32, 0.04, 0.7, '#fff4dc', 0, true)
    if (!location.search.includes('daylight')) decor.lights.push([x - 0.4, z - 4.1, 11])
  }
  // Keep both support stations, fitting feet behind the existing rails.
  // Local +X runs across traffic to the right, +Z faces oncoming traffic.
  for (const span of [true, false]) {
    const x = span ? -4074.35 : -3722.5, z = span ? 1492.6 : 1448
    if (key !== bucket(x, z)) continue
    const reach = span ? 21.98 : 11.42, yaw = span ? -1.436 : -1.454
    const width = span ? 18.53 : 6.74, height = span ? 2.43 : 2.58
    const c = Math.cos(yaw), s = Math.sin(yaw)
    const y = map.height(x - 10 * c, z + 10 * s) + 5.85
    const point = (u: number, h: number, v: number) => [x + u * c + v * s, y + h, z - u * s + v * c]
    const add = batch.frame(x, y, z, yaw)
    const steel = '#a3a1a0', shade = '#6f7280'
    for (const u of span ? [0, -reach] : [0]) {
      const [px, , pz] = point(u, 0, 0)
      const foot = map.height(px, pz) - y
      add('cylinder', u, foot, 0, 0.85, 0.86, 0.85, '#aca39c')
      add('box', u, foot + 0.46, 0, 0.71, 0.09, 0.71, shade)
      add('cylinder', u, (height + foot) / 2, 0, 0.5, height - foot, 0.5, steel)
      for (const h of [foot + 0.61, -0.08, height]) add('cylinder', u, h, 0, 0.56, 0.18, 0.56, shade)
    }
    const n = span ? 10 : 5, step = reach / n
    for (const v of [-0.33, 0.33]) {
      for (const h of [-0.1, height]) add('box', -reach / 2, h, v, reach + 0.5, 0.15, 0.14, steel)
      for (let i = 0; i <= n; i++) {
        const u = -i * step
        add('box', u, height / 2, v, 0.087, height, 0.09, shade)
        if (i < n) batch.beam(point(u, height, v), point(u - step, 0, v), 0.093, steel, 'box')
      }
    }
    for (let i = 0; i <= n; i++) {
      for (const h of [0, height]) add('box', -i * step, h, 0, 0.1, 0.09, 0.75, shade)
    }
    const center = span ? -width / 2 : -reach + width / 2
    add('box', center, height / 2, 0.47, width, height, 0.095, '#9297a0')
    for (let i = 0.2; i < width; i += 0.87)
      add('box', center - width / 2 + i, height / 2, 0.385, 0.052, height, 0.08, '#666979')
    const material = guideFace(span, width, height)
    const face = new T.Mesh(new T.PlaneGeometry(width, height), material)
    face.position.fromArray(point(center, height / 2, 0.524))
    face.rotation.y = yaw
    face.userData.release = () => {
      material.map!.dispose()
      material.dispose()
    }
    batch.attach(face)
  }
}
