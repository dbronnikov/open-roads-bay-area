// Traffic controls use OSM nodes before the road bake adds intermediate points.
// Join divided crossings for control purposes only. Never change the GPS graph.
import { Terrain, segDist, projection } from '../src/map.ts'
import { anchors, councilAdditions, crossingNodes, reviewedSignals, reviewedAllWay } from './signal-sites.mjs'
import assert from 'node:assert/strict'

const round = (n) => Math.round(n * 100) / 100
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
const dot = (a, b) => Math.cos(a.heading - b.heading)
const axis = (a, b) => Math.abs(dot(a, b))
const street = (a) => !a.road.parking
const enters = (a) => !a.road.dir || a.forward
const name = (a) => a.road.name.replace(/^(North|South|East|West) /, '')
const same = (a, b) => !a.road.unnamed && name(a) === name(b)
const approach = (a) => a.p.id + '/' + a.q.id
const center = (ps) => ({
  x: ps.reduce((s, p) => s + p.x, 0) / ps.length,
  z: ps.reduce((s, p) => s + p.z, 0) / ps.length,
})

function survey(map, roads, input, scores) {
  const points = new Map(),
    tags = new Map(roads.ways.map((w) => [w.id, w.tags]))
  function node(i) {
    const [x, z, , id] = map.data.points[i]
    if (!points.has(id)) points.set(id, { x, z, id, tag: input.nodes[id], arms: [] })
    return points.get(id)
  }
  for (const road of map.data.profiles) {
    const p = node(road.chain[0]),
      q = node(road.chain.at(-1))
    function arm(p, q, forward) {
      const heading = Math.atan2(p.x - q.x, q.z - p.z)
      const a = { p, q, forward, heading, road, tags: tags.get(road.way), length: dist(p, q) }
      a.score = scores[approach(a)] ?? 0
      p.arms.push(a)
      return a
    }
    const a = arm(p, q, false),
      b = arm(q, p, true)
    a.reverse = b
    b.reverse = a
  }
  for (const p of points.values()) {
    p.streets = p.arms.filter(street)
    p.junction = p.streets.length >= 3
    p.mouth = p.streets.length >= 2 && p.arms.length > p.streets.length
  }
  return points
}

// Walk towards or away from a junction across short OSM way fragments,
// ignoring private entrances along a street. Stop at any real choice.
function path(a, limit, visit) {
  let d = 0
  for (let n = 0; a && d < limit && n < 32; n++) {
    d += a.length
    if (d > limit || visit(a.q, a.reverse, d)) return
    const next = street(a) ? a.q.streets : a.q.arms
    if (next.length !== 2) return
    a = next.find((b) => b !== a.reverse)
  }
}

function clusters(ps, range) {
  const left = new Set(ps),
    groups = []
  for (const first of left) {
    const group = [first]
    left.delete(first)
    for (const a of group)
      for (const b of left) {
        if (dist(a, b) > range) continue
        group.push(b)
        left.delete(b)
      }
    groups.push(group)
  }
  return groups
}

// Detect a junction's interior links by topology, not just distance to
// the centroid. Never place another head between two sides of a median.
function approaches(nodes, includeParking = false) {
  const members = new Set(nodes)
  return nodes.flatMap((p) =>
    (includeParking ? p.arms : p.streets).filter((a) => {
      if (!enters(a) || a.road.freeway === 'main') return false
      let inner = false
      path(a, 55, (q) => (inner = members.has(q)))
      return !inner
    }),
  )
}

