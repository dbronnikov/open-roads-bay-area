// Original channel model, in game metres. Source notes and seasonal
// assumptions are recorded in public/data/berryessa.manifest.json.
import * as T from 'three'
import type { Terrain } from './map'
import type { Batches } from './batch'
import type { Block } from './storefronts'
import { axis, bridgeAt, bridges, clearance, north, section, south } from './berryessaPlan'

type Vec = [number, number, number]
const mix = T.MathUtils.lerp, smooth = T.MathUtils.smoothstep
const color = (hex: number) => new T.Color(hex)

// Use metres for the grain so sand, gravel and water stay in register
// across cell boundaries. One material for the whole reach.
function sediment() {
  const noise = new Uint8Array(128 * 128)
  let seed = 40170
  for (let i = 0; i < noise.length; i++) noise[i] = (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) >>> 24
  const tex = new T.DataTexture(noise, 128, 128, T.RedFormat)
  tex.magFilter = T.LinearFilter
  tex.minFilter = T.LinearMipMapLinearFilter
  tex.generateMipmaps = true
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.needsUpdate = true
  return new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: {
      pattern: { value: tex }, fogColor: { value: color(0xbc95b2) },
      limits: { value: new T.Vector2(north, south) }, soil: { value: color(0x405458) },
    },
    vertexShader: `
      attribute vec4 pigment;
      varying vec4 tint;
      varying vec3 wp;
      void main() {
        tint = pigment;
        wp = (modelMatrix * vec4(position, 1.)).xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.);
      }`,
    fragmentShader: `
      varying vec4 tint;
      varying vec3 wp;
      uniform sampler2D pattern;
      uniform vec3 fogColor, soil;
      uniform vec2 limits;
      float noiseAt(vec2 uv) { return texture2D(pattern, uv).r - .5; }
      void main() {
        vec2 st = mat2(.976, .218, -.218, .976) * wp.xz;
        float fine = noiseAt(st * .31), gravel = noiseAt(st * .064);
        float mottling = noiseAt(st * vec2(.022, .006));
        vec3 col = tint.rgb * (1. + fine * .67 + gravel * .32 + mottling * .24);
        vec3 eye = cameraPosition - wp;
        if(tint.a < -.01) {
          // Pale aggregate joints and coarse grouted stone in the bridge apron.
          float stone = noiseAt(st * .024 + vec2(fine,gravel)*.003);
          col *= 1. + (-tint.a) * (.82 * stone + .36 * (1. - smoothstep(.008,.06,abs(stone))));
        }
        if(tint.a > .5) {
          // A shallow wet-season thread. Reflections break up across
          // small riffles and fall into shadow as the bed enters a span.
          float wave = noiseAt(st * vec2(.048, .27)) + .5 * gravel;
          float fresnel = pow(1. - abs(normalize(eye).y), 3.);
          vec3 sky = mix(vec3(.29,.39,.51), vec3(.91,.47,.35), smoothstep(-.65,.35,-normalize(eye).x));
          col += tint.g * (sky * (.52 + 3.3 * fresnel + wave * 2.3) + 1.35 * smoothstep(.29,.53,wave));
        }
        float end = min(wp.z - limits.x, limits.y - wp.z);
        col = mix(soil * (1. + gravel * .25), col, smoothstep(7., 36., end + 6. * mottling));
        gl_FragColor = vec4(mix(col, fogColor, 1. - exp(-dot(eye,eye)*.000007)), 1.);
        #include <colorspace_fragment>
      }`,
  })
}

