// Local survey coordinates in metres. Each pavement ring ends at its last
// distinct corner. See data/fuel-audit.md for identity and layout sources.
type Point = [number, number]
export type Canopy = {
  id: number
  x: number
  z: number
  angle: number // local +z faces (sin(angle), cos(angle))
  width: number
  depth: number
  rows: number[] // lateral pump island offsets
  stagger?: number
}
type Brand =
  '76' | 'Shell' | 'ARCO' | 'Chevron' | 'Marathon' | 'Gulf' | 'City Gas' | 'Rotten Robbie' | 'Flyers'
export type Station = {
  name: string
  address: string
  brand: Brand
  x: number
  z: number
  yaw: number // car heading along a clear lane, not a pump position
  forecourt: Point[]
  canopies: Canopy[]
  pylon: [number, number, number]
  shop?: { id: number; label: string; front: [number, number, number, number] }
}

function canopy(
  id: number,
  x: number,
  z: number,
  angle: number,
  width: number,
  depth: number,
  rows: number[],
  stagger?: number,
): Canopy {
  return { id, x, z, angle, width, depth, rows, stagger }
}

function station(
  brand: Brand,
  road: string,
  address: string,
  canopies: Canopy[],
  forecourt: Point[],
  pylon: Station['pylon'],
  shop?: Station['shop'],
  lane = 0,
  reverse = false,
): Station {
  const { x, z, angle } = canopies[0]
  return {
    name: brand + ' · ' + road,
    brand,
    address,
    x: x + Math.cos(angle) * lane,
    z: z - Math.sin(angle) * lane,
    yaw: -angle + (reverse ? Math.PI : 0),
    forecourt,
    canopies,
    pylon,
    shop,
  }
}

