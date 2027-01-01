// Bay Area / Milpitas realistic traffic & parked fleet definitions (Wave 2).
// Pure TypeScript module (zero Three.js / DOM dependencies) so both browser
// runtime and Node 24 verification scripts share identical rarity weights,
// OEM color distributions, and verified spatial hotspot zones.
//
// Coordinate frame (from public/data/manifest.json & streets.json):
//   originLonLat = [-121.884355, 37.4355405]  (OSM node 3707882184)
//   x = (lon - originLon) * 88501.40025591839  (+x = East)
//   z = (originLat - lat) * 110985.82300890304 (+z = South)
//   1 unit = 1 metre at 1:1 local scale.
//
// Verified in-game hotspot coordinates (extracted from public/data/):
//   - Rivian Milpitas Service + Demo Center (755 Yosemite Dr, Milpitas, CA 95035):
//       Building osmId 329265292 (94,160 sq ft) at (-667, 1245) & osmId 157809723 at (-730, 1350),
//       between S Milpitas Blvd (-847, 1453), S Hillview Dr (-627, 1340), and Berryessa Creek
//       bridge at Yosemite Dr (-474.6, 1315.4 / approach pin -501.2, 1322.4).
//       Core hotspot center: (-680, 1320), core radius 300 m (28+ adjacent parking rows / 340+ bays),
//       outer spillover radius 780 m (165+ parking rows along Yosemite Dr / S Milpitas Blvd / Montague).
//   - I-880 Nimitz Freeway Corridor (toward Tesla Fremont Factory & Lucid HQ Newark):
//       Mainline x in [-3487, -2066], z in [-2451, 4312], north exit Dixon Landing (-3350, -2100).
//   - Milpitas Transit Center / BART & VTA Bus Corridors:
//       Transit Center (-601, 2946), BART (-557, 2898); VTA routes run along Montague Expy,
//       Great Mall Pkwy, S/N Milpitas Blvd, and E/W Calaveras Blvd.
//   - Great Mall & Garage + Dusk Car Meet Open Lot:
//       Great Mall center (-1176, 2222), Garage (-1030, 2022), Home Depot (-1410, 2234);
//       Subtle dusk enthusiast car-meet pocket in Great Mall West open bays (-1324, 2222, r=68m,
//       covering parking.json rows 131/182/198/577).
//   - Milpitas Square / 99 Ranch Market + Dusk Boba/Car Meet Corner:
//       Center (-2911, 1459), 99 Ranch (-2922, 1439);
//       Subtle dusk enthusiast car-meet pocket in open plaza rows (-2918, 1480, r=62m,
//       covering parking.json rows 1995/1997/2003/2372/2662).
//   - Ocean Supermarket / Park Victoria / Victorian Square:
//       Ocean Supermarket (50, 39), Park Victoria Shopping Center (115, 66).
//   - McCarthy Ranch & Cisco / Tasman Silicon Valley Tech Corridor:
//       McCarthy Ranch (-3256, 800), Cisco Systems (-3034, 2078).
//   - Milpitas City Hall & Police HQ Corridor:
//       City Hall (-1226, 332), N Milpitas Blvd PD corridor (-2050, -1100).
//   - Calaveras Rd / Felter Rd / Sierra Rd Canyon & Touge Corridors:
//       Calaveras Rd x in [1168, 3677], z in [-1459, -336];
//       Felter Rd Junction (4200, -803);
//       Sierra Rd Summit (7361.5, 2927.6) & Sierra Vista Preserve lot (7402.8, 2942.3).
//
// Research basis (Santa Clara County / South Bay rolling stock):
//   - Santa Clara County leads the US in EV adoption; Tesla Fremont Factory is ~6 miles north
//     up I-880 (building Model 3, Y, S, and X!) -> ~19-24% Tesla share across Milpitas/I-880.
//   - Bay Area is Rivian's #1 metro (~3.6% baseline including Amazon Rivian EDV vans) AND surges
//     to ~32-55% (>9x-14x) right around 755 Yosemite Dr Service + Demo Center!
//   - VTA Transit Buses operate heavily along Montague Expy, Great Mall Pkwy, Milpitas Blvd,
//     and Calaveras Blvd connecting Great Mall & Milpitas BART/Transit Center.
//   - Silicon Valley distinctive sightings: Waymo Jaguar I-PACE autonomous SUVs, Lucid Air
//     (Newark HQ), Subaru Outback/WRX wagons, everyday Toyota/Honda commuters & minivans.
//   - Calaveras / Felter / Sierra Rd weekend/sunset enthusiast surge: Porsche 911, modern touge
//     coupes, classic JDM/Euro icons (R32/R34/RX-7/NSX/E30/E46/280Z), and S2000/Miata roadsters
//     surge to ~55%+ on the mountain twisties AND form subtle dusk car-meet pockets in Great Mall
//     and Milpitas Square / 99 Ranch lots!

export type FleetBrand =
  | 'tesla'
  | 'rivian'
  | 'waymo'
  | 'lucid'
  | 'transit'
  | 'commuter'
  | 'luxury'
  | 'truck'
  | 'commercial'
  | 'police'
  | 'enthusiast'

export type FleetRole = 'ev' | 'av' | 'transit' | 'commuter' | 'family' | 'commercial' | 'emergency' | 'enthusiast'

export type SilhouetteStyle =
  | 'tesla_sedan'
  | 'tesla_crossover'
  | 'tesla_flagship'
  | 'cybertruck'
  | 'rivian_suv'
  | 'rivian_pickup'
  | 'rivian_edv'
  | 'waymo_suv'
  | 'lucid_sedan'
  | 'vta_bus'
  | 'prius_hatch'
  | 'rav4_suv'
  | 'commuter_sedan'
  | 'compact_suv'
  | 'subaru_wagon'
  | 'minivan'
  | 'luxury_suv'
  | 'pickup'
  | 'porsche_911'
  | 'touge_coupe'
  | 'classic_jdm_euro'
  | 'roadster'
  | 'sprinter_van'
  | 'box_truck'
  | 'police_suv'

