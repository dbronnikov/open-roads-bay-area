import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Batches } from '../batch'
import type { Flat } from '../ground'
import type { SurveyFace } from '../survey'

// Yosemite Drive, Fire Station 2 approach through the bend east of Carnegie.
// City Street Lights Milpitas, single Leotek LEDs on 30 ft Type 15 standards.
// Use only live, clearance-checked supports. The 8 ft arm and low-profile
// housing approximate the city standard and a mid-size GreenCobra.
const posts = new Set([6380, 6277, 6258, 6259, 6254, 6257])
const height = 30 * 0.3048
const lens = 2.63
const rise = 0.61

function standard(shared: boolean, day: boolean) {
  const pieces: T.BufferGeometry[] = []
  function part(geo: T.BufferGeometry, hex: number, shaft = false) {
    const color = new T.Color(hex)
    const { position, normal } = geo.attributes
    const rgb = new T.BufferAttribute(new Float32Array(position.count * 3), 3)
    for (let i = 0; i < rgb.count; ++i) {
      // A restrained highlight on the road-facing side of the taper.
      const lit = shaft && !day ? Math.max(0, normal.getZ(i)) * position.getY(i) / height : 0
      rgb.setXYZ(i, color.r + lit * 0.68, color.g + lit * 0.52, color.b + lit * 0.33)
    }
    geo.setAttribute('color', rgb)
    pieces.push(geo)
  }
  // A shared pole already has a 125 mm shaft behind the speed panel.
  // Meet it below its cap, with room for the existing sign face.
  const bottom = shared ? 2.79 : 0.09
  part(new T.CylinderGeometry(0.045, shared ? 0.0625 : 0.1, height - bottom, 10, 3)
    .translate(0, (height + bottom) / 2, 0), 0x9299a2, true)
  if (!shared) {
    part(new T.CylinderGeometry(0.223, 0.235, 0.3, 10).translate(0, -0.066, 0), 0xaba8a1)
    part(new T.BoxGeometry(0.312, 0.043, 0.312).translate(0, 0.102, 0), 0x515969)
    for (const x of [-0.114, 0.114]) for (const z of [-0.114, 0.114])
      part(new T.CylinderGeometry(0.019, 0.019, 0.041, 6).translate(x, 0.14, z), 0xc0bdaf)
    part(new T.BoxGeometry(0.086, 0.193, 0.018).translate(0, 0.58, 0.095), 0x596070)
    part(new T.BoxGeometry(0.071, 0.17, 0.019).translate(0, 0.58, 0.098), 0xa2a4a3)
  }
  part(new T.CylinderGeometry(0.062, 0.065, 0.22, 8).translate(0, height - 0.08, 0), 0x606979)
  const path = new T.CatmullRomCurve3([
    new T.Vector3(0, -0.09, 0), new T.Vector3(0, 0.32, 0.69),
    new T.Vector3(0, 0.56, 1.37), new T.Vector3(0, rise, 2.44),
  ])
  part(new T.TubeGeometry(path, 10, 0.04, 7, false).translate(0, height, 0), 0xb1bac0)
  const y = height + rise
  const profile = [[0, -0.058], [0.133, -0.058], [0.155, -0.034], [0.152, 0.004],
    [0.12, 0.049], [0.08, 0.066], [0, 0.066]]
  part(new T.LatheGeometry(profile.map(([r, h]) => new T.Vector2(r, h)), 14)
    .scale(1, 1, 1.78).translate(0, y, 2.545), 0x969da5)
  part(new T.CylinderGeometry(0.045, 0.051, 0.067, 8).translate(0, y + 0.092, 2.48), 0x394652)
  part(new T.BoxGeometry(0.205, 0.012, 0.21).translate(0, y - 0.06, lens), 0x38414d)
  return { geo: mergeGeometries(pieces), mat: new T.MeshLambertMaterial({ vertexColors: true }) }
}

