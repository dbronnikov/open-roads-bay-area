import * as T from 'three'
import type { Model } from './campusGeometry'
import type { Lot } from './map'

type Face = ReturnType<Model['edge']>
const steel = '#e2ebef',
  graphite = '#263847',
  blue = '#243c53'

// A single opaque pass for the whole curtain wall. The sky and distant
// tree line are simulated in reflection space, with small pane-to-pane shifts.
// No scene capture, second camera, external texture, or visible interior.
function glazing(m: Model) {
  const position: number[] = [],
    normal: number[] = [],
    uv: number[] = []
  function cover(f: Face, h: number) {
    const n = Math.max(1, Math.round(f.w / 1.52))
    const a = f.pt(0, 0, 0),
      b = f.pt(0, 0, 1)
    for (const [u, y] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 0],
      [1, 1],
      [0, 1],
    ]) {
      position.push(...f.pt((u - 0.5) * f.w, 0.31 + y * (h - 0.53), 0.058))
      normal.push(b[0] - a[0], 0, b[2] - a[2])
      uv.push(u * n, y * (h - 0.53))
    }
    // Extruded perimeter posts and transoms catch low sun at grazing angles.
    for (const k of [-1, 1]) f.box(k * (f.w / 2 - 0.045), h / 2, 0.083, 0.1, h, 0.135, steel)
    f.box(0, -0.32, 0.061, f.w, 1.27, 0.17, '#798792')
    f.box(0, 0.32, 0.1, f.w, 0.075, 0.24, steel)
    for (const y of h > 7 ? [3.28, 4.34, 7.12] : [3.23, 3.83]) {
      f.box(0, y - 0.084, 0.09, f.w, 0.088, 0.095, graphite)
      f.box(0, y, 0.135, f.w + 0.05, 0.105, 0.24, steel)
    }
    f.box(0, h - 0.22, 0.126, f.w, 0.082, 0.24, '#cdd6df')
  }
  function finish() {
    const geo = new T.BufferGeometry()
    for (const [name, vals, n] of [
      ['position', position, 3],
      ['normal', normal, 3],
      ['uv', uv, 2],
    ] as const)
      geo.setAttribute(name, new T.Float32BufferAttribute(vals, n))
    const mat = new T.ShaderMaterial({
      uniforms: T.UniformsUtils.clone(T.UniformsLib.fog),
      fog: true,
      vertexShader: /* glsl */ `
        #include <fog_pars_vertex>
        varying vec3 incident, faceN;
        varying vec2 pane;
        void main(){
          vec4 mvPosition = modelViewMatrix * vec4(position,1.);
          incident = (modelMatrix * vec4(position,1.)).xyz - cameraPosition;
          faceN = normal;
          pane = uv;
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: /* glsl */ `
        #include <fog_pars_fragment>
        varying vec3 incident, faceN;
        varying vec2 pane;
        float hash(float x) {
          float q = fract(x * .1031);
          q *= q + 33.33;
          return fract(q * (q + q));
        }
        void main(){
          vec3 eye = normalize(incident);
          vec3 r = reflect(eye, faceN);
          float cell = floor(pane.x) + 43. * step(4., pane.y);
          float warp = hash(cell + 11.) - .5;
          float h = r.y + .013 * warp;
          float az = atan(r.x, r.z);
          float warm = smoothstep(-.25,1.,dot(r.xz,vec2(.979,-.204)));
          float fresnel = pow(clamp(1. + dot(eye, faceN), 0., 1.), 3.);
          vec3 horizon = mix(vec3(.47,.74,.87), vec3(.98,.65,.58), warm);
          vec3 sky = mix(horizon,vec3(.18,.43,.66),smoothstep(.035,.27,h));
          sky = mix(sky,vec3(.063,.17,.33),smoothstep(.21,.65,h));
          float ridge = .049 + .015*sin(az*8.) + .009*sin(az*18.);
          sky = mix(vec3(.26,.41,.53),sky,smoothstep(ridge-.006,ridge+.006,h));
          float tree = az*11.7 + .02*warp;
          float canopy = .014 + .091*hash(floor(tree)+32.)*
            sqrt(max(0.,1.-pow(abs(2.*fract(tree)-1.),2.))) + .005*sin(az*138.);
          float aa = clamp(fwidth(h),.003,.035);
          vec3 grove = mix(vec3(.075,.16,.23),vec3(.15,.27,.34),hash(floor(tree)+9.));
          canopy += .005*sin(az*55.) + .004*cos(az*180.) + .002*sin(az*434.);
          grove += .025*sin(az*69.+h*16.) * (1.-smoothstep(.0,.085,h));
          vec3 c = mix(grove,sky,smoothstep(canopy-aa,canopy+aa,h));
          c *= 1. - .12*smoothstep(.22,.48,abs(fract(pane.x)-.5));
          c = mix(vec3(.12,.22,.31), c, smoothstep(-.105,-.01,h));
          c += vec3(.64,.51,.29)*exp(-24.*length(r-vec3(.968,.15,-.202)));
          c *= vec3(.78,.90,.98) + .115*warp + .18*fresnel;
          c *= 1. - .28*step(2.92,pane.y)*(1.-step(4.01,pane.y));
          float joint = abs(fract(pane.x+.5)-.5);
          float dx = max(.0001, fwidth(pane.x));
          float bar = 1. - smoothstep(.012 - .48*dx,.012 + .48*dx,joint);
          c = mix(c, vec3(.075,.12,.18),bar*(1.-smoothstep(.045,.23,dx)));
          c *= .69 + .31*smoothstep(0.,.67,pane.y);
          #ifdef USE_FOG
            c *= .62 + .38*smoothstep(.12,.5,fogColor.r);
          #endif
          gl_FragColor = sRGBTransferEOTF(vec4(clamp(c,0.,1.),1.));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    })
    const mesh = new T.Mesh(geo, mat)
    geo.computeBoundingBox()
    geo.boundingBox!.getCenter(mesh.position)
    geo.translate(-mesh.position.x, -mesh.position.y, -mesh.position.z)
    mesh.userData.release = () => mat.dispose()
    m.batch.attach(mesh)
  }
  return { cover, finish }
}

