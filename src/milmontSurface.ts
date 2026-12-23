import * as T from 'three'
import { vehicleLight, type RoadLights } from './roadLighting.ts'
import { milmont } from './milmontPlan.ts'

export type Vertex = [u: number, y: number, v: number, color: number, gain?: number]

// One indexed surface per material. Keep local coordinates for the fine
// form marks and wire pattern, even on mobile GPUs.
export class Surface {
  position: number[] = []
  pigment: number[] = []
  index: number[] = []
  color = new T.Color()
  row(points: Vertex[], prev?: number) {
    const start = this.position.length / 3
    for (const [u, y, v, tint, gain = 1] of points) {
      this.position.push(u, y, v)
      const col = this.color.setHex(tint)
      this.pigment.push(col.r * gain, col.g * gain, col.b * gain)
    }
    if (prev !== undefined)
      for (let i = 1; i < points.length; i++) {
        const a = prev + i,
          b = start + i
        this.index.push(a - 1, b - 1, a, a, b - 1, b)
      }
    return start
  }
  mesh(name: string, mat: T.Material) {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(this.position, 3))
    g.setAttribute('color', new T.Float32BufferAttribute(this.pigment, 3))
    g.setIndex(this.index)
    g.computeVertexNormals()
    const obj = new T.Mesh(g, mat)
    obj.name = 'Milmont • ' + name
    obj.position.set(milmont.x, 0, milmont.z)
    obj.rotation.y = milmont.angle
    return obj
  }
}

const grain = /* glsl */ `
  vec2 p = vec2(local.x + local.z*.43, local.y + local.z);
  float sand = texture2D(grit, p*.44).r - .5;
  float stain = texture2D(grit, p*.032).r - .5;
  float dust = texture2D(grit, p*vec2(.14,.009)).r - .5;
  diffuseColor.rgb *= 1. + .32*sand + .17*stain + .10*dust;
`
// Shrink joints run down the two concrete aprons. Accumulated silt darkens
// their toes. Small changes in pigment break up the upper slopes.
const banks =
  grain +
  /* glsl */ `
  float d = abs(fract(local.z/4.8+.5)-.5);
  float aa = min(.25, fwidth(d));
  float apron = (1.-smoothstep(4.35,4.88,local.y))*smoothstep(-35.,-27.,local.z);
  float side = smoothstep(9.,10.,abs(local.x));
  float seam = 1.-smoothstep(.001,.004+aa,d);
  diffuseColor.rgb *= 1. + .38*stain + .14*dust - side*apron*.44*seam;
  diffuseColor.rgb *= .72 + .28*smoothstep(1.48,2.2,local.y+.19*dust);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.064,.095,.095),
    .68*smoothstep(118.,139.,abs(local.z)));
`
// The bridge concrete gets darker at the kicker, faint vertical weep
// marks and recesses at the panel joints. Leave the road itself alone.
const cast =
  grain +
  /* glsl */ `
  float seam = abs(fract(local.x/2.94+.5)-.5);
  float aa = min(.1,fwidth(seam));
  float shoulder = abs(local.z);
  float walk = smoothstep(6.2,6.5,shoulder);
  float wall = smoothstep(7.95,8.15,shoulder);
  diffuseColor.rgb *= 1. - .44*(1.-smoothstep(.002,.005+aa,seam));
  diffuseColor.rgb *= 1. - walk*.26*exp(-abs(shoulder-8.16)*5.);
  diffuseColor.rgb *= 1. - wall*.25*exp(-abs(local.y-7.57)*4.);
`
// Analytical galvanized wire. Integrate to a subdued veil as the
// diamonds become subpixel instead of flickering in motion.
const wire = /* glsl */ `
  vec2 q = (local.x+local.z+vec2(local.y,-local.y))*9.5;
  vec2 d = abs(fract(q)-.5);
  vec2 w = fwidth(q);
  vec2 strands = mix(1.-smoothstep(vec2(.009),vec2(.035)+.58*w,d),
                      vec2(.074),smoothstep(.21,.97,w));
  diffuseColor.a = min(.84,max(strands.x,strands.y)+.08);
`

export function finish(kind: 'bank' | 'bridge' | 'gate', grit?: T.Texture, lights?: RoadLights) {
  const gate = kind === 'gate'
  const mat = new T.MeshLambertMaterial({
    side: T.DoubleSide,
    vertexColors: true,
    transparent: gate,
    depthWrite: !gate,
  })
  mat.forceSinglePass = true
  mat.customProgramCacheKey = () => 'milmont-' + kind
  mat.onBeforeCompile = (shader) => {
    if (grit) shader.uniforms.grit = { value: grit }
    const pass = 'varying vec3 local;\n'
    shader.vertexShader =
      pass + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n local = position;')
    shader.fragmentShader =
      pass +
      'uniform sampler2D grit;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        '#include <color_fragment>\n' + (gate ? wire : kind === 'bridge' ? cast : banks),
      )
    if (lights) {
      Object.assign(shader.uniforms, lights)
      const world = 'varying vec3 bridgeWorld;\n'
      shader.vertexShader =
        world +
        shader.vertexShader.replace(
          'local = position;',
          'local = position; bridgeWorld = (modelMatrix * vec4(position,1.)).xyz;',
        )
      shader.fragmentShader =
        world +
        vehicleLight +
        shader.fragmentShader.replace(
          '#include <opaque_fragment>',
          'outgoingLight = vehicleLight(outgoingLight,bridgeWorld);\n#include <opaque_fragment>',
        )
    }
  }
  return mat
}

// Fixed illustrative surface. Reflected light depends on viewing angle,
// shadow under the span and the irregular vegetated margins.
export function creekWater(grit: T.Texture, night: boolean, day: boolean) {
  const mat = new T.MeshBasicMaterial({ side: T.DoubleSide, vertexColors: true })
  mat.customProgramCacheKey = () => 'milmont-water'
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.grit = { value: grit }
    shader.uniforms.sky = { value: new T.Color(night ? 0x49557b : day ? 0xb3d3ee : 0xe7b7ac) }
    const pass = 'varying vec3 pos, eye;\n'
    shader.vertexShader =
      pass +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      pos = position;
      eye = cameraPosition - (modelMatrix * vec4(position,1.)).xyz;
    `,
      )
    shader.fragmentShader =
      pass +
      'uniform sampler2D grit; uniform vec3 sky;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
      #include <color_fragment>
      float wind = texture2D(grit,pos.xz*vec2(.012,.041)).r;
      float wave = texture2D(grit,pos.xz*vec2(.036,.22)+wind*.012).r;
      float glint = smoothstep(.74,.99,wave);
      float fresnel = pow(1. - abs(normalize(eye).y), 3.);
      float light = (.2 + .8*smoothstep(7.,13.,abs(pos.z))) * (.49 + .51*smoothstep(.08,.52,sky.g));
      float open = smoothstep(.049,.163,diffuseColor.g+.046*(wind-.5));
      diffuseColor.rgb = light * (diffuseColor.rgb*(.61+.23*wind)
        + sky * open * (.028+.49*fresnel+.13*(wave-.5)+glint*.24));
      diffuseColor.rgb = mix(diffuseColor.rgb, light * vec3(.056,.086,.087), smoothstep(104.,133.,abs(pos.z)));
    `,
      )
  }
  return mat
}
