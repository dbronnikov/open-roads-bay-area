import type { Road, Terrain } from '../map.ts'
import {
  calaveras,
  courseOnPath,
  ghostFileLimit,
  makeCourse,
  MAX_FILE_BYTES,
  MAX_RUN_MS,
  type Course,
  type Timing,
} from './course.ts'

export type LocalCourse = Timing & {
  description: string
  tag?: string
  path: [way: number, from: number, to: number][]
}
export type RaceEntry = { course: Course; description: string; tag: string }

const positive = (n: number) => Number.isFinite(n) && n > 0
const label = (s: string) => typeof s === 'string' && s.trim().length > 0

// Match directed endpoints by original node ID AND way. Index only the
// requested edges, never splice routes into Terrain or pick a nearby road.
export function localCourse(map: Terrain, def: LocalCourse): RaceEntry {
  const { id, version, name, description, tag, length, offset, halfWidth, checkpoints, path } = def
  if (!label(id) || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id) || id === calaveras.id ||
      !Number.isSafeInteger(version) || version < 1 || !label(name) || !label(description) ||
      (tag !== undefined && !label(tag))) throw Error('Invalid course identity')
  if (!positive(length) || !positive(halfWidth) || !Number.isFinite(offset) || offset < 0 ||
      !Array.isArray(checkpoints) || !checkpoints.length ||
      !checkpoints.every((s, i) => positive(s) && s > (checkpoints[i - 1] ?? 0) && s < length))
    throw Error('Invalid timing or checkpoints')
  if (!Array.isArray(path) || !path.length ||
      !path.every(edge => Array.isArray(edge) && edge.length === 3 && edge.every(Number.isSafeInteger)))
    throw Error('Invalid course path')
  if (def.maxRunMs !== undefined &&
      (!Number.isSafeInteger(def.maxRunMs) || def.maxRunMs < 60_000 || def.maxRunMs > 7_200_000))
    throw Error('Invalid max run duration')
  if (def.maxFileBytes !== undefined &&
      (!Number.isSafeInteger(def.maxFileBytes) || def.maxFileBytes < MAX_FILE_BYTES ||
       def.maxFileBytes > 5_000_000 || def.maxFileBytes < ghostFileLimit(def.maxRunMs ?? MAX_RUN_MS)))
    throw Error('Invalid ghost file size limit')
  const links = new Map(path.map(([way, from, to]) => [from, { way, to }]))
  // The last profile may lead back to the approach node, beyond the
  // mandatory 45 m of untimed runout. No repeated timed links or laps.
  const end = path.at(-1)![2]
  if (links.size !== path.length || (links.has(end) && end !== path[0][1])) throw Error('Repeated course node')
  const { points, profiles } = map.data
  const matches = new Map<number, { a: number; b: number; road: Road }>()
  function match(road: Road, a: number, b: number) {
    const from = points[a][3]!
    const link = links.get(from)
    if (link && link.way === road.way && link.to === points[b][3]) {
      if (matches.has(from)) throw Error('Ambiguous course link')
      matches.set(from, { a, b, road })
    }
  }
  for (const road of profiles) {
    if (road.parking) continue
    const a = road.chain[0], b = road.chain.at(-1)!
    match(road, a, b)
    if (!road.dir) match(road, b, a)
  }
  const nodes: number[] = [], edges = new Map<number, Road>()
  for (const [, from] of path) {
    const link = matches.get(from)
    if (!link || (nodes.length && nodes.at(-1) !== link.a)) throw Error('Missing or disconnected course link')
    if (!nodes.length) nodes.push(link.a)
    nodes.push(link.b)
    edges.set(link.a, link.road)
  }
  const course = courseOnPath(map, def, { path: nodes, start: 0, edges })
  return { course, description, tag: tag ?? 'Time trial' }
}

// Bundled raw JSON permits offline selection and isolates bad files. Only
// the built-in first entry is ever associated with the public leaderboard.
export function raceCatalog(map: Terrain, files: Record<string, string>): RaceEntry[] {
  const entries = [{
    course: makeCourse(map),
    tag: 'Uphill sprint',
    description: 'Climb Calaveras Road through the bends above the valley.',
  }]
  for (const [file, source] of Object.entries(files)) {
    try {
      const entry = localCourse(map, JSON.parse(source))
      if (file.split('/').pop() !== entry.course.id + '.json' ||
          entries.some(e => e.course.id === entry.course.id)) throw Error('Mismatched or duplicate course ID')
      entries.push(entry)
    } catch (error) {
      console.warn('Skipping race course', file, error)
    }
  }
  return entries
}
