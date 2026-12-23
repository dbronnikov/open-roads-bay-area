import type { Corridor } from './corridor'
import type { Point } from './map'
import type { Path, Place, RoadIndex } from './navigation'

const colors = {
  Milpitas: ['#9aaebc', '#d5dfe2'],
  'San José': ['#449b86', '#95dfc4'],
  'Unincorporated Santa Clara County': ['#cfa477', '#ffcd94'],
}
type Name = keyof typeof colors
const ink = '#15191c'

export function corridorMap(region: Corridor, index: RoadIndex) {
  const pts = index.map.data.points
  const outline = new Path2D()
  for (const i of region.loop) outline.lineTo(pts[i][0], pts[i][1])
  const zones = region.zones.map(({ name, rings }) => {
    const shape = new Path2D()
    for (const ring of rings) {
      shape.moveTo(...ring[0])
      for (let i = 1; i < ring.length; i++) shape.lineTo(...ring[i])
      shape.closePath()
    }
    return { shape, name: name as Name }
  })
  // Generate a muted hillshade from the same projected height field. This
  // shows the ridge between bends without fetching a map or an image.
  const relief = document.createElement('canvas')
  const pixel = 20, edge = 1100, north = -2500
  relief.width = Math.ceil((region.east - edge) / pixel)
  relief.height = Math.floor((region.bottom - north) / pixel)
  const shading = relief.getContext('2d')!
  const height = (i: number, j: number) => index.map.height(edge + pixel * i, north + pixel * j)
  const terrain = new Float32Array(relief.width * relief.height)
  for (let i = 0; i < terrain.length; ++i)
    terrain[i] = height(i % relief.width, Math.floor(i / relief.width))
  const pixels = shading.createImageData(relief.width, relief.height)
  for (let i = relief.width; i < terrain.length - relief.width; i++) {
    const dx = terrain[i + 1] - terrain[i - 1], dz = terrain[i + relief.width] - terrain[i - relief.width]
    const light = (dx * .7 + dz * .55) / pixel
    const fade = Math.min(1, (terrain[i] - 65) / 120, i % relief.width / 25,
      (relief.width - i % relief.width) / 45, i / relief.width / 35, (terrain.length - i) / relief.width / 35)
    if (fade > 0) pixels.data.set(light > 0 ? [255,222,172,Math.min(55,light*46*fade)] :
      [3,7,31,Math.min(120,-light*114*fade)], i*4)
  }
  shading.putImageData(pixels, 0, 0)
  function areas(g: CanvasRenderingContext2D, scale: number) {
    for (const { shape, name } of zones) {
      g.fillStyle = colors[name][0] + (name === 'Milpitas' ? '27' : '20')
      g.fill(shape, 'evenodd')
    }
    g.drawImage(relief, edge, north, relief.width * pixel, relief.height * pixel)
    const city = zones.find(z => z.name === 'Milpitas')!
    g.setLineDash([5 / scale, 4 / scale])
    g.lineWidth = 1.6 / scale
    g.strokeStyle = colors.Milpitas[1]
    g.stroke(city.shape)
    g.setLineDash([])
  }
  function legend(g: CanvasRenderingContext2D, compact: boolean) {
    g.save()
    g.translate(48, 13)
    g.font = '600 12px Barlow'
    g.textAlign = 'left'
    g.textBaseline = 'middle'
    let x = 0
    for (const { name } of zones) {
      const label = name.startsWith('Unincorporated')
        ? compact ? 'Unincorp.' : 'Unincorporated county'
        : name
      const width = g.measureText(label).width
      g.fillStyle = '#111518ee'
      g.beginPath()
      g.roundRect(x, 0, width + 29, 22, 6)
      g.fill()
      g.fillStyle = colors[name][1]
      if (name === 'Milpitas') {
        g.fillRect(x + 6, 10, 4, 2)
        g.fillRect(x + 12, 10, 4, 2)
      } else {
        g.beginPath()
        g.arc(x + 11, 11, 4, 0, Math.PI * 2)
        g.fill()
      }
      g.fillText(label, x + 21, 11)
      x += width + 34
    }
    g.restore()
  }
  function highlight(g: CanvasRenderingContext2D, scale: number) {
    if (scale > .48) return
    g.lineJoin = 'round'
    g.lineCap = 'round'
    g.lineWidth = Math.max(5 / scale, 11)
    g.strokeStyle = ink
    g.stroke(outline)
    g.lineWidth = Math.max(2.6 / scale, 7)
    g.strokeStyle = '#ffd183'
    g.stroke(outline)
  }
  function itinerary(start: Place): Path {
    const loop = region.loop
    const p: Point = [start.x, start.z, 0]
    const points = [p, ...loop.slice(1).map(i => pts[i]), p]
    const roads = loop.slice(1).map((to, i) => index.links.get(loop[i])!.find(e => e.to === to)!.road)
    roads.push(start.road)
    const length = points.slice(1).reduce((d, q, i) => d + Math.hypot(q[0] - points[i][0], q[1] - points[i][1]), 0)
    return { points, roads, names: roads.map(r => r.name), length }
  }
  return { areas, legend, highlight, itinerary }
}
