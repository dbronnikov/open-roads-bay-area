// USGS bare earth removes the bridge decks. NAVD88 controls [start, end,
// rise above chord at midpoint] in OSM order, fitted to level pavement
// 6–25 m back from each abutment. Split ways share the same bearing seat.
export const deckControl = new Map([
  [157811614, [10.05, 14.25, 0.95]],
  [157811615, [14.25, 10.2, 0.95]],
  [157781960, [16.55, 14.95, 0.1]],
  [157781963, [14.52, 15.99, 0.1]],
  // I-680 at Scott Creek, Jacklin, Calaveras, Yosemite and Montague
  [31993817, [39.5, 40.1, 0.08]],
  [183198733, [41.35, 40.8, 0.08]],
  [114770661, [41.2, 40.7, 0.08]],
  [156651840, [15.05, 14.98, 0.05]],
  [156651841, [14.96, 15.1, 0.05]],
  [51383538, [19.9, 19.86, 0.04]],
  [51383539, [20.2, 20.2, 0.05]],
  [93631297, [19.6, 19.63, 0.04]],
  [93631330, [20.3, 20.36, 0.04]],
  [51383536, [21.0, 20.97, 0]],
  [416991885, [20.97, 20.62, 0.05]],
  [416991915, [20.62, 20.51, 0]],
  [28534449, [26.28, 26.68, 0.2]],
  [28535242, [26.7, 26.32, 0.2]],
  // I-880 at Dixon Landing, Great Mall Parkway and Montague
  [156651780, [13.38, 12.03, 0.85]],
  [156651791, [12.0, 13.35, 0.87]],
  [8951033, [16.64, 17.03, 0.18]],
  [28395661, [16.4, 16.04, 0.21]],
  [157782105, [19.22, 19.65, 0.66]],
  [976213062, [19.65, 19.16, 0.03]],
  [23980061, [19.65, 19.01, 0.04]],
  [157782115, [18.92, 19.98, 0.74]],
  [1051001181, [19.98, 19.48, 0.04]],
  [23980071, [19.98, 19.41, 0.03]],
  // I-880 × CA-237. The long connectors crest above the rising
  // approaches to West Calaveras on their way across the mainline.
  [23798206, [13.66, 13.82, 0.31]],
  [28379641, [13.75, 13.7, 0.32]],
  [234448472, [15.83, 15.86, 0.25]],
  [234449188, [15.87, 16.01, 0.12]],
  [416158229, [16.01, 15.62, 0.05]],
  [28379595, [13.34, 13.45, 0.6]],
  [28379634, [13.83, 14.68, 0.5]],
  [28379600, [13.36, 13.18, 4.85]],
  [28379606, [14.27, 12.34, 5.65]],
  [91991058, [13.58, 12.22, 4.72]],
  [156651878, [15.28, 12.37, 1.38]],
])

// Preserve the source lane count including auxiliary lanes. The travel
// surface also includes a paved shoulder on each side.
export function freewayTags(tags) {
  const main = tags.highway === 'motorway'
  if (!main && tags.highway !== 'motorway_link') return
  const lanes = Number(tags.lanes || (main ? 3 : 1))
  return {
    freeway: main ? 'main' : 'ramp',
    lanes,
    width: +(lanes * 3.6 + (main ? 4 : 2.4)).toFixed(2),
    dir: true,
    rank: main ? 3 : 2,
    ref: tags.ref,
    destination: tags.destination || tags['destination:street'],
    destRef: tags['destination:ref'],
    hov: (tags['hov:lanes'] || tags['hov:lanes:conditional'])?.startsWith('designated') || undefined,
  }
}

// Give paint, posts, and traffic one metric coordinate through way splits.
// Carry station along the same mainline, restart on a diverging ramp.
export function stationRoads(profiles, pts, exits) {
  const byStart = new Map(),
    byEnd = new Map()
  const insert = (table, key, r) => {
    if (!table.has(key)) table.set(key, [])
    table.get(key).push(r)
  }
  const roads = profiles.filter((r) => r.freeway)
  for (const r of roads) {
    const id = pts[r.chain[0]].id
    const exit = exits[id]
    r.exit = exit?.ref || exit?.unsigned_ref
    insert(byStart, r.chain[0], r)
    insert(byEnd, r.chain.at(-1), r)
  }
  const match = (r, options = []) =>
    options.filter((o) => o.freeway === r.freeway && (r.freeway === 'ramp' || r.ref === o.ref))
  function follow(r) {
    let d = 0
    while (r && r.station == null) {
      r.station = +d.toFixed(2)
      for (let i = 1; i < r.chain.length; i++) {
        const a = pts[r.chain[i - 1]],
          b = pts[r.chain[i]]
        d += Math.hypot(b.x - a.x, b.z - a.z)
      }
      const next = match(r, byStart.get(r.chain.at(-1)))
      if (next.length !== 1 || match(r, byEnd.get(r.chain.at(-1))).length !== 1) break
      const onward = next[0]
      // A bridge is often a separate OSM way with the destination only
      // on its approach. Carry that sign through an unbranched connector.
      if (r.freeway === 'ramp' && !onward.destination && !onward.destRef && !onward.exit && onward.unnamed) {
        onward.destination = r.destination
        onward.destRef = r.destRef
      }
      r = onward
    }
  }
  for (const r of roads) {
    const prev = match(r, byEnd.get(r.chain[0]))
    if (prev.length !== 1 || match(r, byStart.get(r.chain[0])).length !== 1) follow(r)
  }
  for (const r of roads) follow(r)
}

