import * as T from 'three'
import type { Batches } from './batch'

// One local atlas for the arcade glazing and the observed, lettered faces.
// All artwork below is drawn here. No image requests or downloaded fonts.
type Rect = [number, number, number, number]
const cells = {
  cafe: [0, 0, 256, 236],
  door: [256, 0, 256, 236],
  dining: [512, 0, 256, 236],
  specials: [768, 0, 256, 236],
  shop: [0, 240, 256, 232],
  blinds: [256, 240, 256, 232],
  drapes: [512, 240, 256, 232],
  bamboo: [768, 240, 256, 232],
  ranch: [0, 480, 1024, 208],
  monument: [0, 688, 384, 164],
  pot: [384, 688, 640, 164],
  bento: [0, 852, 384, 126],
  bedding: [384, 852, 300, 126],
  shanghai: [684, 852, 340, 126],
} satisfies Record<string, Rect>
type Cell = keyof typeof cells
const size = 1024

function draw() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const g = canvas.getContext('2d')!
  const rect = (color: string | CanvasGradient, x: number, y: number, w: number, h: number) => {
    g.fillStyle = color
    g.fillRect(x, y, w, h)
  }
  function text(label: string, x: number, y: number, w: number, h: number, color: string, italic = false) {
    g.font = (italic ? 'italic ' : '') + '900 100px Arial, "PingFang SC", sans-serif'
    g.textBaseline = 'middle'
    g.textAlign = 'center'
    g.save()
    g.translate(x, y)
    g.scale(w / Math.max(g.measureText(label).width, 1), h / 74)
    g.fillStyle = '#421e22'
    g.fillText(label, 2, 5)
    g.fillStyle = color
    g.fillText(label, 0, 0)
    g.restore()
  }
  for (const style of ['cafe', 'shop', 'door', 'blinds', 'dining', 'specials', 'drapes', 'bamboo'] as const) {
    const [u, v, , h] = cells[style],
      w = 512
    g.save()
    g.translate(u, v)
    g.scale(0.5, 1)
    g.beginPath()
    g.rect(0, 0, w, h)
    g.clip()
    const door = style === 'door',
      cafe = style === 'cafe'
    const light = g.createLinearGradient(0, 0, 0, h)
    light.addColorStop(0, '#1b1c29')
    light.addColorStop(0.42, cafe ? '#b16c3e' : '#d0a276')
    light.addColorStop(1, '#48383e')
    rect(light, 0, 0, w, h)
    for (let row = 0; row < 4; row++) {
      const d = 110 - row * 19
      for (let i = -4; i <= 4; i++)
        rect('#ffefcb', 256 + (i - 0.29) * d, 25 + row * (23 - row * 2.6), d * 0.54, 5 - row)
    }
    if (style === 'drapes') {
      for (let i = 0; i < 17; i++) {
        const x = i * 31
        const hue = ['#95786a', '#f6d7af', '#b5978b', '#99adad'][i % 4]
        rect(hue, x, 50, 28, 167)
        rect('#ffe8d584', x + 3, 50, 5, 167)
        rect('#1d1d2466', x + 19, 50, 9, 167)
      }
      for (const x of [0, 262]) {
        rect('#cbac86', x, 175, 245, 62)
        rect('#f1dbbc', x + 10, 147, 91, 29)
        rect('#f3e6d3', x + 119, 147, 101, 29)
        rect('#915f54', x + 5, 192, 234, 20)
      }
    } else if (style === 'blinds') {
      for (let i = 0; i < 21; i++) rect('#394454aa', 0, 54 + i * 9, 512, 5)
      rect('#c5c2ae88', 0, 144, 512, 96)
    } else if (style === 'bamboo') {
      rect('#634233', 0, 70, 512, 170)
      for (let i = 0; i < 39; i++) rect('#d99256', i * 13, 64, 6, 155)
      rect('#241d27', 0, 154, w, 70)
      rect('#efc796', 0, 151, w, 4)
    } else if (cafe || style === 'dining' || style === 'specials') {
      for (let i = 0; i < 4; i++) {
        const x = i * 129
        rect('#352226', x, 78, 120, 49)
        for (let j = 0; j < 5; j++) {
          rect('#ffcd8d', x + 6, 84 + j * 8, 39 + ((i * 7 + j * 13) % 33), 2)
          rect('#ffecd0', x + 91, 84 + j * 8, 17, 2)
        }
        rect('#512829', x - 9, 162, 38, 46)
        rect('#e8b277', x + 22, 164, 81, 7)
        rect('#392129', x + 54, 171, 7, 56)
        rect('#332332', x + 65, 0, 2, 72)
        rect('#d2633a', x + 46, 61, 39, 14)
        rect('#fff0b8', x + 50, 75, 32, 4)
        const pool = g.createRadialGradient(x + 64, 75, 1, x + 64, 75, 68)
        pool.addColorStop(0, '#ffd18fa6')
        pool.addColorStop(1, '#ff834400')
        rect(pool, x - 3, 7, 136, 136)
      }
      // Illustrated dish cards inside the two restaurant windows.
      if (!cafe)
        for (const x of style === 'specials' ? [17, 141, 268, 395] : [19, 393]) {
          rect(style === 'specials' ? '#912c29' : '#343038', x, 84, 98, 114)
          rect('#ffe2ac', x + 15, 91, 65, 5)
          rect('#e99c66', x + 24, 102, 49, 3)
          g.fillStyle = '#ffebca'
          g.beginPath()
          g.ellipse(x + 48, 140, 38, 23, 0, 0, Math.PI * 2)
          g.fill()
          for (let j = 0; j < 30; j++) {
            g.fillStyle = ['#a53d22', '#c86330', '#f2ac42', '#488249'][(j + x) % 4]
            g.beginPath()
            g.ellipse(x + 48 + Math.cos(j * 1.3) * 25, 140 + Math.sin(j * 3.5) * 11, 8, 4, j, 0, Math.PI * 2)
            g.fill()
          }
          rect('#f4c68d', x + 14, 177, 72, 3)
          rect('#f4c68d', x + 26, 185, 50, 2)
        }
    } else if (door) {
      for (const side of [0, 1])
        for (let i = 0; i < 4; i++) {
          const x = side ? 382 + i * 21 : 88 - i * 32
          rect('#57392d', x, 75 - i * 8, 43, 89 + i * 15)
          rect('#e3a269', x + 2, 80 - i * 8, 38, 44 + i * 7)
          rect('#9b4538', x + 3, 140 - i * 3, 37, 17 + i * 7)
        }
      rect('#f0bd80', 165, 101, 181, 5)
      rect('#594032', 190, 125, 139, 38)
      rect('#e6ac7a', 189, 123, 141, 4)
      for (const x of [171, 340]) {
        rect('#32273a', x, 37, 3, 42)
        rect('#ffe38a', x - 13, 79, 29, 14)
      }
    } else {
      for (let i = 0; i < 6; i++) {
        const x = i * 86
        rect('#2c2030', x, 88, 84, 122)
        for (let j = 0; j < 5; j++) {
          for (let k = 0; k < 7; k++) {
            const h = 7 + ((k * 13 + j * 7 + i) % 12)
            rect(
              ['#df7f49', '#ab4451', '#95ae83', '#ebc997', '#efb66b'][(k + j * i) % 5],
              x + 4 + k * 11,
              110 + j * 22 - h,
              10,
              h,
            )
          }
          rect('#d7ad87', x, 110 + 22 * j, 84, 3)
        }
      }
    }
    const sky = g.createLinearGradient(0, 0, 0, h)
    sky.addColorStop(0, '#17293ee6')
    sky.addColorStop(0.3, '#46617a70')
    sky.addColorStop(0.49, '#b9bac34c')
    sky.addColorStop(0.56, '#33324b2b')
    sky.addColorStop(1, '#282c4180')
    rect(sky, 0, 0, w, h)
    if (style === 'specials' || style === 'dining') {
      rect('#932a24', 0, 169, 512, 56)
      for (let i = 0; i < 12; i++) rect('#ffc675', i * 44 + 2, 183, 37, 4)
      rect('#ffd793', 0, 195, 512, 2)
    }
    g.transform(1, 0, -0.46, 1, 0, 0)
    for (const p of [67, 219, 253, 455, 514]) rect('#cfdaf017', p, 0, p % 2 ? 30 : 10, h)
    g.restore()
    g.save()
    g.translate(u, v)
    g.scale(0.5, 1)
    for (let i = 0; i <= 4; i++) {
      const x = Math.min(506, i * 127)
      rect('#292e37', x, 0, 5, h)
      rect('#cec8be', x + 2, 0, 2, h)
    }
    for (const y of [3, 53, 162, 231]) {
      rect('#272831', 0, y, w, 5)
      rect('#cbc9c8', 0, y, w, 1.9)
    }
    if (door || style === 'dining') {
      for (const x of [233, 269]) {
        rect('#32252a', x, 121, 9, 42)
        rect('#f6deb7', x + 1, 121, 4, 40)
      }
      rect('#883840', 276, 99, 62, 16)
      rect('#f6debd', 281, 103, 47, 3)
    }
    g.restore()
  }

  // The 338 gable and frontage lettering are separate from the shopping
  // center monument. No reverse faces or other branches inherit either.
  text('RANCH', 207, 610, 386, 78, '#f4342b')
  text('MARKET', 803, 610, 414, 78, '#fa392f')
  text('99', 500, 574, 123, 108, '#fb3927')
  text('MILPITAS', 192, 733, 357, 57, '#f3332a')
  text('SQUARE', 192, 807, 302, 55, '#fff8de')
  text('Tasty Pot', 704, 749, 415, 81, '#ed3024', true)
  text('Innovation', 704, 816, 263, 27, '#352c32')
  rect('#222128', 123, 858, 138, 114)
  text('THE', 192, 881, 70, 17, '#faf3d9')
  text('BENTO', 192, 910, 124, 22, '#faf3d9')
  text('BOX', 192, 944, 88, 22, '#faf3d9')
  text('Qbedding', 534, 916, 267, 57, '#fff3e0')
  text('上海家常菜', 854, 916, 301, 61, '#53acff')
  return canvas
}

