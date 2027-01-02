import type * as T from 'three'

export type RoadLights = {
  vehicle: { value: T.Vector4 }
  footprint: { value: T.Vector2 }
  brake: { value: number }
  carY: { value: number }
}

// Share asymmetric dual-beam headlamp cones, rear glow and the tire contact
// shadow between streamed terrain and elevated meshes. Reject the surface a
// level below. Keep free of lookdev globals so all callers stay compatible.
export const vehicleLight = `
    uniform vec4 vehicle;
    uniform vec2 footprint;
    uniform float brake, carY;
    vec3 vehicleLight(vec3 col, vec3 wp) {
      if (abs(wp.y-carY)>3.) return col;
      vec2 rel=wp.xz-vehicle.xy;
      float along=dot(rel,vehicle.zw);
      float sSide=dot(rel,vec2(-vehicle.w,vehicle.z));
      float side=abs(sSide);
      float fwd=max(0.,along);
      float lampOff=footprint.x*.78;
      float front=smoothstep(footprint.y-.35,footprint.y+1.35,along);
      float wL=.46+fwd*.076;
      float wR=.50+fwd*.094;
      float uL=(sSide+lampOff+fwd*.030)/wL;
      float uR=(sSide-lampOff-fwd*.052)/wR;
      float coreL=exp(-uL*uL)*(1.-smoothstep(12.,38.,along));
      float coreR=exp(-uR*uR)*(1.-smoothstep(15.,44.,along));
      float coreAtten=1./(1.+.0020*fwd*fwd);
      float core=(coreL*.92+coreR*1.04)*front*coreAtten;
      float spillW=1.95+fwd*.27;
      float uSp=(sSide-fwd*.035)/spillW;
      float spillEnv=smoothstep(footprint.y-.45,footprint.y+1.0,along)*(1.-smoothstep(5.,26.,along))/(1.+.0075*fwd*fwd);
      float spill=exp(-uSp*uSp)*spillEnv;
      float uK=(sSide-(1.7+fwd*.15))/(1.8+fwd*.19);
      float curbKick=smoothstep(-.2,2.1,sSide)*exp(-uK*uK)*smoothstep(footprint.y,footprint.y+2.4,along)*(1.-smoothstep(10.,34.,along));
      vec3 beam=vec3(.19,.180,.152)*core+vec3(.078,.072,.062)*(spill*.58+curbKick*.42);
      col+=beam/(1.+beam*.45);
      col+=vec3(.22,.018,.013)*(.4+brake)*exp(-4.*abs(side-footprint.x*.76)-abs(along+footprint.y+.1)*2.);
      vec2 shadow=vec2(side,abs(along))/footprint;
      col*=mix(.28,1.,smoothstep(.78,1.32,length(shadow)));
      col*=mix(.45,1.,smoothstep(.7,1.06,max(shadow.x,shadow.y)));
      return col;
    }
`