// Two adjacent single-lane ramps south of the cloverleaf merge on the
// embankment. The coarse DEM can give their shared pavement a transverse
// step. Fit both to the same eased crest as they become a single ramp.
export function mergeGrades(profiles, pts, heights) {
  const merge = pts.find((p) => p.id === 311733927)
  for (const road of profiles) {
    if (![28379635, 28379528, 941192343].includes(road.way)) continue
    for (const i of road.chain) {
      const p = pts[i],
        d = p.z - merge.z
      const t = Math.min(1, Math.max(0, (d + 127) / 78))
      const target = 14.63 + 0.029 * d - 0.00014 * d * d
      heights[i] += (target - heights[i]) * t * t * (3 - 2 * t)
    }
  }
}

// Seat the full width of each end on the earthwork. Don't build a mound
// where two bridge ways continue on the same structure or fork in midair.
export function seatDecks(grid, width, bounds, offset, profiles, points, pts, bridges) {
  const { x, z, step } = bounds
  const byWay = new Map(profiles.filter((p) => p.deck).map((p) => [p.way, p]))
  for (const [way, road] of byWay) {
    const chain = bridges.get(way)
    for (const start of [true, false]) {
      const id = start ? chain[0] : chain.at(-1)
      if (!pts[id].adj.some((e) => !e.road.deck)) continue
      const [ax, az, ay] = points[id]
      const [bx, bz, by] = points[start ? chain[1] : chain.at(-2)]
      const len = Math.hypot(bx - ax, bz - az),
        dx = (bx - ax) / len,
        dz = (bz - az) / len
      const radius = road.width / 2 + 6
      for (let j = Math.floor((az - z - radius) / step); j <= (az - z + radius) / step; j++)
        for (let i = Math.floor((ax - x - radius) / step); i <= (ax - x + radius) / step; i++) {
          const u = x + i * step - ax,
            v = z + j * step - az
          const d = u * dx + v * dz,
            lateral = Math.abs(u * dz - v * dx)
          const blend = Math.min(
            1,
            (4.2 - Math.abs(d)) / 2,
            (road.width / 2 + 2.4 - lateral) / 2,
            Math.max(0, (lateral - 1.2) / 1.5, d / 2),
          )
          if (blend <= 0) continue
          const index = j * width + i
          const bed = ay + offset + Math.min(0, (d * (by - ay)) / len)
          grid[index] = Math.round(grid[index] * (1 - blend) + 50 * bed * blend)
        }
    }
  }
}

// Interpolate within a ramp only, passing through every original vertex.
// Tangents are chord-length weighted, so an uneven spacing of OSM nodes
// doesn't produce a kink. Limit lateral displacement to one metre.
export function rampCurve(a, b, road, length) {
  const dx = (b.x - a.x) / length,
    dz = (b.z - a.z) / length
  function slope(p, dir) {
    const e = p.adj.find((e) => e.road === road && (dir < 0 ? e.b : e.a) === p)
    if (!e) return 0
    const turn = (dx * (e.b.z - e.a.z) - dz * (e.b.x - e.a.x)) / e.len
    const m = (turn * length) / (length + e.len)
    const limit = Math.min(0.115, 4 / length)
    return Math.max(-limit, Math.min(limit, m))
  }
  const m = slope(a, -1),
    n = slope(b, 1)
  return (t) => {
    const shift = length * t * (1 - t) * (m * (1 - t) - n * t)
    return [a.x + t * (b.x - a.x) - dz * shift, a.z + t * (b.z - a.z) + dx * shift]
  }
}

// Trim the high side of the interpolated terrain below the deck soffit.
// Coarse DEM samples can otherwise poke through the outer lane near a cut.
export function trimDecks(grid, width, bounds, offset, profiles, points, bridges) {
  const { x, z, step } = bounds
  const byWay = new Map(profiles.filter((p) => p.deck).map((p) => [p.way, p]))
  for (const [way, road] of byWay) {
    const chain = bridges.get(way)
    const r = road.width / 2 + 1.6
    for (let k = 1; k < chain.length; k++) {
      const [ax, az, ay] = points[chain[k - 1]],
        [bx, bz, by] = points[chain[k]]
      const dx = bx - ax,
        dz = bz - az,
        len = Math.hypot(dx, dz)
      for (let j = Math.floor((Math.min(az, bz) - r - z) / step); j <= (Math.max(az, bz) + r - z) / step; j++)
        for (
          let i = Math.floor((Math.min(ax, bx) - r - x) / step);
          i <= (Math.max(ax, bx) + r - x) / step;
          i++
        ) {
          const u = x + i * step - ax,
            v = z + j * step - az,
            t = (u * dx + v * dz) / (len * len)
          if (t < 0 || t > 1 || Math.abs(u * dz - v * dx) > r * len) continue
          const end = Math.min(k === 1 ? t * len : 6, k === chain.length - 1 ? (1 - t) * len : 6)
          const drop = Math.min(0.48, 0.07 * end, 0.14 * Math.max(0, end - 1.5))
          const h = ay + (by - ay) * t + offset - drop
          const p = j * width + i
          grid[p] = Math.min(grid[p], Math.floor(50 * h))
        }
    }
  }
}
