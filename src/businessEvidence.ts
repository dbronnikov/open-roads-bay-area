// Registry for individual installations. No name lookup, chain default or
// inherited sign from a center. Coordinates are in the local game grid (m).
import type { Lots } from './map.ts'
import type { Merchant } from './commerce.ts'
import type { Station } from './stations.ts'
import type { Destination } from './places.ts'

type Pin = [number, number]
type Front = [number, number, number, number]
type Artwork = 'pancake' | 'union' | 'arches' | 'word' | 'seven'
type Witness = {
  grade?: 'terrain' | 'canopy'
  art: Artwork
  face: string
  source: string
  dated: string
  // x, z, outward yaw, height above site grade, width, height
  mount: [number, number, number, number, number, number]
  material: string
}
export type RecordAtSite = {
  id: string
  name: string
  address: string
  parcel: string
  building: number
  footprint: number
  pin: Pin
  tenant: string
  suite: string
  center?: string
  front?: Front
  modeled: string
  pending: string
  signs: Witness[]
  // Optional existing parking aisle and the door it serves. No road edits.
  aisle?: Front
}
const kv = 'https://api.kartaview.org/2.0/photo/'
export const verifiedOn = '2026-12-12'
export const lighting = 'Unconfirmed night operation. Reflective materials only for the marks.'
export const ledger: RecordAtSite[] = [
  {
    id: 'n6221780068',
    name: '7-Eleven',
    address: '1838 Milmont Drive',
    parcel: '022-37-031',
    building: 963343841,
    footprint: 1162273877,
    pin: [-2806.56, -2213.21],
    center: 'w550367019',
    front: [-2817.38, -2214.11, -1.186, 9.38],
    suite: 'store 29788, Dixon Landing monument only',
    tenant: 'https://www.7-eleven.com/locations/ca/milpitas/1838-milmont-drive-29788',
    modeled:
      'Low Dixon cabinet in landscaping, unlettered brown tile eave and adjacent roof tower. No wall approval.',
    pending:
      'City street numbering disagrees with north-end directory pin. Confirm suite before placing any facade mark. Reverse unknown.',
    signs: [
      {
        art: 'seven',
        grade: 'terrain',
        face: 'west face of freestanding Dixon landscape cabinet',
        source: kv + 19446091,
        dated: '2017-03-04',
        mount: [-2831.936, -2230.252, -1.188, 1.08, 1.335, 1.335],
        material: 'white field, orange and red numeral, green type in dark frame',
      },
    ],
  },
  {
    id: 'n1390348342',
    name: 'IHOP',
    address: '765 East Calaveras Boulevard',
    parcel: '028-01-001',
    building: 125114032,
    footprint: 3268141701,
    pin: [-788.1, 171.42],
    center: 'w252248575',
    front: [-793.9, 172.15, -1.29271, 25.72],
    suite: 'freestanding restaurant',
    tenant: 'https://restaurants.ihop.com/en-us/ca/milpitas/breakfast-765-east-calaveras-blvd-3294',
    modeled:
      'Short south window wall, west entry projection, perimeter tiled hip with central plant well, rear return.',
    pending:
      'Entry offset estimated from walk. Later logo revision, small banner copy and west signs unconfirmed.',
    signs: [
      {
        art: 'pancake',
        face: 'Calaveras short glass bay under eave',
        source: kv + 348538263,
        dated: '2019-01-12',
        mount: [-782.02, 182.62, 0.2754, 2.09, 3.06, 1.75],
        material: 'pale lettering above red arch on dark glazing, attachment unknown',
      },
    ],
  },
  {
    id: 'w39041317',
    name: "McDonald's",
    address: '1795 Landess Avenue',
    parcel: '088-43-043',
    building: 39041317,
    footprint: 1007917122,
    pin: [1128.93, 1967.29],
    center: 'w943445012',
    front: [1122.36, 1968.91, -1.32655, 26.27],
    suite: 'freestanding #1855',
    tenant: 'https://www.mcdonalds.com/us/en-us/location/1855.html',
    modeled:
      'Curved yellow crown on south parapet, south glass, east door tower, west pick-up openings, north ordering lane context.',
    pending:
      '2019 finish may have changed. Drive-through equipment, menu graphics and unobserved walls left unsigned.',
    aisle: [1155.1, 1959.05, 1135.5, 1965.67],
    signs: [
      {
        art: 'arches',
        grade: 'terrain',
        face: 'low Landess monument toward west',
        source: kv + 354173175,
        dated: '2019-01-27',
        mount: [1126.67, 1995.51, -1.17, 1.0, 1.17, 1.09],
        material: 'yellow on red masonry cabinet',
      },
      {
        art: 'arches',
        face: 'right end of Landess wall over glass',
        source: kv + 354173175,
        dated: '2019-01-27',
        mount: [1137.98, 1979.13, 0.242, 3.86, 1.04, 1.01],
        material: 'yellow on ivory band',
      },
      {
        art: 'word',
        face: 'short Landess fascia',
        source: kv + 354173175,
        dated: '2019-01-27',
        mount: [1132.14, 1980.53, 0.242, 5.14, 6.05, 1.13],
        material: 'white raised wordmark on charcoal panel',
      },
      {
        art: 'arches',
        face: 'east entrance pier',
        source: kv + 474920969,
        dated: '2019-08-04',
        mount: [1136.2, 1965.54, 1.814, 5.08, 1.47, 1.34],
        material: 'yellow on light entry pier',
      },
    ],
  },
  {
    id: 'n6681874515',
    name: 'Fast Fill Market',
    address: '190 West Calaveras Boulevard',
    parcel: '022-24-030',
    building: 345175237,
    footprint: 4213499123,
    pin: [-2235.55, 830.03],
    center: 'w345175243',
    suite: 'southwest market frontage, independent of 76 pump canopy',
    tenant: 'https://eservices.sccgov.org/FacilityInspection/Home/ShowDetail/PR0412947',
    modeled: 'Raised 6.6 m market parapet and articulated shop brow. Preserved existing shop glazing.',
    pending:
      'County identity 26 May 2026. Former 7-Eleven name remains an alias in search only. Need present-day close facade.',
    signs: [],
  },
  {
    id: 'gas-190',
    name: '76',
    address: '190 W Calaveras Blvd',
    parcel: '022-24-030',
    building: 345175237,
    footprint: 4213499123,
    pin: [-2253.02, 855.31],
    suite: 'canopy 345175227 only, independent market and spa',
    tenant: 'https://gawfco.com/locations/130/',
    modeled:
      'Four pump islands, raised tile rim over red valance and white soffit, Serra side monument, open vacuum pergola.',
    pending:
      'Operator view predates market change. Price panels, market, other canopy faces and reverse of monument deliberately unsigned.',
    signs: [
      {
        art: 'union',
        grade: 'canopy',
        face: 'NW short fascia, at NE corner',
        source: 'https://www.milpitasautospa.com/about',
        dated: 'undated, historical slide 5',
        mount: [-2261.61, 839.55, -2.4258, 5.65, 1.06, 1.06],
        material: 'white projecting shield, red-orange roundel',
      },
      {
        art: 'union',
        grade: 'terrain',
        face: 'Serra monument, facing the spa',
        source: 'https://www.milpitasautospa.com/about',
        dated: 'undated, historical slide 5',
        mount: [-2266.06, 838.67, 2.8484, 5.27, 1.65, 1.65],
        material: 'white cabinet with roundel and dark register',
      },
    ],
  },
  {
    id: 'n8379762121',
    name: "McDonald's",
    address: '1249 Great Mall Drive',
    parcel: '086-24-044',
    building: 158256868,
    footprint: 139930207,
    pin: [-1187.42, 2532.1],
    center: 'w58169222',
    suite: 'restaurant #14680, shares with Chevron, separate from mall',
    tenant: 'https://www.mcdonalds.com/us/en-us/location/14680.html',
    modeled:
      'Shared shop mass, raised red hip tower on southwest customer wall, separate existing fuel canopy and drive-through loop.',
    pending:
      'B-SG20-0011 covers multiple signs. 2019 view predates that work. Require newer face identification.',
    aisle: [-1204.6, 2545.14, -1197.2, 2532.2],
    signs: [],
  },
  {
    id: 'special-39157812',
    name: 'Target',
    address: '2155 Morrill Avenue',
    parcel: '092-09-010',
    building: 39157812,
    footprint: 49738060,
    pin: [720.75, 2365.98],
    suite: 'San Jose #626, SE entrance only, not adjoining 092-09-013',
    tenant: 'https://www.target.com/sl/san-jose-landess/626',
    modeled:
      'Stepped high entry, red awning, stone finish piers, two slider banks, bollards and pedestrian landing.',
    pending:
      '2020 permit lists multiple signs. Primary vs extension wall and current tower finish unresolved. Older wordmark and all bullseyes withheld.',
    signs: [],
  },
]