// Forecourts extend to the driveway throats. The adjacent retail strips
// and other tenants of a shared building keep their original footprints.
// prettier-ignore
export const stations:Station[] = [
  station('Marathon','N Park Victoria','12 N Park Victoria Dr',
    // Two open hips and a solid diagonal shop. Start beside the west island.
    [canopy(304323238,11.85,-49.45,.245,8,8,[0]),canopy(304323239,28.86,-33.28,1.8158,8,8,[0])],
    // Join both surveyed apron openings to the pavement at the street edge.
    [[4,-65],[29,-71],[39,-69],[48,-32],[26,-26.5],[26.4,-24.8],[19.3,-23.05],[18.9,-24.73],
     [16,-24],[12,-25],[10.1,-31.8],[8.45,-31.36],[6.75,-37.8],[8.27,-38.34],[5,-50]], [14.82,-26.66,.972],
    {id:304323237,label:'',front:[15.76,-55.97,28.9,-40.18]},-3.03),
  station('76','S Park Victoria','27 S Park Victoria Dr',
    [canopy(95777765,-5.81,34.38,.265,15,7.4,[-3.55,3.55])],
    [[-32,24],[1,16],[7,37],[-8,52],[-22,55],[-29,48]], [-6.04,14.54,-2.161],
    {id:95777764,label:'SHOP',front:[-17,36.4,-13.5,45.7]}),
  station('Shell','E Calaveras','950 E Calaveras Blvd',
    [canopy(681659792,-610.95,212.38,.229,8.36,24.86,[-2.55,4.92])],
    // Two curb cuts and the private one-way wash loop. Keep the existing fuel start.
    [[-650,188.25],[-640,185.35],[-637,191],[-630,196],[-623,197.8],[-617,196],[-612,192],[-611,186],
     [-613,178],[-603,176],[-600,181],[-591,182],[-561,182],[-551,183],[-543,189],[-540,197],
     [-542,205],[-548,210],[-563,215],[-601,224],[-617,228],[-634,232],[-641,206],[-646,198]],
    [-623.6,191.6,1.83]),
  station('Shell','Jacklin Road','990 Jacklin Rd',
    [canopy(0,-733.4,-1226.4,1.08,22,10,[-7.4,0,7.4])],
    [[-702,-1242],[-716,-1239],[-709,-1215],[-758,-1201],[-771,-1250],[-729,-1253],[-704,-1246]], [-719,-1250,.6],
    {id:1137108827,label:'Food Mart',front:[-750,-1224.5,-764.3,-1223.9]},3.7),
  station('ARCO','Landess Avenue','1575 Landess Ave',
    [canopy(39041330,782.77,2148.39,.235,11.8,14,[-3.6,3.6])],
    [[751,2116],[792,2107],[806,2144],[802,2150],[765,2165]], [799,2148,-.55],
    {id:1355024745,label:'ampm',front:[781.2,2124.6,756.8,2130.7]}),
  station('Chevron','S Park Victoria','1490 S Park Victoria Dr',
    [canopy(878822400,857.14,2120.16,-1.205,15.5,8.2,[-4,4]),
     canopy(878822401,836.88,2110.63,.245,15.4,8.2,[-4,4])],
    [[818,2098],[840,2088],[853,2084],[873,2097],[882,2121],[840,2138],[826,2134]], [832,2135,.56],
    {id:878822402,label:'ExtraMile',front:[866.7,2110.3,844.5,2098.1]}),
  station('Chevron','Great Mall','1249 Great Mall Dr',
    [canopy(202371869,-1220.63,2514.53,-.535,16.6,12.7,[-4.15,4.15])],
    [[-1241,2514],[-1225,2488],[-1194,2505],[-1213,2543],[-1232,2533]], [-1235.5,2498.5,.94],
    {id:158256868,label:'Food Mart',front:[-1205.3,2528.9,-1198.1,2516.3]}),
  station('City Gas','N Main Street','10 N Main St',
    [canopy(1234521143,-1977.59,526.71,-1.895,14.2,9,[-4.25,4.95])],
    [[-1997,512],[-1960,506],[-1953,534],[-1985,541],[-1991,538]], [-1985,537,.83],
    {id:1234521142,label:'CITY GAS',front:[-1958.5,515.9,-1975.1,519.1]}),
  station('76','W Calaveras','190 W Calaveras Blvd',
    [canopy(345175227,-2253.02,855.31,-.855,34.5,10.8,[-12,-4,4,12])],
    [[-2279,824],[-2249,808],[-2231,814],[-2207,843],[-2210,862],[-2256,878],[-2275,861],[-2284,847]], [-2267,867.5,-.45],
    {id:345175237,label:'Fast Fill Market',front:[-2230.1,844.6,-2245.8,826.2]}),
  station('Gulf','S Abbott Avenue','97 S Abbott Ave',
    [canopy(345175228,-2571.11,943.24,.91,15.3,12.4,[-4,4])],
    [[-2595,943],[-2576,915],[-2547,938],[-2568,974],[-2589,959]], [-2547.5,950,.91],
    {id:345175232,label:'Abbott Fuel & Food',front:[-2577.5,951.1,-2559.1,967]}),
  station('ARCO','S Abbott Avenue','43 S Abbott Ave',
    [canopy(878827691,-2638.77,844.88,.373,18.1,8,[-4.6,5.25])],
    [[-2672,838],[-2626,820],[-2616,848],[-2656,872]], [-2618.5,856.5,-.55],
    {id:712534775,label:"Betty's",front:[-2648.8,844.5,-2644.6,855.1]}),
  station('Shell','S Main Street','1780 S Main St',
    [canopy(426526486,-1604.72,3414.33,.004,20,20,[-5,5],3.5)],
    [[-1625,3387],[-1574,3393],[-1574,3446],[-1602,3441],[-1620,3431],[-1625,3419]], [-1616,3434,.77],
    {id:426526484,label:'Starlite',front:[-1590.2,3422.7,-1590.8,3412.3]}),
  station('Rotten Robbie','S Main Street','1787 S Main St',
    [canopy(902155025,-1684.26,3418,.01,38.2,8.55,[-17,-8.9,-.95,6.4,13.4])],
    [[-1713,3380],[-1658,3379],[-1657,3410],[-1665,3427],[-1675,3433],[-1718,3435]], [-1661.5,3424.5,-.6],
    {id:902155024,label:'Rotten Robbie',front:[-1675.8,3395.9,-1700,3396.3]},2.7,true),
  station('Shell','N Milpitas','1885 N Milpitas Blvd',
    [canopy(923571202,-2434.45,-2462.95,-1.405,16.1,8.5,[-4,4])],
    [[-2463,-2474],[-2423,-2480],[-2417,-2449],[-2458,-2437]], [-2425,-2446.5,-.58],
    {id:923571203,label:'2GO',front:[-2450.8,-2470.3,-2448.7,-2457.8]}),
  station('76','N Milpitas','1640 N Milpitas Blvd',
    [canopy(428834837,-2315.35,-2102.85,.166,9.9,21.3,[-3.4,3.4])],
    [[-2330,-2119],[-2299,-2129],[-2285,-2083],[-2323,-2077]], [-2324,-2120,.85],
    {id:428834838,label:'Rocket',front:[-2300.4,-2085.7,-2303.1,-2101.7]}),
  station('Chevron','California Circle','1551 California Cir',
    [canopy(878818782,-3231.95,-1829.72,.244,26.7,12.3,[-8.7,0,8.7])],
    [[-3277,-1858],[-3215,-1874],[-3198,-1821],[-3266,-1805]], [-3209,-1826,-.7],
    {id:1196172896,label:'Power Market',front:[-3230.9,-1853.7,-3253.4,-1849]},4.35),
  station('Chevron','N McCarthy','1625 N McCarthy Blvd',
    [canopy(1362834055,-3459.05,-1656.84,.277,26.7,15.2,[-8.8,0,8.8])],
    [[-3497,-1688],[-3440,-1705],[-3426,-1653],[-3483,-1637],[-3490,-1649]], [-3433,-1665,1.78],
    {id:1531020674,label:'ExtraMile',front:[-3453.4,-1681.7,-3478.6,-1674.5]},4.4),
  station('Chevron','Cypress Drive','367 Cypress Dr',
    [canopy(878820181,-3293.13,1564.57,.43,33.6,11.5,[-12,-4,4,12])],
    [[-3332,1524],[-3291,1509],[-3264,1559],[-3309,1587],[-3320,1578],[-3334,1536]], [-3267.5,1570.5,-.59],
    {id:878820182,label:'Food Mart',front:[-3298.8,1545.8,-3318.8,1554.6]}),
]

// Access-card fleet depot. Render its open-air islands but omit from public stops.
export const fleetStations: Station[] = [
  station(
    'Flyers',
    'Ames Avenue',
    '800 Ames Ave',
    [canopy(0, -413.4, 1743, -1.195, 30, 16, [-13.5, -4.5, 4.5, 13.5])],
    [
      [-441, 1727],
      [-410, 1714],
      [-394, 1756],
      [-415, 1765],
    ],
    [-422.5, 1727.5, 0.36],
  ),
]

export const fuelBuildings = new Set(
  [...stations, ...fleetStations].flatMap((s) => s.canopies.map((c) => c.id)).filter(Boolean),
)
for (const site of stations) if (site.shop) fuelBuildings.add(site.shop.id)
