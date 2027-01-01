import { montague880, montagueDecks } from './montague880'
import * as T from 'three'
import type { BarrierGrid } from './barrier'
import { calaverasEdges } from './calaverasEdges'
import { calaverasDeck } from './calaveras'
import { mainStreetOverhead } from './mainStreetOverhead'
import { makeCalaverasDeck } from './calaverasDeck'
import { segDist, type Road, type Terrain } from './map'
import { dixonOvercrossing, type DixonSide } from './dixonOvercrossing'
import { vehicleLight, type RoadLights } from './roadLighting'
import { nimitzWalk } from './nimitzWalks'
import { lookdevUniforms, patchDirectionalShadowFade } from './lookdev'

type Row = { x: number; y: number; z: number; rx: number; rz: number; at: number }
type Vertex = [number, number, number]

// Fixed bearing stations for the original Calaveras and Tasman bridges.
// The freeway structures use clear spans fitted to the lanes below.
const piers: Record<number, number[]> = {
  157811614: [54, 84, 130],
  157811615: [41, 87, 117],
  157781960: [19],
  157781963: [39],
}

function vertex(row: Row, lateral: number, rise: number): Vertex {
  return [row.x + lateral * row.rx, row.y + rise, row.z + lateral * row.rz]
}

// A single indexed draw per carriageway. The colours include the shade under
// the girders, the darker outer parapets and highlights on the metal caps.
function panels() {
  const positions: number[] = [],
    colors: number[] = [],
    uv: number[] = [],
    indices: number[] = []
  const color = new T.Color()
  function face(a: Vertex, b: Vertex, c: Vertex, d: Vertex, tint: number) {
    const i = positions.length / 3
    color.setHex(tint)
    for (const [x, y, z] of [a, b, c, d]) {
      positions.push(x, y, z)
      colors.push(color.r, color.g, color.b)
      uv.push(0.15 * x + 0.11 * y, 0.15 * z + 0.09 * y)
    }
    indices.push(i, i + 1, i + 2, i, i + 2, i + 3)
  }
  function mesh(material: T.Material) {
    const geometry = new T.BufferGeometry()
    geometry.setIndex(indices)
    geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
    geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    geometry.computeVertexNormals()
    const m = new T.Mesh(geometry, material)
    m.castShadow = true
    m.receiveShadow = true
    return m
  }
  return { face, mesh }
}

export type DeckPanels = ReturnType<typeof panels>