export function footprint(ring: unknown) {
  let hash = 2166136261
  for (const c of JSON.stringify(ring)) hash = Math.imul(hash ^ c.charCodeAt(0), 16777619) >>> 0
  return hash
}
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
export function exactTenant(r: RecordAtSite, m: Merchant) {
  return (
    !m.approx &&
    !m.door &&
    r.id === m.id &&
    r.name === m.name &&
    r.building === m.building &&
    r.center === m.center &&
    r.address === m.address &&
    same(r.pin, [m.x, m.z]) &&
    same(r.front, m.front)
  )
}
export function surveyedFuel(s: Station) {
  return (
    s.address === '190 W Calaveras Blvd' &&
    s.brand === '76' &&
    s.shop?.id === 345175237 &&
    s.canopies.length === 1 &&
    s.canopies[0].id === 345175227 &&
    same(
      [
        s.canopies[0].x,
        s.canopies[0].z,
        s.canopies[0].angle,
        s.canopies[0].width,
        s.canopies[0].depth,
        s.canopies[0].rows,
      ],
      [-2253.02, 855.31, -0.855, 34.5, 10.8, [-12, -4, 4, 12]],
    )
  )
}
// Resolve once before streaming. Reject ambiguous IDs, moved fronts, changed
// outlines, duplicate claims on a suite and unsupported placement records.
export function resolveSite(r: RecordAtSite, lots: Lots, fuel: Station[], places: Destination[]) {
  if (reviewed[r.id] !== footprint([r.id, r.name, r.address, r.pin, r.center, r.front, r.building, r.footprint, r.parcel, r.suite, r.tenant, r.signs])) return
  if (
    !r.parcel ||
    !r.suite ||
    !r.tenant.startsWith('https://') ||
    r.signs.some(
      (s) =>
        !s.source.startsWith('https://') ||
        s.source === r.tenant ||
        !s.face ||
        !s.material ||
        !s.dated ||
        !s.mount.every(Number.isFinite) ||
        s.mount[4] <= 0 ||
        s.mount[5] <= 0,
    )
  )
    return
  const candidates = lots.buildings.filter((b) => b.osmId === r.building)
  const lot = candidates[0]
  if (candidates.length !== 1 || lot.omitted || footprint(lot.ring) !== r.footprint) return
  if (r.id === 'gas-190') {
    const list = fuel.filter((s) => 'gas-' + s.address.split(' ')[0] === r.id)
    if (
      list.length === 1 &&
      surveyedFuel(list[0]) &&
      list[0].address === r.address &&
      list[0].brand === r.name &&
      list[0].shop?.id === r.building &&
      same([list[0].x, list[0].z], r.pin)
    )
      return { lot }
    return
  }
  if (r.id === 'special-39157812') {
    const list = places.filter((p) => p.id === r.id)
    if (
      list.length === 1 &&
      list[0].name === r.name &&
      list[0].address === r.address &&
      same([list[0].x, list[0].z], r.pin)
    )
      return { lot }
    return
  }
  const matches = lots.directory?.businesses.filter((m) => m.id === r.id)
  if (matches?.length !== 1 || !exactTenant(r, matches[0])) return
  if (
    lots.directory?.businesses.some(
      (m) =>
        m.id !== r.id &&
        m.building === r.building &&
        (Math.hypot(r.pin[0] - m.x, r.pin[1] - m.z) < 0.1 ||
          (r.front && m.front && Math.hypot(r.front[0] - m.front[0], r.front[1] - m.front[1]) < 0.1)),
    )
  )
    return
  return { lot, merchant: matches[0] }
}

// Review a changed installation before updating the per-site checksum.
// Prevent relocation, changed proof, or new artwork silently going live.
const reviewed: Record<string, number> = {
  n6221780068: 1447387211,
  n1390348342: 4078420666,
  w39041317: 1832524265,
  n6681874515: 4123632285,
  'gas-190': 637363448,
  n8379762121: 1132128881,
  'special-39157812': 750505585,
}