export type WeightedColor = readonly [hex: string, weight: number]

export type FleetModelSpec = {
  readonly id: string
  readonly name: string // Same as id; preserved for compatibility with parkingProps.models & libraryGarage
  readonly label: string
  readonly index: number
  readonly brand: FleetBrand
  readonly role: FleetRole
  readonly silhouette: SilhouetteStyle
  readonly baseWeight: number
  readonly parkable: boolean
  readonly storageEligible: boolean // Eligible for UP Milpitas auto-rack rail delivery yard
  readonly cruiseBias: number // Speed factor relative to nominal lane cruise
  readonly halfWidth: number
  readonly end: number // Half-length in metres
  readonly axle: number // Half-wheelbase in metres
  readonly tire: number // Tire radius in metres
  readonly sill: number // Beltline / hood-shoulder reference height in metres
  readonly roof: number // Overall roof height in metres
  readonly colors: readonly WeightedColor[]
}

export const MAP_PROJECTION = {
  originLonLat: [-121.884355, 37.4355405] as const,
  mx: 88501.40025591839,
  mz: 110985.82300890304,
} as const

export const BAY_AREA_HOTSPOTS = {
  rivianServiceCenter: {
    name: 'Rivian Milpitas Service + Demo Center (755 Yosemite Dr)',
    x: -680,
    z: 1320,
    coreRadius: 300,
    outerRadius: 780,
    anchorBuildingOsmId: 329265292,
    berryessaBridge: [-474.6, 1315.4] as const,
    sMilpitasIntersection: [-847, 1453] as const,
  },
  i880Corridor: {
    name: 'I-880 Nimitz Freeway (Fremont Tesla Factory & Newark Lucid HQ corridor)',
    centerX: -2845,
    maxX: -2060,
    northZ: 500,
  },
  milpitasTransitCenter: {
    name: 'Milpitas Transit Center / BART & VTA Bus Hub',
    x: -601,
    z: 2946,
    radius: 620,
  },
  greatMall: {
    name: 'Great Mall & Garage',
    x: -1176,
    z: 2222,
    radius: 520,
  },
  greatMallCarMeet: {
    name: 'Great Mall West Open Lot Dusk Car Meet',
    x: -1324,
    z: 2222,
    coreRadius: 48,
    outerRadius: 88,
  },
  milpitasSquare99Ranch: {
    name: 'Milpitas Square / 99 Ranch Market',
    x: -2911,
    z: 1459,
    radius: 400,
  },
  milpitasSquareCarMeet: {
    name: 'Milpitas Square / 99 Ranch Dusk Car Meet',
    x: -2918,
    z: 1480,
    coreRadius: 44,
    outerRadius: 80,
  },
  oceanSupermarket: {
    name: 'Ocean Supermarket / Park Victoria Plaza',
    x: 50,
    z: 39,
    radius: 360,
  },
  techCorridorMcCarthy: {
    name: 'McCarthy Ranch Tech & Retail',
    x: -3256,
    z: 800,
    radius: 540,
  },
  techCorridorCisco: {
    name: 'Cisco Systems / Tasman Tech Park',
    x: -3034,
    z: 2078,
    radius: 580,
  },
  civicCenter: {
    name: 'Milpitas City Hall & Civic Center',
    x: -1226,
    z: 332,
    radius: 360,
  },
  policeHqCorridor: {
    name: 'Milpitas PD / N Milpitas Blvd Corridor',
    x: -2050,
    z: -1100,
    radius: 520,
  },
  canyonGateway: {
    name: 'Calaveras Rd / Felter Rd / Sierra Rd Canyon Corridor',
    minX: 1120,
    calaverasCenter: [2453, -1022] as const,
    felterJunction: [4200, -803] as const,
    sierraSummit: [7361.5, 2927.6] as const,
    sierraPreserveLot: [7402.8, 2942.3] as const,
  },
} as const

// OEM paint palettes reflecting real Bay Area color distribution per archetype.
const TESLA_COLORS: readonly WeightedColor[] = [
  ['#f2f3f5', 38], // Pearl White Multi-Coat (ubiquitous CA default)
  ['#4e535d', 24], // Stealth Grey / Midnight Silver Metallic
  ['#1d2027', 15], // Solid Black
  ['#223f6b', 10], // Deep Blue Metallic
  ['#aeb4bc', 7], // Quicksilver
  ['#a8202c', 6], // Ultra Red / Red Multi-Coat
]

const TESLA_SX_COLORS: readonly WeightedColor[] = [
  ['#4e535d', 26], // Stealth Grey
  ['#f2f3f5', 24], // Pearl White Multi-Coat
  ['#1c1f26', 18], // Solid Black
  ['#9e1c28', 14], // Ultra Red
  ['#b7bdc6', 10], // Lunar Silver
  ['#213c66', 8], // Deep Blue Metallic
]

const CYBERTRUCK_COLORS: readonly WeightedColor[] = [
  ['#c4c9d0', 84], // Raw Brushed Stainless Steel
  ['#23262d', 10], // Satin Black Wrap
  ['#e4e6ea', 4], // Satin White Wrap
  ['#4d5c50', 2], // Matte Olive Wrap
]

const RIVIAN_R1S_COLORS: readonly WeightedColor[] = [
  ['#2d4537', 22], // Forest Green (signature Rivian)
  ['#eef0f2', 18], // Glacier White
  ['#4f545b', 16], // El Cap Granite
  ['#b7bec4', 12], // LA Silver
  ['#2e6da4', 10], // Rivian Blue
  ['#9aa39c', 9], // Limestone
  ['#1f232a', 7], // Midnight
  ['#a93b2e', 4], // Canyon Red
  ['#728068', 2], // Launch Green
]

const RIVIAN_R1T_COLORS: readonly WeightedColor[] = [
  ['#2d4537', 20], // Forest Green
  ['#2e6da4', 16], // Rivian Blue
  ['#4f545b', 16], // El Cap Granite
  ['#eef0f2', 14], // Glacier White
  ['#d8a728', 10], // Compass Yellow (iconic R1T launch spec)
  ['#9aa39c', 9], // Limestone
  ['#b7bec4', 8], // LA Silver
  ['#a93b2e', 4], // Canyon Red
  ['#728068', 3], // Launch Green
]

