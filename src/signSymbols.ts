// The caller supplies an upright 0..1 panel with its border and background.
// W signs use the full bounding square of a diamond. R and D signs use rectangles.
export function symbol(ctx: CanvasRenderingContext2D, code: string): boolean {
  const ink = '#101214',
    red = '#d92425'
  const fill = (path: string, color = ink) => {
    ctx.fillStyle = color
    ctx.fill(new Path2D(path))
  }
  const disc = (x: number, y: number, r: number, color: string) => {
    const p = new Path2D()
    p.arc(x, y, r, 0, 2 * Math.PI)
    ctx.fillStyle = color
    ctx.fill(p)
  }
  ctx.save()
  ctx.scale(0.01, 0.01)
  switch (code) {
    case 'W3-1':
      fill('M50 14 L63 32 L54 29 V38 H46 V29 L37 32 Z')
      fill('M42 42 H58 L69 53 V69 L58 80 H42 L31 69 V53 Z', red)
      break
    case 'W4-1R':
      fill(
        'M43 80 V33 L34 37 L47 15 L60 37 L51 33 V40 Q51 50 62 55 Q76 62 76 72 H67 Q67 66 59 63 L51 58 V80 Z',
      )
      break
    case 'W3-3':
      fill('M42 19 H58 Q61 19 61 22 V78 Q61 81 58 81 H42 Q39 81 39 78 V22 Q39 19 42 19')
      disc(50, 31, 8, red)
      disc(50, 50, 8, '#ffcb13')
      disc(50, 69, 8, '#00a35e')
      break
    case 'R3-1':
    case 'R3-2':
    case 'R3-4': {
      // Mirror the turn arrow alone so all three prohibitions share a slash.
      ctx.save()
      if (code === 'R3-2') {
        ctx.translate(100, 0)
        ctx.scale(-1, 1)
      }
      if (code === 'R3-4') {
        fill('M71 72 H61 V44 A11 11 0 0 0 39 44 V51 L47 48 L34 68 L21 48 L29 51 V44 A21 21 0 0 1 71 44 Z')
      } else {
        fill('M30 73 V52 Q30 34 48 34 H56 L53 25 L76 40 L53 55 L56 46 H49 Q42 46 42 53 V73 Z')
      }
      ctx.restore()
      const ban = new Path2D()
      ban.arc(50, 50, 36, 0, Math.PI * 2)
      ban.moveTo(25, 25)
      ban.lineTo(75, 75)
      ctx.lineWidth = 8.5
      ctx.strokeStyle = red
      ctx.stroke(ban)
      break
    }
    case 'W11-2':
      disc(47, 25, 6.5, ink)
      // Walking silhouette with distinct bent elbows, knee and trailing leg.
      fill(
        'M47 33 Q51 31 55 34 L65 41 Q67 42 67 46 V56 Q64 61 61 56 V46 L56 43 L54 53 L65 71 Q66 76 60 76 L47 60 L43 65 L41 77 Q36 81 34 76 L36 62 L42 51 L44 42 L39 49 L30 54 Q26 53 28 49 L35 44 L41 35 Z',
      )
      break
    case 'R4-7':
      fill('M16 12 H39 V45 A11.5 11.5 0 0 1 16 45 Z')
      fill(
        'M21 88 C21 67 39 64 51 55 Q60 49 60 37 V33 L49 38 L67 11 L85 38 L74 33 V38 C74 60 60 65 47 72 Q35 78 35 88 Z',
      )
      break
    case 'W1-2R':
      fill('M39 77 V54 Q39 44 46 37 L55 28 L47 24 L69 23 L68 45 L62 36 L54 44 Q49 49 49 55 V77 Z')
      break
    case 'D9-14':
      ctx.fillStyle = '#fff'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.font = 'bold 24px Arial, sans-serif'
      ctx.fillText('POLICE', 50, 51, 78)
      break
    default:
      ctx.restore()
      return false
  }
  ctx.restore()
  return true
}
