// v18 local metres, z decreases on the northbound return. Use the game's
// divided alignment for the kerbs. The city's pavement is shifted east.
const east = [
  [980, 1925.21],
  [1019.47, 1933.78],
  [1045.38, 1938.45],
  [1073.35, 1943.78],
  [1110.77, 1951.11],
  [1153.94, 1959.85],
  [1166.72, 1962.41],
  [1178.18, 1964.44],
  [1189.58, 1966.24],
  [1202.75, 1967.3],
  [1226.43, 1967.36],
  [1257.9, 1967.83],
  [1288.08, 1968.34],
]
export const south = (z: number) =>
  z > 1184.32 ? 1943.06 + (z - 1184.32) * 0.1261 : 1935.08 + (z - 1123.66) * (z < 1123.66 ? 0.129 : 0.13155)
export function north(z: number) {
  const i = east.findIndex(([v]) => v >= z)
  if (i < 1) return east[i === 0 ? 0 : east.length - 1][1]
  const [a, x] = east[i - 1],
    [b, y] = east[i]
  return x + ((y - x) * (z - a)) / (b - a)
}
export const start = 1008,
  end = 1280
export type Point = [number, number]
function run(x: (z: number) => number, off: number, a = start, b = end) {
  const path: Point[] = []
  const n = Math.ceil((b - a) / 2.65)
  for (let i = 0; i <= n; i++) {
    const z = a + ((b - a) * i) / n
    path.push([x(z) + off, z])
  }
  return path
}
// Keep the median continuous at the T. Leave the separate eastern opening
// as a short verge break only. There is no through street in this graph.
export const lower = run(south, 3.99),
  upper = run(north, -4.06)
// The 10 m Pinard end cap in the v18 graph extends past the southbound
// axis. Ease the lower curb around its tip without closing the island.
for (const point of lower) {
  const q = Math.max(0, 1 - ((point[1] - 1123.66) / 6.3) ** 2)
  point[0] += 1.63 * q * q
}
const nw = run(south, -4, start, 1112),
  sw = run(south, -4, 1140)
nw.push([south(1115) - 4.4, 1115], [south(1117) - 5.4, 1117], [south(1118) - 6.6, 1118])
sw.unshift([south(1135) - 6.1, 1135], [south(1137) - 4.75, 1137], [south(1139) - 4.14, 1139])
const ne = run(north, 4.06, start, 1246),
  se = run(north, 4.06, 1278)
ne.push([1972.14, 1248], [1973.0, 1250], [1974.72, 1252], [1977.2, 1253.3])
se.unshift([1977.6, 1271.3], [1975.2, 1272.6], [1973.4, 1274.5], [1972.5, 1276.2])
export const westWalk = [nw, sw],
  eastWalk = [ne, se]
export const curbs = [lower, upper, ...westWalk, ...eastWalk]

type Tree = { x: number; z: number; h: number; w: number; color: string }
export const grove: Tree[] = []
function tree(x: number, z: number, h: number, w: number, color: string) {
  grove.push({ x, z, h, w, color })
}
// Sample the irregular ash groups behind the high walk, leaving the
// breaks on either side of 1118 and the gaps at the surveyed lamps.
for (const [z, h] of [
  [1012, 6.4],
  [1017, 6.2],
  [1031, 5.8],
  [1036, 7.6],
  [1043, 8.3],
  [1047, 8.6],
  [1052, 8.1],
  [1057, 5.6],
  [1061, 5.8],
  [1065, 6.2],
  [1070, 5.5],
  [1074, 6.3],
  [1078, 6.6],
  [1086, 6.4],
  [1091, 6.1],
  [1096, 5.8],
  [1118, 6.6],
  [1134, 6.1],
  [1139, 5.9],
  [1144, 6.4],
  [1152, 6.1],
  [1157, 6.9],
  [1162, 7.4],
  [1167, 7.5],
  [1175, 7.2],
  [1179, 6.5],
  [1183, 5.1],
  [1187, 5.8],
  [1192, 5.4],
  [1196, 6.2],
  [1201, 6.9],
  [1207, 5.7],
  [1211, 5.6],
  [1220, 4.7],
  [1225, 4.2],
  [1230, 4.1],
  [1235, 3.8],
  [1239, 3.4],
])
  tree(north(z) + 6.94 + 0.29 * Math.cos(z), z, h, Math.min(5.4, h * 0.77), z % 3 ? '#e3ecde' : '#bcdce9')

