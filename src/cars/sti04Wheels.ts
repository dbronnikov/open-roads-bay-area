import type { Wheel } from './wheels'

// US MY04 17 × 7.5 BBS. Ten individual spokes curve back into the lip.
// The five sockets sit in alternate gaps, on the early 100 mm bolt circle.
export const sti04Wheels: Wheel = {
  inches: 17, mm: 225, count: 10,
  face: 0xe8b65b, shoulder: 0xae762f, caliper: 0xe89628,
  hardware: [100, 326, 316], dish: [0.024, 0.024],
  camber: [0.5, 1 + 40 / 60], // Subaru FS-2 front, RS-2 rear
  shape: [
    [0.264, 0.072, 0],
    [0.315, 0.077, 0],
    [0.394, 0.062, 0],
    [0.534, 0.050, 0],
    [0.762, 0.044, 0],
    [0.881, 0.047, 0],
    [0.930, 0.063, 0],
    [0.962, 0.085, 0],
  ],
  center(wheel, hub, { Satin, Metal }) {
    // The valve projects through the barrel in the gap between spokes.
    const valve = Math.PI * 0.9
    const vy = 0.209 * Math.cos(valve), vz = 0.209 * Math.sin(valve)
    wheel.turn([[hub + 0.021, 0.003], [hub + 0.020, 0.0065], [hub + 0.010, 0.008]],
      0x2a2730, Satin, 10, vy, vz)
    wheel.turn([[hub + 0.028, 0], [hub + 0.028, 0.0035], [hub + 0.019, 0.004]],
      0xbdbaba, Metal, 8, vy, vz)
    for (let i = 0; i < 5; i++) {
      const a = Math.PI * (0.1 + 0.4 * i)
      const y = 0.05 * Math.cos(a), z = 0.05 * Math.sin(a)
      wheel.turn([[hub + 0.004, 0.008], [hub + 0.005, 0.0145], [hub, 0.016]], 0x493221, Satin, 12, y, z)
      wheel.turn([[hub + 0.013, 0], [hub + 0.013, 0.008], [hub + 0.011, 0.011],
        [hub + 0.003, 0.011]], 0xd7d6d2, Metal, 6, y, z)
    }
    wheel.turn([[hub + 0.006, 0], [hub + 0.006, 0.027]], 0x10101c, Satin, 32)
    wheel.turn([[hub + 0.006, 0.026], [hub + 0.007, 0.028], [hub, 0.031]], 0xe6c68a, Metal, 32)

    // Inlaid BBS monogram. The small reliefs share the rotating draw.
    function bar(x: number, y: number, w: number, h: number) {
      wheel.strip(2, 2, (i, j) => {
        const up = y + h * i
        return [hub + 0.007, up / 1000, -(x + w * j + up * 0.20) / 1000]
      }, 0xf2e8d9, Satin)
    }
    for (const x of [-20, -6, 8]) {
      for (const y of [-7, -1.5, 4]) bar(x, y, 12, 3)
      bar(x, 1.5, 3.7, 2.5)
      bar(x + 8.3, -4, 3.7, 2.5)
      if (x !== 8) {
        bar(x + 8.3, 1.5, 3.7, 2.5)
        bar(x, -4, 3.7, 2.5)
      }
    }
  },
}
