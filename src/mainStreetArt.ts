// Original lettering and shop-window illustrations. Nothing is fetched or
// retained in a global material cache when the district streams out.
import * as T from 'three'
import type { Batches } from './batch'

type Pen = CanvasRenderingContext2D
type Paint = (g: Pen, width: number, height: number) => void
export type Shop = 'tires' | 'joes' | 'spa'

export function panel(
  batch: Batches,
  x: number,
  y: number,
  z: number,
  yaw: number,
  w: number,
  h: number,
  paint: Paint,
  pixels = 768,
) {
  const canvas = document.createElement('canvas')
  canvas.width = pixels
  canvas.height = Math.round((pixels * h) / w)
  paint(canvas.getContext('2d')!, canvas.width, canvas.height)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  const material = new T.MeshBasicMaterial({ map })
  const face = new T.Mesh(new T.PlaneGeometry(w, h), material)
  face.position.set(x, y, z)
  face.rotation.y = yaw
  face.userData.release = () => {
    map.dispose()
    material.dispose()
    canvas.width = canvas.height = 1
  }
  batch.attach(face)
}

function rect(g: Pen, x: number, y: number, w: number, h: number, fill: string | CanvasGradient) {
  g.fillStyle = fill
  g.fillRect(x, y, w, h)
}

function circle(g: Pen, x: number, y: number, r: number, fill: string) {
  g.fillStyle = fill
  g.beginPath()
  g.arc(x, y, r, 0, Math.PI * 2)
  g.fill()
}

// These panes sit behind three-dimensional door rails, sills and mullions.
export const windowArt =
  (shop: Shop): Paint =>
  (g, w, h) => {
    const spa = shop === 'spa'
    const light = g.createLinearGradient(0, 0, 0, h)
    light.addColorStop(0, spa ? '#482f30' : '#14192d')
    light.addColorStop(0.48, spa ? '#f6b67a' : '#908a79')
    light.addColorStop(1, spa ? '#663f39' : '#222034')
    rect(g, 0, 0, w, h, light)
    for (let i = 0; i < 4; i++) {
      const x = ((i + 0.5) * w) / 4
      if (spa) {
        rect(g, x - 1, 0, 2, h * 0.28, '#483938')
        circle(g, x, h * 0.29, h * 0.057, '#fff2bf')
        rect(g, x - w * 0.09, h * 0.45, w * 0.18, h * 0.4, '#af937c')
      } else {
        rect(g, x - w * 0.092, h * 0.11, w * 0.184, h * 0.023, '#fff5cc')
        for (let j = 0; j < 2; j++) {
          const y = h * (0.39 + 0.32 * j)
          rect(g, x - w * 0.12, y + h * 0.12, w * 0.244, h * 0.042, '#342732')
          if (shop === 'tires') {
            const r = Math.min(w * 0.099, h * 0.13)
            circle(g, x, y, r, '#111423')
            circle(g, x, y, 0.69 * r, '#bfbbaf')
            circle(g, x, y, 0.49 * r, '#363948')
            const count = 5 + ((i + j) % 3)
            for (let k = 0; k < count; k++) {
              g.save()
              g.translate(x, y)
              g.rotate((k * 2 * Math.PI) / count)
              rect(g, -r * 0.064, -r * 0.55, r * 0.128, r * 0.5, '#c2bcae')
              g.restore()
            }
            circle(g, x, y, 0.215 * r, '#9e9a98')
            circle(g, x, y, 0.11 * r, '#2d3036')
            rect(g, x + w * 0.045, y + h * 0.13, w * 0.058, h * 0.04, '#ffe4a2')
          } else {
            for (let k = 0; k < 6; k++) {
              const u = x + w * (k - 3) * 0.039
              const top = 0.058 + 0.022 * ((i + j + k) % 3)
              rect(
                g,
                u,
                y - h * top,
                w * 0.033,
                h * (top + 0.122),
                ['#d09254', '#cc5142', '#334474', '#353949'][(i + j + k) % 4],
              )
              rect(g, u, y - h * 0.013, w * 0.033, h * 0.056, '#e8dcba')
              rect(g, u + w * 0.008, y - h * (top + 0.032), w * 0.019, h * 0.034, '#252339')
            }
          }
        }
      }
    }
    if (spa) {
      const frost = g.createLinearGradient(0, h * 0.38, 0, h)
      frost.addColorStop(0, '#acb4a6')
      frost.addColorStop(1, '#3a5c5b')
      rect(g, 0, h * 0.38, w, h * 0.62, frost)
      for (let i = 0; i < 2; i++) rect(g, 0, h * (0.41 + i * 0.024), w, h * 0.01, '#f9e5bc')
    }
    const reflection = g.createLinearGradient(0, 0, 0, h)
    reflection.addColorStop(0, '#6369a487')
    reflection.addColorStop(0.55, '#efc59931')
    reflection.addColorStop(1, '#23203985')
    rect(g, 0, 0, w, h, reflection)
    g.transform(1, 0, -0.54, 1, 0.45 * h, 0)
    for (const x of [0.12, 0.21, 0.68]) rect(g, w * x, 0, w * (x === 0.12 ? 0.07 : 0.025), h, '#fffbde24')
  }
