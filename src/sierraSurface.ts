// All detail is registered to world metres. Keep the original marking
// texture for GPS, paint, the preserve apron and developed valley streets.
export const vergeShader = /*glsl*/ `
uniform sampler2D svCover,svShadows;
uniform vec4 svRect;
uniform vec2 svCenter;
uniform float svDay;
float svNoise(vec2 p) {return texture2D(grain,p/256.).r;}
vec3 sierraMaterial(vec3 col,vec3 base,vec3 p,vec3 n,float d,float fine,float pebble){
  vec2 coords=(p.xz-svRect.xy)*svRect.zw;
  vec4 land=texture2D(svCover,coords);
  if(land.a<.005) return col;
  float w=land.a*(1.-smoothstep(270.,476.,d));
  float day=svDay;
  float sun=clamp(.46+n.x*.95-n.z*.28-(1.-n.y)*.76,0.,1.);
  float face=1.-clamp(n.y,0.,1.);
  float moss=svNoise(p.xz*.39);
  float bed=svNoise(p.xz*.055);
  float broken=svNoise(p.xz*3.+vec2(.3,2.));
  float grit=svNoise(p.xz*10.);
  float streak=svNoise(vec2(.66*p.x+.35*p.z,p.y*7.+moss));
  // Sparse cast shadows, with light filtering through gaps in the crowns.
  vec2 sc=(p.xz-svCenter)/320.;
  float shade=texture2D(svShadows,sc+.5).r*(1.-smoothstep(.31,.485,length(sc)));
  shade*=.84+.43*broken+.16*grit;
  vec3 color=col;
  if(base.r>base.b*1.33 && base.r<.49 && base.g<base.r && base.b<.106){
    // Exposed mineral soil reads warmer than shaded chaparral. The folded
    // bands follow contours, even at boundaries between streaming cells.
    float shoulder=smoothstep(.195,.29,base.r);
    float ochre=clamp(bed*.62 + moss*.29 + .32*streak + .22*pebble-.11,0.,1.);
    vec3 straw=mix(vec3(.146,.084,.048),vec3(.49,.308,.103),ochre);
    straw=mix(straw,vec3(.067,.083,.038),clamp(land.r*.75+land.g*.50,0.,.91));
    float band=.5+.5*sin(p.y*8.+2.6*moss+.73*broken+dot(p.xz,vec2(.42,.48)));
    float cut=smoothstep(.053,.235,face+.075*(moss-.47)+.026*(broken-.5));
    float talus=clamp(.12+land.b*.57+cut*.76+.35*shoulder,0.,1.);
    vec3 soil=mix(vec3(.12,.076,.053),vec3(.405,.286,.173),.22+.36*band+.21*streak+.27*broken);
    vec3 gravel=mix(vec3(.115,.087,.073),vec3(.41,.317,.228),.12+.28*ochre+.40*grit);
    color=mix(mix(straw,soil,talus),gravel,shoulder);
    // Live PBR sun + hemisphere + 3D shadows light the hills; keep only subtle warm/cool aspect tint.
    color*=mix(vec3(.88,.90,.96),vec3(1.12,1.06,.96),sun);
    color*=mix(vec3(.92,.91,.98),vec3(1.04,1.04,1.02),day);
    color*=.72+.14*grit+.18*broken+.22*streak+.20*fine+.22*pebble;
    float strands=svNoise(vec2(dot(p.xz,vec2(1.6,1.1)),dot(p.xz,vec2(-8.,12.))));
    float dryDrift=smoothstep(.28,.82,bed*.72+moss*.43+.25*pebble);
    color+=vec3(.14,.081,.017)*dryDrift*(.4+strands)*(1.-max(shoulder,cut))*(1.-land.r);
    color*=1.+.22*(strands-.5);
    color*=1.-.59*(1.-smoothstep(.025,.14,base.r));
    // Pebble and scree highlights. Avoid noise in the distance.
    color+=(smoothstep(.76,.92,grit)*.085+smoothstep(.80,.9,.5+fine)*.046)*(.32+shoulder+cut*.5);
  } else if(base.b>base.r*1.08 && base.r<.21) {
    float light=.79+.19*day+.08*sun;
    float seal=.80+.23*bed+.19*moss+.12*pebble+fine*.32;
    vec3 ash=mix(base,vec3(base.g*.9,base.g*.95,base.g*1.12),.44);
    color=ash*light*seal+vec3(.034,.029,.023)*smoothstep(.69,.93,.5+fine);
    color*=1.-.22*smoothstep(.73,.9,grit);
    color*=.96+.13*broken;
  } else {
    color*=.91+.09*day+.17*fine+.1*(broken-.5);
  }
  // Reserve baked canopy shade for distant hillsides outside the live 3D shadow frustum.
  color*=mix(vec3(1.),vec3(.58,.64,.76),min(1.,shade)*smoothstep(34.,96.,d));
  return mix(col,color,w);
}
`
