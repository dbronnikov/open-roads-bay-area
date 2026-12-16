import type * as T from 'three'

export type RoadLights = {
  vehicle: { value: T.Vector4 }
  footprint: { value: T.Vector2 }
  brake: { value: number }
  carY: { value: number }
}

// Share headlamp cones, rear glow and the tire contact shadow between
// streamed terrain and elevated meshes. Reject the surface a level below.
export const vehicleLight = `
    uniform vec4 vehicle;
    uniform vec2 footprint;
    uniform float brake, carY;
    vec3 vehicleLight(vec3 col, vec3 wp) {
      if (abs(wp.y-carY)>3.) return col;
      vec2 rel=wp.xz-vehicle.xy;
      float along=dot(rel,vehicle.zw);
      float side=abs(dot(rel,vec2(-vehicle.w,vehicle.z)));
      float lane=exp(-pow(abs(side-footprint.x*.78)/(.68+max(0.,along)*.13),2.));
      float beam=smoothstep(footprint.y-.4,footprint.y+2.,along)*(1.-smoothstep(4.,24.,along));
      col+=vec3(.17,.162,.14)*lane*beam;
      col+=vec3(.22,.018,.013)*(.4+brake)*exp(-4.*abs(side-footprint.x*.76)-abs(along+footprint.y+.1)*2.);
      vec2 shadow=vec2(side,abs(along))/footprint;
      col*=mix(.28,1.,smoothstep(.78,1.32,length(shadow)));
      col*=mix(.45,1.,smoothstep(.7,1.06,max(shadow.x,shadow.y)));
      return col;
    }
`