// Reuse a single instanced card per lens. A small bright centre survives at
// driver distance. Depth-test against trees and fade out above the cutoff.
function glare() {
  return {
    geo: new T.PlaneGeometry(4.8, 4.8),
    mat: new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      vertexShader: `
        varying vec2 offset;
        varying float intensity;
        void main() {
          vec4 lamp = modelMatrix * instanceMatrix[3];
          vec3 eye = cameraPosition - lamp.xyz;
          intensity = smoothstep(-.2, 2., -eye.y) * (1. - smoothstep(130., 315., length(eye)));
          offset = position.xy;
          vec4 view = viewMatrix * lamp;
          // Clear the housing at grazing angles while retaining foreground occlusion.
          view.xyz += vec3(offset, .32);
          gl_Position = projectionMatrix * view;
        }`,
      fragmentShader: `
        varying vec2 offset;
        varying float intensity;
        void main() {
          float radius = length(offset);
          float bloom = .46 * exp(-1.8 * radius) * (1. - smoothstep(1.7, 2.4, radius));
          float core = 1. - smoothstep(.05, .275, length(offset * vec2(.72, 1.55)));
          gl_FragColor = vec4(1., .935, .81, intensity * min(1., bloom + core));
          #include <colorspace_fragment>
        }`,
    }),
  }
}

function fixture(batch: Batches, decor: Flat, x: number, y: number, z: number, yaw: number, shared: boolean) {
  const day = location.search.includes('daylight')
  const key = shared ? 'yosemite-extension' : 'yosemite-post'
  if (!batch.parts.has(key)) batch.parts.set(key, standard(shared, day))
  batch.shape(key, x, y, z, 1, 1, 1, '#ffffff', yaw)
  const add = batch.frame(x, y, z, yaw)
  const level = height + rise - 0.072
  for (const side of [-1, 1])
    add('box', side * 0.048, level, lens, 0.088, 0.014, 0.184, day ? '#c4c9ca' : '#fffbee', 0, !day)
  if (!shared) decor.shadows.push([x, z, 0.52])
  if (day) return
  const u = x + lens * Math.sin(yaw), v = z + lens * Math.cos(yaw)
  if (!batch.parts.has('yosemite-glare')) batch.parts.set('yosemite-glare', glare())
  batch.shape('yosemite-glare', u, y + level - 0.022, v, 1, 1, 1, '#ffffff')
  // Fourth field orients the elongated pool on both terrain texture scales.
  decor.lights.push([u, v, 21, yaw])
}

export function yosemiteLight(batch: Batches, decor: Flat, id: number, x: number, y: number, z: number, yaw: number) {
  if (!posts.has(id)) return false
  fixture(batch, decor, x, y, z, yaw, false)
  return true
}

// City sign 2894 shares light 6322. Sign 2682 shares 6274. Their independent
// surveys agree within 1 cm. Aim toward Yosemite, independently of sign yaw.
export function yosemiteExtension(batch: Batches, decor: Flat, f: SurveyFace, ground: (x: number, z: number) => number) {
  if (!f.light || f.code !== 'R2-1' || (f.id !== 2894 && f.id !== 2682)) return
  fixture(batch, decor, f.x, ground(f.x, f.z), f.z, f.id === 2894 ? 0.56 : -2.51, true)
}

// Two soft shoulders extend along the road. Screen preserves the stripe and
// curb contrast. No separate meshes, per-frame light loops or extra passes.
export function paintYosemiteLight(ctx: CanvasRenderingContext2D, x: number, z: number, r: number, yaw: number) {
  ctx.save()
  ctx.translate(x, z)
  ctx.rotate(-yaw)
  ctx.globalCompositeOperation = 'screen'
  const pool = (u: number, v: number, w: number, d: number, alpha: number) => {
    ctx.save()
    ctx.translate(u, v)
    ctx.scale(w, d)
    const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
    grad.addColorStop(0, '#ffdfa7')
    grad.addColorStop(0.36, 'rgba(255,225,171,.82)')
    grad.addColorStop(0.74, 'rgba(246,220,180,.28)')
    grad.addColorStop(1, 'rgba(238,217,192,0)')
    ctx.globalAlpha = alpha
    ctx.fillStyle = grad
    ctx.fillRect(-1, -1, 2, 2)
    ctx.restore()
  }
  pool(0, 2.9, r, 11.4, 0.44)
  for (const side of [-1, 1]) pool(6.7 * side, 2.1, 12.3, 7.9, 0.155)
  ctx.restore()
}