const RIVIAN_EDV_COLORS: readonly WeightedColor[] = [
  ['#233344', 92], // Amazon Prime Rivian Fleet Dark Slate-Navy
  ['#eef0f2', 8], // Rivian Commercial White (demo / non-Amazon fleet)
]

const WAYMO_COLORS: readonly WeightedColor[] = [
  ['#f4f6f8', 100], // Always Waymo Signature Glacier White
]

const LUCID_COLORS: readonly WeightedColor[] = [
  ['#eef0f2', 26], // Stellar White
  ['#b9bec6', 22], // Cosmos Silver
  ['#464b54', 18], // Quantum Grey
  ['#7d1f2d', 14], // Zenith Red
  ['#233952', 12], // Fathom Blue
  ['#1c1f26', 8], // Infinite Black
]

const VTA_BUS_COLORS: readonly WeightedColor[] = [
  ['#eef1f5', 100], // VTA Arctic White upper shell (signature VTA Blue skirt & stripe built in geometry!)
]

const PRIUS_COLORS: readonly WeightedColor[] = [
  ['#eff0ee', 26], // Wind Chill Pearl / White
  ['#c3c7cc', 22], // Cutting Edge / Classic Silver
  ['#50555e', 18], // Magnetic Grey
  ['#8da6ad', 11], // Sea Glass Pearl
  ['#2a4d78', 9], // Reservoir Blue
  ['#b82b33', 8], // Supersonic Red
  ['#20232b', 6], // Midnight Black
]

const SUBARU_WAGON_COLORS: readonly WeightedColor[] = [
  ['#3c4e3e', 24], // Autumn Green Metallic (classic Bay Area Outback!)
  ['#f0f1ed', 20], // Crystal White Pearl
  ['#525861', 18], // Magnetite Grey Metallic
  ['#1e4c96', 14], // WR Blue Pearl (WRX Wagon!)
  ['#b8bec5', 10], // Ice Silver Metallic
  ['#233c5a', 8], // Abyss / Geyser Blue
  ['#9c2832', 6], // Crimson Red Pearl
]

const COMMUTER_COLORS: readonly WeightedColor[] = [
  ['#eff0ec', 26], // Pearl White
  ['#c4c8ce', 20], // Lunar / Celestial Silver
  ['#535862', 19], // Magnetic / Modern Steel Grey
  ['#21242c', 14], // Crystal Black
  ['#294a73', 9], // Aegean / Blueprint Blue
  ['#9c2a35', 6], // Ruby / Rallye Red
  ['#7a8784', 4], // Lunar Rock / Sonic Grey
  ['#a69784', 2], // Champagne / Sand
]

const MINIVAN_COLORS: readonly WeightedColor[] = [
  ['#f0efe9', 32], // Blizzard / Platinum White
  ['#c4c7cc', 24], // Celestial Silver
  ['#565a64', 19], // Predawn Grey
  ['#253754', 11], // Obsidian / Pacific Blue
  ['#22252d', 8], // Midnight Black
  ['#48574c', 6], // Cypress Green
]

const LUXURY_SUV_COLORS: readonly WeightedColor[] = [
  ['#f3f2ee', 31], // Eminent White Pearl
  ['#1b1e25', 22], // Caviar / Jet Black
  ['#5a5e68', 19], // Nebula / Manhattan Grey
  ['#b7bcc2', 14], // Atomic Silver
  ['#24354d', 8], // Nightfall Mica
  ['#33473a', 6], // Nori Green Pearl
]

const PICKUP_COLORS: readonly WeightedColor[] = [
  ['#efeee9', 26], // Ice Cap / Oxford White
  ['#545861', 21], // Carbonized / Magnetic Grey
  ['#23262e', 16], // Agate / Midnight Black
  ['#b5b9be', 13], // Iconic / Celestial Silver
  ['#88918f', 8], // Cement / Avalanche Grey
  ['#3d4f3c', 6], // Army Green
  ['#9e272e', 6], // Rapid / Barcelona Red
  ['#285b8f', 4], // Atlas / Voodoo Blue
]

const PORSCHE_911_COLORS: readonly WeightedColor[] = [
  ['#cfd1cc', 18], // Chalk / Crayon
  ['#c62628', 17], // Guards Red
  ['#bcc1c7', 16], // GT Silver Metallic
  ['#1d70b8', 13], // Shark Blue
  ['#e5be24', 11], // Racing Yellow
  ['#f0f1ef', 10], // Carrara White
  ['#1c1f26', 8], // Jet Black
  ['#2f7d44', 7], // Python Green
]

const TOUGE_COUPE_COLORS: readonly WeightedColor[] = [
  ['#f1efe6', 20], // Championship White
  ['#1c55a8', 18], // World Rally Blue / Bayside Blue
  ['#c9292e', 16], // Rallye Red / Milano Red
  ['#555b66', 14], // Gunmetal / Sonic Grey
  ['#e4b822', 11], // Phoenix / Sunburst Yellow
  ['#1e2129', 9], // Berlina / Jet Black
  ['#3793b8', 7], // Laguna Seca / Boost Blue
  ['#c75526', 5], // Sunset Orange
]

const CLASSIC_JDM_EURO_COLORS: readonly WeightedColor[] = [
  ['#1c58ad', 20], // Bayside Blue (R34 GT-R)
  ['#f2efe3', 18], // Championship White (NSX-R / EK9 / AE86)
  ['#c42228', 16], // Formula / Henna Red (E30 M3 / NSX / RX-7)
  ['#2a84b8', 12], // Laguna Seca Blue (E46 M3)
  ['#e2b924', 10], // Competition / Dakar Yellow (RX-7 / M3)
  ['#3a2550', 9], // Midnight Purple II (GT-R)
  ['#4e545e', 9], // Gun Grey Metallic (R32 GT-R)
  ['#c0c5cc', 6], // Sebring / Sonic Silver
]

