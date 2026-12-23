import * as T from 'three'
import type { Car } from '../drive'
import { vehicles } from '../vehicles'
import { makeModel } from '../roadster'
import { sampleGhost, type Ghost } from './records'
import type { Course, Gate } from './course'

function banner(text: string, color: string) {
  const image = document.createElement('canvas')
  image.width = 1024
  image.height = 128
  const ctx = image.getContext('2d')!
  ctx.fillStyle = '#17162e'
  ctx.fillRect(0, 0, 1024, 128)
  ctx.fillStyle = color
  ctx.fillRect(0, 116, 1024, 12)
  for (const side of [0, 1])
    for (let j = 0; j < 4; j++)
      for (let i = 0; i < 6; i++) if ((i + j) % 2 === 0) ctx.fillRect(side * 850 + i * 29, j * 29, 29, 29)
  ctx.textAlign = 'center'
  ctx.font = 'italic 800 92px "Barlow Condensed", sans-serif'
  ctx.fillText(text, 512, 91, 644)
  const map = new T.CanvasTexture(image)
  map.colorSpace = T.SRGBColorSpace
  return map
}

// Markers and the pace car live only in the renderer. They never enter a
// collision grid, driveHit, navigation, or the player's camera hierarchy.
function arch(gate: Gate, name: string, finish: boolean) {
  const color = finish ? '#ff8eae' : '#61ffe3'
  const root = new T.Group()
  root.position.set(gate.x, gate.y, gate.z)
  root.rotation.y = -gate.yaw
  const width = gate.halfWidth
  const light = new T.MeshBasicMaterial({ color })
  const dark = new T.MeshBasicMaterial({ color: '#19182f' })
  const box = (x: number, y: number, w: number, h: number, material: T.Material) => {
    const part = new T.Mesh(new T.BoxGeometry(w, h, material === dark ? 0.21 : 0.24), material)
    part.position.set(x, y, 0)
    root.add(part)
  }
  for (const side of [-1, 1]) {
    box(side * (width + 0.16), 2, 0.28, 6.1, dark)
    box(side * width, 2, 0.09, 6.1, light)
    for (let i = 0; i < 3; i++) box(side * (width + 0.15), 0.4 + i * 0.39, 0.32, 0.18, light)
  }
  const sign = new T.Mesh(
    new T.PlaneGeometry(2 * width + 0.6, 1.15),
    new T.MeshBasicMaterial({ map: banner(name, color) }),
  )
  sign.position.set(0, 4.54, 0.13)
  root.add(sign)
  return root
}

function phantom(scene: T.Scene, ghost: Ghost) {
  const spec = vehicles.find((v) => v.id === ghost.score.carId)!
  const model = makeModel(spec)
  const shader = new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: { fade: { value: 0 } },
    vertexShader: `
      varying vec3 n, eye;
      void main() {
        vec4 p = modelViewMatrix * vec4(position, 1.);
        n = normalMatrix * normal;
        eye = -p.xyz;
        gl_Position = projectionMatrix * p;
      }`,
    // A screen-door fade lets the silhouette stay legible without drawing
    // every inner panel through the body or hiding the player's sightline.
    fragmentShader: `
      varying vec3 n, eye;
      uniform float fade;
      void main() {
        float edge = pow(1. - abs(dot(normalize(eye),normalize(n))), 2.);
        float mask = fract(dot(floor(gl_FragCoord.xy),vec2(.5,.25)));
        if (mask + .125 > fade * (.39 + .55*edge)) discard;
        gl_FragColor = vec4(mix(vec3(.05,.56,.81),vec3(.52,1.,1.),edge),1.);
        #include <colorspace_fragment>
      }`,
  })
  // Restore the original materials before disposing the model so its
  // generated textures and all wheel geometry are released as usual.
  const originals = new Map<T.Mesh, T.Material | T.Material[]>()
  model.root.traverse((o) => {
    if (o instanceof T.Sprite) o.visible = false
    if (o instanceof T.Mesh) {
      originals.set(o, o.material)
      o.material = shader
    }
  })
  scene.add(model.root)
  return {
    draw(car: Car, elapsed: number) {
      const p = sampleGhost(ghost, elapsed)
      const distance = p ? Math.hypot(car.x - p.x, car.z - p.z) : 0
      model.root.visible = !!p && distance > 1.6 && distance < 250
      if (!model.root.visible || !p) return
      shader.uniforms.fade.value = T.MathUtils.smoothstep(distance, 1.6, 5)
      model.root.position.set(p.x, p.y + 0.018, p.z)
      model.root.rotation.set(p.tilt, -p.yaw, p.bank, 'YXZ')
    },
    dispose() {
      for (const [mesh, material] of originals) mesh.material = material
      shader.dispose()
      model.dispose()
    },
  }
}

export function markers(scene: T.Scene, course: Course) {
  const arches = course.gates.map((gate, i) => {
    const finish = i === course.gates.length - 1
    const marker = arch(gate, finish ? 'FINISH' : 'CHECKPOINT  ' + String(i + 1).padStart(2, '0'), finish)
    marker.visible = false
    scene.add(marker)
    return marker
  })
  let opponent: ReturnType<typeof phantom> | undefined
  function clear() {
    opponent?.dispose()
    opponent = undefined
    for (const arch of arches) arch.visible = false
  }
  return {
    clear,
    dispose() {
      clear()
      const materials = new Set<T.MeshBasicMaterial>()
      for (const arch of arches) {
        scene.remove(arch)
        arch.traverse((part) => {
          if (!(part instanceof T.Mesh)) return
          part.geometry.dispose()
          materials.add(part.material)
        })
      }
      for (const material of materials) {
        material.map?.dispose()
        material.dispose()
      }
    },
    start(ghost?: Ghost) {
      clear()
      if (ghost) opponent = phantom(scene, ghost)
    },
    draw(car: Car, passed: number, elapsed: number) {
      arches.forEach((arch, i) => {
        arch.visible = i === passed
      })
      opponent?.draw(car, elapsed)
    },
  }
}