// Pepper and oak canopy in the narrowing end. Keep the existing tall
// crowns at Pinard. Fill the myoporum groups, then the southern oaks.
for (const [z, t, h, w] of [
  [1019, 0.48, 7.3, 5.3],
  [1025, 0.54, 7.9, 6.8],
  [1031, 0.44, 7.3, 6.4],
  [1036, 0.52, 8.1, 6.8],
  [1042, 0.63, 7.1, 6.1],
  [1046, 0.41, 7, 6],
  [1052, 0.58, 7.6, 7.3],
  [1058, 0.63, 7.8, 7.4],
  [1063, 0.42, 6.7, 6],
  [1071, 0.59, 8.8, 8.9],
  [1082, 0.42, 7.1, 6.2],
  [1086, 0.66, 7.4, 6.4],
  [1092, 0.51, 7.9, 6.9],
  [1097, 0.69, 8.2, 7],
  [1101, 0.37, 7.6, 6.2],
  [1184, 0.71, 5.8, 4.3],
  [1191, 0.73, 6.2, 4.8],
  [1196, 0.65, 5.1, 4.4],
  [1202, 0.74, 5.7, 4.2],
  [1213, 0.71, 5.4, 4.8],
  [1220, 0.64, 5.2, 4.8],
  [1237, 0.63, 7.5, 6.6],
  [1266, 0.6, 7, 6.4],
  [1274, 0.48, 6.6, 5.4],
]) {
  // Pull the off-centre groups in as the two game lanes squeeze together.
  const span = north(z) - south(z)
  const u = span * (0.5 + (t - 0.5) * (z > 1180 ? 0.69 : 0.36))
  const width = Math.min(w, (Math.min(u, span - u) - 3.97) * 1.57)
  tree(south(z) + u, z, h, width, z > 1180 && z < 1225 ? '#b3cecf' : '#d5e8ce')
}

// Crape myrtle groups west of the walk. Leave Pinard's corners open.
for (const z of [
  1013, 1022, 1027, 1034, 1038, 1045, 1053, 1058, 1070, 1087, 1092, 1096, 1103, 1108, 1152, 1158, 1163, 1167,
  1171, 1175, 1179, 1182, 1187, 1192, 1196, 1202, 1223, 1232, 1244, 1255, 1261, 1265,
]) {
  const h = z > 1220 ? 3.3 : 4.8 + 0.73 * Math.sin(z)
  tree(south(z) - 7.9 - 0.35 * Math.sin(3 * z), z, h, h * 0.76, z % 2 ? '#f1bb9d' : '#ecd0a2')
}

// Selected 2020 3DEP peaks up the east bank, rounded to metres. Keep
// the staggered rows and the low notch behind the eastern opening.
for (const [x, z, h] of [
  [1953, 1012, 6.3],
  [1964, 1014, 5.7],
  [1957, 1017, 7.6],
  [1952, 1023, 5.3],
  [1964, 1025, 6.7],
  [1957, 1028, 6.1],
  [1968, 1030, 6.5],
  [1960, 1034, 7.7],
  [1965, 1039, 6.2],
  [1955, 1039, 6.7],
  [1961, 1044, 6.5],
  [1971, 1045, 6.5],
  [1965, 1052, 6.6],
  [1970, 1057, 7.6],
  [1957, 1057, 6.6],
  [1963, 1062, 5.6],
  [1954, 1062, 3.7],
  [1973, 1063, 4.4],
  [1957, 1067, 5.8],
  [1968, 1069, 6.4],
  [1961, 1072, 6.5],
  [1973, 1074, 6.8],
  [1956, 1077, 6.9],
  [1968, 1079, 6.4],
  [1978, 1081, 6.0],
  [1972, 1083, 5.8],
  [1959, 1084, 6.7],
  [1977, 1090, 7.6],
  [1966, 1091, 6.5],
  [1971, 1095, 6.7],
  [1965, 1100, 6.3],
  [1975, 1100, 5.5],
  [1969, 1106, 6.7],
  [1981, 1109, 6.5],
  [1972, 1111, 4.6],
  [1968, 1116, 6.2],
  [1979, 1119, 6.4],
  [1971, 1122, 7.2],
  [1985, 1125, 7.0],
  [1977, 1129, 7.4],
  [1988, 1130, 6.7],
  [1970, 1135, 6.2],
  [1980, 1136, 5.9],
  [1975, 1140, 6.3],
  [1984, 1142, 7.0],
  [1991, 1146, 8.8],
  [1981, 1147, 7.2],
  [1972, 1150, 8.3],
  [1984, 1153, 8.1],
  [1979, 1156, 9.3],
  [1988, 1159, 7.5],
  [1973, 1161, 10.2],
  [1984, 1165, 6.3],
  [1977, 1169, 6.0],
  [1990, 1170, 6.3],
  [1982, 1172, 7.9],
  [1994, 1175, 6.1],
  [1977, 1178, 7.3],
  [1988, 1178, 8.0],
  [1982, 1183, 7.4],
  [1993, 1184, 6.8],
  [1987, 1189, 6.0],
  [1999, 1190, 7.6],
  [1991, 1196, 4.4],
  [1986, 1200, 7.8],
  [1996, 1201, 5.0],
  [1979, 1205, 6.0],
  [1991, 1206, 6.2],
  [1985, 1211, 6.8],
  [1996, 1212, 5.5],
  [1983, 1219, 5.5],
  [1994, 1221, 4.0],
  [1988, 1226, 5.3],
  [1998, 1226, 4.9],
  [1981, 1230, 5.6],
  [1993, 1232, 4.9],
  [1989, 1237, 5.2],
  [1996, 1239, 5.6],
])
  tree(x, z, h, Math.min(6.6, h * 0.98), ['#b9c593', '#ddc592', '#bcd1af'][z % 3])
