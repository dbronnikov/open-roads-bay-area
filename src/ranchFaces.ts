import * as T from 'three'
import type { Batches } from './batch'

// Local artwork for Pad J only. One atlas and one mesh for both sides
// of the monument, the channel letters and the tinted shop windows.
const rects = {
  verizon: [0, 0, 512, 126],
  leaf: [0, 128, 512, 126],
  sandwich: [0, 256, 512, 126],
  cabinet: [512, 0, 512, 382],
  glass: [0, 384, 256, 128],
  dining: [256, 384, 256, 128],
  doors: [512, 384, 256, 128],
  blinds: [768, 384, 256, 128],
}
type Face = keyof typeof rects

function artwork() {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 512
  const g = canvas.getContext('2d')!
  function fill(color: string | CanvasGradient, x: number, y: number, w: number, h: number) {
    g.fillStyle = color
    g.fillRect(x, y, w, h)
  }
  function type(text: string, x: number, y: number, w: number, h: number, ink: string, raised = false) {
    g.save()
    g.font = '900 100px Arial, sans-serif'
    const m = g.measureText(text)
    g.translate(x, y)
    g.scale(w / m.width, h / (m.actualBoundingBoxAscent + m.actualBoundingBoxDescent))
    g.textAlign = 'center'
    g.textBaseline = 'alphabetic'
    const dy = (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2
    if (raised) {
      g.lineJoin = 'round'
      g.lineWidth = 7
      g.strokeStyle = '#492e34'
      g.strokeText(text, 1, dy + 3)
    }
    g.fillStyle = ink
    g.fillText(text, 0, dy)
    g.restore()
  }
  type('verizon', 256, 60, 452, 94, '#fff8ef', true)
  type('Banana Leaf', 256, 172, 468, 64, '#7dca51', true)
  type('R E S T A U R A N T', 256, 227, 260, 20, '#fff0bf', true)
  type('THE', 256, 279, 99, 19, '#ffe7ac', true)
  type('SANDWICH SPOT', 256, 326, 477, 54, '#fff2c7', true)

  // No current sign witness for 174. Keep its cabinet slot unlettered.
  fill('#384943', 512, 0, 512, 382)
  type('172 – 182  RANCH DR.', 768, 30, 431, 29, '#fff8df')
  for (let j = 0; j < 4; j++) fill('#f4ead6', 520, 58 + 80 * j, 496, 74)
  type('Banana Leaf', 768, 95, 391, 46, '#286b39')
  type('THE SANDWICH SPOT', 768, 255, 436, 36, '#7f3235')
  type('verizon', 768, 335, 291, 52, '#c61e2d')

  for (let j = 0; j < 4; j++) {
    g.save()
    g.translate(j * 256, 384)
    g.beginPath()
    g.rect(0, 0, 256, 128)
    g.clip()
    const tint = g.createLinearGradient(0, 0, 0, 128)
    tint.addColorStop(0, '#1d2231')
    tint.addColorStop(0.48, ['#79899a', '#b97744', '#6f737e', '#517182'][j])
    tint.addColorStop(1, '#262331')
    fill(tint, 0, 0, 256, 128)
    for (let k = 0; k < 3; k++) {
      fill('#2729399c', 0, 51 + 23 * k, 256, 7)
      for (let q = -2; q <= 2; q++)
        fill('#ffdda3', 109 + (71 - 14 * k) * q, 17 + 10 * k, 38 - 7 * k, 3 - k * 0.7)
    }
    if (j === 1) {
      for (let k = 0; k < 5; k++) {
        const x = 13 + k * 56
        fill('#472c32', x, 60, 47, 32)
        fill('#ffcb75', x + 19, 47, 9, 10)
        fill('#f4d7af', x - 4, 86, 43, 9)
        fill('#353141', x + 8, 83, 16, 33)
      }
    } else if (j === 3) {
      for (let i = 0; i < 18; i++) fill('#b7c5c899', 0, i * 6, 256, 4)
    } else {
      for (const x of [12, 157]) {
        fill('#303541', x, 75, 88, 35)
        fill('#ffe1b5', x, 75, 88, 5)
        for (let i = 0; i < 4; i++) fill('#9caeb5', x + 7 + 20 * i, 64, 8, 10)
      }
    }
    fill('#23314452', 0, 0, 256, 128)
    g.transform(1, 0, -0.48, 1, 0, 0)
    for (const x of [49, 73, 199]) fill('#e0ffff20', x, 0, x === 73 ? 7 : 22, 128)
    g.restore()
    for (let k = 0; k <= 4; k++) fill('#262733', 256 * j + k * 63, 384, 4, 128)
    fill('#232332', 256 * j, 413, 256, 4)
    if (j === 2) fill('#e7bf83', 256 * j, 471, 256, 3)
  }
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  return map
}

export function ranchFaces(batch: Batches) {
  const points: number[] = [], uv: number[] = [], indices: number[] = []
  const origin = new T.Vector3(-3178, 6, 832)
  function panel(name: Face, x: number, z: number, y: number, yaw: number, w: number, h: number) {
    const [left, top, width, height] = rects[name]
    const i = points.length / 3
    for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      const dx = w * (a - 0.5)
      points.push(x - origin.x + dx * Math.cos(yaw), y - origin.y + h * (b - 0.5), z - origin.z - dx * Math.sin(yaw))
      uv.push((left + 1 + a * (width - 2)) / 1024, 1 - (top + 1 + (1 - b) * (height - 2)) / 512)
    }
    indices.push(i, i + 1, i + 2, i, i + 2, i + 3)
  }
  function finish() {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(points, 3))
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    g.setIndex(indices)
    const map = artwork()
    const mat = new T.MeshBasicMaterial({ map, alphaTest: 0.35 })
    const mesh = new T.Mesh(g, mat)
    mesh.position.copy(origin)
    mesh.userData.release = () => {
      mat.dispose()
      map.dispose()
    }
    batch.attach(mesh)
  }
  return { panel, finish }
}