export function shopArt(batch: Batches) {
  const positions: number[] = [],
    uv: number[] = [],
    indices: number[] = []
  const at = new T.Vector3(-2940, 8, 1450)
  function panel(cell: Cell, x: number, y: number, z: number, yaw: number, w: number, h: number) {
    const [u, v, width, height] = cells[cell]
    const c = Math.cos(yaw),
      s = Math.sin(yaw)
    const i = positions.length / 3
    for (const [a, b] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ]) {
      const t = (a - 0.5) * w
      positions.push(x - at.x + c * t, y - at.y + h * (b - 0.5), z - at.z - s * t)
      uv.push((u + 1 + a * (width - 2)) / size, 1 - (v + 1 + (1 - b) * (height - 2)) / size)
    }
    indices.push(i, i + 1, i + 2, i, i + 2, i + 3)
  }
  function finish() {
    if (!positions.length) return
    const map = new T.CanvasTexture(draw())
    map.colorSpace = T.SRGBColorSpace
    map.anisotropy = 4
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
    geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    geo.setIndex(indices)
    const mat = new T.MeshBasicMaterial({ map, alphaTest: 0.35 })
    // Subtle internal shade and reflections at grazing angles for glass only.
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader =
        'varying vec3 squareEye;\n' +
        shader.vertexShader.replace(
          '#include <project_vertex>',
          `
        #include <project_vertex>
        squareEye = -mvPosition.xyz;
      `,
        )
      shader.fragmentShader =
        'varying vec3 squareEye;\n' +
        shader.fragmentShader.replace(
          '#include <opaque_fragment>',
          `
        vec3 dx=dFdx(squareEye),dy=dFdy(squareEye);
        if(vMapUv.y>.536) {
          float cosine=abs(dot(normalize(cross(dx,dy)), normalize(squareEye)));
          float height=fract(vMapUv.y*4.2666667-.2666667);
          float shade= .76+.24*smoothstep(0.,.18,height);
          vec3 reflection=mix(vec3(.18,.19,.26),vec3(.42,.35,.33),smoothstep(.42,.9,height));
          outgoingLight=mix(outgoingLight*shade,reflection,.23*pow(max(0.,1.-cosine),2.));
        }
        #ifdef TONE_MAPPING
          outgoingLight*=vMapUv.y>.536?1.45:2.36;
        #endif
        #include <opaque_fragment>
      `,
        )
    }
    const mesh = new T.Mesh(geo, mat)
    mesh.position.copy(at)
    mesh.userData.release = () => {
      mat.dispose()
      map.dispose()
    }
    batch.attach(mesh)
  }
  return { panel, finish }
}
