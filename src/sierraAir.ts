import * as T from 'three'
import type { Batches } from './batch'

// Weight by the *observer*, never the streamed district. Restrict the change
// to the westward view from this bend. No changes to the distant height grid.
export const descentMask = /* glsl */ `
  float westView(vec3 v) {
    vec2 edge = min(cameraPosition.xz-vec2(5700.,2470.), vec2(5970.,2660.)-cameraPosition.xz);
    float local = smoothstep(0.,71.,min(edge.x,edge.y));
    return local*smoothstep(.04,.47,-v.x);
  }
`

export const valleyAir = /* glsl */ `
  ${descentMask}
  uniform vec2 timeOfDay;
  vec3 overValley(vec3 p, vec3 n, float d, vec3 base) {
    vec3 ray=(p-cameraPosition)/d;
    float amount=westView(ray)*smoothstep(630.,1390.,d);
    if(amount<=0.) return base;
    float day=timeOfDay.x, night=timeOfDay.y;
    // Keep relief of the existing foothills. Cool the valley plain, then
    // merge the rectangular limits of the simulation into the lower sky.
    float field=smoothstep(78.,242.,p.y);
    float sun=clamp(.5+.88*n.x-.43*n.z,0.,1.);
    vec3 plain=mix(vec3(.164,.11,.188),vec3(.266,.297,.311),day);
    vec3 hill=mix(vec3(.137,.101,.105),vec3(.352,.237,.125),sun);
    // Subtle field tones follow elevation and aspect. Use the original
    // street samples for developments on the valley floor.
    hill*=.97+.077*sin(.067*p.y+3.*n.x)+.045*sin(p.x*.025+p.z*.016);
    vec3 terrain=mix(plain,hill,field);
    terrain=mix(terrain,terrain*vec3(.22,.29,.5),night);
    float edge=min(min(5568.-p.z,p.z+4608.),p.x+5376.);
    float haze=max(1.-smoothstep(0.,1950.,edge),smoothstep(2800.,11000.,d));
    vec3 air=mix(fogCol,vec3(.515,.606,.697),day);
    return mix(base,mix(terrain,air,haze),amount);
  }
`

// The daytime game clears to a uniform blue. Add two softly receding
// painted silhouettes just above the valley in that mode. These profiles
// suggest the far ranges beyond the DEM, not individual mapped peaks.
let sky: T.ShaderMaterial
export function descentSky(batch: Batches, x: number, z: number) {
  if (!location.search.includes('daylight')) return
  sky ??= new T.ShaderMaterial({
    side: T.BackSide,
    depthWrite: false,
    transparent: true,
    forceSinglePass: true,
    vertexShader: `
      varying vec3 ray;
      ${descentMask}
      void main() {
        if (westView(vec3(-1.,0.,0.))<=0.) {
          gl_Position=vec4(2.,2.,2.,1.);
          return;
        }
        ray=position;
        vec4 clip=projectionMatrix*vec4(mat3(viewMatrix)*ray,1.);
        gl_Position=clip.xyww;
      }`,
    fragmentShader: `
      varying vec3 ray;
      ${descentMask}
      float ridge(float u) {
        return .008*sin(7.*u)+.004*sin(23.*u+.6)+.002*sin(51.*u)+.0012*sin(117.*u)+.0006*sin(289.*u);
      }
      void main() {
        vec3 v=normalize(ray);
        float alpha=westView(v)*(1.-smoothstep(.015,.174,v.y));
        float px=max(.0008,fwidth(v.y));
        if(alpha<=0.) discard;
        float u=atan(v.z,-v.x);
        float high=.011+ridge(u), low=-.008+ridge(1.21*u+2.);
        vec3 col=mix(vec3(.795,.809,.785),vec3(.375,.507,.649),smoothstep(-px,px,high-v.y));
        col=mix(col,vec3(.234,.344,.473),smoothstep(-px,px,low-v.y));
        col=mix(col,vec3(.515,.606,.697),1.-smoothstep(-.042,-.004,v.y));
        gl_FragColor=vec4(col,alpha);
        #include <colorspace_fragment>
      }`,
  })
  const dome = new T.Mesh(new T.BoxGeometry(2, 2, 2), sky)
  dome.position.set(x, 480, z)
  dome.frustumCulled = false
  dome.renderOrder = -5
  dome.name = 'Sierra daylight haze'
  batch.attach(dome)
}