function channel(batch: Batches, map: Terrain) {
  const material = sediment()
  // Separate short sections share exact edge rows and follow the city's
  // ordinary visibility cells. No per-frame water simulation or downloads.
  for (let start = north; start < south; start += 100) {
    const mid = start + 50, cx = axis(mid)
    const verts: number[] = [], colors: number[] = [], indices: number[] = []
    let seed = start * 509
    const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
    const vertex = ([x, y, z]: Vec, c: T.Color, surface = 0) => {
      verts.push(x - cx, y, z - mid)
      colors.push(c.r, c.g, c.b, surface)
      return verts.length / 3 - 1
    }
    let prev: number[] = []
    for (let z = start; z <= start + 100; z++) {
      const x = axis(z), slope = (axis(z + 3) - axis(z - 3)) / 6
      const cos = 1 / Math.hypot(slope, 1), sin = slope * cos
      const { bed, half, lip, depth } = section(z)
      const end = Math.min(z - north, south - z)
      const offset = (u: number, h: number): Vec => [x + cos * u, h, z - sin * u]
      const b = bridgeAt(z)
      const separation = clearance(x, z)
      const apron = 1 - smooth(separation, .2, 3.2)
      const pier = (b.x - x) * b.c + (z - b.z) * b.s
      const thread = mix(.27 * Math.sin(z * .19) + .19 * Math.sin(z * .06), pier, apron)
      const wet = (.63 + .18 * Math.sin(.38 * z) + .12 * Math.sin(.79 * z) + .11 * Math.sin(z * 2.24)) * half / 1.829
      const row: number[] = []
      const shade = .32 + .68 * smooth(separation, -1, 4)
      const daylight = smooth(separation, .4, 5)
      const blend = smooth(end, 0, 21)
      // Each side is built from the low-water edge to the outer shoulder.
      for (const side of [-1, 1]) {
        const bank: number[] = []
        const line = (u: number, h: number, tint: number, water = false) => {
          const p = offset(side * u, bed + h)
          const dist = clearance(p[0], p[2])
          const soil = map.height(p[0], p[2])
          const crown = smooth(u, lip - .2, lip + 4)
          const edge = smooth(u, lip + 4.8, lip + 6.4)
          // Tuck both outer seams into unmodified terrain. Seat the
          // aggregate paths below the sidewalk at the abutments.
          p[1] = mix(p[1], soil + .17, crown) - edge * .47
          if (dist < 2.5) p[1] = Math.min(p[1], soil - .19 + .3 * smooth(dist, 0, 2.5))
          p[1] = mix(soil - .36, p[1], blend)
          const tone = color(tint).multiplyScalar(shade * (water ? 1 : (.91 + .07 * Math.sin(.7 * z + u))))
          const grout = apron * (1 - smooth(u, lip - .5, lip))
          if (!water) tone.lerp(color(0x786f70).multiplyScalar(shade), grout)
          bank.push(vertex(p, tone, water ? 1 : -grout))
        }
        const run = Math.max(.16, Math.min(half - .22, wet + thread * side + .1 * Math.sin(z * 1.52 + side)))
        line(run, .058, 0x255067, true)
        line(run, .058, 0x3f3936)
        line(run + .12, .083, 0x695550)
        line(half, .09, 0x98765c)
        const light = side === -1
        line(half + .45, .27, light ? 0x9b764c : 0x73634d)
        line(half + depth, depth / 2, light ? 0xc89d66 : 0x98805c)
        line(lip - .45, depth - .22, light ? 0xc2a069 : 0xa48761)
        line(lip, depth, 0x948254)
        line(lip + .27, depth, 0x918475)
        line(lip + 1.6, depth, 0xb7aa98)
        line(lip + 1.96, depth, 0xa29888)
        line(lip + 3.5, depth, 0xb6aa98)
        line(lip + 4.05, depth, 0xa5998a)
        line(lip + 5.48, depth, 0xb2a695)
        line(lip + 5.67, depth, 0x817453)
        line(lip + 6.4, depth, 0x5e6548)
        if (side < 0) row.push(...bank.reverse())
        else row.push(...bank)

        if (daylight * blend < .95 || z === start + 100) continue
        // Coarse gravels at the toe, then intermittent low grass clumps.
        // Use small faceted solids so close views have real parallax.
        for (let j = 0; j < 4; j++) {
          const d = run - .07 + rand() ** 1.4 * (half - run + .12)
          const [u, h, v] = offset(side * d, bed + .064)
          const a = .038 + rand() ** 3 * .14, b = a * (.55 + rand() * .52), t = v + rand()
          const c = color([0x665853, 0x97857a, 0x9e866e, 0x756658][j])
          const apex = vertex([u - a * .2, h + a * .83, t], c)
          for (const [dx, dz] of [[a, 0], [0, b], [-a, 0], [0, -b]])
            vertex([u + dx, h - .02, t + dz], c.clone().multiplyScalar(.47))
          for (let k = 0; k < 4; k++) indices.push(apex, apex + 1 + k, apex + 1 + (k + 1) % 4)
        }
        const patches = .58 + .37 * Math.sin(.12 * z + side) + .33 * Math.cos(.7 * z)
        for (let j = 0; j < patches * 4; j++) {
          const d = half + .44 + rand() ** 2 * (lip - half - .8)
          const [u, h, v] = offset(side * d, bed + (d - half) / 2 - .052)
          const t = v + rand() * .8
          const c = color(d < half + 1.2 ? 0x969346 : 0xc09a53)
          const base = c.clone().multiplyScalar(.26)
          for (let k = 0; k < 6; k++) {
            const dx = (rand() - .5) * .38, dz = (rand() - .5) * .41
            const a = vertex([u + dx * .32, h, t + dz * .4], base)
            vertex([u + dx * .32 + .06, h, t + dz * .4 + .03], base)
            vertex([u + dx, h + .12 + rand() * .32, t + dz], c)
            indices.push(a, a + 1, a + 2)
          }
        }
      }
      if (prev.length)
        for (let i = 1; i < row.length; i++) {
          if (i === row.length / 2 - 1 || i === row.length / 2 + 1) continue // duplicate shoreline vertices
          indices.push(prev[i - 1], row[i - 1], row[i], prev[i - 1], row[i], prev[i])
        }
      prev = row
    }
    const geometry = new T.BufferGeometry()
    geometry.setAttribute('position', new T.Float32BufferAttribute(verts, 3))
    geometry.setAttribute('pigment', new T.Float32BufferAttribute(colors, 4))
    geometry.setIndex(indices)
    const mesh = new T.Mesh(geometry, material)
    mesh.name = 'Berryessa Creek • ' + start
    mesh.position.set(cx, 0, mid)
    batch.attach(mesh)
  }
}

