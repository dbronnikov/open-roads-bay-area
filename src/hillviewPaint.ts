import type { TrafficControl } from './controls.ts'

// East Calaveras at Hillview. The Milpitas General Plan Draft EIR p. 3.14-8
// excludes the east leg. The three OSM footways below have ladder markings
// in the 2026-12-11 crop. USDA NAIP (May 2022) supports paired transverse
// lines ~3.4 m apart. Rung spacing, wear and line weights are illustrative.
type Ink = CanvasRenderingContext2D

// Local x runs along the mapped footway, y upstream. Stop the lane stripes
// at the walk, separately on each carriageway to leave median gaps open.
function ladder(g: Ink, x: number, z: number, yaw: number, width: number, lanes: number, clear: number, heading = yaw) {
  const half = width / 2, edge = half - 0.24
  g.save()
  // Follow the road through the skew rather than extending the footway normal.
  g.transform(Math.cos(yaw), Math.sin(yaw), -Math.sin(heading), Math.cos(heading), x, z)
  g.fillStyle = '#474961'
  g.fillRect(-half + 0.12, -clear, width - 0.24, clear + 1.85)

  // Reduce the pigment under both wheel tracks, keeping the outside
  // stripes readable through the same headlight and grain pass as asphalt.
  const ink = g.createLinearGradient(-half, 0, half, 0)
  for (let i = 0; i < lanes; i++) {
    for (const wheel of [0.26, 0.74]) {
      ink.addColorStop((i + wheel - 0.14) / lanes, '#eeeae0')
      ink.addColorStop((i + wheel) / lanes, '#c0c0c2')
      ink.addColorStop((i + wheel + 0.14) / lanes, '#eeeae0')
    }
  }
  g.fillStyle = ink
  for (const y of [-1.7, 1.7]) g.fillRect(-edge, y - 0.17, 2 * edge, 0.34)
  const count = Math.round(2 * edge / 1.32), pitch = 2 * edge / count
  for (let i = 0; i < count; i++) g.fillRect(-edge + (i + 0.5) * pitch - 0.29, -1.56, 0.58, 3.12)
  g.restore()
}

// Key each replacement to its original approach and bar. Use the ordinary
// paint path if a future road bake changes the layout. No control is moved.
export function paintHillview(g: Ink, c: TrafficControl) {
  if (!c.bar || c.kind !== 'signal' || c.group !== 65437711) return false
  const [x, z, width] = c.bar
  switch (c.from) {
    case 13284641846: { // West • footway 1447896056
      if (x !== -806.72 || z !== 227.25 || width !== 12.95) return false
      const yaw = Math.atan2(15.38, 4.35)
      ladder(g, -811.82, 228.65, yaw, 13.6, 4, 12, c.heading)
      ladder(g, -816.17, 213.27, yaw, 10.45, 3, 6, Math.atan2(8.83, 2.33))
      break
    }
    case 13284641848: // South • footway 1447896057
      if (x !== -789.17 || z !== 234.95 || width !== 5.65) return false
      ladder(g, -792.58, 234.28, Math.atan2(-6.8, 22.83), 12.6, 2, 6)
      break
    case 13284641845: { // North • footway 1447896058
      if (x !== -810.36 || z !== 200.96 || width !== 4.65) return false
      const yaw = Math.atan2(3.17, -11.44)
      ladder(g, -810.46, 200.65, yaw, 5.3, 1, 6, c.heading)
      ladder(g, -799.02, 197.48, yaw, 7.3, 2, 5, Math.atan2(2.69, -10.56))
      break
    }
    case 14461737277: // East • single transverse band at the signal node
      if (x !== -787.77 || z !== 205.79 || width !== 16.1) return false
      g.save()
      g.translate(-784.78, 205)
      g.rotate(c.heading)
      g.fillStyle = '#474961'
      g.fillRect(-width / 2 - 0.2, -8, width + 0.4, 8)
      g.fillStyle = '#dad8d5'
      g.fillRect(-width / 2, -0.23, width, 0.46)
      g.restore()
      break
    default:
      return false
  }
  return true
}
