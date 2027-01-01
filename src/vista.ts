import * as T from 'three'
import { descentMask, valleyAir } from './sierraAir.ts'
import type { Terrain } from './map'

// A distant, visual-only level of detail for the actual terrain. The near
// tiles converge to the same triangles before they leave the streaming ring.
export const ridgeShader = /* glsl */`
  float hillsideHaze(vec3 p, float d) {
    float edge = min(min(10944.-p.x, p.x+5376.),min(5568.-p.z,p.z+4608.));
    if(p.x>4500.) edge=min(edge,p.z+3072.);
    return max(1.-smoothstep(0.,1200.,edge),smoothstep(2700.,11500.,d));
  }
  vec3 hillsideTerrain(vec3 p, vec3 n, float d, float day, float night) {
    float light = clamp(.51 + n.x*.84 - n.z*.52, 0., 1.);
    vec3 duskGrass = mix(vec3(.061,.043,.083),vec3(.26,.154,.083),light);
    vec3 dayGrass = mix(vec3(.17,.16,.13),vec3(.44,.35,.20),light);
    vec3 grass = mix(duskGrass, dayGrass, day);
    vec3 valley = mix(vec3(.05,.052,.105), vec3(.18,.21,.24), day);
    vec3 ground = mix(valley,grass,smoothstep(65.,240.,p.y));
    float softness = 1.-exp(-d*.00034);
    vec3 rangeTint = mix(vec3(.226,.117,.238), vec3(.32,.43,.58), day);
    vec3 range = mix(ground, rangeTint, softness);
    return mix(range, range * vec3(.24,.30,.46), night);
  }
`

export function vista(scene: T.Scene, map: Terrain, fog: T.Color) {
  const region = map.data.corridor!
  const { x: west, z: north } = map.data.bounds
  const step = 32, width = (region.east - west) / step, height = (region.bottom - north) / step
  const stride = width + 1
  const heights = new Float32Array(stride * (height + 1))
  const strength = { value: 0 }
  const mesh = new T.PlaneGeometry(width * step, height * step, width, height)
  mesh.rotateX(-Math.PI / 2)
  mesh.translate(west + width * step / 2, 0, north + height * step / 2)
  const p = mesh.attributes.position
  for (let i = 0; i < p.count; ++i) {
    heights[i] = map.height(p.getX(i), p.getZ(i))
    p.setY(i, heights[i])
  }
  mesh.computeVertexNormals()
  const normal = mesh.attributes.normal
  function horizon(x: number, z: number, output: Float32Array, offset: number) {
    const u = (x - west) / step, v = (z - north) / step
    const i = Math.min(width - 1, Math.max(0, Math.floor(u)))
    const j = Math.min(height - 1, Math.max(0, Math.floor(v)))
    const a = u - i, b = v - j
    const k = i + stride * j, flip = a + b > 1
    const first = flip ? k + stride + 1 : k
    const left = flip ? 1 - b : a, right = flip ? 1 - a : b, center = 1 - left - right
    output[offset] = heights[first] * center + heights[k + 1] * left + heights[k + stride] * right
    output[offset + 1] = normal.getX(first) * center + normal.getX(k + 1) * left + normal.getX(k + stride) * right
    output[offset + 2] = normal.getZ(first) * center + normal.getZ(k + 1) * left + normal.getZ(k + stride) * right
  }
  const daylight = location.search.includes('daylight')
  const night = !daylight && new URLSearchParams(location.search).has('night')
  const timeOfDay = { value: new T.Vector2(Number(daylight), Number(night)) }
  const material = new T.ShaderMaterial({
    uniforms: { fogCol: { value: fog }, strength, timeOfDay },
    polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2,
    vertexShader: `
      varying vec3 wp, N;
      void main(){
        wp=position; N=normal;
        gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      uniform vec3 fogCol;
      uniform float strength;
      varying vec3 wp, N;
      ${ridgeShader}
      ${valleyAir}
      void main() {
        float d=distance(cameraPosition,wp);
        if(distance(cameraPosition.xz,wp.xz)<530.) discard;
        vec3 terrain=hillsideTerrain(wp,N,d,timeOfDay.x,timeOfDay.y);
        float haze=hillsideHaze(wp,d);
        vec2 vMix=overValleyWeights(wp,d);
        if(vMix.x>0.) {
          terrain=mix(terrain,overValleyColor(wp,N),vMix.x);
          haze=mix(haze,vMix.y,vMix.x);
        }
        gl_FragColor=vec4(terrain,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        vec3 fogSrgb=linearToOutputTexel(vec4(fogCol,1.)).rgb;
        gl_FragColor.rgb=mix(fogSrgb,mix(gl_FragColor.rgb,fogSrgb,haze),strength);
      }`,
  })
  const ridges = new T.Mesh(mesh, material)
  ridges.renderOrder = 1
  scene.add(ridges)

  // Distant amber pin lights use positions of actual city street samples.
  // View-only dots avoid loading distant traffic, buildings or street props.
  const lights: number[] = []
  let seed = 33
  for (const r of map.data.profiles) {
    if (r.rural || r.parking || r.unnamed || r.name === 'Calaveras Road') continue
    for (const i of r.chain.slice(1)) {
      const [x, z, y] = map.data.points[i]
      if (y > 110 || ((seed = Math.imul(seed, 16807) >>> 0) % (r.rank === 2 ? 5 : 13))) continue
      lights.push(x, y + 7, z)
    }
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(lights, 3))
  const bulbs = new T.Points(geometry, new T.ShaderMaterial({
    uniforms: { strength, timeOfDay }, depthWrite: false, transparent: true, blending: T.AdditiveBlending,
    vertexShader: `
      ${descentMask}
      uniform vec2 timeOfDay;
      varying float amount;
      void main(){
        float d=distance(cameraPosition,position);
        amount=smoothstep(600.,1400.,d)*(1.-smoothstep(6750.,11500.,d));
        amount*=1.-.91*timeOfDay.x*westView((position-cameraPosition)/d);
        gl_PointSize=clamp(8300./d,1.45,3.2);
        gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      varying float amount;
      uniform float strength;
      void main(){
        gl_FragColor=vec4(1.,.58,.21,.64*amount*strength*(1.-smoothstep(.05,.5,length(gl_PointCoord-.5))));
      }`,
  }))
  scene.add(bulbs)
  return {
    strength, horizon,
    update(y: number) {
      strength.value = T.MathUtils.smoothstep(y, 115, 400)
      bulbs.visible = ridges.visible = strength.value > 0
    },
  }
}
