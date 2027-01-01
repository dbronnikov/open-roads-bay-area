import { directoryKeys, mapDrawer, mapIcon, resultIcon } from './mapPanel'
import { cityHallId } from './civicSite'
import { lot as vistaLot, rows as vistaRows, sierraAisle } from './sierraParking'
import { libraryId } from './librarySite'
import { corridorMap } from './corridorMap'
import { approach, destinations, groups, type Category, type Destination } from './commerce'
import { campusBuildings, campusById, campusSites } from './campusSites'
import { bayName, bayOutline, bayPoint, onApron } from './playerBay'
import { places } from './places'
import { railPlaces, type RailView } from './railView'
import { railMap } from './railMap'
import { mapCrossings } from './streetMarkings'
import { landmarkIds } from './map'
import type { Car, Pose } from './drive'
import type { Course } from './race/course'
import { discoveryRadius } from './race/discovery'
import type { DiscoveryView } from './race/discoveryView'
import { clamp } from './drive'
import { type Terrain, type Road, type Lot, type Lots, distance, local, put, bucket } from './map'
import { RoadIndex, atHit, highwayLabel, lengthText, streetLabel, type Place, type Path } from './navigation'

const el = (id: string) => document.getElementById(id)!
const mint = '#5bffdc',
  peach = '#ff9a92'
const ink = '#171931'
const swatches = ['#626889', '#8b8fb8', '#d4c6da']
const text = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
function carIcon(g: CanvasRenderingContext2D, x: number, y: number, yaw: number, scale = 1) {
  g.save()
  g.translate(x, y)
  g.rotate(yaw)
  g.scale(scale, scale)
  g.beginPath()
  g.moveTo(0, -15)
  g.lineTo(10, 11)
  g.lineTo(0, 7)
  g.lineTo(-10, 11)
  g.closePath()
  g.strokeStyle = '#191834'
  g.lineWidth = 6
  g.stroke()
  g.fillStyle = 'white'
  g.fill()
  g.restore()
}

// The directory and radar use the same hierarchy. Draw casings for an entire
// level before filling it so ramps join smoothly, with a gap under each span.
function highwayLayers(casingInk = ink, roads = swatches) {
  type Line = { path: Path2D; width: number; color: string; min: number }
  const levels = new Map<number, Map<number, Line>>()
  return {
    path(r: Road) {
      const level = r.deck ? r.layer || 1 : 0
      if (!levels.has(level)) levels.set(level, new Map())
      const lines = levels.get(level)!
      const main = r.freeway === 'main'
      const key = r.freeway ? (main ? 20 : 10) + r.lanes : r.rank
      if (!lines.has(key))
        lines.set(key, {
          path: new Path2D(),
          width: r.freeway ? r.width * 0.84 : [6.6, 8, 9][r.rank],
          color: r.freeway ? (main ? '#ffce8d' : '#e79982') : roads[r.rank],
          min: r.freeway ? (main ? 2.65 : 1.25) : [0.92, 1.45, 2][r.rank],
        })
      return lines.get(key)!.path
    },
    paint(c: CanvasRenderingContext2D, scale: number) {
      for (const level of [...levels.keys()].sort((a, b) => a - b)) {
        const lines = levels.get(level)!
        const keys = [...lines.keys()].sort((a, b) => a - b)
        for (const casing of [true, false]) {
          for (const k of keys) {
            const line = lines.get(k)!
            c.strokeStyle = casing ? casingInk : line.color
            c.lineWidth =
              Math.max(line.min, line.width * scale) + (casing ? Math.max(level ? 3 : 1.4, 2 * scale) : 0)
            c.stroke(line.path)
          }
        }
      }
    },
  }
}

function routeShield(g: CanvasRenderingContext2D, ref: string, x: number, y: number) {
  const interstate = ref.startsWith('I')
  g.save()
  g.translate(Math.round(x), Math.round(y))
  g.beginPath()
  if (interstate) {
    g.moveTo(-15, -10)
    g.quadraticCurveTo(-8, -8, 0, -12)
    g.quadraticCurveTo(8, -8, 15, -10)
    g.bezierCurveTo(19, 2, 11, 11, 0, 14)
    g.bezierCurveTo(-11, 11, -19, 2, -15, -10)
  } else {
    g.moveTo(-15, -5)
    g.lineTo(-10, -11)
    g.lineTo(10, -11)
    g.lineTo(15, -5)
    g.lineTo(12, 9)
    g.quadraticCurveTo(0, 14, -12, 9)
  }
  g.closePath()
  g.strokeStyle = ink
  g.lineWidth = 4
  g.stroke()
  g.fillStyle = interstate ? '#314e9f' : '#147160'
  g.fill()
  if (interstate) {
    g.save()
    g.clip()
    g.fillStyle = '#e85360'
    g.fillRect(-16, -12, 32, 6)
    g.fillStyle = '#fff'
    g.fillRect(-16, -6, 32, 1)
    g.restore()
  }
  g.strokeStyle = '#fff8f1'
  g.lineWidth = 1.35
  g.stroke()
  g.font = '700 13px Barlow'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillStyle = 'white'
  g.fillText(ref.replace(/\D/g, ''), 0, interstate ? 2 : 0)
  g.restore()
}

