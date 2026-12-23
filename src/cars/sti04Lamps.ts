import * as T from 'three'
import type { Palette } from './finish'
import { patch, steps, rail, block, vec } from './surface'

// Front and rear drawings use normalized half-span (1000 units) and mm
// above ground. Bake into two curved overlays once per garage selection.
type Panel = (u: number, t: number, lift?: number) => T.Vector3
type Edge = (sign: number, u: number, y: number, lift?: number) => T.Vector3
export function lenses(
  body: T.Group,
  sign: number,
  us: number[],
  ts: number[],
  panel: Panel,
  edge: Edge,
  m: Palette,
) {
  const sheet = document.createElement('canvas')
  sheet.width = 1536
  sheet.height = 768
  const g = sheet.getContext('2d')!
  g.setTransform(0.768, 0, 0, -0.768, 768, 768)
  const ink = '#0b0b15',
    silver = '#dfebfc',
    pink = '#ff3666'
  type Ink = string | CanvasGradient
  function draw(d: string, fill: Ink, stroke?: Ink, n = 4) {
    const p = new Path2D(d)
    g.fillStyle = fill
    g.fill(p)
    if (stroke) {
      g.lineWidth = n
      g.strokeStyle = stroke
      g.stroke(p)
    }
    return p
  }
  function oval(x: number, y: number, r: number, h: number, c: Ink, stroke?: Ink, n = 3) {
    g.beginPath()
    g.ellipse(x, y, r, h, 0, 0, 2 * Math.PI)
    g.fillStyle = c
    g.fill()
    if (stroke) {
      g.lineWidth = n
      g.strokeStyle = stroke
      g.stroke()
    }
  }
  function text(value: string, x: number, y: number, size: number, color: string, italic = false, w = 1) {
    g.save()
    g.translate(x, y)
    g.scale(w, -1)
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.font = (italic ? 'italic ' : '') + '900 ' + size + 'px Arial, sans-serif'
    g.fillStyle = color
    g.shadowColor = ink
    g.shadowOffsetY = 1.6
    g.shadowBlur = 2
    g.fillText(value, 0, 0)
    g.restore()
  }
  function grad(y: number, end: number, ...colors: string[]) {
    const color = g.createLinearGradient(0, y, 0, end)
    colors.forEach((s, i) => color.addColorStop(i / (colors.length - 1), s))
    return color
  }
  function badge(x: number, y: number, w: number) {
    g.save()
    g.translate(x, y)
    g.scale(w / 100, w / 100)
    draw(
      'M-46 -16 L-39 -6 H-19 L-17 -3 H-37 Q-44 -3 -41 4 L-38 11 Q-36 16 -29 16 H-7 L-10 7 H-30 L-31 4 H-12 Q-7 4 -9 -2 L-13 -11 Q-15 -16 -21 -16 Z M-8 7 L-4 16 H34 L30 7 H17 L8 -16 H-4 L5 7 Z M18 -16 L25 4 H38 L30 -16 Z M27 7 L31 16 H44 L40 7Z',
      pink,
      '#ffd5df',
      1.5,
    )
    g.restore()
  }
  if (sign < 0) {
    // Intercooler opening, recessed bumper beam and raised front plate boss.
    const throat = draw(
      'M-468 435 H468 Q489 435 486 399 L464 254 Q462 222 413 222 H-413 Q-462 222 -464 254 L-486 399 Q-489 435 -468 435Z',
      grad(220, 435, '#5a6381', '#080816', '#020205', '#252336'),
      ink,
      10,
    )
    g.save()
    g.clip(throat)
    draw('M-500 433 H500 V377 H-500Z', grad(377, 433, '#161621', '#41414a', '#232330'))
    for (let i = 0; i < 12; i++) draw('M-427 ' + (248 + 9 * i) + 'h854v2h-854Z', '#292935')
    g.restore()

    const mouth = draw(
      'M-431 605 L-418 666 Q-412 705 -349 708 Q0 721 349 708 Q412 705 418 666 L431 605 Q437 576 389 572 Q0 561 -389 572 Q-437 576 -431 605Z',
      grad(562, 708, '#484865', '#171822', '#070710', '#171928'),
      ink,
      8,
    )
    g.save()
    g.clip(mouth)
    const net = draw('M-413 586 L-395 677 Q-393 697 -343 697 Q0 709 343 697 Q393 697 395 677 L413 586 Q0 568 -413 586Z', ink, '#6c6e76', 3)
    g.clip(net)
    for (let x = -450; x < 440; x += 22) {
      draw('M' + x + ' 594l106 103h4l-106 -103Z', '#313442')
      draw('M' + x + ' 594l-106 103h4l106 -103Z', '#242738')
    }
    g.restore()
    oval(0, 644, 66, 34, grad(611, 679, '#11102d', '#163676', '#10132f'), silver, 5)
    for (const [x, y, r] of [
      [-27, 7, 19],
      [19, 17, 8],
      [9, 0, 9],
      [40, 4, 9],
      [31, -13, 8],
      [-7, -13, 8],
    ]) {
      g.save()
      g.translate(x, y + 644)
      g.scale(r, r * 0.63)
      draw('M-1 0 L-.18 .18 L0 1 L.18 .18 L1 0 L.18 -.18 L0 -1 L-.18 -.18Z', silver)
      g.restore()
    }
    badge(317, 642, 96)
    for (const k of [-1, 1]) {
      g.save()
      g.scale(k, 1)
      const outline = draw(
        'M493 643 Q493 694 557 715 Q687 759 814 771 Q891 778 911 702 L930 573 Q930 568 904 569 L668 563 Q634 540 583 548 Q500 559 493 643Z',
        grad(545, 787, '#0b0919', '#535465', '#e2dcce', '#414256', '#b5cada'),
        ink,
        10,
      )
      g.save()
      g.clip(outline)
      draw('M548 708 Q714 768 823 763 L846 724 L675 692Z', grad(691, 761, '#90491a', '#ffd48e', '#f29a36'))
      draw('M833 760 Q873 773 915 705 L944 559 H849Z', grad(592, 773, '#b8550b', '#ffa723', '#ffd182'))
      for (let i = 0; i < 13; i++) draw('M' + (822 + i * 8) + ' 588l-41 169h4l41 -169Z', '#fff3ab62')
      const chrome = grad(568, 748, '#222335', '#e6e7e5', '#555969', '#e7edfb', '#555663')
      draw('M655 563 L682 679 Q775 789 837 661 L850 557Z', chrome, ink, 4)
      for (const [x, y, r] of [
        [760, 641, 85],
        [594, 631, 85],
      ]) {
        oval(
          x,
          y,
          r,
          r * (x > 700 ? 1.1 : 0.97),
          grad(y - r, y + r, '#7b7f93', '#f4f7ff', '#41495b', '#c3cddd', '#505568'),
          silver,
          4,
        )
        oval(
          x,
          y,
          r * 0.81,
          r * (x > 700 ? 0.956 : 0.799),
          grad(y - r, y + r, '#faf5e6', '#9ca5bc', '#292d3d', '#e1ecff'),
          ink,
          3,
        )
        for (let i = 0; i < 16; i++) {
          const a = (i * Math.PI) / 8
          oval(x + Math.sin(a) * r * 0.679, y + Math.cos(a) * r * 0.679, 3, 8, '#ffffffbc')
        }
        const light = g.createRadialGradient(x, y, 3, x, y, r * 0.925)
        // The outboard HID bowl lights on low beam. Leave the round
        // inner reflector visible with the high beam off.
        if (x < 700) {
          oval(x, y, 38, 33, grad(598, 665, '#434254', '#ddd9ce', '#575767', '#f8f9ff'), silver, 4)
          oval(x, y - 2, 21, 16, '#444653', '#b4b4bd', 2)
          oval(x - 7, y + 7, 9, 6, '#dfe6ed')
          continue
        }
        light.addColorStop(0, '#fff')
        light.addColorStop(0.39, '#eaf7ff')
        light.addColorStop(1, '#c8edff18')
        oval(x, y, r * 0.91, r * 0.888, light)
      }
      g.restore()
      draw('M537 701 Q679 755 840 764 Q763 764 537 701Z', '#ffffffdb')
      draw(
        'M540 403 Q542 446 597 446 L923 438 L902 350 Q878 242 751 235 L552 231 Q544 231 544 249Z',
        '#09133305',
        ink,
        5,
      )
      draw('M630 253 L636 429 L662 430 L655 256Z', grad(240, 420, '#3c538a', ink, '#181c30'))
      draw('M621 220 L829 228 Q817 192 787 192 L648 193Z', ink)
      if (k === -1) g.scale(-1, 1)
      badge(k * 754, 356, 134)
      text('SUBARU TECNICA', k * 754, 308, 13, silver, false, 1.16)
      text('INTERNATIONAL', k * 754, 289, 13, silver, false, 1.18)
      g.restore()
    }
  } else {
    for (const k of [-1, 1]) {
      g.save()
      g.scale(k, 1)
      const lamp = draw(
        'M483 610 Q503 800 608 844 Q747 895 881 901 Q955 906 963 828 Q970 710 923 652 Q881 602 789 599 L526 591 Q487 589 483 610Z',
        grad(598, 900, '#650813', '#b30e19', '#ff3021', '#a60814', '#f24235'),
        ink,
        9,
      )
      g.save()
      g.clip(lamp)
      for (const [x, y, r] of [
        [573, 667, 81],
        [760, 677, 72],
        [902, 759, 56],
      ]) {
        oval(x, y, r, r, '#ba081595', '#ee3725', 2)
        for (let j = 1; j <= 6; j++) oval(x, y, (j * r) / 7, (j * r) / 7, '#fa220c15', '#75041762', 2)
        oval(x, y, r * 0.548, r * 0.548, '#ff4b2f90')
      }
      draw(
        'M541 751 Q556 817 625 832 Q723 864 833 870 Q851 870 842 826 L825 769 Q821 753 790 752Z',
        grad(749, 877, '#ffefea', '#aaaab3', '#e5e0dc', '#b4bed1'),
        '#921629',
        5,
      )
      oval(625, 788, 34, 26, '#dee6efca')
      oval(740, 799, 19, 20, '#d67d26a8')
      for (let i = 0; i < 34; i++)
        draw(
          'M' + (557 + 8 * i) + ' 755l15 ' + (57 + 1.59 * i) + 'h3l-15 -' + (57 + 1.59 * i) + 'Z',
          '#fdfafa70',
        )
      for (let i = 0; i < 22; i++) draw('M486 ' + (615 + 12 * i) + 'h460v2H486Z', '#ffffff22')
      g.restore()
      draw('M492 606 L500 603 L490 569 H0 V576 H484Z', ink)
      draw('M638 847 L645 848 L653 991 L647 992Z', ink)
      g.restore()
    }
    text('S  U  B  A  R  U', 0, 791, 39, silver, false, 1.47)
    text('IMPREZA', -376, 640, 17, silver, false, 1.49)
    text('WRX', -376, 679, 35, silver, true, 1.39)
    badge(395, 657, 118)
    oval(288, 657, 15, 14, silver, ink)
    draw(
      'M-286 459 L286 459 L254 264 Q252 244 218 244 H-218 Q-252 244 -254 264Z',
      grad(244, 459, '#111434a3', '#252c46', '#040416fa'),
    )
  }
  const map = new T.CanvasTexture(sheet)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  const inkLayer = new T.MeshBasicMaterial({ map, alphaTest: 0.22, alphaToCoverage: true })
  const uv: number[] = []
  const overlay = patch(body, inkLayer, us, ts, (u, t) => {
    const p = panel(u, t, 0.0038)
    uv.push(0.5 + 0.5 * u * sign, p.y)
    return p
  })
  overlay.geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  if (sign < 0) return
  for (const k of [-1, 1]) {
    for (const x of [0.573, 0.76]) {
      const ring = steps(22, 0, Math.PI * 2)
      const spot = (a: number, r: number) =>
        edge(1, k * (x + 0.051 * r * Math.sin(a)), (x < 0.6 ? 0.667 : 0.677) + 0.047 * r * Math.cos(a), 0.01)
      patch(body, m.tail, ring, [0.11, 0.58], spot)
      rail(
        body,
        ring.map((a) => spot(a, 1)),
        0.0022,
        m.tail,
      )
    }
  }
  // Flat plate in the lower bumper recess.
  block(body, m.black, vec(0, 0.357, 2.165), 0.326, 0.169, 0.036, 0.009)
  const plate = document.createElement('canvas')
  plate.width = 384
  plate.height = 192
  const h = plate.getContext('2d')!
  h.fillStyle = '#18141e'
  h.fillRect(0, 0, 384, 192)
  h.fillStyle = h.strokeStyle = '#f7be62'
  h.lineWidth = 4
  h.strokeRect(6, 6, 372, 180)
  h.textAlign = 'center'
  h.font = 'bold 24px sans-serif'
  h.fillText('CALIFORNIA', 192, 35)
  h.font = 'bold 99px monospace'
  h.fillText('AFTRHRS', 192, 146, 337)
  const plateMap = new T.CanvasTexture(plate)
  plateMap.colorSpace = T.SRGBColorSpace
  const face = patch(body, new T.MeshBasicMaterial({ map: plateMap }), 1, 1, (u, v) =>
    vec(0.306 * (u - 0.5), 0.357 + 0.152 * (v - 0.5), 2.184),
  )
  face.geometry.setAttribute('uv', new T.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1], 2))
}
