import { bendOaks, outsideBend } from './calaverasBend'
import { levinClearing, levinDrifts, shadeLevin } from './levinSite'
import { lowerClearing } from './lowerSierraPlan'
import { riseClearing, risePlants, shadeRails } from './riseSite'
import { felterClearing, felterTrees, shadeFelter } from './felter'
import { scarps } from './sierraScarps'
import * as T from 'three'
import { STRIDE, bucket, put, type Terrain } from './map.ts'
import { clearVerge, habitat, randomAt, type Section } from './sierraData'
import { hollowClearing, hollowPlants } from './calaverasHollow'
import { specimen } from './sierraFlora'
import { getFoliageAtlasTexture, lookdevUniforms } from './lookdev.ts'

const tau = 2 * Math.PI
const tile = 48
type Item = {
  kind: string
  x: number
  y: number
  z: number
  h: number
  w: number
  d: number
  ax: number
  az: number
  t: number
}
type Piece = { x: number; z: number; items: Item[] }
const distance2 = (x: number, z: number, o: { x: number; z: number }) => (x - o.x) ** 2 + (z - o.z) ** 2

// Draw one dynamic instance buffer per species / detail layer. Instances
// always have the same pose in world space, regardless of streaming order.
function layer(scene: T.Scene, kind: string, full: number, range: number, limit: number) {
  const geometry = specimen(kind)
  const a = new T.InstancedBufferAttribute(new Float32Array(limit * 4), 4).setUsage(T.DynamicDrawUsage)
  const b = new T.InstancedBufferAttribute(new Float32Array(limit * 4), 4).setUsage(T.DynamicDrawUsage)
  geometry.setAttribute('place', a)
  geometry.setAttribute('pose', b)
  const isAtlas =
    kind === 'oak0' ||
    kind === 'oak1' ||
    kind === 'leaf0' ||
    kind === 'leaf1' ||
    kind === 'bendOak' ||
    kind === 'sage'
  const swayAmp =
    kind === 'rock' || kind === 'chip'
      ? 0.0
      : kind === 'grass' || kind === 'heads'
        ? 0.042
        : kind === 'sage'
          ? 0.018
          : 0.014
  const material = new T.ShaderMaterial({
    side: T.DoubleSide,
    // Blend the outer band over the already drawn landscape. Near instances
    // stay solid and keep normal depth occlusion, including the ground edge.
    transparent: true,
    forceSinglePass: true,
    depthWrite: true,
    uniforms: {
      reach: { value: range },
      sunHigh: habitat.uniforms.svDay,
      fullReach: { value: full },
      sunColor: { value: new T.Color('#ffdc9b') },
      uFoliageAtlas: { value: getFoliageAtlasTexture() },
      uUseAtlas: { value: isAtlas ? 1.0 : 0.0 },
      uSwayAmp: { value: swayAmp },
      uTime: lookdevUniforms.uTime,
      uWetness: lookdevUniforms.uWetness,
      uSunDir: lookdevUniforms.uSunDir,
      uDaylight: lookdevUniforms.uDaylight,
      uNight: lookdevUniforms.uNight,
      uOvercast: lookdevUniforms.uOvercast,
    },
    vertexShader: `
    attribute vec4 place,pose;
    attribute vec3 tint;
    uniform float reach,fullReach,uSwayAmp,uTime,uWetness,uUseAtlas;
    varying vec3 vWorldPos;
    varying vec3 vNormal;
    varying vec3 vTint;
    varying vec3 vDry;
    varying vec2 vUv;
    varying float vShade;
    varying float vDist;
    varying float opacity;
    void main(){
      float d=length(place.xz-cameraPosition.xz);
      vDist=d;
      // Camera distance changes only visibility. The silhouette and the
      // contact with the slope are identical all the way through the fade.
      opacity=1.-smoothstep(fullReach,reach,d);
      vec3 localPos=position;
      if(uSwayAmp>0.){
        float wStart=uUseAtlas>0.5?.22:.02;
        float windW=smoothstep(wStart,.95,position.y);
        float phase=uTime*1.45+place.x*.17+place.z*.13;
        float gust=uSwayAmp*(1.+1.15*uWetness)*windW;
        localPos.x+=sin(phase)*gust;
        localPos.z+=cos(phase*.83+1.3)*gust*.75;
      }
      vec2 ax=pose.xy,az=vec2(-pose.y,pose.x)*pose.z;
      vec2 flatPos=place.xz+(ax*localPos.x+az*localPos.z);
      vec3 world=vec3(flatPos.x,place.y+localPos.y*place.w,flatPos.y);
      vec2 side=normalize(ax);
      vec2 horizontal=side*normal.x+vec2(-side.y,side.x)*normal.z;
      vec3 n=vec3(horizontal.x,normal.y,horizontal.y);
      vNormal=length(n)>1e-5?normalize(n):vec3(0.,1.,0.);
      vWorldPos=world;
      vTint=tint;
      vDry=mix(vec3(.65,.86,1.01),vec3(1.1,1.02,.84),pose.w);
      vShade=.60+.56*pose.w;
      vUv=uv;
      gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
    }`,
    fragmentShader: `
    uniform sampler2D uFoliageAtlas;
    uniform float uUseAtlas,sunHigh,uWetness,uDaylight,uNight,uOvercast;
    uniform vec3 sunColor,uSunDir;
    varying vec3 vWorldPos;
    varying vec3 vNormal;
    varying vec3 vTint;
    varying vec3 vDry;
    varying vec2 vUv;
    varying float vShade;
    varying float vDist;
    varying float opacity;
    void main(){
      if(opacity<=0.) discard;
      vec3 texRgb=vec3(1.);
      if(uUseAtlas>.5){
        vec4 tex=texture2D(uFoliageAtlas,vUv);
        if(tex.a<.36) discard;
        texRgb=tex.rgb;
      }
      float dayMix=max(uDaylight,sunHigh);
      float barkUv=step(.502,vUv.x)*step(.502,vUv.y);
      float leafMask=uUseAtlas*(1.-barkUv);
      vec3 n=normalize(vNormal);
      if(uUseAtlas<.5&&!gl_FrontFacing) n=-n;
      vec3 sunDir=length(uSunDir)>1e-4?normalize(uSunDir):vec3(.81,.51,-.28);
      float ndl=dot(n,sunDir);
      // Soft half-Lambert wrap for botanical leaves; crisper Lambert for solid stones/blades.
      float key=mix(max(0.,ndl),clamp(ndl*.65+.35,0.,1.),leafMask);
      float sunGain=(1.-uOvercast*.68)*(1.-uNight*.72);
      vec3 sunDusk=mix(sunColor,vec3(1.,.79,.57),.45);
      vec3 sunDay=vec3(1.,.95,.87);
      vec3 sunNight=vec3(.52,.64,.96);
      vec3 activeSun=mix(mix(sunDusk,sunDay,dayMix),sunNight,uNight);

      vec3 hemiSky=mix(mix(vec3(.44,.38,.52),vec3(.62,.72,.84),dayMix),vec3(.12,.17,.30),uNight);
      vec3 hemiGround=mix(mix(vec3(.24,.20,.32),vec3(.36,.33,.28),dayMix),vec3(.05,.06,.11),uNight);
      vec3 ambient=mix(hemiGround,hemiSky,n.y*.5+.5);
      vec3 overcastAmb=mix(vec3(.20,.23,.27),vec3(.50,.55,.61),dayMix)*(1.-uNight*.76);
      ambient=mix(ambient,overcastAmb,uOvercast*.72);

      vec3 lit=ambient+activeSun*key*(.62+.28*dayMix)*sunGain;
      vec3 dry=mix(vec3(1.),vDry,mix(.28,1.,leafMask));
      vec3 baseCol=vTint*texRgb*dry*vShade*(1.-uWetness*.12*max(leafMask,1.-uUseAtlas));
      vec3 col=lit*baseCol;

      // Warm backlit leaf SSS translucency matching lookdev.ts.
      if(leafMask>.5){
        vec3 viewW=normalize(cameraPosition-vWorldPos);
        float backlight=pow(clamp(dot(viewW,-sunDir),0.,1.),2.5);
        float rimWrap=.35+.65*clamp(ndl*.5+.5,0.,1.);
        vec3 sssTint=mix(vec3(1.,.58,.24),vec3(.92,.96,.56),dayMix);
        float sssGain=leafMask*(1.-uNight*.95)*(1.-uOvercast*.85)*mix(.44,.30,dayMix);
        col+=baseCol*sssTint*(backlight*.88+.20*rimWrap)*sssGain;
      }

      // Smooth horizon haze matched across dusk, daylight, night, and overcast.
      vec3 fogDusk=vec3(.44,.255,.39);
      vec3 fogDay=vec3(.48,.56,.68);
      vec3 fogNight=vec3(.036,.044,.095);
      vec3 fogOver=mix(vec3(.16,.18,.22),vec3(.42,.46,.52),dayMix)*(1.-uNight*.72);
      vec3 haze=mix(mix(fogDusk,fogDay,dayMix),fogNight,uNight);
      haze=mix(haze,fogOver,uOvercast*.78);
      float f=1.-exp(-.000006*vDist*vDist);
      gl_FragColor=vec4(mix(col,haze,f),opacity);
      #include <colorspace_fragment>
    }`,
  })
  const mesh = new T.Mesh(geometry, material)
  mesh.name = 'verge-' + kind
  mesh.renderOrder = -2
  mesh.frustumCulled = false
  mesh.visible = false
  scene.add(mesh)
  const resident: Item[] = []
  const pivot = new T.Vector3()
  const position = geometry.getAttribute('position')
  let radius = 0
  for (let k = 0; k < position.count; k++)
    radius = Math.max(radius, pivot.fromBufferAttribute(position, k).length())

  function pack(view?: T.Frustum, eye?: T.Vector3) {
    let count = 0
    instance: for (const o of resident) {
      if (view && eye) {
        pivot.set(o.x, o.y, o.z)
        const pad = 4 + 0.06 * pivot.distanceTo(eye)
        const bound = radius * Math.max(o.w, o.d, o.h) + pad
        for (let j = 0; j < 4; ++j) if (view.planes[j].distanceToPoint(pivot) < -bound) continue instance
      }
      a.setXYZW(count, o.x, o.y, o.z, o.h)
      b.setXYZW(count, o.ax, o.az, o.d / o.w, o.t)
      count++
    }
    geometry.instanceCount = count
    mesh.visible = count > 0
    if (count)
      for (const attribute of [a, b]) {
        attribute.clearUpdateRanges()
        attribute.addUpdateRange(0, count * 4)
        attribute.needsUpdate = true
      }
  }
  return {
    begin() {
      resident.length = 0
    },
    add(o: Item, d2: number) {
      if (d2 <= (range + 22) ** 2 && resident.length < limit) resident.push(o)
    },
    pack,
  }
}