function signals(points) {
  const all = [...points.values()]
  const markers = all.filter((p) => ['signal', 'crossing'].includes(p.tag?.kind))
  const candidates = all.filter(
    (p) =>
      (p.junction || p.mouth) &&
      !p.streets.some((a) => a.road.freeway === 'main') &&
      (p.tag?.kind === 'signal' ||
        p.mouth ||
        p.streets.length >= 4 ||
        p.streets.some((a) => a.road.freeway || (!a.road.unnamed && !same(a, p.streets[0])))),
  )
  const result = [],
    used = new Set()
  function add(nodes, arms, refs, source, extra = {}) {
    assert(arms.length, 'No approaches for ' + refs.join(','))
    const group = Math.min(...refs)
    for (const p of nodes) used.add(p)
    result.push({ nodes, arms, refs, source, group, ...extra })
  }
  for (const group of clusters(markers, 38)) {
    const mid = center(group)
    const refs = group.map((p) => p.id)
    const source = group.some((p) => p.tag.kind === 'signal') ? 'osm' : 'crossing'
    // Short approaches to a main junction may branch off to slip roads.
    // Prefer the crossing at the centre of the surrounding crosswalks.
    const near = candidates.filter(
      (p) => !used.has(p) && (group.includes(p) || dist(p, mid) < (p.junction ? 20 : 15)),
    )
    const primary = near.filter((p) => p.junction || group.includes(p))
    const nodes =
      crossingNodes.get(Math.min(...refs))?.map((id) => points.get(id)) ?? (primary.length ? primary : near)
    const arms = approaches(nodes, true).filter(
      (a) =>
        !a.road.parking ||
        a.p.mouth ||
        a.p.streets.length === 3 ||
        group.some((p) => p.arms.some((b) => b.road.way === a.road.way)),
    )
    if (arms.length) add(nodes, arms, refs, source)
    else {
      // Isolated pedestrian lights and signal nodes on the incoming
      // carriageway itself. Deduplicate a signal followed by its crosswalk.
      const direct = []
      for (const p of group.sort(
        (a, b) => Number(a.tag.kind === 'crossing') - Number(b.tag.kind === 'crossing'),
      )) {
        for (const a of p.arms) {
          if (!enters(a) || a.road.freeway === 'main' || !matches(p.tag, a)) continue
          if (direct.some((b) => dot(a, b) > 0.83 && (same(a, b) || dist(a.p, b.p) < 17))) continue
          direct.push(a)
        }
      }
      add(group, direct, refs, source, { midblock: true })
    }
  }
  for (const ids of [...councilAdditions, ...reviewedSignals]) {
    const nodes = ids.map((i) => points.get(i))
    if (nodes.some((p) => used.has(p))) continue
    const city = councilAdditions.includes(ids)
    add(nodes, approaches(nodes, city), ids, city ? 'city' : 'aerial', {
      midblock: nodes.every((p) => !p.junction && !p.mouth),
    })
  }
  for (const p of all.filter((p) => p.tag?.kind === 'meter')) {
    // Parallel ramp feeders converge at a single meter node. Share its
    // two-height roadside head and let the bar span both incoming lanes.
    let arms = p.streets.filter(enters)
    if (arms.length === 2 && dot(...arms) > 0.94) {
      const [a, b] = arms
      const right = Math.sin(a.heading - b.heading) > 0 ? b : a
      arms = [right]
    }
    add([p], arms, [p.id], 'osm', { meter: true })
  }
  for (const [index, id] of anchors.entries()) {
    const site = result.find((g) => g.nodes.includes(points.get(id)) || g.refs.includes(id))
    assert(site, 'No matching site for council record ' + (index + 1))
    site.cityId = index + 1
  }
  return { groups: result, used }
}

function matches(tag, a) {
  return tag.direction === 'forward' ? a.forward : tag.direction === 'backward' ? !a.forward : true
}

function mappedStops(points) {
  const stops = new Map(),
    yields = new Set(),
    atNode = []
  function record(a, p, d) {
    if (p.tag.kind === 'give_way') yields.add(a)
    else {
      if (!stops.has(a)) stops.set(a, { refs: [], d })
      stops.get(a).refs.push(p.id)
    }
  }
  for (const p of points.values()) {
    if (!['stop', 'give_way'].includes(p.tag?.kind)) continue
    if (p.arms.length > 2 && (!p.tag.direction || p.tag.direction === 'both')) {
      atNode.push(p)
      continue
    }
    const choices = []
    for (const out of p.arms) {
      if (!matches(p.tag, out.reverse) || !enters(out.reverse)) continue
      path(out, 38, (q, incoming, d) => {
        if (!q.junction && !(out.road.parking && q.arms.length >= 3)) return false
        choices.push({ incoming, d })
        return true
      })
    }
    const best = choices.sort((a, b) => a.d - b.d)[0]
    if (best) record(best.incoming, p, best.d)
    else {
      const a = p.arms.find((a) => enters(a) && matches(p.tag, a))
      if (a) record(a, p, 0)
    }
  }
  for (const group of clusters(atNode, 17)) {
    // Council exhibit A, unsignalized site 73. The two centreline
    // stop nodes describe the minor street, not through McCarthy traffic.
    const murphy = group.some((p) => p.id === 1708658985)
    for (const a of approaches(group, true)) {
      if (murphy && a.road.name !== 'Murphy Ranch Road') continue
      for (const p of group) record(a, p, 0)
    }
  }
  return { stops, yields }
}