export function decks(scene: T.Scene, map: Terrain, lights: RoadLights, rails: BarrierGrid) {
  const ways = new Map<number, Road[]>()
  for (const road of map.data.profiles)
    if (road.deck) {
      if (!ways.has(road.way)) ways.set(road.way, [])
      ways.get(road.way)!.push(road)
    }
  if (!ways.size) return
  const hasDixon = ways.has(156651780) && ways.has(156651791)
  let dixonEast: DixonSide | undefined, dixonWest: DixonSide | undefined
  const grain = new Uint8Array(192 * 192 * 4)
  let seed = 749
  for (let i = 0; i < grain.length; i += 4) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    grain.fill(200 + ((seed >>> 24) % 56), i, i + 3)
    grain[i + 3] = 255
  }
  const texture = new T.DataTexture(grain, 192, 192)
  texture.wrapS = texture.wrapT = T.RepeatWrapping
  texture.magFilter = T.LinearFilter
  texture.minFilter = T.LinearMipmapLinearFilter
  texture.generateMipmaps = texture.needsUpdate = true
  const concrete = new T.MeshStandardMaterial({
    map: texture,
    vertexColors: true,
    side: T.DoubleSide,
    roughness: 0.84,
    metalness: 0.03,
    envMapIntensity: 0.68,
  })
  concrete.customProgramCacheKey = () => 'ld-deck-concrete'
  concrete.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, lights, {
      uSurfaceNoise: lookdevUniforms.uSurfaceNoise,
      uWetness: lookdevUniforms.uWetness,
      uDaylight: lookdevUniforms.uDaylight,
      uNight: lookdevUniforms.uNight,
    })
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 deckPos;
        varying vec3 deckNormal;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        deckPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
        deckNormal = normalize( mat3( modelMatrix ) * objectNormal );`,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 deckPos;
        varying vec3 deckNormal;
        uniform sampler2D uSurfaceNoise;
        uniform float uWetness, uDaylight, uNight;
        ${vehicleLight}`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        float dCamDist = distance( cameraPosition, deckPos );
        float dMicroFade = 1.0 - smoothstep( 28.0, 115.0, dCamDist );
        float dUpY = normalize( deckNormal ).y * ( gl_FrontFacing ? 1.0 : -1.0 );
        float dIsTop = smoothstep( 0.62, 0.88, dUpY );
        vec4 dNMacro = texture2D( uSurfaceNoise, deckPos.xz * 0.042 );
        vec4 dNMed = texture2D( uSurfaceNoise, deckPos.xz * 0.34 );
        vec4 dNFine = texture2D( uSurfaceNoise, deckPos.xz * 2.4 );
        float dPuddle = smoothstep( 0.42, 0.72, dNMacro.b * 0.62 + dNMed.r * 0.38 ) * uWetness * dIsTop;
        float dGrain = ( ( dNFine.g - 0.5 ) * 0.14 + ( dNMacro.r - 0.5 ) * 0.10 ) * dIsTop;
        diffuseColor.rgb *= ( 1.0 + dGrain ) * ( 1.0 - uWetness * dIsTop * ( 0.22 + 0.16 * dPuddle ) );`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        float dBaseR = clamp( 0.82 + ( dNMacro.r - 0.5 ) * 0.14 + ( dNFine.g - 0.5 ) * 0.10, 0.68, 0.94 );
        float dWetR = mix( dBaseR * 0.58, 0.26, dPuddle );
        roughnessFactor = mix( dBaseR, dWetR, uWetness * dIsTop );`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        if ( dMicroFade > 0.005 && dIsTop > 0.05 ) {
          float dEps = 0.07;
          float dH0 = dNFine.g * 0.65 + dNMed.g * 0.35;
          float dHx = texture2D( uSurfaceNoise, ( deckPos.xz + vec2( dEps, 0.0 ) ) * 2.4 ).g * 0.65
                    + texture2D( uSurfaceNoise, ( deckPos.xz + vec2( dEps, 0.0 ) ) * 0.34 ).g * 0.35;
          float dHz = texture2D( uSurfaceNoise, ( deckPos.xz + vec2( 0.0, dEps ) ) * 2.4 ).g * 0.65
                    + texture2D( uSurfaceNoise, ( deckPos.xz + vec2( 0.0, dEps ) ) * 0.34 ).g * 0.35;
          float dAmp = 0.56 * dIsTop * ( 1.0 - dPuddle * 0.80 ) * dMicroFade;
          vec3 dBump = vec3( -( dHx - dH0 ) * dAmp, 0.0, -( dHz - dH0 ) * dAmp );
          normal = normalize( normal + ( viewMatrix * vec4( dBump, 0.0 ) ).xyz );
        }`,
      )
      .replace(
        '#include <lights_fragment_begin>',
        patchDirectionalShadowFade(T.ShaderChunk.lights_fragment_begin),
      )
      .replace(
        '#include <opaque_fragment>',
        `if ( abs( deckPos.y - carY ) <= 3.0 ) {
          vec2 dRel = deckPos.xz - vehicle.xy;
          float dAlong = dot( dRel, vehicle.zw );
          float dSide = abs( dot( dRel, vec2( -vehicle.w, vehicle.z ) ) );
          float dLane = exp( -pow( abs( dSide - footprint.x * 0.78 ) / ( 0.68 + max( 0.0, dAlong ) * 0.13 ), 2.0 ) );
          float dBeam = smoothstep( footprint.y - 0.4, footprint.y + 2.0, dAlong ) * ( 1.0 - smoothstep( 4.0, 26.0, dAlong ) );
          float dHeadGain = mix( 0.44, 0.05, uDaylight ) * mix( 1.0, 3.2, uNight );
          float dWetBoost = 1.0 + uWetness * ( 0.40 + 0.45 * dPuddle );
          outgoingLight += vec3( 0.22, 0.205, 0.175 ) * dLane * dBeam * dHeadGain * dWetBoost;
          float dTailGain = mix( 0.95, 0.48, uDaylight ) * mix( 1.0, 1.45, uNight );
          outgoingLight += vec3( 0.28, 0.022, 0.015 ) * ( 0.42 + brake ) * exp( -4.0 * abs( dSide - footprint.x * 0.76 ) - abs( dAlong + footprint.y + 0.1 ) * 2.0 ) * dTailGain * dWetBoost;
          vec2 dCarShad = vec2( dSide, abs( dAlong ) ) / footprint;
          outgoingLight *= mix( 0.30, 1.0, smoothstep( 0.78, 1.30, length( dCarShad ) ) );
          outgoingLight *= mix( 0.48, 1.0, smoothstep( 0.70, 1.06, max( dCarShad.x, dCarShad.y ) ) );
        }
        #include <opaque_fragment>`,
      )
  }

  const crossing = map.hasCalaveras ? calaverasEdges(map).all.filter(edge => edge.deck) : []
  if (map.hasCalaveras && ways.has(51383538)) scene.add(makeCalaverasDeck(map, panels(), concrete))
  for (const [way, roads] of ways) {
    if (map.hasCalaveras && calaverasDeck(way)) {
      for (const { a, b, width } of crossing) rails.add(a.x, a.z, b.x, b.z, width / 2, way)
      continue
    }
    const half = roads[0].width / 2,
      lanes = roads[0].lanes
    const road = roads[0],
      freeway = road.freeway
    const laneHalf = freeway ? lanes * 1.8 : half - 0.38
    const phase = road.station ?? 0
    const pitch = freeway ? 12.19 : 8.5
    const points = roads.flatMap((r, i) => r.chain.slice(i ? 1 : 0)).map((i) => map.data.points[i])
    const normals = points.slice(1).map(([x, z], i) => {
      const dx = x - points[i][0],
        dz = z - points[i][1],
        len = Math.hypot(dx, dz)
      return { x: -dz / len, z: dx / len, len }
    })
    let length = 0
    // Intersect the two offset lines at bends so the barrier and the pavement
    // share a cross section even across the boundaries of OSM edges.
    const rows = points.map(([x, z, y], i) => {
      const a = normals[i - 1] ?? normals[0],
        b = normals[i] ?? a
      const m = 1 / (1 + a.x * b.x + a.z * b.z)
      if (i) length += a.len
      return { x, y, z, rx: (a.x + b.x) * m, rz: (a.z + b.z) * m, at: length }
    })
    function at(metres: number) {
      const i =
        metres >= length
          ? rows.length - 1
          : Math.max(
              1,
              rows.findIndex((r) => r.at >= metres),
            )
      const a = rows[i - 1],
        b = rows[i],
        t = (metres - a.at) / (b.at - a.at)
      const mix = (l: number, r: number) => l + (r - l) * t
      return {
        x: mix(a.x, b.x),
        y: mix(a.y, b.y),
        z: mix(a.z, b.z),
        rx: mix(a.rx, b.rx),
        rz: mix(a.rz, b.rz),
        at: metres,
      }
    }
    const { face, mesh } = panels()
    const landing = hasDixon && (way === 156651780 || way === 156651791)
    if (landing) {
      const side: DixonSide = {
        half, length, cuts: rows.map(r => r.at),
        point: (d, u, h) => vertex(at(d), u, h),
      }
      if (way === 156651780) dixonEast = side
      else dixonWest = side
    }
    function strip(a: Row, b: Row, u: number, v: number, h: number, k: number, tint: number) {
      face(vertex(a, u, h), vertex(a, v, k), vertex(b, v, k), vertex(b, u, h), tint)
    }
    function block(d: number, depth: number, u: number, v: number, h: number, k: number, tint: number) {
      const a = at(d - depth / 2),
        b = at(d + depth / 2)
      for (const row of [a, b]) {
        face(vertex(row, u, h), vertex(row, v, h), vertex(row, v, k), vertex(row, u, k), tint)
      }
      strip(a, b, u, u, h, k, tint)
      strip(a, b, v, v, h, k, tint)
      strip(a, b, u, v, k, k, tint)
      strip(a, b, u, v, h, h, 0x363246)
    }

    const nimitz = way === 23798206 || way === 28379641
    const finish = nimitz
      ? nimitzWalk(scene, map, way, rows.map((r) => r.at), half, (d, u, h) => vertex(at(d), u, h), face, concrete)
      : concrete

    // The Montague interchange branches above ground. Leave both
    // overlapping margins open at the fork until the decks separate.
    function openEdge(row: Row, side: number) {
      if (way === 23980061 || way === 23980071) return side < 0 && row.at < 22
      if (way === 976213062 || way === 1051001181) return side > 0 && row.at < 22
      return false
    }
    const overhead = way === 157811615 || way === 157811614
    if (overhead)
      mainStreetOverhead(scene, way, rows.map((r) => r.at), half, (d, u, h) => vertex(at(d), u, h), face, concrete)
    for (let i = 1; i < rows.length; i++) {
      const a = rows[i - 1],
        b = rows[i]
      if (!overhead) strip(a, b, -half, half, 0, 0, freeway === 'main' ? 0x5a5e73 : 0x51546d)
      if (freeway)
        for (let j = 0; j < lanes; j++) {
          const c = 3.6 * j - laneHalf + 1.8
          for (const u of [c - 0.84, c + 0.84])
            strip(a, b, u - 0.37, u + 0.37, 0.002, 0.002, freeway === 'main' ? 0x55596e : 0x4d5169)
        }
      strip(a, b, -half - 0.38, half + 0.38, -0.43, -0.43, 0x3b374d)
      for (const side of [-1, 1]) {
        const edge = side * half
        const rim = (u: number, v: number, h: number, k: number, tint: number) => {
          // Dixon retains the paint inside the edge. Its own cross section
          // supplies the concrete and screen from the edge outwards.
          if (landing && u >= 0) return
          strip(a, b, edge + u * side, edge + v * side, h, k, tint)
        }
        if (openEdge(a, side)) continue
        const center = edge + 0.19 * side
        rails.add(a.x + center * a.rx, a.z + center * a.rz, b.x + center * b.rx, b.z + center * b.rz, 0.19, way)
        if (overhead) continue
        rim(laneHalf - half, 0, 0.004, 0.004, 0x42455c)
        rim(
          laneHalf - half - 0.09,
          laneHalf - half + 0.09,
          0.01,
          0.01,
          side < 0 && road.dir ? 0xffbd61 : 0xdee0ea,
        )
        if (nimitz && side > 0) continue
        rim(0, 0.02, 0, 0.15, 0x635e75)
        rim(0.02, 0.13, 0.15, 0.51, 0xa49db0)
        rim(0.13, 0.38, 0.51, 0.51, 0xe5cabb)
        rim(0.38, 0.38, 0.51, -0.26, 0x90879d)
        rim(0.38, 0.38, -0.26, -0.43, 0x5d546d)
        // Rolled steel rail with a narrow sunset-facing lip.
        rim(0.08, 0.08, 0.81, 0.94, 0x8d8caa)
        rim(0.08, 0.32, 0.94, 0.94, 0xf0d2bb)
        rim(0.32, 0.32, 0.94, 0.81, 0xb6aabd)
        rim(0.08, 0.32, 0.81, 0.81, 0x4c465f)
      }
      for (let j = 0; j <= lanes; j++) {
        const u = ((2 * j) / lanes - 1) * (half - 0.72)
        strip(a, b, u - 0.16, u - 0.16, -0.43, -1.03, 0x4b445b)
        strip(a, b, u + 0.16, u + 0.16, -0.43, -1.03, 0x544b63)
        strip(a, b, u - 0.16, u + 0.16, -1.03, -1.03, 0x322f45)
      }
      if (overhead) continue
      if (!road.dir) for (const u of [-0.15, 0.15]) strip(a, b, u - 0.06, u + 0.06, 0.012, 0.012, 0xffbc61)
      // Carry dash phase through bends instead of restarting at each point.
      for (let d = Math.floor((a.at + phase) / pitch) * pitch - phase; d < b.at; d += pitch) {
        if (d + 3 <= a.at) continue
        const left = at(Math.max(d, a.at)),
          right = at(Math.min(d + 3, b.at))
        for (let j = 1; j < lanes; j++) {
          const u = ((2 * j) / lanes - 1) * laneHalf
          if (road.dir || j !== lanes / 2) strip(left, right, u - 0.08, u + 0.08, 0.012, 0.012, 0xe0dedb)
        }
      }
    }
    for (const row of [rows[0], rows.at(-1)!]) {
      const u = half + 0.38
      face(vertex(row, -u, 0), vertex(row, u, 0), vertex(row, u, -1), vertex(row, -u, -1), 0x665e71)
    }
    if (!overhead) for (let d = 0.25, j = 0; d < length - 0.25; d += 3.6, j++)
      for (const side of [-1, 1]) {
        if (landing || openEdge(at(d), side)) continue
        const u = side * (half + 0.2)
        if (nimitz && side > 0) continue
        block(d, 0.13, u - 0.065, u + 0.065, 0.51, 0.81, 0x79768f)
        if (j % 2 === 0) {
          block(d, 0.16, u - 0.1, u + 0.1, 0.94, 1.09, 0x443d59)
          block(d, 0.17, u - 0.063, u + 0.063, 0.976, 1.062, side < 0 ? 0xffb239 : 0xffefe1)
        }
      }
    // Keep the original top surfaces, branches and collision rails. Both
    // directions share one box and one line of median supports at Montague.
    if (montagueDecks.has(way)) {
      if (way === 157782105) montague880(scene, face)
      const bridge = mesh(concrete)
      bridge.name = 'Deck ' + way
      scene.add(bridge)
      continue
    }
    // Precast facing panels retain the approach fill. Steep cuts can
    // leave very little room beside a lower shoulder, so only install a
    // continuous abutment where its entire footprint clears the pavement.
    for (const start of [true, false]) {
      const end = start ? points[0] : points.at(-1)!
      if (!map.deckEnds.get(end)?.some((s) => !s.road.deck)) continue
      const span = half + 0.56
      for (let inset = 8.6; inset > 4; inset -= 1) {
        if (length < inset * 2) continue
        const d = start ? inset : length - inset,
          seat = at(d)
        if (seat.y - map.height(seat.x, seat.z) < 2.4) break
        let clear = true
        for (let u = -span; u <= span + 0.5; u += 0.5) {
          const [x, , z] = vertex(seat, u, 0)
          if (
            map
              .near(x, z)
              .some(
                (s) =>
                  !s.road.deck &&
                  Math.max(s.a[2], s.b[2]) < seat.y - 2 &&
                  segDist(s, x, z) < s.road.width / 2 + 1.35,
              )
          ) {
            clear = false
            break
          }
        }
        if (!clear) continue
        const front = start ? 1 : -1
        block(d, 0.58, -span, span, -12, -0.51, 0x504a61)
        block(d, 0.94, -span - 0.14, span + 0.14, -1.42, -0.54, 0x776d82)
        const n = Math.ceil((span * 2) / 2.3)
        for (let i = 0; i < n; i++) {
          const a = span * ((2 * i) / n - 1),
            b = span * ((2 * (i + 1)) / n - 1)
          block(d + front * 0.31, 0.16, a + 0.025, b - 0.025, -12, -1.57, i % 2 ? 0x86798a : 0x8f8090)
          block(d + front * 0.4, 0.08, a, b, -2.36, -2.24, 0x736879)
        }
        break
      }
    }
    // Find room for each bent in a band around its intended station.
    // Never put a column into a lane, including the lower on-ramps.
    const seats: number[] = []
    const bays = Math.round(length / 35)
    for (let i = 1; i < bays; i++) {
      const ideal = (i * length) / bays
      for (let k = 0; k < 30; k++) {
        const d = ideal + (k % 2 ? -1 : 1) * Math.ceil(k / 2)
        if (d < 9 || length - d < 9 || d - (seats.at(-1) ?? 0) < 18) continue
        const r = at(d)
        if (
          r.y - map.height(r.x, r.z) < 3.2 ||
          map.near(r.x, r.z).some((s) => !s.road.deck && segDist(s, r.x, r.z) < s.road.width / 2 + 2.2)
        )
          continue
        seats.push(d)
        break
      }
    }
    for (const d of piers[way] ?? seats) {
      const row = at(d),
        base = map.height(row.x, row.z) - row.y - 0.9
      // Faceted round column, flared capital, bearing pad and seat.
      const shaft = (angle: number, radius: number, h: number): Vertex =>
        vertex(at(d + radius * Math.sin(angle)), radius * Math.cos(angle), h)
      const levels = [
        [base, 1.23],
        [base + 1.25, 1.23],
        [base + 1.55, 1.02],
        [-2.85, 1.02],
        [-1.76, 1.45],
      ]
      for (let j = 0; j < 12; j++) {
        const a = (j * Math.PI) / 6,
          b = a + Math.PI / 6
        const sunlight = Math.cos(a) * row.rx + Math.sin(a) * row.rz
        for (let k = 1; k < levels.length; k++) {
          const [y, u] = levels[k - 1],
            [h, v] = levels[k]
          const tint = k === 1 ? 0x59566a : sunlight > 0.55 ? 0xb19c9e : sunlight > -0.1 ? 0x908397 : 0x6a647e
          face(shaft(a, u, y), shaft(b, u, y), shaft(b, v, h), shaft(a, v, h), tint)
        }
      }
      block(d, 2.45, -half + 0.42, half - 0.42, -1.84, -1.06, 0x796f83)
      block(d, 2.18, -half + 0.58, half - 0.58, -1.12, -0.91, 0x423d56)
      if (!overhead) block(d, 0.11, -half, half, 0.006, 0.016, 0x36344a)
    }
    const bridge = mesh(finish)
    bridge.name = 'Deck ' + way
    scene.add(bridge)
  }
  if (dixonEast && dixonWest) dixonOvercrossing(scene, panels(), concrete, dixonEast, dixonWest)
}