// Keep the entire ring warm, but draw only the portion in front of the lens.
// Compare actual side planes to handle camera switches, FOV changes and turns.
// Buffer margins bound both eye displacement and rotation between repacks.
function cull(scene: T.Scene, layers: ReturnType<typeof layer>[]) {
  const frustum = new T.Frustum(),
    last = new T.Frustum()
  const matrix = new T.Matrix4(),
    eye = new T.Vector3(),
    origin = new T.Vector3()
  let dirty = true
  const prior = scene.onBeforeRender
  scene.onBeforeRender = function (renderer, root, camera, ...args) {
    prior.call(this, renderer, root, camera, ...args)
    eye.setFromMatrixPosition(camera.matrixWorld)
    frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    if (!dirty && eye.distanceToSquared(origin) < 16 &&
        frustum.planes.every((p, i) => i >= 4 || p.normal.distanceToSquared(last.planes[i].normal) < 0.06 ** 2)) return
    for (const entry of layers) entry.pack(frustum, eye)
    last.copy(frustum)
    origin.copy(eye)
    dirty = false
  }
  return () => {
    dirty = true
  }
}

// Low, broad crowns by drainage folds, sparse wind-exposed grassland at
// the crest. 5 m source classes guide clumps, not individual surveyed trees.
function populate(
  map: Terrain,
  i: number,
  j: number,
  sections: Section[],
  near: boolean,
  mobile: boolean,
): Piece {
  const u = i * tile,
    v = j * tile
  let items: Item[] = []
  function add(kind: string, x: number, z: number, w: number, h: number, d: number, yaw: number, t: number) {
    if (felterClearing(kind, x, z, map)) return
    if (levinClearing(kind, x, z) || riseClearing(kind, x, z)) return
    if (!lowerClearing(x, z)) place(kind, x, z, w, h, d, yaw, t)
  }
  function place(kind: string, x: number, z: number, w: number, h: number, d: number, yaw: number, t: number, lift = 0) {
    const y = map.height(x, z) + lift
    items.push({ kind, x, y, z, w, h, d, ax: Math.cos(yaw) * w, az: Math.sin(yaw) * w, t })
  }
  if (!near) {
    // Stagger potential crowns, accept according to the source proxy. The
    // placement test includes all paved ways, including the other leg of a bend.
    const rng = randomAt(i + j * 14559 + 1024)
    for (let row = 0; row < 7; row++)
      for (let col = 0; col < 7; col++) {
        const x = u + (tile * (col + 0.16 + 0.68 * rng())) / 7,
          z = v + (tile * (row + 0.12 + 0.76 * rng())) / 7
        const { trees, scrub, soil, weight } = habitat.at(x, z)
        if (!weight || x < 1370) continue
        const oak = rng() < trees * weight * (x < 3620 ? 0.53 : 0.94)
        const brush = rng() < weight * (scrub * 1.75 + trees * 0.56 + 0.036) * (1 - soil * 0.85)
        if (!oak && !brush) continue
        const margin = map.closest(x, z).margin
        if (oak && margin > 3.65 && !clearVerge(x, z, 3.45)) {
          const h = (5.8 + 5.7 * rng()) * (0.76 + 0.41 * trees)
          const w = Math.min(1.64 * margin, h * (0.86 + 0.45 * rng()))
          add(rng() < 0.5 ? 'oak0' : 'oak1', x, z, w, h, w * (0.71 + 0.36 * rng()), rng() * tau, rng())
        }
        if (brush && margin > 4.1 && !clearVerge(x, z, 2.8)) {
          const n = 1 + Math.floor(rng() * 5)
          for (let a = 0; a < n; a++) {
            const width = 0.96 + 1.65 * rng()
            add(
              'sage',
              x + 4 * rng() - 2,
              z + 4 * rng() - 2,
              width,
              width * (0.41 + 0.53 * rng()),
              width * (0.7 + 0.2 * rng()),
              rng() * tau,
              0.11 + 0.73 * rng(),
            )
          }
        }
      }
  }
  for (const q of sections) {
    const { nx, nz, half } = q
    if (q.x < 1240) continue
    risePlants(q, near, mobile, place)
    if (!near) felterTrees(map, q.s, place)
    if (near) levinDrifts(map, q, add, mobile)
    for (let k = 0; k < 2; k++) {
      const r = randomAt(q.s * 31 + k + 114578)
      const { cut, channel, drop, pitch } = q.side[k],
        sign = k * 2 - 1
      const at = (s: number, t: number): [number, number] => [
        q.x + nz * s + nx * t * sign,
        q.z - nx * s + nz * t * sign,
      ]
      const yaw = Math.atan2(-nx, nz)
      const [x, z] = at(0, half + 4)
      const { trees, soil, scrub, weight } = habitat.at(x, z)
      if (!weight || clearVerge(x, z, 0.65)) continue
      const rough = 0.32 + 0.56 * r()
      const cover = Math.min(1, (0.21 + scrub * 0.95 + trees * 0.56) * weight)
      const profile = Math.min(1, cut * (0.75 + 0.45 * soil) + Math.max(0, pitch - 0.4) * 0.3)
      // A broken line of inclined strata follows only those outside
      // shoulders where the DEM records a steep upslope section.
      if (!near) {
        if (r() < profile * 0.53 && pitch > 0.12) {
          const tint = 0.06 + 0.48 * r()
          const offset = 1.58 + 2.05 * r()
          for (let a = 0; a < 4; a++) {
            const j = a % 3
            const [px, pz] = at((a - 2) * 1.04 + 0.68 * r(), half + offset + r() * 1.8 + j * 0.43)
            const w = 1.04 + 2.55 * r(),
              h = (0.14 + profile * 0.53) * (0.74 + r() * 0.72)
            if (clearVerge(px, pz, w * 0.7) || map.closest(px, pz).margin < w * 0.72 + 0.49) continue
            add('rock', px, pz, w, h, w * (0.38 + 0.24 * r()), yaw + 0.12 * r() - 0.06, tint + 0.16 * r())
          }
        }
        if (r() < cover * 0.84) {
          const count = Math.ceil(1 + 3 * r() + scrub * 4)
          for (let a = 0; a < count; a++) {
            const [px, pz] = at(r() * 6 - 3, half + 1.9 + r() * (5 + drop * 3))
            const w = 0.6 + r() * 1.52
            if (clearVerge(px, pz, w) || map.closest(px, pz).margin < w * 0.83 + 0.64) continue
            add('sage', px, pz, w, w * (0.41 + 0.38 * r()), w * 0.86, r() * tau, r() * 0.93)
          }
        }
        continue
      }
      const dry = weight * (1 - trees * 0.49) * (1 - soil * 0.54)
      const grain = rough * (0.5 + dry * 0.82)
      const density = (mobile ? 0.69 : 1) * dry
      // Separate drifts of fine blades, seed heads and darker bunches.
      // Vary drift length and spacing instead of repeating a strip per bend.
      const count = Math.floor((8 + 8 * grain) * density + 0.6)
      for (let a = 0; a < count; a++) {
        const along = r() * 4 - 2,
          off = 0.73 + Math.pow(r(), 1.64) * 14
        const [px, pz] = at(along, half + off)
        const w = 0.25 + 0.52 * r(),
          h = (0.18 + r() * 0.34) * (0.72 + 0.48 * grain) * Math.min(1, off * 0.86)
        const t = 0.05 + r() * 0.83,
          l = 2 + Math.floor(3 * r())
        if (clearVerge(px, pz, 0.54) || map.closest(px, pz).margin < 1.24) continue
        for (let b = 0; b < l; b++) {
          const xx = px + (r() - 0.5) * 0.98,
            zz = pz + (r() - 0.5) * 0.98
          add('grass', xx, zz, w, h * (0.69 + 0.65 * r()), w * 0.88, r() * tau, t)
          if (b === 0 && r() < 0.78) add('heads', xx, zz, w, h * 1.25, w * 0.8, r() * tau, t)
        }
      }
      const stones = 1 + Math.floor((2 + 9 * channel + cut * 7 + soil * 6) * rough)
      for (let a = 0; a < stones; a++) {
        const along = r() * 4 - 2,
          off = 0.47 + r() * (0.65 + channel * 1.4 + cut * 3.9)
        const [px, pz] = at(along, half + off)
        const w = 0.054 + Math.pow(r(), 2) * (0.22 + 0.54 * profile)
        if (map.closest(px, pz).margin < w * 0.7 + 0.22 || clearVerge(px, pz, w)) continue
        add('chip', px, pz, w, w * (0.27 + 0.31 * r()), w * 0.71, yaw + 0.58 * r(), r())
      }
    }
  }
  if (!near && u + tile >= 1622 && u < 1735 && v + tile >= -776 && v < -661) {
    items = items.filter(outsideBend)
    bendOaks(u, v, tile, place)
  }
  const piece = { x: u + tile * 0.5, z: v + tile * 0.5, items }
  // Filter after all procedural draws. Only this bank needs absolute
  // planting heights on the exposed mesh above the terrain grid.
  if (u + tile >= 1728 && u <= 1984 && v + tile >= -1015 && v <= -804) {
    piece.items = items.filter(({ kind, x, z }) => !hollowClearing(kind, x, z))
    for (const q of sections) {
      hollowPlants(map, q, near, mobile, (kind, x, z, w, h, d, yaw, t, y = map.height(x, z)) => {
        piece.items.push({ kind, x, y, z, w, h, d, ax: Math.cos(yaw) * w, az: Math.sin(yaw) * w, t })
      })
    }
  }
  return piece
}

