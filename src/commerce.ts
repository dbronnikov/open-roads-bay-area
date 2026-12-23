import { ledger, exactTenant } from './businessEvidence.ts'
import { mallEntries } from './mallEntries.ts'
import { stations } from './stations.ts'
import { places } from './places.ts'
import type { Place, RoadIndex } from './navigation.ts'
import type { Road } from './map.ts'

type Point = [number, number]
type RecordBase = { id: string; name: string; x: number; z: number; kind: string; aliases?: string }
export type Merchant = RecordBase & {
  address?: string
  center?: string
  building?: number
  brand?: string
  front?: [number, number, number, number]
  door?: number
  approx?: boolean
}
export type Center = RecordBase & {
  count: number
  ring: Point[]
  focus?: Merchant['front']
  board?: [number, number, number]
  tenants?: string[]
}
export type Directory = { businesses: Merchant[]; centers: Center[] }
export const groups = ['Fuel', 'Centers', 'Food', 'Shops', 'More'] as const
export type Category = (typeof groups)[number]
export type Destination = {
  id: string
  name: string
  x: number
  z: number
  category: Category
  detail: string
  keywords: string
  arrival?: { x: number; z: number; yaw: number }
  merchant?: Merchant
  area?: Center
  anchor?: string
}
export const food = new Set([
  'restaurant',
  'fast_food',
  'cafe',
  'ice_cream',
  'pastry',
  'bakery',
  'pub',
  'bar',
  'food_court',
  'tea',
  'confectionery',
  'chocolate',
  'street_vendor',
])
const shops = new Set([
  'shop',
  'marketplace',
  'convenience',
  'cosmetics',
  'supermarket',
  'variety_store',
  'clothes',
  'pharmacy',
  'department_store',
  'doityourself',
  'optician',
  'alcohol',
  'pet',
  'jewelry',
  'electronics',
  'toys',
  'furniture',
  'shoes',
  'mobile_phone',
  'florist',
  'watches',
  'houseware',
  'fashion_accessories',
  'sports',
  'bag',
  'gift',
  'beauty',
  'nutrition_supplements',
  'perfumery',
  'books',
  'pet_grooming',
  'tyres',
  'paint',
  'car_parts',
  'charity',
  'art',
  'car',
  'music',
  'tobacco',
  'games',
  'musical_instrument',
  'stationery',
  'kitchen',
  'computer',
  'party',
  'kiosk',
])
const aliases: Record<string, string> = {
  'Hashi Market': 'Marina Grocery',
  'Park Victoria Shopping Center': 'Ocean Supermarket',
  'Beresford Square Shopping Center': 'Marina Grocery',
  'Milpitas Town Center': 'Safeway',
  'Victorian Square Shopping Center': 'Victorian Square',
  'McCarthy Ranch Marketplace': 'Walmart Supercenter',
  'Calaveras Plaza Shopping Center': 'Grocery Outlet',
  'Seasons Marketplace': 'Seafood City',
  'Foothill Square': 'Smart & Final',
  'City Square Center': 'Lion Supermarket',
}
const short = (s: string) =>
  s
    .replace(/\b(North|South|East|West) /g, (w) => w[0] + ' ')
    .replace(/ Boulevard/g, ' Blvd')
    .replace(/ Street/g, ' St')
    .replace(/ Road/g, ' Rd')
    .replace(/ Drive/g, ' Dr')
    .replace(/ Avenue/g, ' Ave')
    .replace(/ Lane/g, ' Ln')
    .replace(/ Court/g, ' Ct')