const ROADSTER_COLORS: readonly WeightedColor[] = [
  ['#b9222c', 22], // Soul Red Crystal / Formula Red
  ['#e5be22', 18], // Rio / Spa Yellow
  ['#c2c6cc', 16], // Sebring Silver
  ['#eff0ec', 15], // Grand Prix White
  ['#20232b', 12], // Berlina Black
  ['#2d629c', 10], // Suzuka / Laguna Blue
  ['#244b35', 7], // British Racing Green
]

const SPRINTER_COLORS: readonly WeightedColor[] = [
  ['#f1f2f0', 62], // Arctic Commercial White
  ['#3a424d', 20], // Dark Grey Fleet / Contractor
  ['#b7bcc2', 12], // Silver
  ['#263a52', 6], // Fleet Navy
]

const BOX_TRUCK_COLORS: readonly WeightedColor[] = [
  ['#f0f0ec', 78], // Commercial White Cab (cargo box is always bright white)
  ['#d4dce4', 12], // Light Fleet Silver/Blue
  ['#c84232', 5], // Delivery Red Cab
  ['#d8a136', 5], // Rental Yellow Cab
]

const POLICE_COLORS: readonly WeightedColor[] = [
  ['#171a22', 100], // Deep Police Black (doors & roof are fixed panda white in geometry)
]