export function atlas(
  map: Terrain,
  car: Car,
  { grounds, buildings, directory }: Lots,
  drive: (p?: Pose, road?: Road, resume?: boolean) => void,
  toast: (s: string) => void,
  current: () => Place,
  viewBuilding: (site: Lot) => void,
  viewRail: (view: RailView) => void,
) {
  let index = new RoadIndex(map)
  const tracks = railMap(map.rail)
  const canvas = el('big') as HTMLCanvasElement,
    g = canvas.getContext('2d')!
  const search = el('search') as HTMLInputElement,
    results = el('matches')
  const pause = el('pause')
  const touch = () => document.documentElement.classList.contains('touch-ui')
  const done = document.createElement('button')
  done.id = 'closeSearch'
  done.type = 'button'
  done.textContent = 'Done'
  done.hidden = true
  el('searchline').after(done)
  search.setAttribute('aria-controls', 'matches')
  search.enterKeyHint = 'search'
  directoryKeys(search, results)
  const browseDrawer = mapDrawer(el('summary'), searching)
  el('mapGarage').prepend(mapIcon('car'))
  el('route').prepend(mapIcon('turn'))
  el('selection').setAttribute('aria-live', 'polite')
  results.setAttribute('role', 'group')
  results.setAttribute('aria-label', 'Destinations')
  const routeName = document.createElement('strong')
  const routeBar = document.createElement('div')
  routeBar.className = 'mapActive'
  const cancel = el('cancelRoute')
  cancel.before(routeBar)
  cancel.setAttribute('aria-label', 'Clear active route')
  cancel.textContent = 'Clear route'
  routeBar.append(mapIcon('turn'), routeName, cancel)

  // On touch, the HUD opens the map on pointerup. The following synthetic
  // click may land on a map control that did not receive the press.
  let pressedInMap = false
  pause.addEventListener('pointerdown', () => { pressedInMap = true }, true)
  pause.addEventListener('click', e => {
    if (!pressedInMap && e.detail) {
      e.preventDefault()
      e.stopPropagation()
    }
  }, true)
  const hint = el('mapHint'),
    cityHint = hint.textContent
  const viewButton = document.createElement('button')
  viewButton.id = 'viewBuilding'
  viewButton.type = 'button'
  viewButton.hidden = true
  viewButton.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M2 11 12 3l10 8M5 9v12h5v-7h4v7h5V9"/>
  </svg>View building`
  el('actions').before(viewButton)
  const buildingButton = viewButton.innerHTML
  let railSelection: RailView | undefined
  const hover = document.createElement('div')
  hover.id = 'buildingHover'
  hover.hidden = true
  canvas.after(hover)
  const { profiles, points, boundary } = map.data
  let region = map.data.corridor
  let corridor = region && corridorMap(region, index)
  const resolveSpecial = (p: (typeof places)[number]) => {
    const pool = p.way
      ? index.streets.filter((r) => r.way === p.way)
      : p.ref
        ? index.streets.filter((r) => r.freeway === 'main' && r.ref === p.ref)
        : p.yaw == null
          ? index.streets
          : map.parking?.roads
    return { ...index.pick(p.x, p.z, pool), siteId: 'id' in p ? p.id : undefined, label: p.name, yaw: p.yaw, aliases: p.aliases, ref: p.ref }
  }
  const specials = [...(region?.anchors ?? []), ...places].map(resolveSpecial)
  // Routes from either direction end at the driveway. Start here keeps a
  // southbound approach that gives the driver time to line up for the turn.
  const garageStop = specials.find((p) => p.label === bayName)
  const garageSpawn = garageStop && { ...garageStop }
  if (garageStop) Object.assign(garageStop, index.pick(...bayPoint(0, -18), [garageStop.road]))
  // Keep the road approach for Start here, but route to the one-way aisle.
  let preserve = specials.find(p => p.label === 'Sierra Vista Preserve')
  let preserveSpawn = preserve && { ...preserve }
  let vistaRoads = map.parking?.roads.filter(r => r.way === sierraAisle)
  const wirePreserveParking = () => {
    vistaRoads = map.parking?.roads.filter(r => r.way === sierraAisle)
    if (preserve && vistaRoads?.length) {
      Object.assign(preserve, index.pick(...vistaLot(18, -9.4), vistaRoads))
      preserve.aliases = (preserve.aliases ?? '') + ' Sierra Vista parking summit parking'
    }
  }
  wirePreserveParking()
  const catalog = destinations(directory ?? { businesses: [], centers: [] })
  // The directory can carry a shorter school name. Resolve by mapped outline so
  // map taps, filtered results and old place IDs share the same street arrival.
  for (const d of catalog) {
    const campus = d.merchant?.building && campusById.get(d.merchant.building)
    if (!campus || !campus.alternate) continue
    d.keywords += ' ' + d.name + ' ' + campus.aliases
    d.name = campus.name
    d.anchor = campus.name
  }
  const searchData = catalog.map((d) => ({ d, name: text(d.name), tags: text(d.keywords) }))
  const byId = new Map(catalog.map((d) => [d.id, d]))
  const tenants = new Map<number, Destination[]>()
  for (const d of catalog) if (d.merchant?.building) put(tenants, d.merchant.building, d)
  const pinned = new Set(specials.map((p) => p.label))
  const captions: { u: number; v: number; r: number; poi: Destination }[] = []
  function captionAt(u: number, v: number) {
    return captions.find((p) => Math.abs(p.u - u) < p.r && Math.abs(p.v - v) < 10)?.poi
  }
  let group: Category | undefined
  const shields: Place[] = []
  const visiblePlaces: Place[] = []
  const features = grounds.filter((l) =>
    ['park', 'sports_centre', 'water', 'recreation_ground'].includes(l.type),
  )
  // Only visit nearby blocks when panning a zoomed-in view.
  const outlines = new Map<number, Lot[]>()
  // Let a click under the open garage roof select an aisle.
  for (const lot of buildings) if (lot.osmId !== 117914878) put(outlines, bucket(...lot.ring[0]), lot)
  const buildingZoom = 0.65
  type Site = { lot: Lot; street: Place; left: number; top: number; right: number; bottom: number }
  const access = new WeakMap<Lot, Site | null>()
  const visibleSites: Site[] = []
  let selectedSite: Site | undefined
  // Cache both hits and misses. Routing and travel target the public street,
  // while the separate view action also receives the exact building.
  function streetAccess(lot: Lot) {
    if (lot.omitted) return
    const known = access.get(lot)
    if (known !== undefined) return known
    let x = 0,
      z = 0,
      left = Infinity,
      top = Infinity,
      right = -Infinity,
      bottom = -Infinity
    for (const [u, v] of lot.ring) {
      x += u
      z += v
      left = Math.min(left, u)
      top = Math.min(top, v)
      right = Math.max(right, u)
      bottom = Math.max(bottom, v)
    }
    const campus = campusById.get(lot.osmId)
    const street = campus && specials.find((p) => p.label === campus.name)
    const hit = map.closest(x / lot.ring.length, z / lot.ring.length, 0)
    const site = hit.d < 45 ? { lot, street: street ?? atHit(hit), left, top, right, bottom } : null
    access.set(lot, site)
    return site
  }
  const edges = new Set(map.data.boundsCuts)
  let w = 1,
    h = 1,
    cx = 0,
    cz = 0,
    scale = 1,
    full = 0.1
  type MapPlace = Place & { race?: Course }
  const racePlace = (race: Course): MapPlace => ({ ...race.start, race, label: race.name })
  let discovery: DiscoveryView | undefined
  let showRace: (id: string) => void
  let selected: MapPlace | undefined,
    active: MapPlace | undefined,
    preview: Path | null = null,
    path: Path | null = null
  let next = 0,
    lastAttempt = -Infinity
  const extent = [Infinity, Infinity, -Infinity, -Infinity]
  for (const [x, z] of points) {
    extent[0] = Math.min(extent[0], x)
    extent[1] = Math.min(extent[1], z)
    extent[2] = Math.max(extent[2], x)
    extent[3] = Math.max(extent[3], z)
  }
  const [left, top, right, bottom] = extent
  function resize() {
    w = canvas.clientWidth
    h = canvas.clientHeight
    const dpr = Math.min(2, devicePixelRatio)
    canvas.width = Math.round(w * dpr)
    canvas.height = Math.round(h * dpr)
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    const margin = touch() ? (w < h ? 46 : 74) : 95
    full = Math.min(Math.max(40, w - margin) / (right - left), Math.max(40, h - margin + 10) / (bottom - top))
  }
  function coord(x: number, z: number) {
    return [(x - cx) * scale + w / 2, (z - cz) * scale + h / 2] as const
  }
  function poly(ring: Lot['ring']) {
    g.beginPath()
    for (const p of ring) g.lineTo(...coord(...p))
    g.closePath()
  }
  function buildingAt(u: number, v: number) {
    if (!visibleSites.length) return
    const x = cx + (u - w / 2) / scale,
      z = cz + (v - h / 2) / scale,
      pad = 0.75 / scale
    // Test the same path we painted, including its edge, in canvas pixels.
    for (let i = visibleSites.length - 1; i >= 0; i--) {
      const site = visibleSites[i]
      if (x < site.left - pad || x > site.right + pad || z < site.top - pad || z > site.bottom + pad) continue
      poly(site.lot.ring)
      const dpr = g.getTransform().a
      g.lineWidth = 1.5
      if (g.isPointInPath(u * dpr, v * dpr) || g.isPointInStroke(u * dpr, v * dpr)) return site
    }
  }
  function hoverSite(site?: Site) {
    hover.hidden = !site
    canvas.style.cursor = site ? 'pointer' : ''
    if (!site) return
    const vertices = site.lot.ring.map((p) => {
      const [x, y] = coord(...p)
      return x + 'px ' + y + 'px'
    })
    hover.style.clipPath = 'polygon(' + vertices.join(',') + ')'
  }
  let showingRoute = false
  function frameRoute() {
    if (!path) return fit()
    showingRoute = true
    let west = car.x, east = car.x, north = car.z, south = car.z
    for (let i = next + 1; i < path.points.length; ++i) {
      const [x, z] = path.points[i]
      west = Math.min(west, x)
      east = Math.max(east, x)
      north = Math.min(north, z)
      south = Math.max(south, z)
    }
    // Leave room for the toolbar at right, the pin and the scale bar.
    scale = Math.max(full, Math.min(1, (w - 132) / (east - west), (h - 146) / (south - north)))
    cx = (west + east) / 2 + 18 / scale
    cz = (north + south) / 2 - 10 / scale
    render()
  }
  function fit() {
    showingRoute = false
    scale = full
    cx = (left + right) / 2 + (touch() && w >= h ? 15 / full : 0)
    cz = (top + bottom) / 2 + 10 / full
    render()
  }
  const visible = (x: number, y: number, p = 20) => x > -p && x < w + p && y > -p && y < h + p
  // Keep the driving radar's palette independent of the full-screen map.
  const mapRoads = ['#666e72', '#989f9f', '#dad7cc']
  function render() {
    if (el('pause').hidden) return
    const ink = '#131719', amber = '#ffbc52'
    visibleSites.length = 0
    shields.length = 0
    captions.length = 0
    visiblePlaces.length = 0
    hover.hidden = true
    if (canvas.style.cursor === 'pointer') canvas.style.cursor = ''
    const close = scale >= buildingZoom,
      mobile = touch()
    const discover = discovery?.courses.some(course => !discovery?.unlocked(course))
    const help = mobile
      ? close
        ? 'Tap a street or building'
        : scale >= 0.36
          ? 'Zoom in for buildings'
          : discover ? 'Tap a flag for directions' : 'Tap a street · Pinch to zoom'
      : close
        ? 'Click a street or building  ·  Scroll to zoom  ·  Drag to pan'
        : scale >= 0.36
          ? 'Click a street  ·  Zoom in for buildings  ·  Drag to pan'
          : discover ? 'Click a flag for directions  ·  Scroll to zoom  ·  Drag to pan' : cityHint
    if (hint.textContent !== help) hint.textContent = help
    const b = g.createLinearGradient(0, 0, w, h)
    b.addColorStop(0, '#191e21')
    b.addColorStop(0.55, '#1c2124')
    b.addColorStop(1, '#282725')
    g.fillStyle = b
    g.fillRect(0, 0, w, h)
    const step = mobile
      ? ([2000, 1000, 500, 250, 100, 50, 25, 10].find((n) => n * scale <= Math.min(85, w * 0.23)) ?? 10)
      : scale < 0.22
        ? 1000
        : scale < 0.7
          ? 250
          : scale < 2
            ? 100
            : 25
    g.beginPath()
    for (let i = Math.floor((cx - w / 2 / scale) / step); i * step < cx + w / 2 / scale; i++) {
      const x = coord(i * step, 0)[0]
      g.moveTo(x, 0)
      g.lineTo(x, h)
    }
    for (let i = Math.floor((cz - h / 2 / scale) / step); i * step < cz + h / 2 / scale; i++) {
      const z = coord(0, i * step)[1]
      g.moveTo(0, z)
      g.lineTo(w, z)
    }
    g.strokeStyle = '#e0e5df0d'
    g.lineWidth = 1
    g.stroke()
    if (corridor) {
      g.save()
      g.translate(w / 2 - cx * scale, h / 2 - cz * scale)
      g.scale(scale, scale)
      corridor.areas(g, scale)
      g.restore()
    } else if (boundary?.length) {
      poly(boundary)
      g.fillStyle = '#6e77ae16'
      g.fill()
      g.strokeStyle = '#c5aff963'
      g.setLineDash([4, 5])
      g.lineWidth = 1.3
      g.stroke()
      g.setLineDash([])
    }
    for (const l of features) {
      poly(l.ring)
      g.fillStyle = l.type === 'water' ? '#274956' : '#354f46'
      g.fill()
    }
    if (scale >= 0.28 && map.parking) {
      const r = Math.max(w, h) / 2 / scale
      g.fillStyle = '#3b4044'
      for (const surface of map.parking.surfaces.near(cx, cz, r)) {
        g.beginPath()
        for (const ring of surface) {
          g.moveTo(...coord(...ring[0]))
          for (let j = 1; j < ring.length; j++) g.lineTo(...coord(...ring[j]))
          g.closePath()
        }
        g.fill('evenodd')
      }
      // The route leads to the street. Select the actual workshop footprint too.
      if (scale > .55) {
        poly(bayOutline)
        g.fillStyle = '#2e7877'
        g.fill()
        g.lineWidth = 1.5
        g.strokeStyle = '#7dffe5'
        g.stroke()
        g.beginPath()
        g.moveTo(...coord(...bayPoint(-3, 0)))
        g.lineTo(...coord(...bayPoint(3, 0)))
        g.lineWidth = 3
        g.stroke()
      }
      if (scale > 1.35) {
        g.beginPath()
        if (preserve) {
          for (const { first, edge, pitch, count, side } of vistaRows) {
            for (let i = 0; i <= count; ++i) {
              const u = first + i * pitch
              g.moveTo(...coord(...vistaLot(u, edge)))
              g.lineTo(...coord(...vistaLot(u - 3, edge - side * 5.2)))
            }
          }
        }
        for (const [x, z, yaw, n] of map.parking.rows.near(cx, cz, r)) {
          const c = Math.cos(yaw),
            s = Math.sin(yaw)
          for (let j = 0; j <= n; j++) {
            const t = (j - 0.5) * map.parking.pitch
            g.moveTo(...coord(x + c * t + s * 2.55, z + s * t - c * 2.55))
            g.lineTo(...coord(x + c * t - s * 2.55, z + s * t + c * 2.55))
          }
        }
        g.lineWidth = 0.8
        g.strokeStyle = '#cfd5da82'
        g.stroke()
      }
    }
    if (scale >= 0.36) {
      for (const lot of local(outlines, cx, cz, Math.max(w, h) / 2 / scale + 420)) {
        const mark = landmarkIds.has(lot.osmId) || campusById.has(lot.osmId)
        if (!mark && !visible(...coord(...lot.ring[0]), scale * 260)) continue
        const site = close && streetAccess(lot)
        if (site) visibleSites.push(site)
        poly(lot.ring)
        g.fillStyle = mark ? '#ddab6a50' : site ? '#9cbcc348' : '#a5acaf35'
        g.fill()
        if (mark || site) {
          g.strokeStyle = mark ? '#edc5939c' : '#b1d1d669'
          g.lineWidth = mark ? 1 : 0.8
          g.stroke()
        }
      }
    }
    g.lineCap = 'round'
    g.lineJoin = 'round'
    const roads = scale < 0.2 ? index.streets : map.roadsNear(cx, cz, (0.54 * Math.max(w, h)) / scale)
    const lanes = new Path2D()
    const names = new Map<string, { x: number; y: number; score: number; angle: number; rank: number }>()
    const paths = [new Path2D(), new Path2D(), new Path2D()]
    const highways = highwayLayers(ink, mapRoads)
    const markers: Place[] = specials.filter((p) => p.ref)
    const highlight = new Path2D()
    for (const r of roads) {
      const a = points[r.chain[0]],
        b = points[r.chain.at(-1)!]
      const [x, y] = coord(a[0], a[1]),
        [u, v] = coord(b[0], b[1])
      if (Math.max(x, u) < -20 || Math.min(x, u) > w + 20 || Math.max(y, v) < -20 || Math.min(y, v) > h + 20)
        continue
      if (r.parking && scale < 0.28) continue
      const draw = r.freeway || r.deck ? highways.path(r) : r.parking ? lanes : paths[r.rank]
      draw.moveTo(x, y)
      draw.lineTo(u, v)
      if (
        r === selected?.road ||
        (!r.unnamed && r.name === selected?.road.name) ||
        (r.freeway === 'main' && selected?.road.freeway === 'main' && r.ref === selected.road.ref)
      ) {
        highlight.moveTo(x, y)
        highlight.lineTo(u, v)
      }
      if (r.freeway === 'main' && r.ref) {
        if (scale > full * 1.1) markers.push({ x: (a[0] + b[0]) / 2, z: (a[1] + b[1]) / 2, road: r })
        continue
      }
      if (r.unnamed || scale < [0.55, 0.26, 0.06][r.rank]) continue
      const mx = (x + u) / 2,
        my = (y + v) / 2
      if (!visible(mx, my, -36)) continue
      const score = Math.min(175, Math.hypot(x - u, y - v)) - 0.175 * Math.hypot(mx - w / 2, my - h / 2)
      if ((names.get(r.name)?.score ?? -Infinity) < score) {
        const angle = Math.atan2(v - y, u - x)
        names.set(r.name, {
          x: mx,
          y: my,
          angle: Math.abs(angle) > Math.PI / 2 ? angle + Math.PI : angle,
          score,
          rank: r.rank,
        })
      }
    }
    g.lineWidth = Math.max(1.1, 4.6 * scale)
    g.strokeStyle = '#868e91'
    g.stroke(lanes)
    for (const i of [0, 1, 2]) {
      g.strokeStyle = mapRoads[i]
      g.lineWidth = Math.max([0.92, 1.45, 2][i], scale * [6.6, 8, 9][i])
      g.stroke(paths[i])
    }
    highways.paint(g, scale)
    g.save()
    g.translate(w / 2 - cx * scale, h / 2 - cz * scale)
    g.scale(scale, scale)
    tracks(g, scale)
    corridor?.highlight(g, scale)
    g.restore()
    g.strokeStyle = '#de9164'
    g.lineWidth = Math.max(4, 10 * scale)
    g.stroke(highlight)
    // Orient one-way chevrons along the actual OSM direction. A cut at the
    // city buffer is also marked in the 3D scene.
    if (scale > 0.44) {
      g.strokeStyle = '#14191cba'
      g.lineWidth = Math.min(2, 1 + scale / 2)
      g.beginPath()
      for (const r of roads) {
        const a = points[r.chain[0]],
          b = points[r.chain.at(-1)!]
        const [x, y] = coord(a[0], a[1]),
          [u, v] = coord(b[0], b[1])
        const d = Math.hypot(x - u, y - v)
        if (!d) continue
        const tx = (u - x) / d,
          ty = (v - y) / d
        if (r.dir && d > 30) {
          const l = Math.min(4.2, 2 * scale + 1)
          const n = Math.ceil(d / 145)
          for (let k = 0; k < n; k++) {
            const s = ((k + 0.5) * d) / n - l * 0.5,
              px = x + s * tx,
              py = y + s * ty
            g.moveTo(px - l * ty, py + l * tx)
            g.lineTo(px + l * tx, py + l * ty)
            g.lineTo(px + l * ty, py - l * tx)
          }
        }
      }
      g.stroke()
      for (const { p } of map.ends) {
        if (!p[3] || !edges.has(p[3])) continue
        const [x, y] = coord(p[0], p[1])
        if (!visible(x, y)) continue
        g.fillStyle = '#ffab85'
        g.fillRect(x - 3, y - 3, 6, 6)
      }
    }
    const taken: number[][] = []
    if (visible(...coord(0, 0), 36 * scale)) mapCrossings(g, map, scale, coord, taken)
    const route = selected ? preview : path
    if (route) {
      g.beginPath()
      for (const p of route.points) g.lineTo(...coord(p[0], p[1]))
      g.strokeStyle = ink
      g.lineWidth = 9
      g.stroke()
      g.strokeStyle = amber
      g.lineWidth = 5
      g.stroke()
    }
    const clear = (x: number, y: number, r: number, t: number) => {
      if (
        x < r + 4 ||
        x > w - r - 4 ||
        y < t + 4 ||
        y > h - t - 4 ||
        taken.some(([a, b, c, d]) => Math.abs(x - a) < c + r + 4 && Math.abs(y - b) < d + t + 4)
      )
        return false
      taken.push([x, y, r, t])
      return true
    }
    const target = selected ?? active
    const [ax, ay] = coord(car.x, car.z)
    taken.push(
      [ax, ay, 15, 15],
      [w - (mobile ? 30 : 38), 105, 25, 96],
      mobile ? [w - 95, h - 22, 90, 16] : [w / 2, h - 31, 180, 18],
      [27, 31, 23, 28],
      [45 + (step * scale) / 2, h - 31, 30 + (step * scale) / 2, 16],
    )
    if (target) {
      const [x, y] = coord(target.x, target.z)
      taken.push([x, y - 10, 12, 20])
    }
    if (corridor && w >= 365 && h >= 240) taken.push([w < 540 ? 164 : 225, 24, w < 540 ? 118 : 184, 13])
    const area = target?.poi?.area
    if (area) {
      poly(area.ring)
      g.fillStyle = '#ffbc5226'
      g.fill()
      g.strokeStyle = '#ffbc52aa'
      g.lineWidth = 1.6
      g.stroke()
    }
    if (selectedSite && scale >= 0.36) {
      const { lot, left, top, right, bottom } = selectedSite
      const center = coord((left + right) / 2, (top + bottom) / 2)
      taken.push([...center, ((right - left) * scale) / 2, ((bottom - top) * scale) / 2])
      poly(lot.ring)
      g.fillStyle = '#ffbc52b3'
      g.fill()
      g.strokeStyle = amber
      g.lineWidth = 2
      g.stroke()
    }
    function label(x: number, y: number, s: string, a: number, c: string, size: number) {
      const r = s.length * size * 0.265
      if (!clear(x, y, Math.abs(r * Math.cos(a)) + 6, Math.abs(r * Math.sin(a)) + 7)) return
      g.save()
      g.translate(x, y)
      g.rotate(a)
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.font = '700 ' + size + 'px Barlow'
      g.lineWidth = 4
      g.strokeStyle = ink
      g.fillStyle = c
      g.strokeText(s, 0, 0)
      g.fillText(s, 0, 0)
      g.restore()
      return true
    }
    discovery?.paintPins(g, coord, clear, label)
    if (region && corridor) {
      const [px, py] = coord(region.peak[0], region.peak[1])
      if (visible(px, py, 80)) {
        g.beginPath()
        g.moveTo(px, py - 8)
        g.lineTo(px + 7, py + 5)
        g.lineTo(px - 7, py + 5)
        g.closePath()
        g.lineWidth = 3
        g.strokeStyle = ink
        g.stroke()
        g.fillStyle = '#fff2cc'
        g.fill()
        const name = (mobile ? 'Summit' : 'Sierra Road Summit') + ' · ' + Math.round(region.peak[2]) + ' m'
        const span = name.length * 3.35 + 15
        for (const dy of [18, -22, 38, -45, 55])
          if (label(clamp(px, span, w - span), py + dy, name, 0, '#fff2cc', 12)) break
        visiblePlaces.push(specials[1])
      }
      if (scale < 0.22) {
        const [x, y] = coord(5900, 1300)
        for (const dy of [0, -24, 24, -48])
          if (label(x, y + dy, 'Sierra Vista Loop', 0, '#ffda88', mobile ? 12 : 15)) break
      }
    }
    if (map.data.padRadius && scale > 0.14) {
      const [x, y] = coord(map.data.pad[0], map.data.pad[1])
      if (visible(x, y)) {
        g.fillStyle = '#ffa178'
        g.beginPath()
        g.arc(x, y, Math.max(4, scale * map.data.padRadius), 0, 2 * Math.PI)
        g.fill()
        label(x, y - Math.max(4, scale * map.data.padRadius) - 11, 'Game turnaround', 0, '#ffbf93', 12)
      }
    }
    for (const p of markers) {
      const [x, y] = coord(p.x, p.z)
      if (
        !visible(x, y) ||
        shields.some((s) => s.road.ref === p.road.ref && Math.hypot(p.x - s.x, p.z - s.z) * scale < 320) ||
        !clear(x, y, 17, 15)
      )
        continue
      routeShield(g, p.road.ref!, x, y)
      shields.push(p)
    }
    // A route pin marks the reachable lane. The matching label stays on
    // the building, including at indoor mall suites with mapped coordinates.
    function caption(d: Destination, focus = false) {
      if (!focus && d.merchant?.approx) return
      const [x, y] = coord(d.x, d.z)
      if (!visible(x, y)) return
      const fuel = d.category === 'Fuel',
        center = !!d.area
      const size = focus ? 15 : 12
      const name = fuel && !focus ? d.name.split(' · ')[0] : d.name
      const color = focus ? amber : fuel ? '#ffdc86' : center ? '#9adcd0' : '#fff0d6'
      const r = name.length * size * 0.265 + 6
      const u = clamp(x, r + 6, w - r - 6)
      for (const dy of focus ? [-22, 20, -44, 42] : [0, -14]) {
        if (label(u, y + dy, name, 0, color, size)) {
          captions.push({ u, v: y + dy, r, poi: d })
          return
        }
      }
    }
    if (target?.poi) caption(target.poi, true)
    if (group || scale > 0.29)
      for (const d of catalog) {
        if (d.id === target?.poi?.id || (group && group !== d.category)) continue
        if (group || (d.category === 'Fuel' ? scale > 0.29 : d.area ? scale > 0.39 : scale > 1.04)) caption(d)
      }
    for (const m of specials) {
      if (m.ref || (corridor && (m === specials[1] || (m === specials[2] && scale < .52)))) continue
      const [x, y] = coord(m.x, m.z)
      if (!visible(x, y) || !clear(x, y, 3, 3)) continue
      visiblePlaces.push(m)
      g.beginPath()
      g.arc(x, y, 4, 0, Math.PI * 2)
      g.lineWidth = 2
      g.strokeStyle = ink
      g.stroke()
      g.fillStyle = amber
      g.fill()
      if (m !== specials[0] || !corridor || scale >= .22)
        label(x, y - 15, m.label, 0, '#ffdcab', 12)
    }
    for (const [name, p] of [...names].sort((a, b) => b[1].rank - a[1].rank || b[1].score - a[1].score)) {
      label(
        p.x,
        p.y,
        streetLabel(name),
        p.angle,
        p.rank === 2 ? '#fff9ef' : '#e6eaeb',
        p.rank === 2 ? 13 : 12,
      )
    }
    if (selectedSite && close) {
      // A normal pin would cover the footprint north of its street.
      const [x, y] = coord(selectedSite.street.x, selectedSite.street.z)
      g.beginPath()
      g.arc(x, y, 4, 0, Math.PI * 2)
      g.fillStyle = ink
      g.fill()
      g.strokeStyle = amber
      g.lineWidth = 2.5
      g.stroke()
    } else if (target) {
      const [x, y] = coord(target.x, target.z)
      g.beginPath()
      g.moveTo(x, y)
      g.lineTo(x - 8, y - 13)
      g.arc(x, y - 17, 9, Math.PI * 0.84, Math.PI * 2.16)
      g.closePath()
      g.lineWidth = 3
      g.strokeStyle = ink
      g.stroke()
      g.fillStyle = amber
      g.fill()
      g.beginPath()
      g.arc(x, y - 17, 3, 0, Math.PI * 2)
      g.fillStyle = ink
      g.fill()
    }
    if (w >= 365 && h >= 240) corridor?.legend(g, w < 540)
    carIcon(g, ax, ay, car.yaw, 1.06)
    g.textAlign = 'left'
    g.textBaseline = 'alphabetic'
    g.font = '600 11px "IBM Plex Mono"'
    g.fillStyle = '#f5f2e9'
    g.strokeStyle = ink
    g.lineWidth = 3
    const barY = h - (mobile ? 13 : 22)
    g.strokeText(lengthText(step), 20, barY - 11)
    g.fillText(lengthText(step), 20, barY - 11)
    g.strokeStyle = '#e5e6dd'
    g.lineWidth = 1.6
    g.beginPath()
    g.moveTo(20, barY - 5)
    g.lineTo(20, barY)
    g.lineTo(20 + step * scale, barY)
    g.lineTo(20 + step * scale, barY - 5)
    g.stroke()
    g.strokeStyle = ink
    g.lineWidth = 3
    g.strokeText('N', 25, 28)
    g.fillText('N', 25, 28)
    g.fillStyle = amber
    g.beginPath()
    g.moveTo(28, 35)
    g.lineTo(34, 51)
    g.lineTo(28, 48)
    g.lineTo(22, 51)
    g.fill()
  }
  function position() {
    return current()
  }
  const cityHall = buildings.find((b) => b.osmId === cityHallId)
  const library = buildings.find(b => b.osmId === libraryId)
  function select(p?: MapPlace, centerView = false, site?: Site) {
    if (!site && p?.label) {
      const campus = campusSites.find(s => s.name === p.label)
      const lot = campus && buildings.find(b => b.osmId === campus.id)
      if (lot) site = streetAccess(lot) ?? undefined
    }
    showingRoute = false
    selected = p
    if (!site && cityHall && (p?.label === 'Milpitas City Hall' || p?.poi?.merchant?.building === cityHallId))
      site = streetAccess(cityHall) ?? undefined
    if (!site && library && (p?.label === 'Milpitas Public Library' || p?.poi?.merchant?.building === libraryId))
      site = streetAccess(library) ?? undefined
    selectedSite = site
    railSelection = site?.lot.osmId === 394227414 ? 'station' : p?.label ? railPlaces[p.label] : undefined
    viewButton.hidden = !site && !railSelection
    if (railSelection)
      viewButton.textContent =
        railSelection === 'yard'
          ? 'View freight yard'
          : railSelection === 'vta'
            ? 'View light rail'
            : 'Explore BART station'
    else viewButton.innerHTML = buildingButton
    preview = null
    el('selection').hidden = !p
    for (const btn of results.querySelectorAll('button')) {
      const chosen = btn.dataset.poi
        ? btn.dataset.poi === p?.poi?.id
        : btn.getAttribute('aria-label') === (p?.label ?? p?.road.name)
      btn.classList.toggle('active', chosen)
      if (chosen) btn.setAttribute('aria-current', 'location')
      else btn.removeAttribute('aria-current')
    }
    if (p) {
      preview = index.route(position(), p)
      const road = p.road
      const title = p.label ?? (road.freeway === 'ramp' ? highwayLabel(map, road) : road.name)
      el('placeName').textContent = title
      const description = p.poi
        ? p.poi.detail + ' · '
        : road.freeway === 'main'
          ? (p.label ? road.name : highwayLabel(map, road)) + ' · ' + road.lanes + ' lanes · '
          : road.parking
            ? p.label === 'Great Mall'
              ? 'Parking off Great Mall Drive · '
              : 'Parking · '
            : p.label
              ? road.name + ' · '
              : ''
      el('placeInfo').textContent =
        description +
        (preview ? lengthText(preview.length) + ' by road' : 'No through route · Start here to explore')
      el('travel').textContent = p.race ? 'Racing' : 'Start here'
      if (p.race) {
        const hint = discovery?.unlocked(p.race) ? 'Start flag' : 'Drive here to unlock'
        el('placeInfo').textContent = hint + ' · ' + streetLabel(road.name) +
          (preview ? ' · ' + lengthText(preview.length) : ' · No through route')
      } else if (p === garageStop) {
        el('placeInfo').textContent = 'Fictional workshop · Grand Teton Dr · Bay 01'
      } else if (region && p === specials[0]) {
        el('placeInfo').textContent = '24.8 km via Felter · Start here to drive the loop'
      } else if (region && (p === specials[1] || p === specials[2])) {
        el('placeInfo').textContent = p === specials[1]
          ? '621 m · Sierra Rd · No roadside stopping'
          : '4200 Sierra Rd · West entrance · One-way lot'
      }
      const center = p.poi?.area ?? directory?.centers.find((c) => c.name === p.label)
      if (center && center.count) {
        const browse = document.createElement('button')
        browse.type = 'button'
        browse.className = 'in-center'
        browse.textContent = 'Browse ' + center.count + ' places'
        browse.onclick = () => {
          group = undefined
          search.value = center.name
          if (touch()) searching(true)
          list(center.id)
          select()
        }
        el('placeInfo').append(browse)
      }
      if (site) {
        const { custom, roof, survey, height, rgb } = site.lot
        const info = document.createElement('span')
        info.id = 'buildingInfo'
        const model = custom || site.lot.osmId === libraryId ? 'Custom model' : roof != null ? 'Fitted roof' : 'Modeled roof'
        const size =
          site.lot.osmId === libraryId ? '14.7 m tower' :
          survey != null ? survey.toFixed(1) + ' m measured' : height ? '~' + Math.round(height) + ' m' : ''
        info.textContent = size ? model + ' · ' + size : model
        if (campusBuildings.has(site.lot.osmId)) info.textContent = 'Illustrated exterior'
        else if (rgb != null) {
          const chip = document.createElement('i')
          chip.title = 'Roof color sampled from 2022 aerial imagery'
          chip.style.backgroundColor = '#' + rgb.toString(16).padStart(6, '0')
          info.prepend(chip)
        }
        el('placeInfo').prepend(info)
      }
      ;(el('route') as HTMLButtonElement).disabled = !preview
      // Measure after closing search and revealing the destination actions.
      // A phone drawer or on-screen keyboard can change both dimensions.
      if (centerView) resizeIfChanged()
      if (centerView && site) {
        const west = Math.min(p.x, site.left), east = Math.max(p.x, site.right)
        const north = Math.min(p.z, site.top), south = Math.max(p.z, site.bottom)
        scale = Math.max(full, Math.min(2.2, (w - 104) / (east - west), (h - 112) / (south - north)))
        cx = (west + east) / 2 + 18 / scale
        cz = (north + south) / 2
      } else if (centerView && corridor && region && p === specials[0]) {
        const routePoints = region.loop.map(i => points[i])
        const xs = routePoints.map(p => p[0]), zs = routePoints.map(p => p[1])
        const west = Math.min(...xs), east = Math.max(...xs), north = Math.min(...zs), south = Math.max(...zs)
        scale = Math.max(full, Math.min((w - 120) / (east - west), (h - 155) / (south - north)))
        cx = (east + west) / 2
        cz = (north + south) / 2 + 10 / scale
      } else if (centerView && p === preserve && vistaRoads?.length) {
        // Show both mouths and the angled spaces on first selection.
        scale = Math.min(2.85, (w - 48) / 130)
        const [x, z] = vistaLot(31, -14)
        cx = x
        cz = z + (touch() ? 52 / scale : 0)
      } else if (centerView && region && (p === specials[1] || p === specials[2] || p === specials[3])) {
        cx = p.x
        cz = p.z + (touch() ? 85 : 0)
        scale = touch() ? .68 : .38
      } else if (centerView) {
        cx = p.poi ? (p.poi.x + p.x) / 2 : p.x
        cz = p.poi ? (p.poi.z + p.z) / 2 : p.z
        scale = Math.max(touch() ? 1.5 : p.road.parking ? 1.02 : 0.68, Math.min(1.9, scale))
        if (p.poi) {
          const pts = p.poi.area?.ring ?? [[p.poi.x, p.poi.z]]
          const extent = Math.max(30, ...pts.map(([x, z]) => Math.max(Math.abs(x - cx), Math.abs(z - cz))))
          scale = Math.max(full, Math.min(p.poi.area ? 1.15 : 2.2, (0.41 * Math.min(w, h)) / extent))
        }
      } else if (touch()) {
        // The new bottom tray can cover a tap near the edge of a phone.
        // Move just enough to keep the selected footprint or street visible.
        resizeIfChanged()
        const [x, y] = site
          ? coord((site.left + site.right) / 2, (site.top + site.bottom) / 2)
          : coord(p.x, p.z)
        cx += (x - clamp(x, 28, w - 68)) / scale
        cz += (y - clamp(y, 45, h - 44)) / scale
      }
    }
    render()
  }
  function list(centerId?: string) {
    const pattern = text(search.value)
    const abbrev = text(streetLabel(pattern.replace(/(^| )\w/g, (w) => w.toUpperCase())))
    const rank = (name: string) =>
      name === pattern ? 0 : name.startsWith(pattern) ? 1 : name.includes(pattern) ? 2 : 3
    const hits: { name: string; resolve: () => Place; poi?: Destination; rank: number }[] = []
    if (!group && !centerId)
      for (const p of specials) {
        const name = text(p.label)
        if (!pattern || name.includes(pattern) || text(p.aliases ?? '').includes(pattern))
          hits.push({ name: p.label, resolve: () => p, rank: rank(name) })
      }
    if (pattern && !group && !centerId) {
      for (const c of discovery?.courses ?? []) {
        const name = text(c.name)
        if (name.includes(pattern) || pattern === 'races' || pattern === 'racing')
          hits.push({ name: c.name, resolve: () => racePlace(c), rank: rank(name) })
      }
    }
    if (pattern || group) {
      const tokens = pattern.split(' ')
      for (const { d, name, tags } of searchData) {
        if (centerId && d.merchant?.center !== centerId) continue
        if (group && d.category !== group) continue
        if (!centerId && pattern && !tokens.every((t) => name.includes(t) || tags.includes(t))) continue
        if (!group && pinned.has(d.name) && hits.some((h) => h.name === d.name)) continue
        hits.push({ name: d.name, resolve: () => approach(index, d), poi: d, rank: rank(name) })
      }
      hits.sort(
        (a, b) => a.rank - b.rank || Number(!!a.poi) - Number(!!b.poi) || a.name.localeCompare(b.name),
      )
    }
    const filtered =
      group || centerId
        ? []
        : index.names.filter((n) => text(n).includes(pattern) || text(streetLabel(n)).includes(abbrev))
    if (pattern)
      filtered.sort((a, b) => Number(text(b).startsWith(pattern)) - Number(text(a).startsWith(pattern)))
    results.replaceChildren()
    results.scrollTop = 0
    const count = hits.length + filtered.length
    const summary = el('summary')
    summary.replaceChildren()
    const chips = document.createElement('div')
    chips.className = 'categories'
    for (const g of groups) {
      const chip = document.createElement('button')
      chip.append(mapIcon(g), g)
      chip.type = 'button'
      chip.setAttribute('aria-pressed', String(group === g))
      chip.onclick = () => {
        group = group === g ? undefined : g
        list()
        select()
        if (!touch()) search.focus()
      }
      chips.append(chip)
    }
    summary.append(chips)
    const heading = document.createElement('div')
    heading.className = 'mapCount'
    heading.role = 'status'
    heading.textContent = pattern || group ? count + ' result' + (count === 1 ? '' : 's') : 'Destinations'
    browseDrawer.firstChild!.textContent = heading.textContent
    summary.append(heading)
    const button = (s: string, f: () => Place, special = false, poi?: Destination) => {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.setAttribute('aria-label', s)
      btn.className = special ? 'landmark' : ''
      btn.tabIndex = results.childElementCount ? -1 : 0
      if (poi) {
        btn.dataset.poi = poi.id
        const info = document.createElement('div')
        info.textContent = s
        const sub = document.createElement('small')
        sub.textContent = poi.detail
        info.append(sub)
        btn.append(info)
      } else btn.textContent = s
      btn.prepend(resultIcon(s, special, poi?.category))
      btn.addEventListener('click', (event) => {
        if (touch()) searching(false)
        select(f(), true)
        if (!event.detail) {
          const action = (el('route') as HTMLButtonElement).disabled ? 'travel' : 'route'
          el(action).focus({ preventScroll: true })
        }
      })
      results.append(btn)
    }
    for (const hit of hits) button(hit.name, hit.resolve, true, hit.poi)
    if (!pattern && !group) {
      const header = document.createElement('h3')
      header.textContent = index.names.length.toLocaleString() + ' streets'
      results.append(header)
    }
    for (const name of filtered) button(name, () => index.find(name))
    if (!count) {
      const p = document.createElement('p')
      p.textContent = group
        ? 'No matches. Tap ' + group + ' to clear the filter.'
        : 'Try a shorter name or street address.'
      results.append(p)
    }
  }

  function keyboardSize() {
    const viewport = window.visualViewport
    const open =
      pause.classList.contains('map-search') &&
      viewport &&
      (viewport.scale ?? 1) < 1.05 &&
      viewport.height < innerHeight - 60
    pause.classList.toggle('map-keyboard', !!open)
    if (open) {
      pause.style.setProperty('--search-height', viewport.height + 'px')
      pause.style.setProperty('--search-top', viewport.offsetTop + 'px')
    }
  }
  window.visualViewport?.addEventListener('resize', keyboardSize)
  window.visualViewport?.addEventListener('scroll', keyboardSize)
  function searchHint() {
    search.placeholder = touch()
      ? !done.hidden
        ? 'Search'
        : search.clientWidth < 205
          ? 'Search streets'
          : 'Search streets or places'
      : 'Search places or streets'
  }
  function searching(value: boolean) {
    pause.classList.toggle('map-search', value)
    done.hidden = !value
    browseDrawer.setAttribute('aria-expanded', String(value))
    if (!value) search.blur()
    keyboardSize()
    searchHint()
  }
  done.onclick = () => searching(false)
  search.addEventListener('focus', () => {
    if (touch()) searching(true)
  })
  function open(nearby: boolean | 'building' = false) {
    pressedInMap = false
    searching(false)
    pointers.clear()
    drag = null
    canvas.style.cursor = ''
    el('cancelRoute').hidden = !active
    routeName.textContent = active?.label ?? active?.road.name ?? ''
    pause.classList.toggle('map-nearby', nearby === true)
    resize()
    // A building visit moved the car. Keep the search and map framing,
    // but recompute the route preview from the new road position.
    if (nearby === 'building' && selected && selectedSite) {
      select(selected, false, selectedSite)
      viewButton.focus({ preventScroll: true })
      return
    }
    search.value = ''
    group = undefined
    canvas.setAttribute(
      'aria-label',
      touch()
        ? 'Pinch to zoom, drag to pan, tap a street or building'
        : 'Drag to pan, click a street, or zoom in to select a building',
    )
    list()
    select()
    if (nearby) {
      cx = car.x
      cz = car.z
      scale = 2.4
      render()
    } else if (active && path) frameRoute()
    else fit()
  }
  let followingLoop = false
  let arrival: Place | undefined
  function clear() {
    followingLoop = false
    arrival = undefined
    active = undefined
    path = null
    next = 0
    el('cue').hidden = true
    el('cancelRoute').hidden = true
    showingRoute = false
  }
  viewButton.onclick = () => {
    if (railSelection) {
      viewRail(railSelection)
      return
    }
    if (!selectedSite) return
    clear()
    viewBuilding(selectedSite.lot)
  }
  function travelTo(p: Place, resume = true) {
    clear()
    if (p.poi) arrival = p
    if (corridor && p === specials[0]) {
      path = corridor.itinerary(p)
      active = p
      followingLoop = true
      lastAttempt = car.odometer
    }
    const start = p === garageStop && garageSpawn ? garageSpawn : p === preserve && preserveSpawn ? preserveSpawn : p
    drive(index.pose(start), start.road, resume)
    if (!resume) return
    if (p === garageStop) toast('Bay 01  /  Right in 20 m')
    else if (p === preserve) toast('Sierra Vista  /  West entrance ahead')
    else if (p.poi) toast(p.poi.name)
  }
  el('travel').onclick = () => {
    if (selected?.race) showRace(selected.race.id)
    else if (selected) travelTo(selected)
  }
  function followSelection() {
    if (!selected || !preview) return
    followingLoop = false
    path = preview
    arrival = undefined
    active = selected
    next = 0
    lastAttempt = car.odometer
    drive()
  }
  el('route').onclick = followSelection
  function raceStarts(view: DiscoveryView, open: (id: string) => void) {
    discovery = view
    showRace = open
  }
  function raceRoute(course: Course) {
    searching(false)
    select(racePlace(course), true)
    if (preview) followSelection()
    else el('resume').focus({ preventScroll: true })
  }
  el('cancelRoute').onclick = () => {
    clear()
    select()
  }
  el('dismiss').onclick = () => select()
  search.addEventListener('input', () => {
    if (touch()) searching(true)
    list()
    select()
  })
  const zoom = (factor: number, x = w / 2, y = h / 2) => {
    showingRoute = false
    const old = scale
    scale = clamp(scale * factor, full * 0.9, touch() ? 5 : 3.25)
    cx += (x - w / 2) * (1 / old - 1 / scale)
    cz += (y - h / 2) * (1 / old - 1 / scale)
    render()
  }
  el('fit').onclick = fit
  el('plus').onclick = () => zoom(1.5)
  el('minus').onclick = () => zoom(1 / 1.5)
  el('locate').onclick = () => {
    showingRoute = false
    cx = car.x
    cz = car.z
    scale = 1
    render()
  }
  function resizeIfChanged() {
    if (
      !canvas.clientWidth ||
      !canvas.clientHeight ||
      (canvas.clientWidth === w && canvas.clientHeight === h)
    )
      return false
    resize()
    return true
  }
  function relayout() {
    if (pause.hidden) return
    searchHint()
    const fitted = scale === full
    if (!resizeIfChanged()) return
    if (showingRoute) frameRoute()
    else if (fitted) fit()
    else render()
  }
  new ResizeObserver(relayout).observe(canvas)
  addEventListener('resize', relayout)
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault()
      zoom(Math.exp(clamp(-e.deltaY * 0.003, -0.6, 0.6)), e.offsetX, e.offsetY)
    },
    { passive: false },
  )
  type Contact = { u: number; v: number }
  const pointers = new Map<number, Contact>()
  let drag: (Contact & { x: number; z: number; span: number; scale: number; moved: boolean }) | null = null
  function gesture() {
    const [a, b] = pointers.values()
    return b
      ? { u: (a.u + b.u) / 2, v: (a.v + b.v) / 2, span: Math.max(1, Math.hypot(a.u - b.u, a.v - b.v)) }
      : { u: a.u, v: a.v, span: 1 }
  }
  // Re-anchor whenever a finger is added or lifted. This lets the last
  // finger pan smoothly after pinching without turning a pinch into a tap.
  function anchor(moved: boolean) {
    drag = pointers.size ? { ...gesture(), scale, x: cx, z: cz, moved } : null
    canvas.style.cursor = drag ? 'grabbing' : ''
  }
  let drawRequest = 0
  function redrawGesture() {
    if (drawRequest) return
    drawRequest = requestAnimationFrame(() => {
      drawRequest = 0
      render()
    })
  }
  canvas.onpointerdown = (e) => {
    if (!done.hidden) {
      searching(false)
      return
    }
    hover.hidden = true
    canvas.setPointerCapture(e.pointerId)
    pointers.set(e.pointerId, { u: e.offsetX, v: e.offsetY })
    anchor(pointers.size > 1)
  }
  canvas.onpointermove = (e) => {
    if (!drag) {
      if (e.pointerType !== 'touch') {
        hoverSite(buildingAt(e.offsetX, e.offsetY))
        if (discovery?.pinAt(e.offsetX, e.offsetY) || captionAt(e.offsetX, e.offsetY)) canvas.style.cursor = 'pointer'
      }
      return
    }
    if (!pointers.has(e.pointerId)) return
    pointers.set(e.pointerId, { u: e.offsetX, v: e.offsetY })
    const { u, v, span } = gesture()
    if (!drag.moved && Math.hypot(u - drag.u, v - drag.v) < (e.pointerType === 'touch' ? 8 : 4)) return
    showingRoute = false
    drag.moved = true
    if (pointers.size > 1) scale = clamp((drag.scale * span) / drag.span, full * 0.9, touch() ? 5 : 3.25)
    cx = clamp(drag.x + (drag.u - w / 2) / drag.scale - (u - w / 2) / scale, left, right)
    cz = clamp(drag.z + (drag.v - h / 2) / drag.scale - (v - h / 2) / scale, top, bottom)
    if (e.pointerType === 'touch') redrawGesture()
    else render()
  }
  canvas.onpointerleave = () => {
    if (!drag) hoverSite()
  }
  function release(e: PointerEvent) {
    if (!pointers.delete(e.pointerId)) return
    if (e.type === 'pointerup' && drag && !drag.moved) {
      const x = cx + (e.offsetX - w / 2) / scale,
        z = cz + (e.offsetY - h / 2) / scale
      const shield = shields.find((p) => Math.abs(p.x - x) * scale <= 16 && Math.abs(p.z - z) * scale <= 14)
      const site = buildingAt(e.offsetX, e.offsetY)
      const poi = captionAt(e.offsetX, e.offsetY)
      const race = discovery?.pinAt(e.offsetX, e.offsetY)
      if (race) select(racePlace(race))
      else if (garageStop && scale > .55 && onApron(x, z)) select(garageStop)
      else if (shield) select(shield)
      else if (poi) select(approach(index, poi))
      else if (site) {
        // Keep the building viewer accessible while identifying the
        // specific suite under a tap on a multi-tenant footprint.
        const members = tenants.get(site.lot.osmId)
        let closest: Destination | undefined,
          best = Infinity
        for (const m of members ?? []) {
          const d = Math.hypot(m.x - x, m.z - z)
          if (d < best && !m.merchant?.approx) {
            closest = m
            best = d
          }
        }
        select(closest ? approach(index, closest) : site.street, false, site)
      } else {
        const marker = visiblePlaces.reduce<Place | undefined>((best, p) => {
          const d = Math.hypot(p.x - x, p.z - z)
          return d * scale < 10 && (!best || d < Math.hypot(best.x - x, best.z - z)) ? p : best
        }, undefined)
        // A driveway can be closer than the centerline of the lane the
        // player is in. Picking the car itself should keep its road.
        const onCar = Math.hypot(x - car.x, z - car.z) * scale < 5
        const choice =
          marker ?? (onCar ? current() : index.pick(x, z, scale < 0.28 ? index.streets : profiles))
        if (Math.hypot(x - choice.x, z - choice.z) * scale < 26) select(choice)
        else select()
      }
    }
    anchor(true)
  }
  canvas.onpointerup = canvas.onpointercancel = canvas.onlostpointercapture = release
  // A destination is purely optional. Match against the next few segments,
  // then replan if the driver leaves the route.
  function gps() {
    if (!active) return
    const cue = el('cue')
    const road = current().road
    if (
      (!followingLoop || next >= path!.roads.length - 2) &&
      Math.hypot(car.x - active.x, car.z - active.z) <= (active.race ? discoveryRadius : 13) &&
      (!active.race || (road === active.road && discovery?.unlocked(active.race))) &&
      (!active.road.parking || road.parking) &&
      road.deck === active.road.deck &&
      road.freeway === active.road.freeway &&
      (!road.freeway || road === active.road || road.way === active.road.way)
    ) {
      const destination = active
      if (!active.race) toast('Arrived  /  ' + (active.label ?? active.road.name))
      clear()
      if (destination.poi) arrival = destination
      return
    }
    let best = Infinity,
      k = next
    const nodes = path?.points ?? []
    // Hairpin bends can come close in plan. Advance locally even on a
    // closed itinerary whose start and destination coincide.
    const window = followingLoop ? 28 : 12
    for (let i = next; i < Math.min(next + window, nodes.length - 1); i++) {
      const a = nodes[i],
        b = nodes[i + 1],
        dx = b[0] - a[0],
        dz = b[1] - a[1]
      const t = clamp(((car.x - a[0]) * dx + (car.z - a[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1)
      const d = Math.hypot(car.x - a[0] - dx * t, car.z - a[1] - dz * t)
      if (d < best) {
        best = d
        k = i
      }
    }
    next = k
    if (best > 20 && car.odometer - lastAttempt > 14) {
      if (followingLoop && path) {
        // Reacquire the itinerary on a later bend without routing the
        // driver directly back to the start halfway through a lap.
        const near = path.roads.indexOf(road, next)
        if (near >= 0) next = near
        else {
          cue.hidden = true
          return
        }
        lastAttempt = car.odometer
      } else {
        path = index.route(position(), active)
        next = 0
        lastAttempt = car.odometer
        cue.hidden = true
        return
      }
    }
    if (!path) return
    let name = active.label ?? active.road.name
    const p = nodes[next + 1]
    let remaining = Math.hypot(car.x - p[0], car.z - p[1]),
      turn = 0,
      fork = false
    for (let i = next + 1; i < nodes.length - 1; i++) {
      const sameRoadBend = followingLoop && path.names[i - 1] === path.names[i]
      const maneuver = !sameRoadBend && index.maneuver(path, i)
      if (followingLoop && !sameRoadBend && !maneuver) {
        name = path.names[i]
        break
      }
      if (maneuver) {
        turn = maneuver.turn
        fork = maneuver.fork
        name = maneuver.name
        break
      }
      remaining += distance(nodes[i], nodes[i + 1])
    }
    const arrow = cue.querySelector('svg')!
    arrow.style.transform = turn === 1 ? 'scaleX(-1)' : ''
    arrow
      .querySelector('path')!
      .setAttribute(
        'd',
        fork
          ? 'M23 28v-7L7 5m0 12V5h12'
          : turn
            ? 'M25 27v-8a7 7 0 0 0-7-7H5m7-7-7 7 7 7'
            : 'M16 28V5m-9 7 9-8 9 8',
      )
    const line = cue.querySelector('span')!,
      key = lengthText(remaining) + ' ' + name
    if (line.dataset.key !== key) {
      const dist = document.createElement('strong')
      dist.textContent = lengthText(remaining)
      line.replaceChildren(dist, streetLabel(name))
      line.dataset.key = key
    }
    cue.hidden = false
  }
  function radar(
    c: CanvasRenderingContext2D,
    course?: import('./race/course').Course,
    rival?: { x: number; z: number; yaw: number },
  ) {
    gps()
    // Pull back at speed to show the next exit before the lanes split.
    const s = 1.12 - 0.4 * clamp((Math.abs(car.speed) - 14) / 23, 0, 1)
    const radius = 210 / s
    c.save()
    c.clearRect(0, 0, 420, 420)
    const ring = (r: number, col: string, width = 0) => {
      c.beginPath()
      c.arc(210, 210, r, 0, Math.PI * 2)
      if (!width) {
        c.fillStyle = col
        c.fill()
      } else {
        c.strokeStyle = col
        c.lineWidth = width
        c.stroke()
      }
    }
    ring(206, '#13152bbd')
    ring(199, '#c8c2db88', 3)
    ring(187, '#202342eb')
    c.clip()
    c.save()
    c.translate(210, 225)
    c.rotate(-car.yaw)
    c.scale(s, s)
    c.translate(-car.x, -car.z)
    c.lineCap = 'round'
    c.lineJoin = 'round'
    const roads = map.roadsNear(car.x, car.z, radius)
    const highways = highwayLayers()
    if (map.parking) {
      c.fillStyle = '#53465e'
      for (const surface of map.parking.surfaces.near(car.x, car.z, radius)) {
        c.beginPath()
        for (const ring of surface) {
          c.moveTo(...ring[0])
          for (let j = 1; j < ring.length; j++) c.lineTo(...ring[j])
          c.closePath()
        }
        c.fill('evenodd')
      }
    }
    for (let rank = -1; rank < 3; rank++) {
      c.beginPath()
      for (const r of roads) {
        if (r.freeway || r.deck || (r.parking ? -1 : r.rank) !== rank) continue
        const a = points[r.chain[0]],
          b = points[r.chain.at(-1)!]
        c.moveTo(a[0], a[1])
        c.lineTo(b[0], b[1])
      }
      c.strokeStyle = ['#908ba6', '#777fab', '#a8abd2', '#ccc3e1'][rank + 1]
      c.lineWidth = [4.2, 8, 11, 12][rank + 1]
      c.stroke()
    }
    for (const r of roads) {
      if (!r.freeway && !r.deck) continue
      const line = highways.path(r)
      const [a, b] = index.endpoints(r)
      line.moveTo(a[0], a[1])
      line.lineTo(b[0], b[1])
    }
    // The destination pin is on the approach. Mark the turn itself on the minimap.
    const [doorX, doorZ] = bayPoint(0, 0)
    if (Math.abs(car.x - doorX) < radius && Math.abs(car.z - doorZ) < radius) {
      c.beginPath()
      c.moveTo(...bayPoint(0, -15))
      c.lineTo(doorX, doorZ)
      c.strokeStyle = mint
      c.lineWidth = 6
      c.stroke()
      c.beginPath()
      for (const corner of bayOutline) c.lineTo(...corner)
      c.closePath()
      c.fillStyle = mint
      c.fill()
      c.strokeStyle = ink
      c.lineWidth = 2
      c.stroke()
    }
    highways.paint(c, 1)
    if (map.rail?.nearby(car.x, car.z)) tracks(c, s)
    if (course) {
      c.beginPath()
      for (const [x, z] of course.points) c.lineTo(x, z)
      c.strokeStyle = mint
      c.lineWidth = 15
      c.stroke()
      for (const gate of course.gates) {
        c.beginPath()
        c.arc(gate.x, gate.z, 15, 0, Math.PI * 2)
        c.fillStyle = peach
        c.fill()
      }
    }
    if (path) {
      c.beginPath()
      c.moveTo(car.x, car.z)
      let d = 0
      for (let i = next + 1; i < path.points.length && d < 420; i++) {
        const p = path.points[i]
        c.lineTo(p[0], p[1])
        d += distance(p, path.points[i - 1])
      }
      c.strokeStyle = ink
      c.lineWidth = 21
      c.stroke()
      c.strokeStyle = mint
      c.lineWidth = 12
      c.stroke()
    }
    if (active) {
      c.beginPath()
      c.arc(active.x, active.z, 10, 0, Math.PI * 2)
      c.fillStyle = peach
      c.fill()
    }
    if (rival) {
      c.save()
      c.translate(rival.x, rival.z)
      c.rotate(rival.yaw)
      c.beginPath()
      c.moveTo(0, -28)
      c.lineTo(19, 20)
      c.lineTo(0, 12)
      c.lineTo(-19, 20)
      c.closePath()
      c.strokeStyle = ink
      c.lineWidth = 10
      c.stroke()
      c.fillStyle = '#ff6b4a'
      c.fill()
      c.restore()
    }
    c.restore()
    carIcon(c, 210, 225, 0, 2)
    c.restore()
    const x = 210 - 169 * Math.sin(car.yaw),
      y = 210 - 169 * Math.cos(car.yaw)
    c.beginPath()
    c.arc(x, y, 22, 0, Math.PI * 2)
    c.fillStyle = ink
    c.fill()
    c.fillStyle = '#fff'
    c.textAlign = 'center'
    c.font = 'bold 27px Barlow'
    c.fillText('N', x, y + 9)
  }
  function startAt(name: string, resume = true) {
    const key = text(name)
    const p = specials.find(
      (p) => p.siteId === name || text(p.label) === key || (p.ref && text(p.ref).replace(' ', '') === key.replace(' ', '')),
    )
    if (p) travelTo(p, resume)
    else {
      const d = byId.get(name) ?? searchData.find((t) =>
        t.name === key || t.name === 'the ' + key ||
        (t.d.merchant?.building && campusById.has(t.d.merchant.building) && text(t.d.merchant.name) === key)
      )?.d
      if (d) travelTo(approach(index, d), resume)
    }
  }
  // Keep the frame loop independent of the number of directory records.
  const signs = new Map<number, Destination[]>()
  for (const d of catalog) {
    const f = d.merchant?.front
    if (f) put(signs, bucket(f[0], f[1]), d)
  }
  function parkingLabel(x: number, z: number, fallback: string) {
    // The nearest window can be across the aisle from the chosen store.
    // Preserve the selection until the car leaves its approach.
    if (arrival) {
      const stop = arrival.poi?.arrival ?? arrival
      if (Math.hypot(x - stop.x, z - stop.z) <= 23) return arrival.label ?? fallback
      arrival = undefined
    }
    if (active?.poi && Math.hypot(x - active.x, z - active.z) < 36) return active.label ?? fallback
    if (fallback !== 'Parking lot') return fallback
    let nearest = 32
    for (const d of local(signs, x, z, 32)) {
      const [u, v, yaw] = d.merchant!.front!
      const r = Math.hypot(u - x, v - z)
      if (r < nearest && (x - u) * Math.sin(yaw) + (z - v) * Math.cos(yaw) > 0) {
        nearest = r
        fallback = d.name
      }
    }
    return fallback
  }
  function refreshCorridor() {
    if (region || !map.data.corridor) return
    index = new RoadIndex(map)
    region = map.data.corridor
    corridor = corridorMap(region, index)
    const added = region.anchors.map(resolveSpecial)
    specials.unshift(...added)
    for (const p of added) pinned.add(p.label)
    preserve = specials.find((p) => p.label === 'Sierra Vista Preserve')
    preserveSpawn = preserve && { ...preserve }
    wirePreserveParking()
    if (!pause.hidden) {
      list()
      render()
    }
  }
  return { open, radar, clear, startAt, parkingLabel, raceStarts, raceRoute, refreshCorridor, routePoints: () => path?.points }
}