// Determine the through pair of a local junction from continuity, classification
// and angle. Strong paired paint can distinguish between two similar streets.
function localStops(arms) {
  const incoming = arms.filter(enters)
  if (
    arms.length < 3 ||
    incoming.length < 2 ||
    arms.some(
      (a) =>
        a.road.freeway ||
        a.tags?.junction ||
        a.road.name === 'Connector' ||
        a.p.tag?.kind === 'mini_roundabout' ||
        a.road.deck,
    )
  )
    return []
  if (arms.every((a) => a.road.dir) || arms.every((a) => same(a, arms[0]))) return []
  const pairs = []
  for (const [i, a] of arms.entries())
    for (const b of arms.slice(i + 1)) {
      const alignment = -dot(a, b)
      if (alignment < 0.42 || (a.road.dir && b.road.dir && a.forward === b.forward)) continue
      const rank = Math.min(a.road.rank, b.road.rank)
      const score =
        alignment +
        (same(a, b) ? 0.75 : 0) +
        rank * 1.5 +
        (a.road.width + b.road.width) / 40 -
        (a.road.unnamed || b.road.unnamed ? 0.6 : 0) -
        (Math.max(a.score, b.score) >= 0.7 ? 1.1 : 0)
      pairs.push({ a, b, score })
    }
  const pair = pairs.sort((a, b) => b.score - a.score)[0]
  if (!pair) return []
  const { a, b } = pair
  const other = incoming.filter(
    (c) =>
      c !== a &&
      c !== b &&
      axis(c, a) < 0.88 &&
      c.road.rank <= Math.max(a.road.rank, b.road.rank) &&
      (!c.road.dir || c.road.rank === 0),
  )
  if (!other.length) return []
  // An all-way requires evidence on both axes. A weak score is inconclusive.
  const all =
    (a.score >= 0.65 && b.score >= 0.65 && other.some((c) => c.score >= 0.65)) ||
    (arms.length === 4 && Math.max(a.score, b.score) >= 0.7 && other.every((c) => c.score >= 0.65))
  return all ? incoming : other
}

// Place the line on the actual road, including bends between the junction
// and the setback. Use the inbound half only on undivided roads.
function station(arm, distance) {
  let a = arm,
    d = distance
  for (let i = 0; i < 24 && d > a.length; i++) {
    const next = (street(a) ? a.q.streets : a.q.arms).filter((b) => b !== a.reverse && enters(b))
    const b = next.sort((u, v) => dot(a, v) - dot(a, u))[0]
    if (!b || dot(a, b) < 0.78 || (next.length > 1 && !same(a, b))) break
    d -= a.length
    a = b
  }
  const { heading, road } = a
  const s = Math.sin(heading),
    c = Math.cos(heading)
  const offset = road.dir ? 0 : road.width / 4
  const along = Math.min(a.length, d)
  return {
    x: a.p.x - s * along + c * offset,
    z: a.p.z + c * along + s * offset,
    s,
    c,
    heading,
    lanes: road.lanes / (road.dir ? 1 : 2),
    reach: road.width / 2 - offset,
    w: road.width / (road.dir ? 1 : 2) - 0.65,
    width: road.width,
    offset,
  }
}