// Index 0 MUST stay a ~4.6m passenger sedan (Tesla Model 3) so libraryGarage.ts
// rooftop deck silhouettes align cleanly with its painted 1.91m x 4.52m bay pads.
const RAW_FLEET: readonly Omit<FleetModelSpec, 'index' | 'name'>[] = [
  {
    id: 'tesla_model_3',
    label: 'Tesla Model 3',
    brand: 'tesla',
    role: 'ev',
    silhouette: 'tesla_sedan',
    baseWeight: 6.4,
    parkable: true,
    storageEligible: true,
    cruiseBias: 1.03,
    halfWidth: 0.92,
    end: 2.34,
    axle: 1.44,
    tire: 0.33,
    sill: 0.91,
    roof: 1.44,
    colors: TESLA_COLORS,
  },
  {
    id: 'tesla_model_y',
    label: 'Tesla Model Y',
    brand: 'tesla',
    role: 'ev',
    silhouette: 'tesla_crossover',
    baseWeight: 9.8,
    parkable: true,
    storageEligible: true,
    cruiseBias: 1.02,
    halfWidth: 0.96,
    end: 2.38,
    axle: 1.45,
    tire: 0.35,
    sill: 1.03,
    roof: 1.62,
    colors: TESLA_COLORS,
  },
  {
    id: 'tesla_model_sx',
    label: 'Tesla Model S / Model X',
    brand: 'tesla',
    role: 'ev',
    silhouette: 'tesla_flagship',
    baseWeight: 2.1,
    parkable: true,
    storageEligible: true,
    cruiseBias: 1.05,
    halfWidth: 0.99,
    end: 2.49,
    axle: 1.50,
    tire: 0.35,
    sill: 0.92,
    roof: 1.44,
    colors: TESLA_SX_COLORS,
  },
  {
    id: 'tesla_cybertruck',
    label: 'Tesla Cybertruck',
    brand: 'tesla',
    role: 'ev',
    silhouette: 'cybertruck',
    baseWeight: 0.95,
    parkable: true,
    storageEligible: true,
    cruiseBias: 1.01,
    halfWidth: 1.01,
    end: 2.74,
    axle: 1.82,
    tire: 0.43,
    sill: 1.24,
    roof: 1.79,
    colors: CYBERTRUCK_COLORS,
  },
  {
    id: 'rivian_r1s',
    label: 'Rivian R1S',
    brand: 'rivian',
    role: 'ev',
    silhouette: 'rivian_suv',
    baseWeight: 1.9,
    parkable: true,
    storageEligible: true,
    cruiseBias: 1.01,
    halfWidth: 1.0,
    end: 2.54,
    axle: 1.54,
    tire: 0.41,
    sill: 1.16,
    roof: 1.87,
    colors: RIVIAN_R1S_COLORS,
  },
  {
    id: 'rivian_r1t',
    label: 'Rivian R1T',
    brand: 'rivian',
    role: 'ev',
    silhouette: 'rivian_pickup',
    baseWeight: 0.98,
    parkable: true,
    storageEligible: true,
    cruiseBias: 1.01,
    halfWidth: 1.0,
    end: 2.68,
    axle: 1.72,
    tire: 0.41,
    sill: 1.16,
    roof: 1.85,
    colors: RIVIAN_R1T_COLORS,
  },
  {
    id: 'rivian_edv',
    label: 'Amazon Rivian EDV',
    brand: 'rivian',
    role: 'commercial',
    silhouette: 'rivian_edv',
    baseWeight: 0.82,
    parkable: true,
    storageEligible: false,
    cruiseBias: 0.92,
    halfWidth: 1.02,
    end: 2.86,
    axle: 1.86,
    tire: 0.39,
    sill: 1.24,
    roof: 2.68,
    colors: RIVIAN_EDV_COLORS,
  },
  {
    id: 'waymo_ipace',
    label: 'Waymo Jaguar I-PACE',
    brand: 'waymo',
    role: 'av',
    silhouette: 'waymo_suv',
    baseWeight: 1.45,
    parkable: true,
    storageEligible: false,
    cruiseBias: 0.96,
    halfWidth: 0.95,
    end: 2.34,
    axle: 1.49,
    tire: 0.36,
    sill: 0.98,
    roof: 1.56,
    colors: WAYMO_COLORS,
  },
  {
    id: 'lucid_air',
    label: 'Lucid Air',
    brand: 'lucid',
    role: 'ev',
    silhouette: 'lucid_sedan',
    baseWeight: 1.25,
    parkable: true,
    storageEligible: true,
    cruiseBias: 1.05,
    halfWidth: 0.97,
    end: 2.48,
    axle: 1.48,
    tire: 0.34,
    sill: 0.9,
    roof: 1.41,
    colors: LUCID_COLORS,
  },
  {
    id: 'vta_bus',
    label: 'VTA Transit Bus',
    brand: 'transit',
    role: 'transit',
    silhouette: 'vta_bus',
    baseWeight: 1.6,
    parkable: false,
    storageEligible: false,
    cruiseBias: 0.84,
    halfWidth: 1.24,
    end: 5.55,
    axle: 3.35,
    tire: 0.50,
    sill: 1.22,
    roof: 3.06,
    colors: VTA_BUS_COLORS,
  },
  {
    id: 'toyota_prius',
    label: 'Toyota Prius',
    brand: 'commuter',
    role: 'commuter',
    silhouette: 'prius_hatch',
    baseWeight: 7.2,
    parkable: true,
    storageEligible: true,
    cruiseBias: 0.97,
    halfWidth: 0.89,
    end: 2.3,
    axle: 1.37,
    tire: 0.32,
    sill: 0.92,
    roof: 1.43,
    colors: PRIUS_COLORS,
  },
  {
    id: 'toyota_rav4',
    label: 'Toyota RAV4',
    brand: 'commuter',
    role: 'commuter',
    silhouette: 'rav4_suv',
    baseWeight: 8.8,
    parkable: true,
    storageEligible: true,
    cruiseBias: 0.99,
    halfWidth: 0.93,
    end: 2.3,
    axle: 1.35,
    tire: 0.36,
    sill: 1.04,
    roof: 1.7,
    colors: COMMUTER_COLORS,
  },
  {
    id: 'camry_civic',
    label: 'Camry / Civic Sedan',
    brand: 'commuter',
    role: 'commuter',
    silhouette: 'commuter_sedan',
    baseWeight: 12.6,
    parkable: true,
    storageEligible: true,
    cruiseBias: 1.0,
    halfWidth: 0.91,
    end: 2.36,
    axle: 1.39,
    tire: 0.32,
    sill: 0.91,
    roof: 1.45,
    colors: COMMUTER_COLORS,
  },
  {
    id: 'crv_crossover',
    label: 'CR-V / CX-5 Crossover',
    brand: 'commuter',
    role: 'commuter',
    silhouette: 'compact_suv',
    baseWeight: 6.2,
    parkable: true,
    storageEligible: true,
    cruiseBias: 0.98,
    halfWidth: 0.93,
    end: 2.35,
    axle: 1.35,
    tire: 0.36,
    sill: 1.03,
    roof: 1.68,
    colors: COMMUTER_COLORS,
  },
  {
    id: 'subaru_wagon',
    label: 'Subaru Outback / WRX Wagon',
    brand: 'commuter',
    role: 'commuter',
    silhouette: 'subaru_wagon',
    baseWeight: 4.8,
    parkable: true,
    storageEligible: true,
    cruiseBias: 1.01,
    halfWidth: 0.93,
    end: 2.41,
    axle: 1.44,
    tire: 0.36,
    sill: 1.0,
    roof: 1.60,
    colors: SUBARU_WAGON_COLORS,
  },
  {
    id: 'minivan',
    label: 'Sienna / Odyssey Minivan',
    brand: 'commuter',
    role: 'family',
    silhouette: 'minivan',
    baseWeight: 5.8,
    parkable: true,
    storageEligible: true,
    cruiseBias: 0.96,
    halfWidth: 0.99,
    end: 2.57,
    axle: 1.53,
    tire: 0.36,
    sill: 1.05,
    roof: 1.76,
    colors: MINIVAN_COLORS,
  },
  {
    id: 'luxury_suv',
    label: 'Lexus RX / Euro Luxury SUV',
    brand: 'luxury',
    role: 'family',
    silhouette: 'luxury_suv',
    baseWeight: 6.5,
    parkable: true,
    storageEligible: true,
    cruiseBias: 1.03,
    halfWidth: 0.97,
    end: 2.44,
    axle: 1.43,
    tire: 0.38,
    sill: 1.06,
    roof: 1.71,
    colors: LUXURY_SUV_COLORS,
  },
  {
    id: 'pickup_tacoma',
    label: 'Ford F-150 / Tacoma Pickup',
    brand: 'truck',
    role: 'commuter',
    silhouette: 'pickup',
    baseWeight: 6.4,
    parkable: true,
    storageEligible: true,
    cruiseBias: 0.98,
    halfWidth: 0.98,
    end: 2.60,
    axle: 1.65,
    tire: 0.40,
    sill: 1.14,
    roof: 1.85,
    colors: PICKUP_COLORS,
  },
  {
    id: 'porsche_911',
    label: 'Porsche 911',
    brand: 'enthusiast',
    role: 'enthusiast',
    silhouette: 'porsche_911',
    baseWeight: 1.45,
    parkable: true,
    storageEligible: false,
    cruiseBias: 1.08,
    halfWidth: 0.94,
    end: 2.26,
    axle: 1.24,
    tire: 0.33,
    sill: 0.84,
    roof: 1.3,
    colors: PORSCHE_911_COLORS,
  },
  {
    id: 'touge_coupe',
    label: 'Touge Sports Coupe (M3 / RX-7 / STi / Type R)',
    brand: 'enthusiast',
    role: 'enthusiast',
    silhouette: 'touge_coupe',
    baseWeight: 1.45,
    parkable: true,
    storageEligible: false,
    cruiseBias: 1.07,
    halfWidth: 0.92,
    end: 2.24,
    axle: 1.33,
    tire: 0.32,
    sill: 0.85,
    roof: 1.32,
    colors: TOUGE_COUPE_COLORS,
  },
  {
    id: 'classic_jdm_euro',
    label: 'Classic JDM / Euro Icon (GT-R / NSX / E30 / 280Z)',
    brand: 'enthusiast',
    role: 'enthusiast',
    silhouette: 'classic_jdm_euro',
    baseWeight: 1.25,
    parkable: true,
    storageEligible: false,
    cruiseBias: 1.06,
    halfWidth: 0.91,
    end: 2.25,
    axle: 1.32,
    tire: 0.32,
    sill: 0.84,
    roof: 1.29,
    colors: CLASSIC_JDM_EURO_COLORS,
  },
  {
    id: 'roadster',
    label: 'S2000 / Miata Roadster',
    brand: 'enthusiast',
    role: 'enthusiast',
    silhouette: 'roadster',
    baseWeight: 0.95,
    parkable: true,
    storageEligible: false,
    cruiseBias: 1.05,
    halfWidth: 0.88,
    end: 2.06,
    axle: 1.2,
    tire: 0.31,
    sill: 0.82,
    roof: 1.24,
    colors: ROADSTER_COLORS,
  },
  {
    id: 'sprinter_van',
    label: 'Sprinter / Transit Delivery Van',
    brand: 'commercial',
    role: 'commercial',
    silhouette: 'sprinter_van',
    baseWeight: 3.1,
    parkable: true,
    storageEligible: false,
    cruiseBias: 0.93,
    halfWidth: 1.01,
    end: 2.84,
    axle: 1.82,
    tire: 0.38,
    sill: 1.2,
    roof: 2.58,
    colors: SPRINTER_COLORS,
  },
  {
    id: 'box_truck',
    label: 'Commercial Box Truck',
    brand: 'commercial',
    role: 'commercial',
    silhouette: 'box_truck',
    baseWeight: 2.0,
    parkable: false,
    storageEligible: false,
    cruiseBias: 0.86,
    halfWidth: 1.08,
    end: 3.25,
    axle: 2.02,
    tire: 0.42,
    sill: 1.26,
    roof: 2.98,
    colors: BOX_TRUCK_COLORS,
  },
  {
    id: 'police_suv',
    label: 'Milpitas PD / CHP Interceptor SUV',
    brand: 'police',
    role: 'emergency',
    silhouette: 'police_suv',
    baseWeight: 1.2,
    parkable: true,
    storageEligible: false,
    cruiseBias: 1.04,
    halfWidth: 0.97,
    end: 2.48,
    axle: 1.48,
    tire: 0.38,
    sill: 1.08,
    roof: 1.78,
    colors: POLICE_COLORS,
  },
]