export function greatMall(m: Model, lot: Lot) {
  const p = lot.ring,
    y = lot.base!
  const yaw = Math.atan2(p[2][0] - p[3][0], p[2][1] - p[3][1])
  const site = m.frame(...p[3], yaw, y)
  // OSM 157809688. Low west wing, high east wing. The 2020 USGS 3DEP
  // class-6 medians are 5.73 and 8.87 m. Snap the step to the OSM jog
  // 0.5 m from its estimated position. Small parapets sit above the roofs.
  const joint = site.at(27.82, 13.2),
    elbow = site.at(31.8, 13.2)
  const roof = '#' + (lot.rgb ?? 0xced1d8).toString(16).padStart(6, '0')
  const west = m.flat([p[1], p[2], p[3], p[4], elbow, joint], y, 5.73, blue, roof, steel)
  const east = m.flat(
    [p[0], p[1], joint, elbow, p[5], p[6], p[7], p[9], p[10], p[11], p[12]],
    y,
    8.87,
    blue,
    roof,
    steel,
  )
  const facade = glazing(m)
  for (const i of [0, 1, 2, 3]) facade.cover(west[i], 5.73)
  for (const i of [0, 3, 4, 5, 6, 7, 8, 9, 10]) facade.cover(east[i], 8.87)
  facade.finish()
  // Slim painted beams along the upper wing and a deep shadow line at its return.
  for (const i of [6, 7, 8]) {
    const f = east[i],
      bays = Math.round(f.w / 6)
    for (let j = 0; j <= bays; j++) {
      const u = (j / bays - 0.5) * (f.w - 0.25)
      f.box(u, 2.11, 0.19, 0.134, 4.29, 0.31, steel)
      f.box(u, 4.17, 0.185, 0.29, 0.086, 0.35, '#b8c3cb')
    }
  }
  east[1].pane(0, 5.74, 8.61, 0.027, east[1].w, '#566a7b', '#9eb4bf')
  // Road views identify the school in the UI. Exact sign elevations are unknown.
  // Set-back rooftop silhouettes along the seam visible in the NAIP 2022
  // exterior and 3DEP upper tail. Their small individual forms are approximate.
  site.box(31.25, 8.94, 32.25, 6.17, 0.14, 36.8, '#707b86')
  for (const [u, v, w, d, h] of [
    [31.65, 18.4, 3.2, 6.1, 1.35],
    [31.72, 24.1, 3.25, 3.7, 1.13],
    [31.65, 31.7, 3.21, 6.08, 2.21],
    [31.97, 41.96, 3.5, 4.1, 2.65],
    [31.9, 46.8, 2.86, 3.68, 1.26],
    [13.8, 16.9, 2.67, 2.43, 1.42],
    [24.5, 22, 1.6, 6.8, 1.5],
    [63.6, 30.1, 2.13, 1.9, 1.1],
  ]) {
    const base = u < 27 ? 5.73 : 8.87
    site.box(u, base + h * 0.5, v, w, h, d, '#939da7')
    site.box(u, base + h - 0.1, v, w + 0.1, 0.16, d + 0.1, '#d2d6d7')
    for (const side of [-1, 1])
      site.box(u + side * w * 0.5, base + h * 0.53, v, 0.09, h * 0.49, d * 0.85, '#526370')
  }

  // The upper block overlooks the existing lot and lawn. Recessed-looking
  // paired doors and a steel brow are an exterior interpretation.
  const face = east[6]
  const entry = -14.7
  face.paving(entry, 7.57, 14.6, 15.35, '#afa9a0')
  face.canopy(entry, 0.42, 11.72, 3.75, 3.38, '#adbfc9', steel, 3)
  for (const offset of [-2.06, 2.06]) {
    face.doors(entry + offset, 0.31, graphite)
    face.glow(entry + offset, 3.02, 3.58, 2.05)
  }
  face.box(entry, 3.5, 4.14, 11.79, 0.32, 0.13, steel)
  site.paving(48.6, 7.19, 30.2, 12.81, '#617d55', true)
  site.paving(48.82, 14.61, 31.21, 2.43, '#ada69b')
  for (const u of [40.2, 49.1, 59.4]) m.tree(...site.at(u, 7.65), 6.8, 'oak', 6)
  site.bed(47.5, 12.3, 25.4, 1.59, 0.94)

  // Shallow planted margins on Montague, Falcon and Great Mall Parkway.
  // The existing trees at the Parkway bend already provide the tall canopy.
  site.paving(58.9, 55.35, 51.3, 5.62, '#58654d', true)
  site.paving(58.9, 57.7, 51.4, 1.53, '#b4aba0')
  site.paving(86.48, 33.4, 3.66, 37.1, '#a09b95')
  site.paving(-2.45, 18.8, 4.9, 37.1, '#55664f', true)
  site.paving(13.5, 42.3, 27.48, 3.17, '#998f87')
  for (const u of [38.8, 50.6, 62.5, 74.9]) site.bed(u, 54.1, 10.1, 1.39, 0.97)
  for (const v of [21.1, 32.6, 44.4]) site.bed(86.1, v, 1.69, 2.7, 1.14)
  for (const v of [7, 16, 26, 34]) {
    const f = m.frame(...site.at(-1.6, v), yaw - Math.PI / 2)
    f.bed(0, 0, 6.43, 1.48, 1.24)
  }
  for (const [u, v, h] of [
    [-5, 3, 6.5],
    [-8.9, 20.1, 7.2],
    [-3.8, 34.3, 5.55],
    [88, 20, 6.9],
    [87.8, 47.4, 7.15],
  ])
    m.tree(...site.at(u, v), h, 'oak', h * 0.82)
  site.bed(11.4, 44.91, 15.2, 1.68, 0.95)
}
