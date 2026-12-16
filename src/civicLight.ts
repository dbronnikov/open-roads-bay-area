import type * as T from 'three'

// The game doesn't light individual street fixtures with dynamic point
// lights. Evaluate the light pools in local metres on the actual facade,
// including the underside of the bridge, without lighting the whole city.
const stone = /* glsl */ `
  vec3 p = civicPosition;
  float grain = fract(sin(dot(floor(p*72.),vec3(48.19,26.77,83.74))) * 5157.99);
  outgoingLight *= .977 + grain*.046;
  if (p.z>1.) {
    float entrance = smoothstep(-18.,-10.,p.x)*(1.-smoothstep(5.,9.,p.x));
    float under = (1.-smoothstep(7.43,7.49,p.y))*(1.-smoothstep(15.,18.,p.z));
    float pools = .5+.5*cos((p.x+14.)*2.936)*cos((p.z-10.4)*2.353);
    float lamps = entrance*under*(.48+.14*pools);
    float sign = exp(-length((p-vec3(11.,5.8,26.5))*vec3(.43,.22,.32)));
    float rim = exp(-length((p-vec3(-16.,17.6,12.8))*vec3(.27,.49,.42)));
    float wall = exp(-length((p-vec3(-22.,1.,19.4))*vec3(.24,.38,.51)));
    float edge = smoothstep(6.,19.,p.z)*smoothstep(6.,13.,p.y);
    outgoingLight += diffuseColor.rgb * (vec3(.89,.63,.32)*(lamps+.73*sign+.54*rim+.37*wall)
                         + vec3(.115,.095,.084)*edge);
    outgoingLight *= .68 + .32*smoothstep(-.28,1.15,p.y);
  }
`

// A muted, direction-dependent sunset in the low-e glass. The sky colour
// wraps the curved bays continuously while the mullions remain opaque.
const glazing = /* glsl */ `
  vec3 ray = normalize(civicWorld-cameraPosition);
  vec3 r = reflect(ray,normalize(civicNormal));
  float glint = smoothstep(.1,.94,r.x);
  float horizon = .095+.037*sin(21.*r.x)+.018*sin(39.*r.z);
  float skyline = smoothstep(horizon-.005,horizon+.005,r.y);
  vec3 sky = mix(vec3(.48,.26,.22),vec3(.096,.15,.28),smoothstep(.07,.44,r.y));
  sky = mix(sky, vec3(.04,.06,.142),smoothstep(.39,.85,r.y));
  sky = mix(vec3(.04,.058,.09),sky,skyline);
  float amount = (.17+.15*glint)*(1.-smoothstep(.17,.41,outgoingLight.r));
  outgoingLight = mix(outgoingLight,sky,amount);
`

// Broken reflections of the lit spandrel and the row of jets. The pond
// on the other side of the building has gentler waves and two aerators.
const water = /* glsl */ `
  if(civicPosition.z<0.) {
    vec2 p=civicPosition.xz;
    float r=min(length(p-vec2(-23.8,-32.15)),length(p-vec2(-2.17,-36.83)));
    float wave=sin(14.*p.y+sin(2.*p.x)+clock*1.34)+.47*sin(32.*p.y+2.*p.x-clock);
    float n=fract(sin(dot(floor(p*vec2(3.,32.)),vec2(53.7,23.6)))*2568.);
    float x=p.x+.23*wave+.52*n;
    float panes=pow(.5+.5*cos(3.98*x),4.)*smoothstep(-37.,-26.,p.y);
    float glint=panes*(.028+.13*n)*smoothstep(-24.,-14.,x);
    outgoingLight=diffuseColor.rgb*(.76+.26*n+.064*wave)
      + vec3(.34,.6,.7)*max(0.,sin(22.*r-clock*3.4))*exp(-r*1.47)
      + vec3(1.,.63,.39)*glint;
  } else {
    vec2 p = civicPosition.xz-vec2(0.,29.16);
    float n = fract(sin(dot(floor(p*vec2(6.,72.)),vec2(61.39,35.92))) * 3657.);
    float jet = floor(p.x/1.59+.5);
    vec2 q = vec2(p.x-1.59*jet, p.y+2.38+.068*jet*jet);
    float flowNoise=sin(5.*p.x+22.*p.y);
    float ripple=sin(34.*length(q)-3.*clock+.3*flowNoise)*exp(-length(q)*2.4);
    float flow = sin(29.*p.y+sin(4.*p.x)+clock*1.74)+.38*sin(45.*p.y+3.*p.x-clock);
    float x=p.x+.1*flow+.3*ripple+.28*(n-.5);
    float glow=pow(.5+.5*cos(3.95*x),5.)*(.2+.52*n);
    float upper = step(0.,civicPosition.y);
    float strip = smoothstep(.32,1.25,p.y+1.*sin(x*.27)+n*.33);
    vec3 base = mix(vec3(.063,.069,.085),vec3(.185,.21,.32),strip);
    base = mix(base,vec3(.18,.14,.107),upper);
    outgoingLight=base*(.63+.48*n+.17*flow) + vec3(1.,.744,.38)*glow*(.58+upper*.44);
    outgoingLight += vec3(.62,.66,.69)*max(0.,ripple);
  }
`

type Finish = 'stone' | 'glazing' | 'water'
export function civicLight(mat: T.Material, finish: Finish) {
  const clock = { value: 0 }
  const glass = finish === 'glazing'
  const varyings = 'varying vec3 civicPosition;\n' + (glass ? 'varying vec3 civicWorld, civicNormal;\n' : '')
  mat.customProgramCacheKey = () => 'city-hall-' + finish
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.clock = clock
    shader.vertexShader =
      varyings +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      civicPosition=position;
      ${glass ? 'civicNormal=mat3(modelMatrix)*normal; civicWorld=(modelMatrix*vec4(position,1.)).xyz;' : ''}
    `,
      )
    shader.fragmentShader =
      varyings +
      'uniform float clock;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
      ${{ stone, glazing, water }[finish]}
      #include <opaque_fragment>
    `,
      )
  }
  if (finish === 'water')
    mat.onBeforeRender = () => {
      clock.value = (performance.now() * 0.001) % 3600
    }
}
