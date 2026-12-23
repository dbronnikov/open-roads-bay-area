import { STRIDE, bucket, type Terrain } from '../map'
import { beds, crowns, dividers, screens } from './ashlandData'
import { ashlandTree } from './ashlandTree'
import { palmPart } from './ashlandPalm'
import { ashlandWalk } from './ashlandWalk'
import { fence, plant, type Props } from './props'

// Only retire the duplicates at this frontage, after the stock random draws.
// Keep the four original dividers closest to driveway edges with their v15
// collision boxes. Houses calls this predicate at the street end of the fence.
export function ashlandFront(map: Terrain, x: number, z: number, tree = false) {
  if (x < 338 || x > 610 || z < 232 || z > 312) return false
  const hit = map.closest(x, z, 0)
  if (hit.seg.road.way !== 8966100 || hit.d > 13.3) return false
  return tree || !dividers.some(([, , u, v]) => Math.abs(x - u) < 0.02 && Math.abs(z - v) < 0.02)
}

// Thin redwood facing on retained v15 low walls. The original cap, concrete
// plinth, buried foot and exact blocker stay at their seeded positions.
function facing({ batch, map }: Props, [x, z, u, v]: number[]) {
  const length = Math.hypot(u - x, v - z)
  const mx = (x + u) / 2, mz = (z + v) / 2
  const add = batch.frame(mx, map.height(mx, mz), mz, Math.atan2(u - x, v - z))
  const boards = Math.ceil(length / 0.172)
  for (let j = 0; j < boards; j++) {
    const stain = ['#996146', '#ab7350', '#bf845f', '#a86e51', '#b07b58']
    add('box', 0, 0.54, ((j + 0.5) / boards - 0.5) * length,
      0.136, 0.88, length / boards - 0.009, stain[(j * j + 2 * j + boards) % 5])
  }
  const bays = Math.ceil(length / 2.43)
  for (let j = 0; j <= bays; j++) {
    add('box', 0, 0.52, (j / bays - 0.5) * (length - 0.1), 0.16, 1.13, 0.11, '#734931')
  }
}

export function ashland(key: number, props: Props) {
  if (key < STRIDE + 1 || key > STRIDE + 3) return
  const { map, batch, decor, block } = props
  const owns = (x: number, z: number) => bucket(x, z) === key
  if (owns(456, 277)) ashlandWalk(props)
  for (const [x, z, h, width, form] of crowns) {
    if (!owns(x, z)) continue
    if (form === 'fan') {
      batch.shape(palmPart(batch), x, map.height(x, z) - 0.065, z, width, h + 0.065, width, '#fff4eb', x)
      block(x, z, 0.51, 0.51)
      decor.shadows.push([x, z, 0.83], [x - h * 0.115, z + 0.18, width * 0.44])
    } else if (form === 'spire') plant(props, [x, z, h, width, form])
    else {
      const tint = ['#ffedcc', '#dfebcf', '#f2f9de', '#f7db90'][Math.floor(z) % 4]
      batch.shape(ashlandTree(batch, form === 'ash'), x, map.height(x, z) - .069, z, width, h + .069, width, tint, x)
      const trunk = Math.max(.19, width * .047)
      block(x, z, trunk, trunk)
      decor.shadows.push([x, z, trunk * 1.22], [x - h * .115, z + .18, width * .41])
    }
  }
  for (const row of screens) if (owns(row[0], row[1])) fence(props, row)
  for (const row of dividers) if (owns(row[0], row[1])) facing(props, row)
  for (const [x, z, h] of beds) {
    if (!owns(x, z)) continue
    const y = map.height(x, z)
    batch.shape('shrub0', x, y - 0.12, z, h * 1.06, h, h * 0.96, '#dce99b', z)
    if (h > .99) batch.shape('shrub1', x + 0.32, y - 0.09, z, h * 0.78, h * 0.69, h * 0.67, '#ebd38c', x)
    decor.shadows.push([x, z, h * 1.05])
  }
}
