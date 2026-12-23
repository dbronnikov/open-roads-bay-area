import * as T from 'three'
import type { Batches } from './batch'
import type { RecordAtSite } from './businessEvidence'

// Original paths in local sign coordinates. This module has no access to
// the store directory or any way of choosing a mark from a name.
type Sign = RecordAtSite['signs'][number]
function paint(art: Sign['art']) {
  const canvas = document.createElement('canvas')
  canvas.width = art === 'word' ? 1024 : 512
  canvas.height = art === 'word' ? 192 : art === 'pancake' ? 304 : 512
  const g = canvas.getContext('2d')!
  g.scale(canvas.width / 100, canvas.height / 100)
  function shape(path: string, fill: string, edge?: string) {
    const p = new Path2D(path)
    if (edge) {
      g.lineWidth = 3.7
      g.strokeStyle = edge
      g.lineJoin = 'round'
      g.stroke(p)
    }
    g.fillStyle = fill
    g.fill(p, 'evenodd')
  }
  const white = '#fffdf6'
  function circle(radius: number, color: string) {
    g.fillStyle = color
    g.beginPath()
    g.arc(50, 50, radius, 0, Math.PI * 2)
    g.fill()
  }
  if (art === 'union') {
    circle(49, '#ee4525')
    shape(
      'M24 28H59L56 37L31 73H17L43 39H20Z M86 29L80 39Q71 32 63 44C88 37 80 74 56 74C31 74 56 16 86 29Z M67 52C61 47 53 62 59 64C65 66 71 54 67 52Z',
      '#133b84',
      white,
    )
  } else if (art === 'arches') {
    shape(
      'M2 98C2 53 12 2 29 2C39 2 46 20 50 42C54 20 61 2 71 2C88 2 98 53 98 98H84C84 51 78 11 70 11C63 11 56 52 56 91H44C44 52 37 11 30 11C22 11 16 51 16 98Z',
      '#ffc52a',
    )
  } else if (art === 'pancake') {
    // Tall block lettering and older upward banner. No invented copy.
    shape(
      'M3 4H17V11H14V46H17V53H3V46H6V11H3Z M21 4H29V24H37V4H45V53H37V33H29V53H21Z M48 28C48 -7 74 -7 74 28C74 63 48 63 48 28Z M56 28C56 51 66 51 66 28C66 5 56 5 56 28Z M77 53V4H89C103 4 103 35 89 36H85V53Z M85 13H88C93 13 93 27 88 27H85Z',
      white,
    )
    shape('M6 81Q50 43 94 81L90 98Q50 65 10 98Z', '#cd2a37')
  } else if (art === 'seven') {
    g.fillStyle = white
    g.fillRect(0, 0, 100, 100)
    shape('M17 7H83V26H17Z', '#ee7624')
    shape('M51 7H83V26Q59 40 59 92H36Q36 52 58 26H51Z', '#d8312e')
    g.fillStyle = white
    g.fillRect(11, 49, 79, 19)
    g.scale(1, 1.28)
    g.fillStyle = '#126849'
    g.textAlign = 'center'
    g.font = '900 17px Arial'
    g.fillText('ELEVEn', 50, 51.3, 75)
  } else if (art === 'word') {
    // Proportioned specifically for the Landess fascia.
    g.scale(0.18, 1)
    g.textAlign = 'center'
    g.font = 'bold 103px Arial'
    g.fillStyle = white
    g.fillText('McDonald’s', 278, 85, 539)
  }
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  return new T.MeshLambertMaterial({ map, alphaTest: 0.42 })
}
export function install(batch: Batches, s: Sign, grade: number) {
  const [x, z, yaw, h, width, height] = s.mount
  const key = 'installation-' + s.art
  if (!batch.parts.has(key)) batch.parts.set(key, { geo: new T.PlaneGeometry(), mat: paint(s.art) })
  // Recessed dark return behind the cutout, never an emissive billboard.
  batch.shape(
    key,
    x - Math.sin(yaw) * 0.028,
    grade + h - 0.031,
    z - Math.cos(yaw) * 0.028,
    width,
    height,
    1,
    '#615559',
    yaw,
  )
  batch.shape(key, x, grade + h, z, width, height, 1, '#ffffff', yaw)
}
