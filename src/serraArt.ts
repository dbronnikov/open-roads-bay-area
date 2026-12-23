import * as T from 'three'
import type { Batches } from './batch'

// One local sheet. Only the three documented public faces carry lettering.
// The opposite side of the mission sign and the changeable panels stay plain.
function artwork() {
  const sheet = document.createElement('canvas')
  sheet.width = sheet.height = 1024
  const g = sheet.getContext('2d')!
  g.lineJoin = g.lineCap = 'round'
  g.textAlign = 'center'
  function title(text: string, font: string, x: number, y: number, width: number, color: string) {
    g.save()
    g.font = font
    g.fillStyle = color
    g.translate(x, y)
    g.scale(width / g.measureText(text).width, 1)
    g.fillText(text, 0, 0)
    g.restore()
  }
  // Freehand channel letters on the north gable, including their dark returns.
  g.save()
  g.translate(26, 18)
  g.transform(1, 0, -0.13, 1, 22, 0)
  const script = new Path2D(
    'M8 49 Q41 10 81 18 C33 75 40 124 89 115 C145 105 187 1 140 20 C92 38 94 131 149 114 Q212 97 206 19 ' +
      'M168 107 Q198 108 229 71 C213 111 237 131 283 72 C223 32 187 151 243 111 L288 65 Q264 120 291 115 ' +
      'Q327 110 363 56 C405 -10 354 -4 328 61 Q300 151 379 101 ' +
      'M463 69 C412 33 346 128 407 115 L463 69 L426 165 C400 229 312 183 411 149 Q482 122 521 65 ' +
      'M512 50 Q513 79 551 64 Q512 136 571 109 C640 87 632 53 604 64 C552 81 548 148 658 100 ' +
      'C714 72 694 51 667 68 C601 109 670 147 753 68 ' +
      'M759 64 L737 113 Q841 12 802 90 Q781 149 897 56 Q913 103 885 112 Q868 116 865 102 Q923 119 959 102',
  )
  g.lineWidth = 21
  for (const [y, color] of [
    [9, '#351424'],
    [-9, '#dd1536'],
  ] as const) {
    g.translate(0, y)
    g.strokeStyle = color
    g.stroke(script)
  }
  g.restore()

  // Rounded B/C monogram over the restaurant doors.
  g.fillStyle = '#161620'
  g.fillRect(0, 244, 478, 358)
  g.lineWidth = 13
  g.strokeStyle = '#ce253b'
  g.stroke(new Path2D('M192 381 L192 271 L245 271 C303 271 297 316 269 324 C303 334 305 381 246 381 Z'))
  g.strokeStyle = '#fff5e9'
  g.stroke(new Path2D('M252 302 L231 302 Q217 302 217 325 Q217 350 231 350 L252 350'))
  const font = 'bold 86px "Arial Rounded MT Bold",Arial,sans-serif'
  title('Bar', font, 75, 487, 133, '#e5263b')
  title('celona', font, 303, 487, 319, '#fff8ed')
  title('R E S T A U R A N T   |   B A R', '34px Georgia,serif', 239, 567, 407, '#f8eade')

  g.fillStyle = '#812633'
  g.beginPath()
  g.moveTo(519, 748)
  g.lineTo(519, 459)
  g.lineTo(635, 348)
  g.bezierCurveTo(669, 212, 862, 212, 896, 348)
  g.lineTo(1012, 459)
  g.lineTo(1012, 748)
  g.closePath()
  g.fill()
  g.strokeStyle = '#ffeecf'
  g.lineWidth = 12
  g.stroke()
  g.fillStyle = '#fff4d8'
  g.fill(
    new Path2D(
      'M710 501 L728 431 Q715 420 732 366 Q712 347 744 312 Q785 305 772 349 L770 372 L806 377 L826 355 L833 370 L815 394 L777 398 L790 469 L807 495 L799 502 Z',
    ),
  )
  g.lineWidth = 6
  g.stroke(new Path2D('M837 348 L795 501'))
  title('SERRA', 'bold 125px Georgia,serif', 766, 607, 398, '#fff3ce')
  title('CENTER', 'bold 117px Georgia,serif', 766, 712, 436, '#fff3ce')

  // Blue parking plaques on the two slim posts beside the planter.
  g.fillStyle = '#18417a'
  g.fillRect(0, 613, 106, 147)
  g.strokeStyle = '#eaf3ff'
  g.lineWidth = 4
  g.strokeRect(5, 618, 96, 137)
  g.lineWidth = 6
  g.beginPath()
  g.arc(45, 678, 24, 0.29, 4.54)
  g.stroke()
  g.stroke(new Path2D('M41 646 L46 670 L68 670 L79 690 L86 686 M45 659 H64'))
  g.fillStyle = '#eaf3ff'
  g.beginPath()
  g.arc(41, 635, 7, 0, Math.PI * 2)
  g.fill()
  title('PARKING', 'bold 15px Arial', 53, 723, 78, '#eaf3ff')
  title('ONLY', 'bold 16px Arial', 53, 742, 53, '#eaf3ff')

  // Reflected sky, tree line and angular glints on dark exterior glass.
  const sky = g.createLinearGradient(0, 774, 0, 1024)
  for (const [t, c] of [
    [0, '#202637'],
    [0.43, '#637887'],
    [0.57, '#d3af8e'],
    [0.64, '#4c4954'],
    [1, '#262331'],
  ] as const)
    sky.addColorStop(t, c)
  g.fillStyle = sky
  g.fillRect(0, 774, 1024, 250)
  for (let i = 0; i < 148; i++) {
    g.fillStyle = i % 2 ? '#1e2933a6' : '#293438ac'
    g.beginPath()
    g.arc(i * 7, 923 - 22 * Math.sin(0.051 * i + 0.6) ** 8 + 5 * Math.sin(i * 17), 14, 0, 2 * Math.PI)
    g.fill()
  }
  g.fillStyle = '#bfd4f022'
  for (const x of [100, 138, 545, 791, 807])
    g.fill(new Path2D('M' + x + ' 775 h' + ((x % 53) + 6) + ' l-85 248 h-' + ((x % 53) + 6) + ' Z'))
  const tex = new T.CanvasTexture(sheet)
  tex.colorSpace = T.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

// Repeat a staggered pan, curved barrel and shaded leading edge over pitched faces.
function clay() {
  const sheet = document.createElement('canvas')
  sheet.width = sheet.height = 256
  const g = sheet.getContext('2d')!
  for (let i = 0; i < 8; i++)
    for (let j = 0; j < 8; j++) {
      const x = i * 32,
        y = j * 32
      const barrel = g.createLinearGradient(x, 0, x + 32, 0)
      barrel.addColorStop(0, '#833e2b')
      barrel.addColorStop(0.17, '#e89d68')
      barrel.addColorStop(0.35, '#bb5c3c')
      barrel.addColorStop(0.48, '#713323')
      barrel.addColorStop(0.91, '#b66341')
      barrel.addColorStop(1, '#9b523b')
      g.fillStyle = barrel
      g.fillRect(x, y, 32, 32)
      g.fillStyle = 'rgba(62,26,29,' + (0.17 + 0.13 * Math.sin(i * 17 + j * 53)) + ')'
      g.fillRect(x, y, 32, 32)
      g.fillStyle = '#30162080'
      g.fillRect(x, y + 29, 32, 3)
    }
  const tex = new T.CanvasTexture(sheet)
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.colorSpace = T.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

type P = [number, number, number]
const panels = {
  pharmacy: [0, 0, 1024, 238],
  restaurant: [1, 245, 476, 356],
  serra: [508, 238, 514, 523],
  window: [2, 776, 1020, 246],
  access: [1, 614, 104, 145],
}
export function finishes(batch: Batches) {
  const x = -2390,
    z = 989
  function skin(mat: T.MeshBasicMaterial | T.MeshLambertMaterial) {
    const pos: number[] = [],
      uv: number[] = []
    function quad(p: P[], u: number, v: number, w: number, h: number, cut = 0) {
      const coords = [
        [u, v],
        [u + w, v],
        [u + w - cut, v + h],
        [u + cut, v + h],
      ]
      for (const i of [0, 1, 2, 0, 2, 3]) {
        pos.push(p[i][0] - x, p[i][1], p[i][2] - z)
        uv.push(...coords[i])
      }
    }
    function finish() {
      const geo = new T.BufferGeometry()
      geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
      geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
      geo.computeVertexNormals()
      const mesh = new T.Mesh(geo, mat)
      mesh.position.set(x, 0, z)
      mesh.userData.release = () => {
        mat.map?.dispose()
        mat.dispose()
      }
      batch.attach(mesh)
    }
    return { quad, finish }
  }
  const art = skin(new T.MeshBasicMaterial({ map: artwork(), alphaTest: 0.38 }))
  const tile = skin(new T.MeshLambertMaterial({ map: clay(), side: T.DoubleSide }))
  let windowIndex = 0
  return {
    face(name: keyof typeof panels, p: P[]) {
      const [u, v, w, h] = panels[name]
      if (name === 'window') {
        const offset = (windowIndex++ * 197) % 351
        art.quad(p, (u + offset) / 1024, 1 - (v + h) / 1024, 0.63, h / 1024)
      } else art.quad(p, u / 1024, 1 - (v + h) / 1024, w / 1024, h / 1024)
    },
    pitched(p: P[], width: number, slope: number, taper = 0) {
      tile.quad(p, 0, 0, width / 1.92, slope / 2.8, taper / 1.92)
    },
    finish() {
      tile.finish()
      art.finish()
    },
  }
}