export const BAY_AREA_FLEET: readonly FleetModelSpec[] = RAW_FLEET.map((spec, index) => ({
  ...spec,
  name: spec.id,
  index,
}))

export const FLEET_BY_ID: ReadonlyMap<string, FleetModelSpec> = new Map(
  BAY_AREA_FLEET.map((spec) => [spec.id, spec]),
)

export type SpawnRoadType = 'freeway' | 'arterial' | 'canyon' | 'parked'

export type FleetContext = {
  x: number
  z: number
  roadType: SpawnRoadType
  roadName?: string
  roadRef?: string
  laneIndex?: number // 0 = fast/left, 1 = mid, 2 = slow/right on freeways
  deliveryStorage?: boolean // True inside UP Milpitas auto-rack delivery yard
}

function smoothFalloff(dist: number, coreRadius: number, outerRadius: number): number {
  if (dist <= coreRadius) return 1
  if (dist >= outerRadius) return 0
  const t = 1 - (dist - coreRadius) / (outerRadius - coreRadius)
  return t * t * (3 - 2 * t)
}

function isCanyonRoadName(name?: string): boolean {
  if (!name) return false
  return /calaveras road|felter road|sierra road|old calaveras/i.test(name)
}

function isYosemiteRivianRoad(name?: string): boolean {
  if (!name) return false
  return /yosemite/i.test(name)
}

function isVtaBusCorridor(name?: string): boolean {
  if (!name) return false
  return /montague expressway|great mall parkway|milpitas boulevard|calaveras boulevard/i.test(name)
}

