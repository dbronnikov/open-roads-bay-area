// East / south metres. Camera and travel positions are on public streets.
// Only the exterior eye moves. Drive from here still uses the road's heading.
export const high = 1244817798,
  office = 1182799131,
  south = 1182799130
export const weller = 886825055,
  john = 1445305788,
  victoria = 550364983,
  hall = 550364984
type Site = {
  id: number
  name: string
  aliases: string
  x: number
  z: number
  eye: [number, number, number] // x, z, metres above pavement
  aim: [number, number, number] // x, z, metres above local ground
  fov: number
  // Both views at converted campuses stay at street level on public roads.
  alternate?: { label: string; eye: Site['eye']; aim: Site['aim']; fov: number }
}
export const campusSites: Site[] = [
  {
    id: high,
    name: 'Milpitas High School',
    aliases: 'MHS MUSD 1285 Escuela Parkway Milpitas Performing Arts Center',
    x: -1448,
    z: -1803,
    eye: [-1467.0, -1881.0, 2.45],
    aim: [-1527, -1879, 6.1],
    fov: 40,
  },
  {
    id: weller,
    name: 'Joseph Weller Elementary School',
    aliases: 'MUSD Weller Elementary School 345 Boulder Street',
    x: -1952,
    z: -2400,
    eye: [-1902.5, -2415.1, 2.05],
    aim: [-1916, -2458, 1.8],
    fov: 36,
  },
  {
    id: john,
    name: 'St. John the Baptist Catholic Church',
    aliases: 'Saint John the Baptist 279 South Main Street St John the Baptist',
    x: -1872,
    z: 976,
    eye: [-1891, 980.7, 2.05],
    aim: [-1933.2, 986.2, 5.25],
    fov: 41,
  },
  {
    id: victoria,
    name: 'Park Victoria Baptist Church',
    aliases: 'PVBC 875 South Park Victoria Drive',
    x: 576,
    z: 1326,
    eye: [622.5, 1388.3, 2.26],
    aim: [592, 1387, 6.65],
    fov: 50,
  },
  {
    id: 39041853,
    name: 'Stratford School Beresford Square',
    aliases: '125 North Milpitas Boulevard 125 N Milpitas Blvd Beresford Court Orchard Supply Hardware',
    x: -1483.18,
    z: -97.298,
    eye: [-1546, 112.32, 2.45],
    aim: [-1566, 24, 3.82],
    fov: 23,
    alternate: { label: 'Boulevard view', eye: [-1470.03, 16, 2.05], aim: [-1515, -11, 3.24], fov: 30 },
  },
  {
    id: 157809688,
    name: 'Stratford School Great Mall Parkway',
    aliases: '341 Great Mall Parkway 341 Great Mall Pkwy Stratford preschool elementary Falcon Drive Montague',
    x: -869.398,
    z: 2788.559,
    eye: [-901.84, 2768.51, 1.87],
    aim: [-891, 2751, 3.17],
    fov: 54,
    alternate: { label: 'Montague view', eye: [-794, 2752, 2.05], aim: [-831, 2748, 4.63], fov: 48 },
  },
]
export const campusById = new Map(campusSites.map((s) => [s.id, s]))
export const campusBuildings = new Set([...campusById.keys(), office, south, hall])