function placement(map, placed, arm, kind, site, marker) {
  const signal = kind === 'signal',
    meter = !!site.meter
  const p = arm.p
  const radius = Math.max(...p.arms.filter((a) => axis(arm, a) < 0.85).map((a) => a.road.width / 2), 3.5)
  let marked = false
  path(arm, 18, (q) => {
    if (q.tag?.kind === 'marked' || q.tag?.kind === 'crossing' || q.tag?.crosswalk) marked = true
    return q.junction
  })
  const crossing = !meter && (signal || marked || arm.road.name === 'Ayer Street')
  const setback = meter
    ? p.arms.length > 2
      ? 25
      : 1
    : p.id === 65378905 && arm.road.freeway
      ? 34
      : p.id === 1299239442
        ? 22
        : p.id === 1700446627 || p.id === 1703242533
          ? 17
          : site.midblock
            ? 3
            : Math.max(radius + (crossing ? 5.2 : 2.2), Math.min(marker?.d ?? 0, radius + 10))
  const bar = station(arm, setback)
  if (meter && p.arms.length > 2 && site.arms.length === 1) {
    bar.x -= 1.8 * bar.c
    bar.z -= 1.8 * bar.s
    bar.w = 7.2
    bar.reach += 1.8
    bar.lanes = 2
  }
  const { x, z, c, s, heading, w, lanes } = bar
  // A mast across the junction remains visible to a driver at the line.
  // Score positions along its right-hand verge, falling back to the
  // near side at irregular corners. Check against *all* ground-level arms.
  const across = signal && !meter
  const depth = Math.max(...site.nodes.map((q) => (q.x - x) * s - (q.z - z) * c))
  const far = site.midblock ? 7 : Math.max(11, Math.min(49, depth + radius + 2))
  let best,
    bestCost = Infinity
  const options = across
    ? [far, far + 2, far + 4, far + 6, far + 9, far + 12, 15.5, 0, -2, -5, -9, -14, -19, far + 16]
    : [0, 1, -1, -2, -3.5, -5, -7.5, -10, -13]
  candidates: for (const d of options)
    for (const edge of [0.98, 1.55, 0.65, 2.4, 3.25, 4.2, 5.4, 6.2]) {
      const reach = bar.reach + edge
      const pos = { x: x + c * reach + s * d, z: z + s * reach - c * d }
      const gap = Math.min(
        5,
        ...map
          .near(pos.x, pos.z)
          .filter((t) => !t.road.deck)
          .map((t) => segDist(t, pos.x, pos.z) - t.road.width / 2),
      )
      const cost =
        Math.abs(d - (across ? far : 0)) * 0.22 +
        Math.abs(edge - 0.98) +
        (gap < 0.42 ? 24 + (0.42 - gap) * 18 : 0) +
        (placed.some((o) => dist(o, pos) < 1.1) ? 45 : 0)
      if (cost < bestCost) {
        bestCost = cost
        best = { x: round(pos.x), z: round(pos.z), reach: round(reach) }
      }
      if (!cost) break candidates
    }
  // On divided streets the inbound bar stops at the median, but the
  // crosswalk continues across the opposite carriageway. Use only the
  // nearest parallel, same-name, ground-level road heading the other way.
  const walk = crossing ? [round(bar.width - 0.8), round(-bar.offset)] : undefined
  if (walk && arm.road.dir && !arm.road.unnamed && !arm.road.freeway) {
    const u = x + s * 2.6,
      v = z - c * 2.6
    let nearest = Infinity
    for (const other of map.near(u, v)) {
      if (
        !other.road.dir ||
        other.road.deck ||
        !same(arm, other) ||
        Math.cos(other.heading - heading) > -0.92
      )
        continue
      const t = projection(other, u, v)
      const dx = u - other.a[0] - other.dx * t,
        dz = v - other.a[1] - other.dz * t
      const span = dx * c + dz * s,
        width = other.road.width
      if (
        span < 0.4 * (width + bar.width) ||
        span > Math.min(26, (width + bar.width) / 2 + 9) ||
        Math.abs(dx * s - dz * c) > 4 ||
        span >= nearest
      )
        continue
      nearest = span
      walk[2] = round(width - 0.8)
      walk[3] = round(-span)
    }
  }
  return {
    kind,
    ...best,
    heading: +heading.toFixed(6),
    lanes,
    meter: meter || undefined,
    bar: [round(x), round(z), round(w)],
    walk,
    node: p.id,
    from: arm.q.id,
    group: site.group,
    phase: 0,
    source: site.source,
  }
}

function phases(site) {
  const axes = []
  for (const c of site) {
    // Opposing movements share a phase. Split a skew or five-leg
    // junction further if two approaches would otherwise conflict.
    let i = axes.findIndex((group) =>
      group.every((b) => dot(c, b) < -0.82 || dot(c, b) > 0.98 || (c.meter && axis(c, b) > 0.82)),
    )
    if (i < 0) {
      i = axes.length
      axes.push([])
    }
    axes[i].push(c)
    c.phase = i
  }
  if (axes.length > 2) for (const c of site) c.phases = axes.length
}

