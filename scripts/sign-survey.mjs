// Offline import. The primary key is the asset, never a road, speed zone or junction.
// Reads retained public agency query results (see INTEGRATION.md). No runtime lookups.
import { readFileSync, writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import assert from 'node:assert/strict'
import { Terrain, segDist, projection } from '../src/map.ts'
import { prepareCalaveras } from '../src/calaveras.ts'

const evidence = process.argv[2] ?? '../evidence'
const read = (file) => JSON.parse(readFileSync(file, 'utf8'))
const records = read(evidence + '/municipal.json')
const osm = read(evidence + '/osm_signs.json').records
const lamps = Array.from(
  { length: 5 },
  (_, i) => read(evidence + '/lights' + i * 1000 + '.json').features,
).flat()
assert.equal(new Set(records.map((r) => r.attributes.OBJECTID)).size, 4145)
assert.equal(new Set(lamps.map((r) => r.id)).size, 4591)
const streets = read('public/data/streets.json')
const surface = gunzipSync(readFileSync('public/data/surface.bin'))
const grid = new Uint16Array(surface.buffer, surface.byteOffset, surface.byteLength / 2)
for (let i = 1; i < grid.length; i++) grid[i] += grid[i - 1]
prepareCalaveras(streets)
const map = new Terrain(streets, grid, read('public/data/parking.json'))
const rad = Math.PI / 180
const round = (x) => Math.round(x * 100) / 100
const degree = (x) => round((x / rad + 720) % 360)
const xy = (lon, lat) => ({
  x: round((lon - streets.origin[0]) * streets.mx),
  z: round((streets.origin[1] - lat) * streets.mz),
})
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
const date = (n) => (n ? new Date(n).toISOString().slice(0, 10) : undefined)
const bearing = {
  North: 0,
  Northeast: 45,
  East: 90,
  Southeast: 135,
  South: 180,
  Southwest: 225,
  West: 270,
  Northwest: 315,
}
const city =
  'https://services8.arcgis.com/OPmRdssd8jj0bT5H/ArcGIS/rest/services/Traffic_Signs_view/FeatureServer/0'
const streetlight =
  'https://services8.arcgis.com/OPmRdssd8jj0bT5H/ArcGIS/rest/services/Street%20Lights%20Milpitas/FeatureServer/0'
const norm = (s) =>
  s
    ?.toUpperCase()
    .replace(/\b(NORTH|EAST|SOUTH|WEST)\b/g, (s) => s[0])
    .replace(/\b(AVENUE|AV)\b/g, 'AVE')
    .replace(/STREET/g, 'ST')
    .replace(/BOULEVARD/g, 'BLVD')
    .replace(/PARKWAY/g, 'PKWY')
    .replace(/DRIVE/g, 'DR')
    .replace(/COURT/g, 'CT')
    .replace(/CIRCLE/g, 'CIR')
    .replace(/ROAD/g, 'RD')
    .replace(/LANE/g, 'LN')
    .replace(/\s+/g, ' ')
    .trim()
// Resolve the city's eight-point travel directions against the surveyed street.
// All 16 coincident OSM face bearings point back toward the arriving driver.
function locate(r) {
  const base = bearing[r.travel.split('/')[0]] * rad + (r.faceNormal ? Math.PI : 0)
  if (!Number.isFinite(base)) return
  let best,
    cost = Infinity
  for (const s of map.near(r.x, r.z)) {
    if (s.road.deck || s.road.parking || s.road.freeway) continue
    const d = segDist(s, r.x, r.z)
    if (d > 27) continue
    for (const dir of s.road.dir ? [1] : [1, -1]) {
      const yaw = s.heading + (dir < 0 ? Math.PI : 0)
      const alignment = Math.cos(yaw - base)
      if (alignment < 0.38) continue
      const t = projection(s, r.x, r.z)
      const lateral = (r.x - s.a[0] - t * s.dx) * Math.cos(yaw) + (r.z - s.a[1] - t * s.dz) * Math.sin(yaw)
      const error = d + 13 * (1 - alignment) + (norm(s.road.name) === norm(r.street) ? 0 : 10)
      if (error >= cost) continue
      cost = error
      best = {
        road: s.road.name,
        way: s.road.way,
        side: lateral < 0 ? 'left' : 'right',
        yaw,
        lanes: s.road.lanes / (s.road.dir ? 1 : 2),
      }
    }
  }
  return best
}
const signs = [],
  audit = [],
  excluded = [],
  attachments = Array.from(
    { length: 5 },
    (_, i) => read(evidence + '/municipal-attachments-' + i * 1000 + '.json').attachmentGroups,
  ).flat()
const keyed = new Map(
  records.map(({ attributes: a, geometry: g }) => [
    a.OBJECTID,
    {
      id: a.OBJECTID,
      mountId: a.ATTACHID,
      lon: g.x,
      lat: g.y,
      ...xy(g.x, g.y),
      style: a.SIGNSTYLE,
      street: a.STREET_MAIN_ON,
      text: a.SIGNTEXT,
      travel: a.FACING,
      pole: a.CONST_TYPE,
      installed: date(a.INSTALLDATE),
      entered: date(a.CreationDate),
      edited: date(a.EditDate),
      source: 'city',
      reportedIn: [a.SIGNWIDTH, a.SIGNHEIGHT],
    },
  ]),
)
const photoIds = new Set([3457, 3875, 3525, 3530, 3536, 3616, 3843, 3539, 4064])
const usedOSM = new Set()
const counts = {}
function exclude(r, why) {
  excluded.push({ ...r, why })
  counts[why] = (counts[why] || 0) + 1
}
const str = (s) => (s || '').trim().replace(/\s+/g, ' ')
const stopPlaque = new Map()
for (const r of keyed.values())
  if (['r1-3', 'r1-4'].includes(r.style) && r.id !== 3458) {
    const b = [...keyed.values()].find(
      (b) => b.style === 'Stop' && b.travel === r.travel && distance(b, r) < 3,
    )
    if (b && !b.text) stopPlaque.set(b.id, r)
  }
function candidate(r) {
  const code = r.style,
    t = str(r.text).toLowerCase()
  if (code === 'Stop') {
    const p = stopPlaque.get(r.id)
    return [
      'R1-1',
      'STOP',
      30,
      30,
      /4[- ]?way/i.test(t) || p?.style === 'r1-3'
        ? '4-WAY'
        : /3[- ]?way/i.test(t)
          ? '3-WAY'
          : /all way/i.test(t) || p?.style === 'r1-4'
            ? 'ALL WAY'
            : '',
      p?.id,
    ]
  }
  if (r.id === 3875) return ['W1-2R', 'Right curve', 30, 30, '25 MPH + BIKE LANE']
  if (r.id === 4064) return ['W11-2', 'Pedestrian crossing', 36, 36, 'AHEAD']
  if (code === 'r2-1' || /^r2-1_\d+$/.test(code)) {
    const speed = r.id === 3457 ? 5 : code === 'r2-1' ? 50 : +code.slice(5)
    if (t.includes('school') && !t.includes('children')) return
    if (
      t.includes('speed limit') &&
      t.match(/speed limit\D*(\d+)/)?.[1] &&
      +t.match(/speed limit\D*(\d+)/)[1] !== speed
    )
      return
    const plate = t.includes('children')
      ? 'SCHOOL'
      : t.includes('radar enforced')
        ? 'RADAR ENFORCED'
        : [3525, 3530, 3536, 3616].includes(r.id)
          ? 'YOUR SPEED'
          : r.id === 3843
            ? 'NO PARKING ANY TIME'
            : r.id === 3539
              ? 'NO PARKING VEHICLES OVER 6 FT HIGH'
              : ''
    return ['R2-1', 'SPEED LIMIT ' + speed, 24, 30, plate]
  }
  if (code === 'RNS') {
    if (r.id === 2900) return ['D3-1', 'FALLEN LEAF DR', 60, 9, 'FOREST CT']
    if (!t || !/^[-a-z. ]+$/.test(t) || /welcome|arrow|fieldcrest t dr/.test(t)) return
    return ['D3-1', str(r.text), Math.max(24, Math.ceil(t.length * 0.63) * 6), 9]
  }
  if (code === 'r1-2' && ['', 'yield', 'yeild'].includes(t)) return ['R1-2', 'YIELD', 36, 36]
  if (code === 'w14-2' && (!t || t === 'no outlet')) return ['W14-2', 'NO OUTLET', 30, 30]
  if (code === 'w3-1a' && (!t || t === 'stop ahead')) return ['W3-1', 'STOP ahead', 30, 30]
  if (code === 'w3-3' && !t.includes('bike')) return ['W3-3', 'Signal ahead', 30, 30]
  if (code === 'r5-1') return ['R5-1', 'DO NOT ENTER', 30, 30]
  if (code === 'r5-1a') return ['R5-1a', 'WRONG WAY', 36, 24]
  if (code === 'r3-4' && (!t || t === 'no u turn')) return ['R3-4', 'No U turn', 24, 24]
  if (code === 'r3-1' && !t) return ['R3-1', 'No right turn', 24, 24]
  if (code === 'r3-2' && !t) return ['R3-2', 'No left turn', 24, 24]
  if (code === 'r4-7' && !t) return ['R4-7', 'Keep right', 24, 30]
  if (code === 'd9-14') return ['D9-14', 'POLICE', 24, 24]
  if (code === 'r3-7R' && (!t || t === 'right lane must turn right'))
    return ['R3-7R', 'RIGHT LANE MUST TURN RIGHT', 30, 30]
  if (code === 'r10-7' && !t) return ['R10-7', 'DO NOT BLOCK INTERSECTION', 24, 30]
  if (code === 'r10-11a' && !t) return ['R10-11a', 'NO TURN ON RED', 24, 30]
  if (code === 'r26' && /^no parking any ?time$/.test(t)) return ['R26', 'NO PARKING ANY TIME', 12, 18]
  if (code === 'r26s' && /^no stopping any ?time$/.test(t)) return ['R26S', 'NO STOPPING ANY TIME', 12, 18]
  if (code === 'r81' && t === 'bike lane') return ['R81', 'BIKE LANE', 18, 24]
}
const conflict = new Map([
  [2899, '2020 STOP conflicts with later signal inventory at Garden and S Milpitas'],
  [3874, 'BIKE LANE on M3744 included with 3875'],
  [1256, 'possible duplicate of 1232'],
  [1184, 'duplicate of 1282 on pole M3275'],
  [283, 'direction conflicts with M1411 and approaching road'],
  [1785, 'Evans direction conflicts with adjacent street'],
  [2207, 'westbound connector and east facing record conflict'],
])
for (const r of keyed.values()) {
  if (conflict.has(r.id)) {
    exclude(r, conflict.get(r.id))
    continue
  }
  const match = candidate(r)
  if (!match) {
    exclude(
      r,
      r.style === 'r2-1_25'
        ? 'school condition or speed conflict'
        : r.style === 'r1-3' || r.style === 'r1-4'
          ? 'plaque reviewed with stop'
          : 'unresolved legend, condition or variant',
    )
    continue
  }
  if (photoIds.has(r.id) || r.id === 3766)
    r.photos = attachments.find((f) => f.parentObjectId === r.id)?.attachmentInfos.map((a) => a.id)
  const [code, legend, win, hin, plaque = '', plaqueId] = match
  // The 2021 collection consistently uses the panel normal. All 52 tested
  // stop/speed records and 21 one-sided warnings/yields reversed as a set.
  // Separate same-trip pairs are documented in the orientation audit.
  r.faceNormal =
    (!r.travel.includes('/') && r.entered?.startsWith('2021')) ||
    [2717, 2718, 2720, 2745, 2894, 3367, 3371, 3664, 3669].includes(r.id)
  const loc = locate(r)
  const speed = code === 'R2-1'
  const pair = speed
    ? osm.find(
        (o) =>
          o.record === 'posted speed value' &&
          distance(r, o) < 9 &&
          legend.endsWith(' ' + parseInt(o.tags.maxspeed)),
      )
    : null
  if (pair) {
    usedOSM.add(pair.id)
    r.osm = pair.id
  }
  if (!loc && r.id !== 3457) {
    exclude(r, 'road or direction conflict')
    continue
  }
  const h = pair ? (pair.facingDeg + 180) * rad : (loc?.yaw ?? bearing[r.travel] * rad)
  const multi = speed && loc?.lanes >= 2
  const basis =
    r.id === 3766
      ? 'city legend, photo shows only edge. Reference size'
      : r.photos
        ? 'city attachment and reference size'
        : 'agency code or legend and reference size'
  Object.assign(r, {
    code,
    legend,
    plaque,
    plaqueId,
    road: loc?.road ?? 'City yard',
    way: loc?.way,
    side: loc?.side ?? 'right',
    face: degree(h + Math.PI),
    sizeIn: multi ? [30, 36] : [win, hin],
    basis,
  })
  r.directionBasis = pair
    ? 'OSM numeric face'
    : r.travel.includes('/')
      ? 'two-sided city axis'
      : r.faceNormal
        ? 'city panel normal, aligned to road'
        : 'city travel direction, aligned to road'
  if (pair) r.osmDate = pair.timestamp.slice(0, 10)
  audit.push(r)
}
for (const o of osm) {
  if (usedOSM.has(o.id) || o.record !== 'posted speed value') continue
  const seg = o.nearbyAlignedRoads[0]
  audit.push({
    id: o.id,
    source: 'osm',
    style: 'maxspeed',
    street: seg.name,
    road: seg.name,
    way: seg.way,
    ...xy(o.lon, o.lat),
    lon: o.lon,
    lat: o.lat,
    side: seg.side,
    face: o.facingDeg,
    entered: o.timestamp.slice(0, 10),
    edited: o.timestamp.slice(0, 10),
    code: 'R2-1',
    legend: 'SPEED LIMIT ' + parseInt(o.tags.maxspeed),
    sizeIn: [30, 36],
    plaque: '',
    basis: 'physical mapped sign and reference size',
  })
}
// These advance warnings have both dated street views and separately
// located post shadows. The photo vehicle's GPS is too inaccurate for placement.
for (const [id, code, legend, x, z, travel, side, width, plaque] of [
  [5542818, 'meterOn', 'METER ON', -571.8, 172.9, 87, 'right', 30, ''],
  [5542833, 'W3-3', 'Signal ahead', -417.4, 246.4, 124, 'left', 36, 'BEACON'],
  [5542842, 'W4-1R', 'Merge from right', -260, 451.9, 155, 'left', 36, ''],
]) {
  audit.push({
    id,
    code,
    legend,
    x,
    z,
    side,
    face: (travel + 180) % 360,
    street: 'E CALAVERAS BLVD TO I-680 SB',
    road: 'S6',
    way: undefined,
    lon: streets.origin[0] + x / streets.mx,
    lat: streets.origin[1] - z / streets.mz,
    source: 'kartaview',
    observed: '2016-08-03',
    sizeIn: [width, width],
    plaque,
    basis: 'KartaView legend and County ortho support shadow. Approximate size and bearing.',
  })
}
const priority = (r) =>
  r.photos || r.source === 'kartaview' ? -1 : ['R2-1', 'R1-1', 'R1-2', 'D3-1'].includes(r.code) ? 0 : 1
for (const r of audit.sort((a, b) => priority(a) - priority(b))) {
  const same = signs.find(
    (o) =>
      distance(o, r) < 5 &&
      o.code === r.code &&
      o.legend.toUpperCase() === r.legend.toUpperCase() &&
      Math.cos((o.face - r.face) * rad) > 0.6,
  )
  if (same) {
    exclude(r, 'duplicate of ' + same.id)
    continue
  }
  if (r.id === 3875) r.plaqueId = 3874
  // The game pavement is sometimes wider than the physical roadway.
  // Preserve the observed point and only fit a roadside asset outwards on its own side.
  let gap = map.closest(r.x, r.z).margin
  if (gap < 0.12) {
    const dir = r.side === 'left' ? -1 : 1
    search: for (let d = 0.25; d <= 3; d += 0.25) {
      for (const theta of [0, 0.23, -0.23, 0.5, -0.5, 0.85, -0.85]) {
        const a = (r.face + 180) * rad + theta
        const x = round(r.x + dir * Math.cos(a) * d),
          z = round(r.z + dir * Math.sin(a) * d)
        const edge = map.closest(x, z).margin
        if (edge < 0.2) continue
        r.recordedXY = [r.x, r.z]
        r.fitMetres = d
        r.x = x
        r.z = z
        gap = edge
        break search
      }
    }
  }
  r.gap = round(gap)
  if (gap < 0.12) {
    exclude(r, 'inside modeled pavement')
    continue
  }
  const overlap = signs.find(
    (o) =>
      distance(o, r) < 0.6 ||
      (r.code === 'D3-1' && o.code === 'R1-1' && distance(o, r) < 1) ||
      (r.mountId && r.mountId === o.mountId && distance(o, r) < 8),
  )
  if (overlap) {
    const angle = Math.cos((overlap.face - r.face) * rad)
    if (r.code === 'D3-1' && distance(overlap, r) < 1 && ['D3-1', 'R1-1'].includes(overlap.code)) {
      // One common post. Stack cross-street blades at separate elevations.
      r.shared = overlap.shared ?? overlap.id
      r.tier = 1 + signs.filter((s) => s.shared === r.shared).length
    } else if (angle < -0.94 && distance(overlap, r) < 0.65 && !overlap.shared && r.code === overlap.code) {
      r.shared = overlap.id
    } else {
      exclude(r, 'unresolved shared pole with ' + overlap.id)
      continue
    }
    r.recordedXY ??= [r.x, r.z]
    r.fitMetres = round(Math.hypot(r.recordedXY[0] - overlap.x, r.recordedXY[1] - overlap.z))
    if (r.fitMetres > 3) {
      exclude(r, 'shared pole beyond placement tolerance')
      continue
    }
    r.x = overlap.x
    r.z = overlap.z
    r.gap = overlap.gap
  }
  if (r.reportedIn?.[0]) r.widthSource = 'city record, mounting height excluded'

  if (r.id === 2900) r.sizeIn = [30, 9]
  r.dimensionStatus = 'approximate'
  signs.push(r)
}
// Only these four meter panels were legible and independently located.
// Heights and drawings are estimates based on head spacing and photo ratios.
const meters = read('src/generated/meterSites.json')
for (const [id, site, code, side, x, z, height, mount, photo] of [
  [-7991, -799, 'redR', 'left', -443.05, -409.05, 1.824, 'timber', 1885874],
  [-7992, -799, 'redL', 'right', -431.43, -409.62, 1.824, 'timber', 1885874],
  [-7993, -799, 'green', 'overhead', -443.8, -434.6, 6.09, 'arm', 1885876],
  [-7391, -739, 'redL', 'right', -201, 594, 0.91, 'mast', 17956386],
]) {
  const m = meters.find((m) => m.key === site)
  const over = code === 'green'
  signs.push({
    id,
    site,
    code,
    side,
    x,
    z,
    height,
    mount,
    photo,
    face: round((m.bearing + 540) % 360),
    street: 'E CALAVERAS BLVD TO I-' + m.route,
    lon: streets.origin[0] + x / streets.mx,
    lat: streets.origin[1] - z / streets.mz,
    source: 'kartaview',
    observed: site === -799 ? '2016-06-01' : '2017-02-20',
    legend: over ? '1 CAR PER GREEN / EACH LANE' : 'STOP HERE ON RED',
    arrow: over ? undefined : code === 'redR' ? 'down-right' : 'down-left',
    sizeIn: over ? [36, 16.3] : [24, 38],
    dimensionStatus: 'approximate',
    basis: 'KartaView panel proportions. County and NAIP geometry. Position approximate.',
  })
}
const poles = lamps
  .filter((l) => l.geometry)
  .map(({ id, geometry, properties: p }) => ({
    id,
    ...xy(...geometry.coordinates),
    type: p.TypePole,
    h: p.HEIGHT,
    street: p.STREET_MAIN_ON,
  }))
// Manual matches of pole points to signal arms and head shadows.
// The four numbers after each ID list are county ortho view extents in local metres.
const views = [
  [[6555, 6652, 6653, 6654], 0, 0, 92, 92],
  [[6984, 6985, 7000, 7004], null, null, 85, 85],
  [[4861, 8645], -3005, 1467, 74, 74],
  [[8210, 8233, 8196, 8232], -2126, 851, 70, 70],
  [[4595, 4594, 4593], -1993, 556, 64, 64],
  [[6089, 5000], -2306, -1877, 70, 70],
  [[6005, 6035, 4913], -2403, -2436, 70, 70],
  [[7775, 7774, 8283], -2082, 1047, 72, 72],
  [[7962], -1284, 2554, 96, 96],
  [[6232, 6235, 6233], 826, 2164, 72, 72],
  [[5477, 5453], -856, -1260, 80, 80],
  [[5247, 5135, 5134], 1316, 1300, 64, 64],
]
const marked = views.flatMap(([ids]) => ids)
const signalPoles = poles.filter((p) => p.type === 'Traffic Signal' || marked.includes(p.id))
const ordinary = []
for (const p of signalPoles) {
  const c = streets.controls
    .filter(
      (c) =>
        c.kind === 'signal' &&
        !c.meter &&
        c.group !== 3982999679 &&
        c.bar &&
        c.source !== 'aerial' &&
        distance(p, c) < 13 &&
        !ordinary.some((a) => a.node === c.node && a.from === c.from),
    )
    .sort((a, b) => distance(a, p) - distance(b, p))[0]
  if (!c || map.closest(p.x, p.z).margin < 0.08) continue
  const reach = (p.x - c.bar[0]) * Math.cos(c.heading) + (p.z - c.bar[1]) * Math.sin(c.heading)
  if (reach < 1.2 || reach > 21) continue
  ordinary.push({
    id: p.id,
    x: p.x,
    z: p.z,
    node: c.node,
    from: c.from,
    group: c.group,
    reach: round(reach),
    evidence: marked.includes(p.id) ? 'county aerial and city mast' : 'city traffic signal pole',
  })
}
const signalSurvey = ordinary.map((p) => {
  const c = streets.controls.find((c) => c.node === p.node && c.from === p.from)
  const face = degree(c.heading + Math.PI)
  const ext = views.find(([ids]) => ids.includes(p.id))
  const area = ext ? [ext[1] ?? p.x, ext[2] ?? p.z, ext[3], ext[4]] : undefined
  const street = poles.find((o) => o.id === p.id).street
  return {
    ...p,
    face,
    area,
    street,
    source: 'streetlight',
    asOf: '2026-12-12',
    lon: streets.origin[0] + p.x / streets.mx,
    lat: streets.origin[1] - p.z / streets.mz,
    basis: 'Measured support. One representative head. Exact aim and fixture geometry unknown.',
  }
})
// Final review is deliberately subtractive. A discarded point must not
// resurrect a previously rejected secondary record on the same pole.
const prior = new Map(read('src/generated/physicalStops.json').map(p => [p.asset, p]))
const conflicts = new Map([
  ...[803,837,2302,2304,2567,2896].map(id=>[id,'signal mount not confirmed in scene']),
  [1017,'pedestrian yield, not generic yield'], [2045,'reported wrong direction'],
  [2797,'adjustment requested'], [3668,'reported blank'], [3714,'unreadable'], [3717,'unreadable'],
  [2722,'street type conflict'], [2974,'street spelling conflict'], [3060,'street spelling conflict'],
  [3161,'street spelling conflict'], [3187,'street location conflict'],
  [1320,'street conflict'], [1327,'street conflict'], [3616,'street conflict'],
  [2946,'blade spacing'], [2965,'blade spacing'], [3328,'blade spacing'], [3329,'blade spacing'],
  [80,'unconfirmed police legend'], [3766,'only edge visible, direction ambiguous'],
  [2730,'unresolved qualification'], [4024,'unclear attachment'], [4025,'unclear attachment'],
])
const accepted = new Map()
const metersOnRoad = new Set([5542818,5542833,5542842,-7991,-7992,-7993,-7391])
function reject(r) {
  if (conflicts.has(r.id)) return conflicts.get(r.id)
  if (r.fitMetres || r.recordedXY && distance({x:r.recordedXY[0],z:r.recordedXY[1]},r) > 0.01)
    return 'would require moving point'
  if (r.shared && !accepted.has(r.shared)) return 'unresolved shared mount'
  if (r.source === 'kartaview') return metersOnRoad.has(r.id) ? null : 'no placement evidence'
  if (r.source === 'osm') return r.code === 'R2-1' && Number.isFinite(r.face) ? null : 'unconfirmed sign type'
  if (r.source !== 'city' || !keyed.has(r.id)) return 'no municipal record'
  if (ordinary.some(p => distance(p,r) < 1.1)) return 'collides with signal support'
  if (r.code === 'D3-1') {
    // The axis describes the visible faces. The city pole's street may be
    // the cross street. Require both the name and the measured axis.
    if (!r.travel.includes('/')) return 'no cross-street axis'
    const axis = bearing[r.travel.split('/')[0]] * rad
    const near = map.near(r.x,r.z).filter(s =>
      !s.road.freeway && !s.road.parking && !s.road.deck && s.road.name &&
      norm(s.road.name) === norm(r.legend.replaceAll('.','')) &&
      segDist(s,r.x,r.z) < 30
    ).sort((a,b)=>segDist(a,r.x,r.z)-segDist(b,r.x,r.z))
    const road = near[0]
    if (!road) return 'unconfirmed street name'
    let normal = road.heading + Math.PI/2
    if (Math.cos(normal-axis)<0) normal += Math.PI
    if (!(Math.cos(normal-axis) >= Math.SQRT1_2)) return 'blade axis conflicts with named road'
    const parent = accepted.get(r.shared)
    if (parent?.code === 'D3-1' && Math.abs(Math.cos(normal-parent.face*rad)) > .5)
      return 'parallel blades on shared post'
    r.face = degree(normal)
    r.directionBasis = 'two-sided city axis, aligned to named street'
    r.road = road.road.name
    r.way = road.road.way
    return null
  }
  // Independent city point plus unique approach in the earlier audit.
  if (prior.has(r.id) && r.code === 'R1-1') return null
  // Point 2820 is recorded on the cross street. A single surveyed OSM
  // STOP approach at this corner independently agrees with the city normal.
  if (r.id === 2820 && r.code === 'R1-1' && r.faceNormal &&
      streets.controls.filter(c => c.node === 65436916 && c.kind === 'stop' && c.source === 'osm' &&
        distance(c,r) <= 4 && Math.cos(c.heading - r.face*rad) < -0.99).length === 1) return null
  if (!r.osm && norm(r.street) !== norm(r.road)) return 'street association uncertain'
  if (['R1-1','R1-2','R2-1'].includes(r.code) && r.side !== 'right' && !r.osm)
    return 'approach side uncertain'
  const reported = bearing[r.travel.split('/')[0]] * rad
  const normal = r.face*rad + (r.faceNormal ? 0 : Math.PI)
  if (!r.osm && !r.photos && !(Math.cos(reported-normal) >= Math.SQRT1_2))
    return 'face bearing conflict'
  if (r.code === 'W3-3' && str(r.text).toLowerCase() === 'none') return 'unclear warning text'
  return null
}
for (const r of signs) {
  const reason = reject(r)
  if (reason) { exclude(r,reason); continue }
  if (r.code === 'R1-1' && r.plaqueId) {
    const p = keyed.get(r.plaqueId)
    if (!p || distance(p,r)>.15 || p.travel !== r.travel) {
      delete r.plaqueId
      r.plaque = ''
    }
  }
  // The reported 25 is visible. The accompanying display header is obscured.
  if (r.id === 3536) r.plaque = ''
  accepted.set(r.id, r)
}
signs.splice(0, signs.length, ...accepted.values())
for (const id of prior.keys()) assert(accepted.has(id),'missing previous validated stop '+id)

const placedLights = []
for (const p of poles) {
  if (
    !p.h ||
    !p.type ||
    p.type.includes('Traffic') ||
    marked.includes(p.id) ||
    p.type.includes('Missing') ||
    p.type === 'Unknown'
  )
    continue
  const hit = map.closest(p.x, p.z)
  if (
    hit.margin < 0.22 ||
    hit.margin > 16 ||
    hit.seg.road.freeway ||
    hit.seg.road.parking ||
    placedLights.some((o) => distance(p, o) < 1.4)
  )
    continue
  const near = signs.find((s) => distance(p, s) < 1.4)
  if (near) continue
  placedLights.push({ ...p, angle: round(Math.atan2(hit.x - p.x, hit.z - p.z)) })
}
for (const r of signs) {
  if (r.source === 'kartaview') r.photo ??= r.id
  if (r.source === 'city') {
    r.cityFacing = r.travel
    delete r.faceNormal
    delete r.photos
    delete r.travel
  }
  delete r.mountId
  delete r.entered
  if (!r.reportedIn?.[0]) delete r.reportedIn
  delete r.text
}
const report = {
  sources: {
    city,
    streetlight,
    kartaview: 'https://api.kartaview.org/2.0/photo/',
    county: 'https://maps.santaclaracounty.gov/image/rest/services/Imagery/OrthoImagery2026/ImageServer',
    osm: 'https://www.openstreetmap.org/node/',
    art: 'https://mutcd.fhwa.dot.gov/SHSe/shs_2004_2012_sup.pdf',
    manual: 'https://dot.ca.gov/programs/safety-programs/camutcd',
  },
  asOf: '2026-12-12',
  assumptions: 'Observed sign points and redrawn panels. City and OSM positions are projected to centimetres without offsetting into nearby open space. Street names require both the documented axis and the mapped name. Ramp panel positions use dated street views with supporting aerial evidence. Size, aiming and mounting height are approximate. Edit dates do not establish installation dates.',
  records: records.length,
  matchedOSM: signs.filter(r=>r.osm).length,
  byCode: {},
  signs,
  ordinary: signalSurvey,
  lightCount: placedLights.length,
}
for (const r of signs) report.byCode[r.code] = (report.byCode[r.code] ?? 0) + 1
writeFileSync('public/data/sign-survey.json', JSON.stringify(report) + '\n')
if (process.argv[3]) writeFileSync(process.argv[3], JSON.stringify(excluded) + '\n')
const faces = signs.map((r) => ({
  id: r.id,
  source: r.source,
  asOf: r.observed ?? r.edited,
  x: r.x,
  z: r.z,
  face: r.face,
  code: r.code,
  legend: r.legend,
  size: r.sizeIn,
  extra: r.plaque,
  shared: r.shared,
  tier: r.tier,
  alt: r.height,
  mount: r.mount,
  dual: r.cityFacing?.includes('/') || r.id === 2900 || undefined,
  light: r.pole === 'Street Light' || undefined,
}))
const lights = placedLights.map(({ id, x, z, h, angle }) => [id, x, z, h, angle])
writeFileSync('src/generated/roadHardware.json', JSON.stringify({ faces, lights, ordinary }) + '\n')
writeFileSync(
  'public/data/ramp-survey.json',
  JSON.stringify(
    {
      inventory:
        'https://dot.ca.gov/-/media/dot-media/programs/traffic-operations/documents/ramp-metering/2023-rmdp-a11y.pdf',
      operations: 'https://dot.ca.gov/programs/traffic-operations/ramp-metering',
      imagery: report.sources.county,
      photo: report.sources.kartaview,
      limits:
        'Postmiles and site counts use the 2023 inventory, with a March 2026 VTA update on WB 237. County ortho acquisition spans November 2025 through January 2026. Bright periods of 1.25 s every 6 s are simulated. No live schedule or start-up cycle. A single head at a located post is a visual proxy unless high and low heads are confirmed. Does not certify head dimensions, lens counts or exact aim.',
      improvements: 'https://www.vta.org/blog/proposed-improvements-calaveras-boulevard-milpitas',
      sites: meters,
      panels: signs.filter((r) => r.source === 'kartaview'),
    },
    null,
    2,
  ) + '\n',
)
console.log({
  count: signs.length,
  byCode: report.byCode,
  duplicates: report.matchedOSM,
  ordinary: ordinary.length,
  lights: lights.length,
  excluded: counts,
})