function meshFence() {
  const tile = document.createElement('canvas')
  tile.width = tile.height = 64
  const g = tile.getContext('2d')!
  g.strokeStyle = '#9c9996'
  g.lineWidth = 4.2
  g.moveTo(0, 0)
  g.lineTo(64, 64)
  g.moveTo(64, 0)
  g.lineTo(0, 64)
  g.stroke()
  const map = new T.CanvasTexture(tile)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.colorSpace = T.SRGBColorSpace
  return new T.MeshBasicMaterial({ map, side: T.DoubleSide, alphaTest: .32 })
}

function crossing(batch: Batches, map: Terrain, block: Block, b: typeof bridges[number], fence: T.Material) {
  const { x, z, yaw, c, s, span, edge } = b
  const at = (u: number, v: number, h = 0): Vec => {
    const a = x + c * u + s * v, t = z - s * u + c * v
    return [a, map.height(a, t) + h, t]
  }
  const y = map.height(x, z)
  const add = batch.frame(x, y, z, yaw)
  const concrete = '#bcb5ad', foot = '#736e76', zinc = '#888797', cap = '#d9cfc0'
  // The road texture and driving surface still come from ground.ts.
  // This is the soffit, interior wall pier and two end bearings.
  add('box', 0, -.51, 0, span, .64, edge * 2, foot)
  add('box', 0, -2.1, 0, .305, 3.5, edge * 2 - .48, '#70676b')
  add('box', 0, -.93, 0, .71, .32, edge * 2 - .25, '#5b5660')
  for (const side of [-1, 1]) {
    add('box', side * (span / 2 - .18), -1.92, 0, .54, 3.46, edge * 2 + .06, '#847b77')
    add('box', side * (span / 2 - .36), -.73, 0, .82, .4, edge * 2 + .14, '#78717b')
    const v = side * (edge - .17)
    const [bx, , bz] = at(0, v)
    block(bx, bz, span + .8, .4, yaw)
    // Short, separately seated curb panels follow the existing road crown.
    const n = 10, step = span / n
    for (let i = 0; i < n; i++) {
      const u = (i + .5) * step - span / 2
      const h = at(u, v)[1] - y
      add('box', u, h - .21, v, step + .015, .97, .37, concrete)
      add('box', u, h + .29, v, step - .012, .075, .41, cap)
      add('box', u, h - .59, v + side * .07, step, .105, .38, '#746771')
      add('box', u, h + .049, v - side * .92, step - .016, .165, 1.56, '#b7b0b3')
      add('box', u, h + .072, v - side * 1.75, step - .01, .18, .135, cap)
      for (const lift of [.53, .77, 1.04]) {
        const a = at(u - step / 2, v, lift), d = at(u + step / 2, v, lift)
        batch.beam(a, d, lift === 1.04 ? .113 : .066, lift === 1.04 ? cap : zinc)
      }
    }
    for (let i = 0; i <= n; i++) {
      const u = i * step - span / 2, h = at(u, v)[1] - y
      if (i === 0 || i === n) {
        add('box', u, h + .32, v, .71, 1.44, .47, concrete)
        add('box', u, h + 1.06, v, .77, .115, .53, cap)
        add('box', u, h + .64, v - side * .24, .18, .09, .02, '#ffd27a', 0, true)
      } else {
        add('box', u, h + .68, v, .105, .83, .128, zinc)
        add('box', u, h + .365, v, .19, .12, .2, foot)
      }
    }
    // Paired maintenance gates. Wire mesh is drawn once per panel, at a
    // real-world pitch. Keep the pedestrian opening on the NW corner.
    for (const bank of [-1, 1]) {
      const gateZ = (edge + 7.62) * side
      const centerZ = z + c * gateZ
      const centerU = (axis(centerZ) - x - s * gateZ) / c
      const lip = section(centerZ).lip
      const narrow = b === bridges[1] && side < 0 && bank < 0
      const width = narrow ? 4.27 : 5.49
      const gateU = centerU + bank * (lip + width * .5)
      const [a, , t] = at(gateU, gateZ)
      const grade = map.height(a, t) + .17
      const frame = batch.frame(a, grade, t, yaw)
      for (const hand of [-1, 1]) {
        const g = hand * width / 2
        frame('cylinder', g, .52, 0, .114, 2.71, .114, foot)
        frame('cylinder', g, 1.9, 0, .142, .071, .142, cap)
        frame('box', hand * .052, .965, 0, .058, 1.67, .056, zinc)
        for (const level of [.147, 1.78]) frame('box', g * .5, level, 0, width * .5, .061, .059, zinc)
        batch.beam([a + g * c, grade + .16, t - g * s], [a, grade + 1.77, t], .047, zinc)
      }
      frame('box', .02, .95, 0, .19, .11, .09, '#493f46')
      const panel = new T.PlaneGeometry(width, 1.62), uv = panel.attributes.uv
      for (let i = 0; i < 4; i++) uv.setXY(i, uv.getX(i) * width / .14, uv.getY(i) * 11.6)
      const mesh = new T.Mesh(panel, fence)
      mesh.position.set(a, grade + .96, t)
      mesh.rotation.y = yaw
      batch.attach(mesh)
      block(a, t, width, .12, yaw)
      // Short returns from the inner gatepost toward the bridge ends.
      const u1 = gateU - bank * width * .5, u2 = bank * (span / 2 + .2)
      for (const lift of [.19, 1.78]) {
        const [ax, , az] = at(u1, gateZ)
        batch.beam([ax, grade + lift, az], at(u2, v, lift), .054, zinc)
      }
      for (const f of [.33, .66, 1]) {
        const k = mix(u1, u2, f), q = mix(gateZ, v, f)
        add('cylinder', k, mix(grade, at(u2, v)[1], f) - y + .69, q, .073, 2.28, .073, zinc)
      }
    }
  }
  // Upstream pipe beneath the south fascia of Yosemite Drive.
  if (b === bridges[1]) {
    const pipe = (u: number): Vec => [x + c * u + (edge + .27) * s, y - .51, z - s * u + (edge + .27) * c]
    batch.beam(pipe(-10.55), pipe(10.55), .37, '#879090')
    for (let i = -9; i <= 9; i += 3) {
      add('box', i, -.5, edge + .1, .135, .16, .57, foot)
      batch.beam(pipe(i - .052), pipe(i + .052), .423, '#5e606a')
    }
  }
}

export function berryessa(batch: Batches, map: Terrain, block: Block) {
  channel(batch, map)
  const fence = meshFence()
  for (const bridge of bridges) crossing(batch, map, block, bridge, fence)
}
