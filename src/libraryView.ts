import type { PerspectiveCamera } from 'three'
import { libraryBase, libraryXZ } from './librarySite'
import { el } from './hud'

const views = [
  { button: 'North Main', eye: [0.55, 2.36, 29.7], aim: [0, 3.75, -1.6], fov: 51 },
  { button: 'Portico', eye: [-1.8, 1.58, 11.4], aim: [0, 2.94, -1], fov: 45 },
  { button: 'Library entrance', eye: [30.9, 1.74, 6.05], aim: [33.4, 2.99, -9.3], fov: 48 },
  { button: 'Corner tower', eye: [85.6, 8.4, 26.3], aim: [46.5, 6.18, -6], fov: 42 },
  { button: 'See the block', eye: [35, 87, 78], aim: [12, 2, -24], fov: 46 },
]

export function libraryView(camera: PerspectiveCamera) {
  let index = 0
  function update() {
    const { eye, aim, fov } = views[index]
    const portrait = Math.max(0, 1 - camera.aspect)
    const [x, z] = libraryXZ(eye[0], eye[2] + portrait * (index === 4 ? 98 : index === 0 ? 11 : 4))
    const [u, v] = libraryXZ(aim[0], aim[2])
    camera.position.set(x, libraryBase + eye[1], z)
    camera.lookAt(u, libraryBase + aim[1], v)
    camera.fov = Math.min(
      104,
      (Math.atan(Math.tan((fov * Math.PI) / 360) * Math.max(1, 1.27 / camera.aspect)) * 360) / Math.PI,
    )
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
  }
  function reset(i: number) {
    index = i
    el('viewInfo').textContent = index === 1 ? 'Milpitas Grammar School  ·  1915' : '160 North Main Street'
  }
  return {
    names: views.map(v => v.button),
    index: () => index,
    update,
    open: () => reset(0),
    next: (step = 1) => reset((index + step + views.length) % views.length),
  }
}
