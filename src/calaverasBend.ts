// Calaveras Road above the lower cut, Sierra stations 784–884. Fitted
// to April 2020 Santa Clara 3DEP crown peaks, not a census of stems.
// X, Z, horizontal scale, height scale, depth, yaw, tint. The mesh
// maxima are off axis. Place each root back from its measured peak.
const bend = [
  ['oak1', 1681.34, -683.51, 13.71, 11.98, 10.25, 5.89, 0.35],
  ['oak0', 1683.05, -693.63, 14.34, 13.76, 7.42, 6.02, 0.52],
  ['oak0', 1684.95, -702.13, 13.63, 12.93, 9.58, 6.02, 0.26],
  ['oak0', 1663.30, -706.40, 11.34, 13.46, 10.48, 2.62, 0.66],
  ['oak1', 1691.17, -711.86, 14.92, 16.86, 6.91, 0.52, 0.48],
  ['oak0', 1694.08, -716.96, 14.96, 14.07, 7.33, 3.67, 0.44],
  ['oak1', 1665.62, -730.22, 10.41, 13.38, 6.67, 3.53, 0.55],
  ['oak1', 1693.91, -724.91, 14.23, 13.64, 9.00, 0, 0.31],
  ['oak0', 1697.81, -730.49, 13.26, 14.79, 9.33, 3.67, 0.43],
  ['oak1', 1703.20, -744.36, 12.36, 16.69, 9.42, 0.79, 0.44],
  ['bendOak', 1685.92, -764.54, 16, 20.73, 16, 0, 0.46],
  ['oak0', 1708.28, -749.20, 15.89, 15.10, 13.49, 0.26, 0.39],
] as const

export function bendOaks(
  u: number,
  v: number,
  tile: number,
  place: (kind: string, x: number, z: number, w: number, h: number, d: number, yaw: number, tint: number) => void,
) {
  for (const [kind, x, z, w, h, d, yaw, tint] of bend) {
    if (x >= u && z >= v && x < u + tile && z < v + tile) place(kind, x, z, w, h, d, yaw, tint)
  }
}

// Restrict replacement to the two banks. Retain ground cover, secondary
// shrubs and the distant hillside. Run after the normal seeded draws.
export function outsideBend({ kind, x, z }: { kind: string; x: number; z: number }) {
  if (kind !== 'oak0' && kind !== 'oak1') return true
  const across = x - 1674 + 0.32 * (z + 711)
  return z < -767 || z > -674 || across < -18 || across > 23
}