// Compute per-model spatial & contextual weights into a reusable Float64Array
// (zero GC churn when called inside parking/traffic population loops).
export function computeFleetWeights(ctx: FleetContext, out = new Float64Array(BAY_AREA_FLEET.length)): Float64Array {
  const { x, z, roadType, roadName, roadRef, laneIndex, deliveryStorage } = ctx
  const hs = BAY_AREA_HOTSPOTS

  // 1. Spatial proximity factors [0..1]
  const distRivian = Math.hypot(x - hs.rivianServiceCenter.x, z - hs.rivianServiceCenter.z)
  const rivianCore = smoothFalloff(distRivian, hs.rivianServiceCenter.coreRadius, hs.rivianServiceCenter.outerRadius)
  const rivianTight = smoothFalloff(distRivian, 160, 340)
  const onYosemite = isYosemiteRivianRoad(roadName) ? 1 : 0
  const onVtaCorridor = isVtaBusCorridor(roadName) ? 1 : 0

  const onI880 =
    (roadRef && /880/.test(roadRef)) || (roadName && /nimitz/i.test(roadName)) || x < hs.i880Corridor.maxX
  const i880North = onI880 ? smoothFalloff(Math.max(0, z - hs.i880Corridor.northZ), 0, 2600) : 0
  const i880Factor = onI880 ? 0.65 + 0.35 * i880North : 0

  const transitHub = smoothFalloff(
    Math.hypot(x - hs.milpitasTransitCenter.x, z - hs.milpitasTransitCenter.z),
    hs.milpitasTransitCenter.radius * 0.4,
    hs.milpitasTransitCenter.radius,
  )
  const greatMall = smoothFalloff(
    Math.hypot(x - hs.greatMall.x, z - hs.greatMall.z),
    hs.greatMall.radius * 0.45,
    hs.greatMall.radius,
  )
  const milpitasSq = smoothFalloff(
    Math.hypot(x - hs.milpitasSquare99Ranch.x, z - hs.milpitasSquare99Ranch.z),
    hs.milpitasSquare99Ranch.radius * 0.45,
    hs.milpitasSquare99Ranch.radius,
  )
  const oceanPlaza = smoothFalloff(
    Math.hypot(x - hs.oceanSupermarket.x, z - hs.oceanSupermarket.z),
    hs.oceanSupermarket.radius * 0.45,
    hs.oceanSupermarket.radius,
  )
  const techPark = Math.max(
    smoothFalloff(
      Math.hypot(x - hs.techCorridorMcCarthy.x, z - hs.techCorridorMcCarthy.z),
      hs.techCorridorMcCarthy.radius * 0.4,
      hs.techCorridorMcCarthy.radius,
    ),
    smoothFalloff(
      Math.hypot(x - hs.techCorridorCisco.x, z - hs.techCorridorCisco.z),
      hs.techCorridorCisco.radius * 0.4,
      hs.techCorridorCisco.radius,
    ),
  )
  const policeHub = Math.max(
    smoothFalloff(Math.hypot(x - hs.civicCenter.x, z - hs.civicCenter.z), 120, hs.civicCenter.radius),
    smoothFalloff(Math.hypot(x - hs.policeHqCorridor.x, z - hs.policeHqCorridor.z), 160, hs.policeHqCorridor.radius),
  )

  // Subtle Bay Area dusk enthusiast "car meet" pockets inside real Great Mall & 99 Ranch open lots!
  const carMeetPocket =
    roadType === 'parked'
      ? Math.max(
          smoothFalloff(
            Math.hypot(x - hs.greatMallCarMeet.x, z - hs.greatMallCarMeet.z),
            hs.greatMallCarMeet.coreRadius,
            hs.greatMallCarMeet.outerRadius,
          ),
          smoothFalloff(
            Math.hypot(x - hs.milpitasSquareCarMeet.x, z - hs.milpitasSquareCarMeet.z),
            hs.milpitasSquareCarMeet.coreRadius,
            hs.milpitasSquareCarMeet.outerRadius,
          ),
        )
      : 0

  const canyonGeo = smoothFalloff(Math.max(0, hs.canyonGateway.minX + 350 - x), 0, 480)
  const canyonFactor =
    roadType === 'canyon'
      ? Math.max(0.85, canyonGeo)
      : isCanyonRoadName(roadName)
        ? 1
        : x > hs.canyonGateway.minX
          ? canyonGeo
          : 0

  for (let i = 0; i < BAY_AREA_FLEET.length; i++) {
    const m = BAY_AREA_FLEET[i]
    let w = m.baseWeight

    // Rail storage yard: only new-delivery passenger vehicles (no police/Waymo/delivery vans/buses).
    if (deliveryStorage) {
      if (!m.storageEligible) {
        out[i] = 0
        continue
      }
      if (m.brand === 'tesla') w *= 1.45
      out[i] = w
      continue
    }

    // Parking lots: exclude giant cab-over box trucks & 40-ft VTA buses from passenger bays.
    if (roadType === 'parked' && !m.parkable) {
      out[i] = 0
      continue
    }

    // --- 0. VTA Transit Bus: major Milpitas transit corridors & freeway express right lane only ---
    if (m.id === 'vta_bus') {
      if (roadType === 'canyon' || roadType === 'parked') {
        out[i] = 0
        continue
      }
      if (roadType === 'arterial') {
        if (!onVtaCorridor) {
          out[i] = 0
          continue
        }
        w *= 2.4 + 1.8 * transitHub + 1.1 * greatMall
      } else if (roadType === 'freeway') {
        // VTA Express coaches cruise strictly in the slow/right lane on I-880 / I-680.
        if (laneIndex !== 2) {
          out[i] = 0
          continue
        }
        w *= 0.95 + 0.5 * transitHub
      }
      out[i] = w
      continue
    }

    // --- 1. Rivian Milpitas Service + Demo Center (755 Yosemite Dr) ---
    if (m.id === 'rivian_r1s') {
      const hubBoost = 1 + 17 * rivianCore + 10 * rivianTight + 12 * onYosemite * (0.55 + 0.45 * rivianCore)
      w *= hubBoost
      if (techPark > 0) w *= 1 + 0.55 * techPark
    } else if (m.id === 'rivian_r1t') {
      const hubBoost = 1 + 20 * rivianCore + 12 * rivianTight + 13 * onYosemite * (0.55 + 0.45 * rivianCore)
      w *= hubBoost
      if (techPark > 0) w *= 1 + 0.45 * techPark
    } else if (m.id === 'rivian_edv') {
      const hubBoost = 1 + 16 * rivianCore + 8 * rivianTight + 10 * onYosemite * (0.55 + 0.45 * rivianCore)
      w *= hubBoost
      if (roadType === 'parked' && rivianCore < 0.15) w *= 0.45
      if (i880Factor > 0) w *= 1 + 0.4 * i880Factor
    }

    // --- 2. Tesla Fremont / I-880 / Silicon Valley EV dominance (Model 3, Y, S/X, Cybertruck) ---
    if (m.brand === 'tesla') {
      w *= 1 + 0.38 * i880Factor + 0.34 * techPark + 0.22 * milpitasSq + 0.15 * greatMall + 0.12 * oceanPlaza
      if (m.id === 'tesla_model_sx') {
        // Model S & X are built exclusively at Fremont Factory right up I-880!
        w *= 1 + 0.45 * i880Factor + 0.55 * techPark + 0.3 * milpitasSq
      }
      if (m.id === 'tesla_cybertruck' && roadType === 'canyon') w *= 0.65
    }

    // --- 3. Lucid Air (Newark HQ right up I-880) ---
    if (m.id === 'lucid_air') {
      w *= 1 + 1.35 * i880Factor + 1.1 * techPark + 0.35 * milpitasSq
    }

    // --- 4. Waymo Jaguar I-PACE (Silicon Valley AV corridor & retail hubs) ---
    if (m.id === 'waymo_ipace') {
      w *= 1 + 1.6 * techPark + 0.65 * greatMall + 0.5 * milpitasSq + 0.3 * i880Factor
      if (roadType === 'arterial') w *= 1.45
      if (roadType === 'parked') w *= 0.65
    }

    // --- 5. South Bay shopping & family plazas (Great Mall, 99 Ranch, Ocean Supermarket) ---
    if (m.id === 'minivan') {
      w *= 1 + 0.75 * milpitasSq + 0.65 * oceanPlaza + 0.5 * greatMall
    } else if (m.id === 'luxury_suv') {
      w *= 1 + 0.7 * milpitasSq + 0.45 * techPark + 0.25 * greatMall
    } else if (m.id === 'toyota_prius' || m.id === 'toyota_rav4') {
      w *= 1 + 0.22 * milpitasSq + 0.25 * oceanPlaza + 0.18 * greatMall
    } else if (m.id === 'subaru_wagon') {
      w *= 1 + 0.18 * greatMall + 0.2 * oceanPlaza + 0.55 * canyonFactor
    }

    // --- 6. Commercial & Police context ---
    if (m.id === 'box_truck') {
      if (roadType === 'freeway') w *= 1.35 + 0.45 * i880Factor
      else if (roadType === 'arterial') w *= 0.85
    } else if (m.id === 'sprinter_van') {
      if (roadType === 'parked') w *= 0.55 + 0.9 * rivianCore
      else if (roadType === 'freeway') w *= 1.2 + 0.35 * i880Factor
    } else if (m.id === 'police_suv') {
      w *= 1 + 1.9 * policeHub
      if (roadType === 'freeway') w *= 1.15
      if (roadType === 'parked') w *= 0.55
    }

    // --- 7. Freeway lane discipline (fast left lane vs slow right truck/bus lane) ---
    if (roadType === 'freeway' && laneIndex !== undefined) {
      if (laneIndex === 0) {
        if (m.id === 'box_truck') w = 0
        else if (m.id === 'sprinter_van' || m.id === 'rivian_edv') w *= 0.25
        else if (m.brand === 'tesla' || m.brand === 'lucid' || m.brand === 'enthusiast' || m.brand === 'luxury') {
          w *= 1.35
        }
      } else if (laneIndex === 2) {
        if (m.id === 'box_truck') w *= 2.4
        else if (m.id === 'sprinter_van' || m.id === 'rivian_edv' || m.brand === 'truck') w *= 1.55
        else if (m.brand === 'enthusiast') w *= 0.45
      }
    }

    // --- 8. Subtle Dusk "Car Meet" Clusters (Great Mall West Lot & Milpitas Square / 99 Ranch) ---
    if (carMeetPocket > 0) {
      if (m.id === 'classic_jdm_euro') w *= 1 + 16 * carMeetPocket
      else if (m.id === 'touge_coupe') w *= 1 + 14 * carMeetPocket
      else if (m.id === 'porsche_911') w *= 1 + 11 * carMeetPocket
      else if (m.id === 'roadster') w *= 1 + 12 * carMeetPocket
      else if (m.id === 'subaru_wagon') w *= 1 + 1.4 * carMeetPocket // WRX wagons roll up too!
    }

    // --- 9. Calaveras Rd / Felter Rd / Sierra Rd Canyon & Touge Enthusiast Surge ---
    if (canyonFactor > 0) {
      if (m.id === 'porsche_911') w *= 1 + 18 * canyonFactor
      else if (m.id === 'touge_coupe') w *= 1 + 20 * canyonFactor
      else if (m.id === 'classic_jdm_euro') w *= 1 + 22 * canyonFactor
      else if (m.id === 'roadster') w *= 1 + 20 * canyonFactor
      else if (m.id === 'box_truck') w *= Math.max(0, 1 - canyonFactor * 1.2)
      else if (m.id === 'rivian_edv') w *= 1 - 0.92 * canyonFactor
      else if (m.id === 'sprinter_van') w *= 1 - 0.85 * canyonFactor
      else if (m.id === 'waymo_ipace') w *= 1 - 0.95 * canyonFactor
      else if (m.id === 'minivan') w *= 1 - 0.72 * canyonFactor
    }

    out[i] = w > 0 ? w : 0
  }

  return out
}

