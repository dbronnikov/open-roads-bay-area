import { bayApproach } from './playerBay.ts'
import { campusSites } from './campusSites.ts'

// Optional headings give Start here a view of a parking entrance.
// Freeway starts snap to the mapped carriageway with the given route number.
export type Destination = {
  id?: string | number
  address?: string
  name: string
  x: number
  z: number
  yaw?: number
  aliases?: string
  ref?: string
  way?: number
}
export const places: Destination[] = [
  bayApproach,
  { name: 'Great Mall', x: -999.43, z: 2091.57, yaw: -1.975, aliases: 'Great Mall Entrance 4' },
  {
    name: 'Milpitas BART Station',
    x: -557,
    z: 2898,
    aliases: 'BART Milpitas station platform train rail transit center',
  },
  {
    name: 'Milpitas Freight Yard',
    x: -1745,
    z: 420,
    aliases: 'Union Pacific UP railroad cargo trains rail yard',
  },
  { name: 'Milpitas Light Rail', x: -590, z: 2970, aliases: 'VTA light rail station Orange Line' },
  {
    name: 'The Home Depot',
    x: -1409.5,
    z: 2233.65,
    yaw: -1.9849,
    aliases: 'Home Depot West Milpitas 1177 Great Mall Drive 1041 Garden Center Pro Desk',
  },
  { name: 'I-680 South', ref: 'I 680', x: -854.02, z: -1899.9, aliases: 'I680 Interstate 680 Highway 680' },
  { name: 'I-880 North', ref: 'I 880', x: -2661.61, z: 1723.1, aliases: 'I880 Interstate 880 Highway 880' },
  { name: 'CA-237 East', ref: 'CA 237', x: -3867.35, z: 1454.16, aliases: 'CA237 SR 237 Highway 237' },
  {
    name: 'I-880 Flyover',
    way: 28379600,
    x: -2938,
    z: 945,
    aliases: 'CA-237 West 880 237 interchange carpool connector',
  },
  {
    name: 'Calaveras Loop Ramp',
    way: 28379528,
    x: -2920,
    z: 1108,
    aliases: 'I-880 South cloverleaf Calaveras Boulevard',
  },
  { name: 'I-680 North', ref: 'I 680', x: -485.87, z: -615.56, aliases: 'I680 Interstate 680 Highway 680' },
  {
    name: 'I-680 Calaveras',
    way: 93631240,
    x: -421.27,
    z: 15.07,
    aliases: 'I-680 Exit 8 Calaveras Boulevard East I680 cloverleaf southbound loop',
  },
  { name: 'I-880 South', ref: 'I 880', x: -3101.37, z: 45.81, aliases: 'I880 Interstate 880 Highway 880' },
  { name: 'CA-237 West', ref: 'CA 237', x: -3612, z: 1392, aliases: 'CA237 SR 237 Highway 237' },
  {
    name: 'Ocean Supermarket',
    x: 49.6,
    z: 38.53,
    yaw: 1.307,
    aliases: 'Park Victoria Plaza Park Victoria Shopping Center',
  },
  {
    name: 'Marina Grocery',
    x: -1437.03,
    z: 242.94,
    yaw: -1.991,
    aliases: 'Marina Market Marina Supermarket Hashi Market Beresford Square',
  },
  { name: 'Safeway', x: -1131.08, z: 95.15, yaw: -1.082, aliases: 'Milpitas Town Center' },
  { name: 'Victorian Square', x: -84.8, z: -32.6, yaw: -0.267 },
  { name: 'Great Mall Garage', x: -1030.19, z: 2021.57, yaw: -1.993, aliases: 'parking structure' },
  { name: 'Great Mall South', x: -879.93, z: 2325.16, yaw: -1.973, aliases: 'Entrance 3' },
  { name: 'Cardoza Park', x: -103, z: -422 },
  { name: 'Milpitas City Hall', x: -1226, z: 332, aliases: 'City Hall 455 East Calaveras Boulevard 455 E Calaveras Blvd Civic Center' },
  {
    name: 'Milpitas Public Library', x: -2032.86, z: 378.25, way: 552343698,
    aliases: 'Milpitas Library 160 North Main Street 160 N Main St Milpitas Grammar School',
  },
  { name: 'Milpitas Transit Center', x: -601, z: 2946 },
  { name: 'Milpitas Square', x: -2963, z: 1555 },
  { name: 'McCarthy Center', x: -3467, z: -32 },
  { name: 'Dixon Landing Park', x: -2716, z: -1979 },
  ...campusSites,
  { name: 'Higuera Adobe Park', x: -1100, z: -2548 },
  { name: 'Ed Levin County Park', x: 2312, z: -1106 },
  { name: 'Hillcrest Park', x: 1632, z: 1286 },
  { name: '99 Ranch Market', x: -2921.56, z: 1439.16, yaw: 1.1275 },
  { name: 'India Metro Hypermarket', x: -969.03, z: 131.85, yaw: 0.3431 },
  { id: 'special-39157812', name: 'Target', address: '2155 Morrill Avenue', aliases: '2155 Morrill Ave San Jose Landess', x: 720.75, z: 2365.98, yaw: -2.3554 },
  { name: 'Seafood City', x: 684.2, z: 2143.26, yaw: -0.3254 },
  { name: 'Walmart Supercenter', x: -3176.37, z: 441.99, yaw: -1.3266 },
  { name: 'Best Buy', x: -3367.29, z: 843.55, yaw: -1.3404 },
  { name: 'Grocery Outlet', x: -2355.08, z: 788.62, yaw: -1.144 },
  { name: 'Smart & Final', x: -1605.89, z: -1299.24, yaw: -0.0734 },
  { name: 'Lion Supermarket', x: -2342.31, z: -2329.97, yaw: 1.3889 },
  { name: 'Berryessa Creek at Ames', way: 8943451, x: -360.8, z: 1699.8, aliases: 'Ames Avenue bridge' },
  { name: 'Berryessa Creek at Yosemite', way: 711093909, x: -501.2, z: 1322.4, aliases: 'Yosemite Drive bridge' },
]
