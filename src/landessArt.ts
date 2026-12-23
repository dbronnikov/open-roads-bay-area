import * as T from 'three'
import type { Batches } from './batch'

// 1535 Landess only. Colliers' 2025 property flyer, pp. 1 and 6, and
// KartaView photo 354049433. Original lettering and abstract strokes.
// No directory lookups, chain defaults or remote assets.
type Rect = [number, number, number, number]
const panels = {
  market: [0, 0, 664, 122],
  street: [672, 0, 352, 512],
  seasons: [0, 126, 664, 104],
  bakery: [0, 236, 316, 88],
  sandwich: [320, 236, 344, 88],
  tea: [0, 330, 320, 80],
  dining: [324, 330, 340, 80],
  address: [0, 418, 124, 72],
  bank: [132, 418, 200, 82],
  noodle: [338, 418, 234, 82],
} satisfies Record<string, Rect>
export type Face = keyof typeof panels

function lettering() {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 512
  const g = canvas.getContext('2d')!
  const white = '#fff7e6'
  const text = (str: string, x: number, y: number, w: number, h: number, color = white, style = 'bold') => {
    g.save()
    g.font = style + ' 96px Arial, sans-serif'
    g.textBaseline = 'middle'
    g.textAlign = 'center'
    g.translate(x, y)
    g.scale(w / g.measureText(str).width, h / 69)
    g.fillStyle = '#2d1c2e'
    g.fillText(str, 2, 6)
    g.fillStyle = color
    g.fillText(str, 0, 0)
    g.restore()
  }
  const bands = (x: number, y: number, w: number, h: number) => {
    for (const [i, color] of ['#ecbd2f', '#5bb196', '#ff554b'].entries()) {
      const v = y + i * h
      g.beginPath()
      g.moveTo(x, v)
      g.quadraticCurveTo(x + w * .41, v - h * 1.6, x + w, v - h * .73)
      g.quadraticCurveTo(x + w * .46, v - h * 1.1, x, v + h * .75)
      g.fillStyle = color
      g.fill()
    }
  }
  // The tall upper word and navy inset are at different depths in the portal.
  text('SEAFOOD CITY', 377, 61, 546, 79, '#d91d39')
  g.save()
  g.translate(52, 58)
  g.rotate(Math.PI / 4)
  g.fillStyle = '#62182e'
  g.fillRect(-31, -29, 69, 69)
  g.fillStyle = '#d91d39'
  g.fillRect(-34, -34, 68, 68)
  g.fillStyle = white
  for (let i = 0; i < 3; ++i) {
    const d = 22 - i * 8
    g.beginPath()
    g.moveTo(-23, -d)
    g.lineTo(d, -d)
    g.lineTo(d, 23)
    g.quadraticCurveTo(d - 8, -d + 10, -23, -d)
    g.fill()
  }
  g.restore()
  bands(38, 161, 245, 17)
  text('S E A S O N S', 469, 180, 313, 44)
  text('goldilocks', 157, 278, 280, 50, '#ffce4a')
  text('SUB', 410, 282, 138, 48, white, 'italic 900')
  text('WAY', 559, 282, 159, 48, '#ffd02a', 'italic 900')
  text('TEA', 60, 371, 92, 44)
  text('ZEN', 159, 371, 95, 44, '#217045')
  text('TEA', 258, 371, 93, 44)
  text('KOREA GARDEN', 495, 363, 306, 37, '#332d37')
  text('1535', 62, 451, 103, 44, '#272731')
  text('us bank', 231, 460, 171, 38)
  text('Chowking', 456, 460, 197, 35, white, 'italic bold')
  // Both faces of the eight-panel monument, in photographed top-to-bottom order.
  bands(710, 24, 276, 8)
  text('S E A S O N S', 848, 66, 269, 32)
  text('MarketPlace at Landess', 848, 94, 278, 13)
  const names = ['SEAFOOD CITY', 'goldilocks', 'Max’s of Manila', 'Chowking', 'Aroma', 'SUBWAY', 'us bank', 'PNB GLOBAL REMIT']
  for (const [i, name] of names.entries()) {
    const y = 111 + i * 49
    g.fillStyle = '#815342'
    g.fillRect(677, y, 342, 48)
    g.fillStyle = '#c88e68'
    g.fillRect(682, y + 3, 332, 40)
    text(name, 848, y + 25, [273, 213, 228, 209, 164, 196, 170, 272][i],
      i === 7 ? 16 : 24, i === 4 || i === 5 ? '#ffdb58' : white, i === 2 || i === 3 ? 'italic bold' : 'bold')
  }
  return canvas
}

// Every printed patch shares a single indexed mesh. Coordinates are relative
// to the store so small offsets survive projection from the opposite curb.
export function landessArt(batch: Batches) {
  const xyz: number[] = [], uv: number[] = [], index: number[] = []
  function face(id: Face, x: number, y: number, z: number, yaw: number, w: number, h: number) {
    const [l, t, width, height] = panels[id]
    const start = xyz.length / 3
    for (const [i, j] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      const u = (i - .5) * w
      xyz.push(x - 670 + u * Math.cos(yaw), y - 30 + h * (j - .5), z - 2110 - u * Math.sin(yaw))
      uv.push((l + i * width) / 1024, 1 - (t + (1 - j) * height) / 512)
    }
    index.push(start, start + 1, start + 2, start, start + 2, start + 3)
  }
  function finish() {
    const map = new T.CanvasTexture(lettering())
    map.colorSpace = T.SRGBColorSpace
    map.anisotropy = 4
    const geometry = new T.BufferGeometry()
    geometry.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
    geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    geometry.setIndex(index)
    const material = new T.MeshBasicMaterial({ map, alphaTest: .31 })
    const mesh = new T.Mesh(geometry, material)
    mesh.position.set(670, 30, 2110)
    mesh.userData.release = () => {
      material.dispose()
      map.dispose()
    }
    batch.attach(mesh)
  }
  return { face, finish }
}
