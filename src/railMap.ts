import type { RailPlan } from './railPlan'
import type { RailKind } from './railTypes'
export function railMap(rail?: RailPlan) {
  const strokes = new Map<RailKind, Path2D>()
  for (const line of rail?.data.lines ?? []) {
    const path = strokes.get(line.kind) ?? new Path2D()
    strokes.set(line.kind, path)
    line.points.forEach(([x, , z], i) => {
      if (!i) path.moveTo(x, z)
      else path.lineTo(x, z)
    })
  }
  const colors = { bart: '#6bdafc', freight: '#aea3aa', vta: '#ff9856' }
  return (c: CanvasRenderingContext2D, s: number) => {
    c.save()
    c.lineCap = 'butt'
    for (const k of ['freight', 'vta', 'bart'] as RailKind[]) {
      const path = strokes.get(k)
      if (!path) continue
      const w = Math.max((k === 'freight' ? 0.6 : 1.7) / s, k === 'freight' ? 1 : 1.75)
      c.setLineDash([])
      c.lineWidth = w + 1.5 / s
      c.strokeStyle = '#27213d'
      c.stroke(path)
      c.strokeStyle = colors[k]
      c.lineWidth = w
      if (k === 'freight') c.setLineDash([4 / s, 3 / s])
      c.stroke(path)
    }
    c.setLineDash([])
    for (const stop of rail?.data.stations ?? []) {
      c.beginPath()
      c.arc(stop.x, stop.z, (stop.kind === 'bart' ? 5 : 3.8) / s, 0, Math.PI * 2)
      c.fillStyle = '#1d1832'
      c.fill()
      c.lineWidth = 1.75 / s
      c.strokeStyle = colors[stop.kind]
      c.stroke()
    }
    c.restore()
  }
}
