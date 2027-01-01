import * as T from 'three'

// Local binary asset, like surface.bin, but the values here are absolute
// NAVD88 eighth-metres. No driving grid offset or vertical scaling.
export async function loadFoothills() {
  const response = await fetch('./data/foothills.bin')
  if (!response.ok || !response.body) throw Error('Could not load east terrain')
  const raw = response.body.pipeThrough(new DecompressionStream('gzip'))
  const data = new Uint16Array(await new Response(raw).arrayBuffer())
  const count = data[2], indices = 3 * (2 * data[3] + data[4])
  if (data[0] !== 0x4648 || data[1] !== 2 || data.length !== 5 + 4 * count + indices)
    throw Error('Invalid east terrain')
  // Four independent, delta-coded streams. Reuse the decoded index buffer.
  for (const start of [5, 5 + count, 5 + 2 * count, 5 + 3 * count]) {
    const end = start + (start === 5 + 3 * count ? indices : count)
    for (let i = start + 1; i < end; i++) data[i] += data[i - 1]
  }
  const signed = new Int16Array(data.buffer, 10)
  const position = new Float32Array(3 * count)
  for (let i = 0; i < count; i++) {
    position[3 * i] = signed[i]
    position[3 * i + 1] = signed[i + count] / 8
    position[3 * i + 2] = signed[i + count * 2]
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.BufferAttribute(position, 3))
  const end = 5 + 3 * count + indices
  geometry.setIndex(new T.BufferAttribute(data.subarray(5 + 3 * count, end), 1))
  geometry.setAttribute('cover', new T.BufferAttribute(new Int8Array(data.buffer, 2 * end, count), 1, true))
  geometry.setAttribute('hillshade', new T.BufferAttribute(new Int8Array(data.buffer, 2 * end + count, count), 1, true))
  return geometry
}

export function addFoothills(
  scene: T.Scene, geometry: T.BufferGeometry, daylight: boolean,
  uniforms: T.ShaderMaterial['uniforms'], atmosphere: string,
) {
  const material = new T.ShaderMaterial({
    uniforms: { ...uniforms, daylight: { value: daylight } },
    toneMapped: false,
    vertexShader: /* glsl */ `
      attribute float cover, hillshade;
      varying vec3 viewRay;
      varying vec2 terrain;
      void main() {
        viewRay = position - cameraPosition;
        terrain = vec2(cover, hillshade);
        vec4 clip = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        // Extend only this background's depth range. x, y and w stay at
        // the true perspective projection, even for ridges beyond 5.5 km.
        gl_Position = vec4(clip.xy, clip.w - .060, clip.w);
      }`,
    fragmentShader: /* glsl */ `
      ${atmosphere}
      varying vec2 terrain;
      uniform bool daylight;
      void main() {
        float range = length(viewRay);
        vec3 d = viewRay / range;
        float east = eastWeight(d);
        // The original terrain tiles are streamed to ~790 m. Their outer
        // band is almost entirely city fog and overlaps this mesh.
        if (east <= 0. || range < 520.) discard;
        float light = terrain.y * (1. - uOvercast * .84), coverTone = terrain.x;
        float grass = max(0., coverTone), trees = max(0., -coverTone);
        float far = 1. - exp(-range * .00013);
        vec3 weatherFogSrgb = linToSrgb(uWeatherFog);
        vec3 fog = mix(daylight ? vec3(.655, .753, .875) : vec3(.737, .584, .698), weatherFogSrgb, uOvercast);
        vec3 col;
        if (daylight) {
          // Muted dry grass and wooded draws, softened by distance.
          vec3 base = vec3(.413,.413,.396) + vec3(.237,.132,-.034) * grass
                    - vec3(.195,.095,.083) * trees;
          col = mix(base, mix(vec3(.615,.712,.842), fog, uOvercast * .8), far);
          col += vec3(.46,.415,.34) * light * (1. - .68 * far);
          if (uOvercast > .001) {
            float luma = dot(col, vec3(.299, .587, .114));
            col = mix(col, mix(vec3(luma), fog * .86, .55), uOvercast * .76);
          }
        } else {
          float glow = exp(-5.2 * length(d - toSun)) * (1. - smoothstep(.14, .68, uOvercast));
          float warm = smoothstep(-.25, 1., dot(d.xz, toSun.xz));
          vec3 nearRidge = mix(vec3(.306,.314,.557), vec3(.364,.302,.505), warm);
          vec3 farRidge = mix(vec3(.532,.414,.654), vec3(.786,.398,.549), warm);
          col = mix(nearRidge, farRidge, far);
          col += vec3(.24,.104,.052) * glow * (.51 + .49 * far);
          col += vec3(.32,.234,.182) * light * (1. - .68 * far);
          col += (vec3(.065,.031,-.012)*grass - vec3(.124,.077,.04)*trees) * (1. - far);
          if (uOvercast > .001) {
            col = mix(col, fog * (.72 + .18 * far), uOvercast * .82);
          }
        }
        float air = smoothstep(735.,1420.,range) * smoothstep(.009,.064,d.y) * (1. - uOvercast * .35);
        if (afterDark) {
          fog = mix(vec3(.20,.216,.325), weatherFogSrgb, uOvercast);
          col = vec3(.089,.102,.19) + vec3(.062,.045,.066)*far + .04*light;
          if (uOvercast > .001) col = mix(col, fog * .76, uOvercast * .65);
        }
        col = mix(fog, col, air);
        if (east < 1.) {
          vec3 original = skyColor(d, 1.);
          col = mix(original, col, east);
        }
        gl_FragColor = vec4(sRGBTransferEOTF(vec4(clamp(col,0.,1.), 1.)).rgb, mix(1.0, 0.0, uPostFx));
        #include <colorspace_fragment>
      }`,
  })
  const mesh = new T.Mesh(geometry, material)
  mesh.name = 'East foothills'
  mesh.frustumCulled = false
  mesh.renderOrder = 998
  scene.add(mesh)
  return mesh
}