export function pickWeightedColor(spec: FleetModelSpec, u01: number): string {
  let total = 0
  for (let i = 0; i < spec.colors.length; i++) total += spec.colors[i][1]
  let target = Math.min(0.999999, Math.max(0, u01)) * total
  for (let i = 0; i < spec.colors.length; i++) {
    target -= spec.colors[i][1]
    if (target <= 0) return spec.colors[i][0]
  }
  return spec.colors[0][0]
}

const scratchWeights = new Float64Array(BAY_AREA_FLEET.length)

export function pickFleetVehicle(
  uModel: number,
  uColor: number,
  ctx: FleetContext,
): { spec: FleetModelSpec; index: number; color: string } {
  const weights = computeFleetWeights(ctx, scratchWeights)
  let total = 0
  for (let i = 0; i < weights.length; i++) total += weights[i]
  if (total <= 0) {
    const fallback = BAY_AREA_FLEET[0]
    return { spec: fallback, index: 0, color: pickWeightedColor(fallback, uColor) }
  }
  let target = Math.min(0.999999, Math.max(0, uModel)) * total
  let chosen = BAY_AREA_FLEET.length - 1
  for (let i = 0; i < weights.length; i++) {
    target -= weights[i]
    if (target <= 0) {
      chosen = i
      break
    }
  }
  const spec = BAY_AREA_FLEET[chosen]
  return { spec, index: chosen, color: pickWeightedColor(spec, uColor) }
}

export type FleetShareSummary = {
  byBrand: Record<FleetBrand, number>
  byModel: Record<string, number>
}

export function estimateFleetShares(ctx: FleetContext): FleetShareSummary {
  const weights = computeFleetWeights(ctx, new Float64Array(BAY_AREA_FLEET.length))
  let total = 0
  for (let i = 0; i < weights.length; i++) total += weights[i]
  const byBrand: Record<FleetBrand, number> = {
    tesla: 0,
    rivian: 0,
    waymo: 0,
    lucid: 0,
    transit: 0,
    commuter: 0,
    luxury: 0,
    truck: 0,
    commercial: 0,
    police: 0,
    enthusiast: 0,
  }
  const byModel: Record<string, number> = {}
  if (total <= 0) return { byBrand, byModel }
  for (let i = 0; i < BAY_AREA_FLEET.length; i++) {
    const share = weights[i] / total
    const m = BAY_AREA_FLEET[i]
    byBrand[m.brand] += share
    byModel[m.id] = share
  }
  return { byBrand, byModel }
}
