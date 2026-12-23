// Original painted panels for the 950 East Calaveras forecourt. Share one
// material per design, including both sides of all five dispensers.
import * as T from 'three'
import type { Batches } from './batch'
export const ivory = '#fff3d9',
  red = '#dc2833',
  gold = '#ffcd22',
  dark = '#352e39'
type Ink = CanvasRenderingContext2D
export function shellArt(batch: Batches) {
  function art(name: 'meter' | 'cash', w: number, h: number, draw: (g: Ink) => void) {
    const key = '950-' + name
    if (batch.parts.has(key)) return
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    draw(canvas.getContext('2d')!)
    const map = new T.CanvasTexture(canvas)
    map.colorSpace = T.SRGBColorSpace
    map.anisotropy = 4
    batch.parts.set(key, { geo: new T.PlaneGeometry(), mat: new T.MeshBasicMaterial({ map }) })
  }
  art('meter', 256, 276, (g) => {
    const rect = (color: string, ...v: [number, number, number, number]) => {
      g.fillStyle = color
      g.fillRect(...v)
    }
    rect('#1e2027', 0, 0, 256, 276)
    rect('#767981', 12, 12, 232, 55)
    rect('#a9b4ac', 20, 18, 216, 42)
    rect('#16191b', 10, 80, 138, 99)
    const grad = g.createLinearGradient(0, 84, 0, 170)
    grad.addColorStop(0, '#356088')
    grad.addColorStop(1, '#7cabb9')
    g.fillStyle = grad
    g.fillRect(16, 85, 126, 89)
    for (let j = 0; j < 4; j++) rect('#bac9d5', 22, 92 + j * 22, 11, 7)
    rect('#555260', 155, 80, 91, 103)
    rect('#242332', 162, 87, 76, 15)
    for (let k = 0; k < 12; k++) rect('#d8d5c5', 163 + (k % 3) * 26, 110 + Math.floor(k / 3) * 17, 21, 12)
    for (let i = 0; i < 3; i++) {
      const x = 12 + 80 * i
      rect(['#eba722', '#ee6519', '#b61735'][i], x, 194, 72, 71)
      rect(gold, x + 12, 217, 48, 41)
      rect('#633529', x + 8, 201, 56, 5)
    }
  })
  art('cash', 512, 256, (g) => {
    const sky = g.createLinearGradient(0, 0, 0, 256)
    sky.addColorStop(0, '#2b3247')
    sky.addColorStop(0.4, '#7d685d')
    sky.addColorStop(1, '#d89466')
    g.fillStyle = sky
    g.fillRect(0, 0, 512, 256)
    for (let j = 0; j < 3; j++) {
      g.fillStyle = '#fff7ce'
      g.fillRect(22 + j * 162, 21, 118, 7)
      for (let i = 0; i < 19; i++) {
        g.fillStyle = ['#eac785', '#4b6374', '#b66947', '#724050', '#efb739'][(i * 3 + j * 2) % 5]
        const h = 19 + ((i * 23 + j * 17) % 24)
        g.fillRect(10 + i * 26, 110 + 59 * j - h, 20, h)
      }
      g.fillStyle = dark
      g.fillRect(0, 109 + j * 59, 512, 11)
    }
    g.fillStyle = '#32394b'
    g.fillRect(132, 149, 104, 70)
    g.fillStyle = '#839592'
    g.fillRect(140, 157, 88, 49)
    g.fillStyle = '#ffffff29'
    for (const x of [60, 90, 371]) {
      g.beginPath()
      g.moveTo(x, 0)
      g.lineTo(x + 25, 0)
      g.lineTo(x - 98, 256)
      g.lineTo(x - 123, 256)
      g.fill()
    }
  })
}