export function planControls(streets, grid, parking, roads, input, scores) {
  const map = new Terrain(streets, grid, parking)
  const points = survey(map, roads, input, scores)
  const { groups, used } = signals(points)
  const { stops, yields } = mappedStops(points)
  const controls = [],
    sites = [],
    covered = new Set(),
    taken = new Set()
  for (const site of groups) {
    const group = site.arms.map((a) => {
      assert(!taken.has(a), 'Duplicate signal on ' + approach(a))
      taken.add(a)
      const c = placement(map, controls, a, 'signal', site)
      controls.push(c)
      return c
    })
    phases(group)
    for (const ref of site.refs) covered.add(ref)
    sites.push({
      group: site.group,
      cityId: site.cityId,
      source: site.source,
      refs: site.refs,
      nodes: site.nodes.map((p) => p.id),
      streets: [...new Set(site.arms.map((a) => a.road.name))],
      approaches: group.length,
    })
  }

  function stop(a, source, group, allWay) {
    if (taken.has(a)) return
    const marker = stops.get(a)
    if (marker) for (const ref of marker.refs) covered.add(ref)
    const c = placement(map, controls, a, 'stop', { nodes: [a.p], group, source }, marker)
    if (allWay) c.allWay = true
    if (marker) c.refs = marker.refs
    taken.add(a)
    controls.push(c)
  }
  // A divided arterial can have two separate stop nodes on a cross
  // street. Use the outside approaches only, never the median link.
  const junctions = [...points.values()].filter((p) => p.junction && !used.has(p))
  const done = new Set()
  for (const p of junctions) {
    if (done.has(p)) continue
    const nodes = [p]
    const split = p.streets.filter((a) => a.road.dir)
    if (split.length >= 2)
      for (const a of p.streets) {
        if (a.road.dir || a.length > 26) continue
        path(a, 26, (q) => {
          if (!q.junction) return false
          if (
            !used.has(q) &&
            !done.has(q) &&
            q.streets.some(
              (b) =>
                b.road.dir && split.some((s) => same(s, b) && s.forward !== b.forward && dot(s, b) > 0.88),
            )
          )
            nodes.push(q)
          return true
        })
      }
    for (const n of nodes) done.add(n)
    const arms = nodes
      .flatMap((n) => n.streets)
      .filter((a) => {
        if (nodes.length < 2) return true
        let inside = false
        path(a, 26, (q) => (inside = nodes.includes(q)))
        return !inside
      })
    const incoming = arms.filter(enters)
    const mapped = incoming.filter((a) => stops.has(a))
    const all =
      reviewedAllWay.has(p.id) ||
      mapped.some((a) => stops.get(a).refs.some((id) => input.nodes[id].stop === 'all'))
    let desired
    if (all) desired = incoming
    else if (mapped.length) {
      desired = incoming.filter(
        (a) =>
          stops.has(a) ||
          (a.score >= 0.65 && mapped.some((b) => dot(a, b) < -0.84)) ||
          (mapped.length >= 3 && incoming.length === 4 && !a.road.freeway),
      )
    } else desired = localStops(arms)
    for (const a of desired) {
      if (yields.has(a) || a.road.freeway === 'main') continue
      const source =
        stops.has(a) || (mapped.length && all)
          ? 'osm'
          : reviewedAllWay.has(p.id) || p.id === 5372825614 || a.score >= 0.7
            ? 'aerial'
            : 'estimated'
      stop(
        a,
        p.id === 65498153 || nodes.some((n) => n.id === 1708658985) ? 'city' : source,
        p.id,
        desired.length === incoming.length && incoming.length >= 3,
      )
    }
  }
  // Tagged parking aisles, street entrances and isolated directional signs.
  for (const a of stops.keys())
    if (!taken.has(a))
      stop(a, 'osm', a.p.id, a.p.arms.every((b) => !enters(b) || stops.has(b)) && a.p.arms.length >= 3)

  for (const [id, rec] of Object.entries(input.nodes)) {
    if (!rec.service) continue
    const [lon, lat, heading] = rec.service
    const x = (lon - streets.origin[0]) * streets.mx,
      z = (streets.origin[1] - lat) * streets.mz
    controls.push({
      refs: [+id],
      kind: 'stop',
      x: round(x + Math.cos(heading) * 3.85),
      z: round(z + Math.sin(heading) * 3.85),
      reach: 2,
      heading,
      lanes: 1,
      node: +id,
      from: 0,
      phase: 0,
      group: +id,
      source: 'osm',
    })
    covered.add(+id)
  }
  const records = Object.entries(input.nodes).filter(([, r]) => ['signal', 'meter', 'stop'].includes(r.kind))
  // A stop marker on the parking exit shares the exact lane of a
  // signal at Ranch Drive (city site 26). Keep the controlling light.
  const conflicts = []
  for (const [a, marker] of stops)
    for (const id of marker.refs) {
      if (!covered.has(id) && taken.has(a)) {
        conflicts.push({ node: id, approach: approach(a), resolution: 'signal' })
        covered.add(id)
      }
    }
  const missing = records.filter(([ref]) => !covered.has(+ref))
  assert(!missing.length, 'Unaccounted control ' + JSON.stringify(missing))
  const summary = {
    cityMatches: sites.filter((s) => s.cityId).length,
    conflicts,
    records: records.length,
    inCityRecords: records.filter(([, r]) => r.city).length,
    missing,
    stopSigns: controls.filter((c) => c.kind === 'stop').length,
    signalSites: groups.filter((g) => !g.meter).length,
    signalApproaches: controls.filter((c) => c.kind === 'signal' && !c.meter).length,
    rampMeterSites: groups.filter((g) => g.meter).length,
    rampMeterApproaches: controls.filter((c) => c.meter).length,
    serviceDriveSigns: controls.filter((c) => !c.bar).length,
  }
  return { controls, sites, summary }
}