export function destinations(data: Directory) {
  const list: Destination[] = stations.map((s) => ({
    name: s.name,
    id: 'gas-' + s.address.split(' ')[0],
    category: 'Fuel',
    x: s.x,
    z: s.z,
    detail: s.address,
    keywords: [s.brand, s.address, 'Gas station fuel gasoline petrol pumps'].join(' '),
    arrival: { x: s.x, z: s.z, yaw: s.yaw },
  }))
  const names = new Map(data.centers.map((c) => [c.id, c.name]))
  for (const c of data.centers) {
    list.push({
      id: c.id,
      name: c.name,
      x: c.x,
      z: c.z,
      area: c,
      category: 'Centers',
      detail: c.count ? c.count + ' mapped ' + (c.count === 1 ? 'place' : 'places') : 'Shopping center',
      keywords: [short(c.name), c.aliases, 'plaza shopping center strip mall'].join(' '),
    })
  }
  for (const m of data.businesses) {
    const center = names.get(m.center ?? '')
    const category = food.has(m.kind) ? 'Food' : shops.has(m.kind) ? 'Shops' : 'More'
    const detail = m.door
      ? 'Great Mall · ' + (m.approx ? 'Main approach' : 'Via entry ' + m.door)
      : [m.address && short(m.address), center].filter(Boolean).join(' · ') || m.kind.replaceAll('_', ' ')
    list.push({
      id: m.id,
      name: m.name,
      x: m.x,
      z: m.z,
      category,
      detail,
      merchant: m,
      keywords: [m.aliases, m.brand, m.address, detail, category, m.kind.replaceAll('_', ' '), center].join(
        ' ',
      ),
    })
  }
  for (const d of list) {
    const custom = places.find((p) => p.name === (aliases[d.name] ?? d.name))
    if (custom) {
      d.anchor = custom.name
      d.keywords += ' ' + (custom.aliases ?? '')
    }
  }
  return list
}

// Snap street routing to a real graph edge. The parking camera can point
// across an aisle at a shop without rotating traffic on the public road.
export function approach(index: RoadIndex, d: Destination): Place {
  const { map } = index
  const anchor = places.find((p) => p.name === d.anchor)
  if (anchor)
    return {
      ...index.pick(anchor.x, anchor.z, anchor.yaw == null ? index.streets : map.parking?.roads),
      yaw: anchor.yaw,
      label: d.name,
      poi: d,
    }
  const m = d.merchant
  // These restaurants have drive-through lanes on the side nearest the
  // mapped pin. Start on the existing customer aisle facing the door.
  const site = m && ledger.find(r => r.aisle && exactTenant(r,m))
  if(site?.aisle) {
    const [u,v,doorX,doorZ] = site.aisle
    const p = index.pick(u,v,map.parking?.roads)
    if (p && p.road.parking && Math.hypot(p.x-u,p.z-v)<2) {
      const arrival = {x:p.x,z:p.z,yaw:Math.atan2(doorX-p.x,p.z-doorZ)}
      return {...p,label:d.name,poi:{...d,arrival}}
    }
  }
  // Entry positions are the outdoor thresholds modeled in storefronts.ts.
  const door = m?.door
  const front = d.area?.focus ?? m?.front
  const [x, z] = door ? mallEntries[door - 1] : (front ?? [d.x, d.z])
  const normal = door ? mallEntries[door - 1][2] : front?.[2]
  const distance = door ? 50 : d.area ? 26 : 19
  const u = door === 6 ? -1367.7 : x + (normal != null ? Math.sin(normal) * distance : 0)
  const v = door === 6 ? 2012 : z + (normal != null ? Math.cos(normal) * distance : 0)
  let best = Infinity,
    stop: Place | undefined
  function check(roads: Road[]) {
    for (const road of roads) {
      if (road.freeway || road.deck) continue
      const p = index.pick(u, v, [road])
      if (!p) continue
      const r = Math.hypot(x - p.x, z - p.z)
      let score = Math.hypot(u - p.x, v - p.z)
      if (!road.parking) score += d.arrival ? 3 : 17
      if (normal != null && (p.x - x) * Math.sin(normal) + (p.z - z) * Math.cos(normal) < 3) score += 30
      if ((front || door) && r < 12) score += 1.7 * (12 - r)
      if (score < best) {
        best = score
        stop = p
      }
    }
  }
  check([...new Set(map.near(u, v).map((s) => s.road))])
  if (best > 30) check(map.roadsNear(u, v, 165))
  if (!stop) check(index.streets)
  const p = stop!
  if (!d.arrival && (front || door) && p.road.parking && Math.hypot(x - p.x, z - p.z) > 9)
    d = { ...d, arrival: { x: p.x, z: p.z, yaw: door === 6 ? 0.85556 : Math.atan2(x - p.x, p.z - z) } }
  return { ...p, label: d.name, poi: d }
}
