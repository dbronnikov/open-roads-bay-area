import * as T from 'three'
import type { Design } from './shape'

export const matte = (color: string) =>
  new T.MeshStandardMaterial({ color, roughness: 0.69, metalness: 0.12, side: T.DoubleSide })
export const solid = (color: string) => new T.MeshBasicMaterial({ color, side: T.DoubleSide })

// The city has a procedural sky and no environment map. Sample a compact
// sunset and skyline in the reflected direction, keeping highlights in world
// space as the car changes heading. All mixing below is in linear colour.
function enamel(color: string, kind: 'paint' | 'glass' | 'metal' | 'screen', height: number, local = false) {
  return new T.ShaderMaterial({
    uniforms: { tint: { value: new T.Color(color) }, height: { value: height } },
    defines: { [kind.toUpperCase()]: 1 },
    side: T.DoubleSide,
    transparent: kind === 'screen',
    depthWrite: kind !== 'screen',
    forceSinglePass: true,
    vertexShader: `
      #include <common>
      uniform float height;
      varying vec3 eye,n;
      varying float h;
      void main(){
        vec4 p=modelMatrix*vec4(position,1.);
        eye=cameraPosition-p.xyz;
        n=inverseTransformDirection(normalMatrix*normal,viewMatrix);
        h=position.y/height;
        gl_Position=projectionMatrix*${local ? '(modelViewMatrix*vec4(position,1.))' : 'viewMatrix*p'};
      }`,
    fragmentShader: `
      uniform vec3 tint;
      varying vec3 eye,n;
      varying float h;
      void main(){
        vec3 V=normalize(eye);
        vec3 N=normalize(n)*(gl_FrontFacing?1.:-1.);
        vec3 R=reflect(-V,N);
        float edge=pow(1.-clamp(dot(N,V),0.,1.),4.);
        vec3 sun=normalize(vec3(.96,.18,-.23));
        float w=smoothstep(-.75,.9,dot(R,sun));
        float a=R.y;
        float horizon=.08+.026*sin(11.*R.x+8.*R.z)+.018*sin(41.*R.x-35.*R.z);
        float ridge=smoothstep(horizon-.009,horizon+.023,a);
        vec3 sky=mix(vec3(.58,.46,.98),vec3(1.6,.57,.29),w);
        sky=mix(sky,vec3(.32,.28,.62),smoothstep(.11,.36,a));
        sky=mix(sky,vec3(.076,.11,.28),smoothstep(.34,.97,a));
        float windows=.45+.55*smoothstep(-.4,.2,sin(R.x*23.+R.z*13.));
        vec3 ground=mix(vec3(.2,.16,.23),vec3(.016,.012,.034)*windows,smoothstep(-.75,-.09,a));
        vec3 env=mix(ground,sky,ridge);
        vec3 sunColor=vec3(1.,.72,.46);
        float highlight=max(0.,dot(R,sun));
        env+=sunColor*(1.12*pow(highlight,69.)+2.4*pow(highlight,535.));
        // Broad reflected light strips show the curvature of the sheet metal.
        float strip=a+.11*R.z-.064*R.x;
        env+=vec3(.69,.82,1.)*smoothstep(.4,.45,strip)*(1.-smoothstep(.46,.55,strip))*windows;
        env+=vec3(.35,.34,.56)*smoothstep(.82,.86,strip)*(1.-smoothstep(.875,.95,strip));
        float opacity=1.;
        #ifdef PAINT
          float light=dot(N,normalize(vec3(.9,.67,-.44)));
          float diffuse=.265+.225*max(0.,light)+.275*smoothstep(-.21,.42,N.y)+.162*N.y;
          diffuse*=.65+.35*smoothstep(.04,.32,h);
          vec3 flake=mix(tint*tint,tint,.51+.47*smoothstep(-.12,.32,N.y));
          vec3 c=flake*diffuse+env*(.088+.47*edge);
          c+=vec3(.132,.123,.174)*pow(max(0.,N.y),8.)*tint;
          c+=vec3(.082,.071,.151)*smoothstep(.08,.16,N.y)*(1.-smoothstep(.23,.42,N.y));
          c+=tint*.28*smoothstep(.38,.64,h)*(1.-smoothstep(.66,.76,h));
          c*=.65+.35*smoothstep(.07,.24,h);
        #elif defined(METAL)
          vec3 c=env*.97+vec3(.145,.133,.18)*(.41+.59*N.y)+.08;
        #elif defined(GLASS)
          vec3 c=tint*.46+env*(.16+.32*edge)+vec3(.024,.034,.059)*smoothstep(.5,1.,h);
          c*=.59+.41*smoothstep(.46,1.,h);
        #else
          vec3 c=tint*.57+env*.27;
          opacity=.34+.49*edge;
        #endif
        gl_FragColor=vec4(c,opacity);
        #include <colorspace_fragment>
      }`,
  })
}
export function finishes(d: Design) {
  // Match the standard material's camera-relative vertex transform. Resolving
  // deltas in the world frame can put the painted skin through the lamp map.
  const local = d.id === 'frs' || d.id === 'miata' || d.id === 's2000'
  return {
    paint: enamel(d.spec.color, 'paint', d.H, local),
    chrome: enamel('#ffffff', 'metal', d.H, local),
    glass: enamel('#12182a', 'glass', d.H, local),
    screen: enamel('#273657', 'screen', d.H, local),
    black: matte('#141521'),
    trim: matte('#292b39'),
    gap: solid('#191427'),
    tail: solid('#ff3424'),
  }
}
export type Palette = ReturnType<typeof finishes>
