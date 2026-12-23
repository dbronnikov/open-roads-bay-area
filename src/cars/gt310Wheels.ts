import type { Wheel } from './wheels'

// 997.2 GT3. Titanium metallic, twin spokes and a single central fastener
// (no bolt circle). The 12J rear wheel has more dish than the 8.5J front.
// Use the manual's 1°30' inward lean on both axles, measured from vertical.
export const gt310Wheels: Wheel = {
  inches: 19, mm: 235, rear: 305, count: 5, pair: true,
  face: 0xbabbbc, shoulder: 0x797c83, caliper: 0xf02619,
  hardware: [0, 380, 350], drilled: true,
  camber: [1.5, 1.5], dish: [0.023, 0.046],
  shape: [
    [0.246, 0.078, 0.078],
    [0.298, 0.071, 0.071],
    [0.349, 0.063, 0.072],
    [0.434, 0.057, 0.089],
    [0.639, 0.052, 0.135],
    [0.832, 0.051, 0.177],
    [0.900, 0.055, 0.192],
    [0.939, 0.077, 0.199],
  ],
  center(wheel, hub, { Satin, Metal }) {
    // A single toothed nut and its dark outer annulus in place of lug nuts.
    wheel.turn([[hub + 0.008, 0.034], [hub + 0.009, 0.048], [hub + 0.006, 0.052],
      [hub + 0.001, 0.054]], 0x252a35, Satin, 48)
    wheel.turn([[hub + 0.006, 0.052], [hub + 0.005, 0.053],
      [hub + 0.001, 0.056]], 0xa9acb2, Metal, 48)
    wheel.strip(4, 24, (i, j) => {
      const r = [0.023, 0.03, 0.036, 0.036][i] + (i >= 2 && j % 2 ? 0.005 : 0)
      const a = Math.PI * j / 12
      return [hub + [0.016, 0.017, 0.015, 0.008][i], r * Math.cos(a), r * Math.sin(a)]
    }, 0x343946, Metal, true)
    wheel.turn([[hub + 0.017, 0], [hub + 0.017, 0.023], [hub + 0.015, 0.025]], 0xdadce3, Satin, 32)
    for (let i = 0; i < 24; i++) {
      const a = i * Math.PI / 12
      wheel.strip(2, 2, (u, v) => {
        const r = 0.042 + u * (i % 3 ? 0.003 : 0.005), t = a + v * 0.035
        return [hub + 0.01, r * Math.cos(t), r * Math.sin(t)]
      }, 0xa2a9b5, Satin)
    }

    // Small dark GT3 lettering on the circular silver insert.
    function bar(x: number, y: number, w: number, h: number) {
      wheel.strip(2, 2, (i, j) => {
        const up = y + h * i
        return [hub + 0.018, up / 1000, -(x + w * j + up * 0.21) / 1000]
      }, 0x15171e, Satin)
    }
    bar(-17, -3, 3, 6)
    bar(-17, 3, 10.5, 2.5)
    bar(-17, -5.5, 10.5, 2.5)
    bar(-9, -3, 2.5, 2)
    bar(-12, -1, 5.5, 2)
    bar(-5, 3, 10.5, 2.5)
    bar(-1.5, -5.5, 3, 8.5)
    for (const y of [-5.5, -1.25, 3]) bar(7, y, 10, 2.5)
    for (const y of [-3, 1.25]) bar(14, y, 3, 1.75)
  },
}
