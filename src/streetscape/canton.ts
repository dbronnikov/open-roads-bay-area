import type { Terrain } from '../map'
import { bucket, put } from '../map'
import treeRows from './trees.json'
import fenceRows from './fences.json'
import power from './poles.json' with { type: 'json' }
import {
  fence,
  plant,
  span,
  streetLight,
  support,
  type Fence,
  type Lamp,
  type Props,
  type Support,
  type Tree,
} from './props'

// Only this surveyed street owns replacement frontage. Nearby yards, the
// rest of the city and permanent landmark props keep their existing logic.
export function onCanton(map: Terrain, x: number, z: number) {
  if (x < 59 || x > 1195 || z < 43 || z > 251) return false
  const hit = map.closest(x, z, 0)
  return hit.seg.road.way === 8963189 && hit.d <= 12
}
const trees = treeRows as Tree[],
  lamps = power.lamps as Lamp[]
const runs = power.runs as Support[][]
export function replaced(map: Terrain, x: number, z: number, tree: boolean) {
  if (x < 45 || x > 1210 || z < 30 || z > 275) return false
  if (onCanton(map, x, z)) return true
  // A crown peak can be in the next district or nearer a side street.
  if (
    tree &&
    trees.some(([u, v, , diameter]) => (x - u) ** 2 + (z - v) ** 2 < Math.max(2.4, diameter * 0.42) ** 2)
  )
    return true
  return lamps.some(([u, v]) => (x - u) ** 2 + (z - v) ** 2 < (tree ? 1.4 : 6) ** 2)
}

// Stream once per owner. Batch geometry, signals, collision bins and flat
// terrain decorations all follow the existing 192 m district lifecycle.
type Draw = (props: Props) => void
const cells = new Map<number, Draw[]>()
function add(x: number, z: number, draw: Draw) {
  put(cells, bucket(x, z), draw)
}
for (const row of trees) add(row[0], row[1], (p) => plant(p, row))
for (const row of fenceRows as Fence[])
  add((row[0] + row[2]) / 2, (row[1] + row[3]) / 2, (p) => fence(p, row))
for (const lamp of lamps) add(lamp[0], lamp[1], (p) => streetLight(p, lamp))
for (const run of runs)
  run.forEach(([x, z], i) => {
    add(x, z, (p) => support(p, run, i))
    if (i + 1 < run.length) add((x + run[i + 1][0]) / 2, (z + run[i + 1][1]) / 2, (p) => span(p, run, i))
  })
export function canton(key: number, props: Props) {
  for (const draw of cells.get(key) ?? []) draw(props)
}
