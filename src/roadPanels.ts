import * as T from 'three'
import type { Batches } from './batch'
import { symbol } from './signSymbols.ts'
import { eligible } from './survey.ts'
import type { SurveyFace } from './survey.ts'
const red = '#c51d29',
  ink = '#111215',
  white = '#fffefa',
  yellow = '#ffc414',
  school = '#d0f738',
  green = '#006243'
const inch = 0.0254
function artwork(code: string, text: string, ratio: number) {
  const canvas = document.createElement('canvas')
  canvas.width = code === 'D3-1' ? 512 : 384
  canvas.height = Math.max(72, Math.round(canvas.width / ratio))
  const g = canvas.getContext('2d')!
  g.scale(canvas.width, canvas.height)
  const diamond = /^W[0-9]/.test(code)
  const stop = code === 'R1-1'
  const yieldSign = code === 'R1-2'
  const danger = stop || yieldSign || code === 'WAY' || code === 'R5-1a'
  const warn = code === 'W11-2' || code === 'AHEAD' || code === 'SCHOOL'
  const bg =
    code === 'meterOn'
      ? ink
      : danger
        ? red
        : warn
          ? school
          : diamond || code === 'advisory'
            ? yellow
            : code === 'D3-1'
              ? green
              : code === 'D9-14'
                ? '#004888'
                : code === 'display'
                  ? ink
                  : white
  const fg =
    code === 'meterOn'
      ? '#ffb72d'
      : code === 'park'
        ? red
        : danger || code === 'D3-1' || code === 'D9-14'
          ? white
          : code === 'R26' || code === 'R26S'
            ? red
            : ink
  const panel = (pad: number, fill: string) => {
    g.beginPath()
    if (stop || diamond) {
      const n = stop ? 8 : 4,
        r = (0.5 - pad) / (stop ? Math.cos(Math.PI / 8) : 1)
      for (let i = 0; i < n; i++) {
        const a = (i * 2 * Math.PI) / n + (stop ? Math.PI / 8 : 0)
        g.lineTo(0.5 + r * Math.cos(a), 0.5 + r * Math.sin(a))
      }
      g.closePath()
    } else if (yieldSign) {
      g.moveTo(pad, pad * 0.61)
      g.lineTo(1 - pad, pad * 0.61)
      g.lineTo(0.5, 1 - 1.39 * pad)
      g.closePath()
    } else
      g.roundRect(
        pad,
        pad * ratio,
        1 - 2 * pad,
        1 - 2 * pad * ratio,
        Math.max(0.004, Math.min(0.07, 0.082 / ratio) - pad),
      )
    g.fillStyle = fill
    g.fill()
  }
  panel(0, bg)
  if (yieldSign) {
    panel(0.02, white)
    panel(0.034, red)
    panel(0.152, white)
  } else if (!['R5-1', 'display', 'meterOn'].includes(code)) {
    const w = code === 'D3-1' ? 0.006 : code === 'green' ? 0.013 : stop ? 0.037 : 0.023
    panel(w, fg)
    panel(w + (stop ? 0.031 : w * 1.11), bg)
  }
  function line(t: string, y: number, h: number, width: number, color = fg) {
    g.save()
    g.font = '700 100px Barlow, Arial, sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'alphabetic'
    const m = g.measureText(t)
    g.translate(0.5, y)
    g.scale(width / m.width, h / (m.actualBoundingBoxAscent + m.actualBoundingBoxDescent || 70))
    g.fillStyle = color
    g.fillText(t, 0, (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2)
    g.restore()
  }
  function lines(labels: string[], start: number, step: number, size: number) {
    labels.forEach((label, i) =>
      line(label, start + i * step, size, Math.min(0.78, label.length * size * 0.95)),
    )
  }
  if (!symbol(g, code))
    switch (code) {
      case 'R2-1':
        line('SPEED', 0.189, 0.143, 0.708)
        line('LIMIT', 0.396, 0.143, 0.566)
        line(text.split(' ').at(-1)!, 0.716, 0.34, text.endsWith(' 5') ? 0.32 : 0.72)
        break
      case 'R1-1':
        line('STOP', 0.5, 0.325, 0.86)
        break
      case 'R1-2':
        line('YIELD', 0.326, 0.145, 0.49, red)
        break
      case 'WAY':
        line(text, 0.5, 0.55, 0.81)
        break
      case 'D3-1':
        line(text, 0.5, 0.68, 0.89)
        break
      case 'R5-1':
        g.fillStyle = red
        g.beginPath()
        g.arc(0.5, 0.5, 0.49, 0, Math.PI * 2)
        g.fill()
        g.fillStyle = white
        g.fillRect(0.115, 0.429, 0.77, 0.142)
        line('DO NOT', 0.3, 0.13, 0.61, white)
        line('ENTER', 0.7, 0.14, 0.61, white)
        break
      case 'R5-1a':
        lines(['WRONG', 'WAY'], 0.317, 0.366, 0.244)
        break
      case 'R3-7R':
        lines(['RIGHT LANE', 'MUST', 'TURN RIGHT'], 0.245, 0.254, 0.142)
        break
      case 'R10-7':
        lines(['DO NOT', 'BLOCK', 'INTERSECTION'], 0.247, 0.251, 0.131)
        break
      case 'R10-11a':
        lines(['NO TURN', 'ON RED'], 0.362, 0.283, 0.174)
        break
      case 'W14-2':
        line('NO', 0.412, 0.121, 0.258)
        line('OUTLET', 0.59, 0.116, 0.603)
        break
      case 'R26':
      case 'R26S':
        line('NO', 0.18, 0.15, 0.42)
        line(code === 'R26' ? 'PARKING' : 'STOPPING', 0.394, 0.138, 0.829)
        line('ANY', 0.655, 0.129, 0.492)
        line('TIME', 0.822, 0.129, 0.55)
        break
      case 'R81':
        g.save()
        g.scale(1, 0.75)
        g.strokeStyle = ink
        g.lineWidth = 0.031
        for (const x of [0.273, 0.73]) {
          g.beginPath()
          g.arc(x, 0.55, 0.14, 0, Math.PI * 2)
          g.stroke()
        }
        g.stroke(
          new Path2D(
            'M.273 .55 L.413 .32 L.625 .32 L.487 .55 Z M.38 .235 L.487 .55 M.32 .235 H.45 M.73 .55 L.59 .194 H.71',
          ),
        )
        g.restore()
        line('BIKE', 0.66, 0.128, 0.53)
        line('LANE', 0.827, 0.128, 0.586)
        break
      case 'meterOn':
        line('METER', 0.339, 0.225, 0.864)
        line('ON', 0.676, 0.253, 0.49)
        break
      case 'green':
        line('1 CAR PER GREEN', 0.357, 0.214, 0.851)
        line('EACH LANE', 0.663, 0.213, 0.574)
        break
      case 'redL':
      case 'redR':
        line('STOP', 0.178, 0.145, 0.73)
        line('HERE ON', 0.374, 0.092, 0.801)
        line('RED', 0.555, 0.148, 0.568)
        g.fillStyle = ink
        g.save()
        if (code === 'redR') {
          g.translate(1, 0)
          g.scale(-1, 1)
        }
        g.fill(new Path2D('M.192 .888 L.345 .701 L.396 .762 L.75 .653 L.819 .737 L.466 .844 L.524 .905 Z'))
        g.restore()
        break
      case 'SCHOOL':
      case 'AHEAD':
        line(text, 0.5, 0.47, 0.814)
        break
      case 'condition':
        lines(['WHEN CHILDREN', 'ARE PRESENT'], 0.333, 0.34, 0.206)
        break
      case 'radar':
        lines(['RADAR', 'ENFORCED'], 0.331, 0.344, 0.237)
        break
      case 'advisory':
        line('25', 0.369, 0.46, 0.657)
        line('MPH', 0.796, 0.159, 0.567)
        break
      case 'display':
        g.fillStyle = white
        g.fillRect(0.02, 0.022, 0.96, 0.248)
        line('YOUR SPEED', 0.143, 0.115, 0.831)
        break
      case 'park':
        lines(
          text.includes('VEHICLES')
            ? ['NO PARKING', 'VEHICLES', 'OVER 6 FT', 'HIGH']
            : ['NO PARKING', 'ANY TIME'],
          0.205,
          0.212,
          0.124,
        )
        break
      default:
        throw Error('Missing sign drawing ' + code)
    }
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 8
  return map
}

// Mesh and mipmapped face shared across streaming cells. The rear is plain metal.
function panel(
  batch: Batches,
  code: string,
  legend: string,
  x: number,
  y: number,
  z: number,
  yaw: number,
  w: number,
  h: number,
  dual = false,
) {
  const key = 'survey/' + code + '/' + legend + '/' + w
  if (!batch.parts.has(key)) {
    const map = artwork(code, legend, w / h)
    batch.parts.set(key, {
      geo: new T.PlaneGeometry(),
      mat: new T.MeshBasicMaterial({ map, alphaTest: 0.39 }),
    })
    const back = new T.MeshBasicMaterial({ map, alphaTest: 0.39, side: T.BackSide })
    back.onBeforeCompile = (s) => {
      s.fragmentShader = s.fragmentShader.replace(
        '#include <alphatest_fragment>',
        '#include <alphatest_fragment>\n diffuseColor.rgb=vec3(.297,.28,.322);',
      )
    }
    batch.parts.set(key + '/back', { geo: new T.PlaneGeometry(), mat: back })
  }
  const add = (form: string, d: number, a: number) =>
    batch.shape(form, x + Math.sin(yaw) * d, y, z + Math.cos(yaw) * d, w, h, 1, '#ffffff', a)
  add(key, 0.079, yaw)
  if (dual) add(key, -0.079, yaw + Math.PI)
  else add(key + '/back', 0.072, yaw)
}
export function roadPanel(batch: Batches, f: SurveyFace, y: number) {
  if (!eligible(f)) return
  const { x, z, code, legend, extra } = f
  const yaw = Math.PI - (f.face * Math.PI) / 180
  const width = f.size[0] * inch
  const w = width * (code.startsWith('W') ? Math.SQRT2 : 1)
  const h = code === 'R1-2' ? w * Math.sqrt(0.75) : f.size[1] * inch * (code.startsWith('W') ? Math.SQRT2 : 1)
  if (f.alt && f.mount) {
    if (f.mount === 'timber') batch.shape('box', x, y + 1.29, z, 0.094, 2.65, 0.097, '#876954', yaw)
    const d = f.mount === 'timber' ? 0 : 0.16
    panel(batch, code, legend, x + d * Math.sin(yaw), y + f.alt, z + d * Math.cos(yaw), yaw, w, h)
    return
  }
  const up = extra === 'BEACON' ? 0.53 : extra === 'SCHOOL' ? 0.35 : extra === 'YOUR SPEED' ? 0.84 : 0
  const down =
    extra === 'SCHOOL'
      ? 0.465
      : extra === 'AHEAD'
        ? 0.35
        : extra === 'RADAR ENFORCED'
          ? 0.38
          : extra === '25 MPH + BIKE LANE'
            ? 1.305
            : extra?.startsWith('NO PARKING')
              ? 0.62
              : code === 'R1-1' && extra
                ? 0.2
                : 0
  const base = y + (code === 'D3-1' ? 2.96 + 0.25 * (f.tier ?? 0) : 2.134) + down
  const pole = base + h - y + up - 0.07
  if (!f.shared)
    batch.shape(
      'cylinder',
      x,
      y + pole / 2,
      z,
      f.light ? 0.125 : 0.055,
      pole,
      f.light ? 0.125 : 0.055,
      '#9897a0',
    )
  const plate = (c: string, t: string, bottom: number, width: number, height: number) =>
    panel(batch, c, t, x, bottom + height / 2, z, yaw, width, height)
  if (f.tier) {
    const start = y + 2.75
    batch.shape('cylinder', x, (start + base + 0.13) / 2, z, 0.055, base + 0.13 - start, 0.055, '#9897a0')
  }
  panel(batch, code, legend, x, base + h / 2, z, yaw, w, h, !!f.dual)
  if (code === 'R1-1' && extra) plate('WAY', extra, base - 0.196, 0.4572, 0.1524)
  if (code === 'D3-1' && extra)
    panel(batch, 'D3-1', extra, x, base - 0.14, z, yaw + Math.PI / 2, 1.22, 0.2286, true)
  if (extra === 'SCHOOL') {
    plate('SCHOOL', extra, base + h + 0.027, w, 0.305)
    plate('condition', 'WHEN CHILDREN ARE PRESENT', base - 0.444, w, 0.406)
  }
  if (extra === 'YOUR SPEED') plate('display', extra, base + h + 0.04, w, 0.782)
  if (extra === 'RADAR ENFORCED') plate('radar', extra, base - 0.362, w, 0.33)
  if (extra === 'AHEAD') plate('AHEAD', extra, base - 0.34, 0.61, 0.306)
  if (extra === '25 MPH + BIKE LANE') {
    plate('advisory', '25 MPH', base - 0.632, 0.61, 0.61)
    plate('R81', 'BIKE LANE', base - 1.265, 0.4572, 0.6096)
  }
  if ([3525, 3530, 3616].includes(f.id)) {
    batch.shape('box', x, y + pole + 0.145, z, 0.657, 0.052, 0.472, '#35384f', yaw)
  }
  if (extra === 'BEACON') {
    batch.shape('box', x, base + h + 0.248, z, 0.388, 0.41, 0.296, '#262630', yaw)
    batch.shape('box', x, base + h + 0.45, z, 0.415, 0.036, 0.45, '#272731', yaw)
    const d = 0.161
    if (!batch.parts.has('beaconGlass'))
      batch.parts.set('beaconGlass', {
        geo: new T.SphereGeometry(0.5, 16, 10),
        mat: new T.MeshLambertMaterial(),
      })
    batch.shape(
      'beaconGlass',
      x + d * Math.sin(yaw),
      base + h + 0.248,
      z + d * Math.cos(yaw),
      0.255,
      0.255,
      0.061,
      '#99572a',
      yaw,
    )
  }
  if (extra?.startsWith('NO PARKING')) plate('park', extra, base - 0.61, 0.46, 0.57)
}