export function sierraVerges(scene: T.Scene, map: Terrain, mobile: boolean) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = mobile ? 512 : 1024
  const ctx = canvas.getContext('2d', { alpha: false })!
  ctx.fillStyle = 'black'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  const shade = new T.CanvasTexture(canvas)
  shade.flipY = false
  const center = new T.Vector2(-1e5, -1e5)
  habitat.uniforms.svShadows = { value: shade }
  habitat.uniforms.svCenter = { value: center }
  const cuts = scarps(scene, map, mobile)
  const bins = new Map<number, Section[]>()
  for (const q of habitat.sections) put(bins, bucket(q.x, q.z, tile), q)
  // Distances are in metres. Even the fine stems are fully resolved
  // before the former draw limit. Keep both directions ready for bends.
  const layers: Record<string, ReturnType<typeof layer>> = {}
  for (const [name, full, reach, limit] of [
    ['oak0', mobile ? 245 : 310, mobile ? 360 : 436, 2400],
    ['oak1', mobile ? 245 : 310, mobile ? 360 : 436, 2400],
    ['bendOak', mobile ? 245 : 310, mobile ? 360 : 436, 1],
    ['leaf0', mobile ? 75 : 100, mobile ? 117 : 158, 850],
    ['leaf1', mobile ? 75 : 100, mobile ? 117 : 158, 850],
    ['sage', mobile ? 136 : 172, mobile ? 207 : 258, 7400],
    ['rock', mobile ? 162 : 202, mobile ? 238 : 284, 900],
    ['grass', mobile ? 65 : 86, mobile ? 106 : 145, 11000],
    ['heads', mobile ? 43 : 55, mobile ? 71 : 92, 2400],
    ['chip', mobile ? 52 : 66, mobile ? 94 : 118, 1800],
  ] as const)
    layers[name] = layer(scene, name, full, reach, limit)
  const all = Object.values(layers)
  const invalidate = cull(scene, all)
  const canopy = new Map<number, Piece>(),
    ground = new Map<number, Piece>()
  let prevX = -1e5,
    prevZ = -1e5
  return (x: number, z: number) => {
    if (x < 800 && prevX < 800) return
    if ((x - prevX) ** 2 + (z - prevZ) ** 2 < 7 * 7) return
    prevX = x
    prevZ = z
    cuts(x, z)
    for (const entry of all) entry.begin()
    const shadow = (x - center.x) ** 2 + (z - center.y) ** 2 > 54 ** 2
    if (shadow) {
      center.set(Math.round(x / 8) * 8, Math.round(z / 8) * 8)
      const k = canvas.width / 320
      ctx.setTransform(k, 0, 0, k, canvas.width / 2 - k * center.x, canvas.height / 2 - k * center.y)
      ctx.fillStyle = '#000'
      ctx.fillRect(center.x - 161, center.y - 161, 322, 322)
      shadeLevin(ctx, x, z)
      shadeRails(ctx, x, z)
      shadeFelter(ctx, x, z, map)
      ctx.fillStyle = 'rgba(255,255,255,.52)'
    }
    for (const [cache, range] of [
      [canopy, mobile ? 430 : 506],
      [ground, mobile ? 192 : 231],
    ] as const) {
      for (const [key, p] of cache) if (distance2(x, z, p) > (range + 64) ** 2) cache.delete(key)
      const near = cache === ground
      if (x < 800) continue
      for (let j = Math.floor((z - range) / tile); j <= Math.floor((z + range) / tile); j++) {
        for (let i = Math.floor((x - range) / tile); i <= Math.floor((x + range) / tile); i++) {
          const key = i + j * STRIDE
          if (near && !bins.has(key)) continue
          if (((i + 0.5) * tile - x) ** 2 + ((j + 0.5) * tile - z) ** 2 > range ** 2) continue
          let p = cache.get(key)
          if (!p) {
            p = populate(map, i, j, bins.get(key) ?? [], near, mobile)
            cache.set(key, p)
          }
          for (const o of p.items) {
            const d2 = distance2(x, z, o)
            layers[o.kind].add(o, d2)
            if (near) continue
            const oak = o.kind === 'oak0' || o.kind === 'oak1' || o.kind === 'bendOak'
            if (oak && o.kind !== 'bendOak') layers[o.kind === 'oak0' ? 'leaf0' : 'leaf1'].add(o, d2)
            if (!shadow || d2 > (oak ? 192 : 132) ** 2) continue
            const { w, h } = o
            const sx = o.x - 0.7 * h,
              sz = o.z + 0.21 * h
            ctx.beginPath()
            ctx.ellipse(sx, sz, w * 0.64, w * 0.42, -0.29, 0, tau)
            ctx.fill()
            if (oak) {
              ctx.beginPath()
              ctx.ellipse(sx - 0.21 * w, sz, w * 0.48, w * 0.32, 0.28, 0, tau)
              ctx.moveTo(o.x + w * 0.34, o.z)
              ctx.ellipse(o.x, o.z, w * 0.34, w * 0.32, -0.28, 0, tau)
              ctx.fill()
            }
          }
        }
      }
    }
    if (shadow && x >= 800) shade.needsUpdate = true
    for (const entry of all) entry.pack()
    invalidate()
  }
}
