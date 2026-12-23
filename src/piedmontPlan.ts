// Metres from the split at OSM node 65464406, north along Piedmont.
// s increases toward Cropley, u to the driver's right. Fit the 2020
// Santa Clara lidar and San José ROW inventory to the two v17 lanes.
export const sin = 0.449,
  cos = Math.sqrt(1 - sin * sin)
export const origin = [2542.11, 2298.74] as const
export const world = (s: number, u: number): [number, number] => [
  origin[0] - s * sin + u * cos,
  origin[1] - s * cos - u * sin,
]

// Young Texas red and cork oaks behind the west sidewalk. Retain gaps
// for the game's working aprons, including where field positions differ.
export const oaks = [
  [-34.6, -11.3, 1.83, 0.61],
  [-29.5, -12.1, 1.83, 0.61],
  [-16.9, -12.6, 3.05, 0.91],
  [-2.8, -12.8, 3.05, 0.61],
  [5.2, -13.25, 2.44, 0.31],
  [16.8, -14.1, 3.05, 0.61],
  [26.3, -14.4, 3.66, 0.61],
  [52.5, -15.3, 2.13, 0.61],
  [61.4, -15.7, 1.83, 0.61],
  [91.2, -18.5, 4.57, 3.66], // holm oak
]

// Paperbarks in five distinct groups, including the close multi-stem
// planting. The divided carriageways bend west above station 90.
export const paperbarks = [
  [18.3, -0.38, 6.1, 4.57],
  [21.3, -0.06, 4.57, 2.74],
  [32.2, 0.12, 6.1, 4.57],
  [33.9, -1.15, 6.1, 4.57],
  [36.7, -0.5, 6.1, 4.57],
  [42.3, 0.02, 6.1, 4.57],
  [43.8, -0.85, 6.1, 4.57],
  [46.2, -0.61, 6.1, 4.57],
  [49.2, 0, 6.1, 4.57],
  [78.4, -1.85, 6.1, 4.57],
  [88.8, -1.72, 6.1, 4.42],
]

// Upper returns, set back from the walks. The tall southwest group
// predates the young street inventory. Keep the old silhouette inland.
export const backdrop = [
  [-33.65, -17.3, 11.7, 8.45],
  [-19.5, -15.65, 5, 3.65],
  [-33.6, 14.3, 5.8, 8.4],
  [-21.87, 13.7, 9.2, 6.8],
  [17.3, -19.2, 4.5, 6.8],
  [35.2, -19.2, 5.1, 7.1],
  [44.3, -18.9, 5, 7.6],
  [27.1, 16.5, 3.8, 4.2],
  [44.6, 19, 6.1, 7.3],
  [72.1, -18.8, 6.1, 5.2],
  [83.2, 14.8, 11.5, 13.7],
  [97.8, -23.2, 7.62, 11.9],
  [102.2, -18.1, 4.57, 4.57],
]

// Surveyed 25–29 ft steel poles with 8 ft arms. Do not infer the
// height of the untagged east pole. Shift to clear simulated aprons.
export const lights = [
  [-3.1, -10.7],
  [42.3, -11.8],
  [62.2, 13.4],
  [101.9, -14.4],
  [105.5, 12.9],
]

// West fence with a low retaining base, east garden walls interrupted
// by the garage aprons. Each run is [s0,u0,s1,u1,visible base height].
export const walls = [
  [-37.7, -14.2, -29.5, -14.1, 0.28],
  [-21.35, -14.1, -11.05, -14.1, 0.32],
  [-2.6, -14.4, 6.6, -14.8, 0.36],
  [14.9, -15.1, 50.8, -16.9, 0.43],
  [50.8, -16.9, 64.25, -17, 0.41],
  [14.1, 17.2, 19, 15.55, 0.84],
  [19, 15.55, 29.85, 15.65, 0.84],
  [38, 16, 43.8, 16.15, 0.72],
  [62.6, 16.1, 70.7, 16.2, 0.46],
]

// Surveyed breaks between hardscape and mulch. Width varies separately
// from the lane separation. Narrow the leading point to clear both paths.
export const island = [
  [9.8, -0.3, 0.19],
  [11, -0.35, 0.68],
  [16.8, -0.5, 1],
  [24.3, -0.6, 1.2],
  [31.3, -0.6, 1.4],
  [49.3, -0.74, 1.68],
  [60, -1.83, 0.82],
  [63.1, -2, 0.7],
  [69.3, -2.05, 0.71],
  [81.3, -2.1, 0.72],
  [87.5, -2.2, 0.78],
  [92.5, -2.4, 0.79],
  [105.8, -3.45, 0.75],
  [114.9, -4.4, 0.7],
  [123.8, -5.15, 0.67],
]
export const beds = [
  [16.8, 24.3],
  [31.3, 63.1],
  [69.3, 81.3],
  [87.5, 92.5],
  [105.8, 114.9],
]

// Short runs of low planting across the open soil at the island and
// guard rail. Approximate ground cover, interleaved with bare patches.
export const shrubs = [
  [18.4, -0.22, 0.52],
  [19.2, -0.57, 0.41],
  [21.7, -0.28, 0.64],
  [22.7, -0.51, 0.45],
  [33.5, 0.07, 0.54],
  [34.2, -0.39, 0.45],
  [35.8, -0.92, 0.67],
  [36.9, -1.25, 0.6],
  [42.5, -1.35, 0.75],
  [43.6, -0.25, 0.52],
  [45.2, -0.22, 0.57],
  [46.3, -1.15, 0.61],
  [71.1, -2.13, 0.38],
  [72.1, -2, 0.45],
  [78.8, -2.11, 0.34],
  [89.6, -2.32, 0.45],
  [15.2, 15.83, 0.46],
  [17.2, 14.67, 0.53],
  [19.3, 14.47, 0.6],
  [24.3, 14.5, 0.54],
  [25.5, 14.62, 0.69],
  [26.9, 14.5, 0.64],
  [28.3, 14.67, 0.45],
  [46.2, 16.4, 0.82],
  [48.6, 16.1, 1.04],
  [50.4, 16.6, 1.12],
  [52.3, 16.2, 0.95],
  [63.8, 15.2, 0.62],
  [65.1, 15.1, 0.76],
  [67.2, 15.1, 0.65],
  [69.6, -16, 0.65],
  [70.9, -16.3, 0.9],
  [72.8, -15.98, 0.86],
  [88.9, -16.65, 0.8],
  [92.8, -17.2, 1.2],
  [95.8, -17, 1.5],
  [97.9, -18.1, 1.24],
]
