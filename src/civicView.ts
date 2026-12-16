import * as T from 'three'
import { el } from './hud'
import { landing } from './civicGeometry'
import { civicXZ } from './civicSite'

// Keep the car on a mapped drive while looking across the pedestrian plaza.
export function civicView(camera: T.PerspectiveCamera, refresh: () => void) {
  let current = -1,
    turn = 0,
    tilt = 0,
    zoom = 1
  let drag: { id: number; x: number; y: number } | undefined
  const scene = el('scene')
  const views = [
    { name: 'Street level', eye: [-13.65, 2.8, 49.72], aim: [0.25, 8.26, 17], fov: 58 },
    { name: 'Fountain', eye: [-5.6, 3.7, 41.1], aim: [0.55, 2.99, 22], fov: 52 },
    { name: 'See the block', eye: [-32, 71, 87], aim: [0, 4.6, 3], fov: 47 },
    { name: 'Water garden', eye: [14.15, 17.7, -47.7], aim: [-6, 4.2, -22], fov: 60 },
  ]
  function reset(index: number) {
    current = index
    turn = tilt = 0
    zoom = 1
    drag = undefined
    if (current >= 0) {
      el('viewNow').textContent = views[(current + 1) % views.length].name
      el('viewInfo').textContent = current === 2 ? 'Drag to orbit' : '455 E Calaveras Blvd'
    }
  }
  scene.addEventListener('pointerdown', (e) => {
    if (current < 0 || drag) return
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY }
    scene.setPointerCapture(e.pointerId)
  })
  scene.addEventListener('pointermove', (e) => {
    if (current < 0 || drag?.id !== e.pointerId) return
    turn += (e.clientX - drag.x) * 0.005
    tilt = T.MathUtils.clamp(tilt + (e.clientY - drag.y) * 0.004, -0.57, 0.8)
    drag.x = e.clientX
    drag.y = e.clientY
    refresh()
  })
  scene.addEventListener('lostpointercapture', () => {
    drag = undefined
  })
  scene.addEventListener('dblclick', () => {
    if (current >= 0) {
      reset(current)
      refresh()
    }
  })
  scene.addEventListener(
    'wheel',
    (e) => {
      if (current < 0) return
      e.preventDefault()
      zoom = T.MathUtils.clamp(zoom * Math.exp(e.deltaY * 0.0015), 0.36, 1.44)
      refresh()
    },
    { passive: false },
  )

  function update() {
    const { eye, aim, fov } = views[current]
    const narrow = T.MathUtils.smoothstep(1 - camera.aspect, 0, 0.62)
    const [x, z] = civicXZ(
      eye[0] + (current === 0 ? 10 * narrow : 0),
      eye[2] + [8.4, 2, 39, -2][current] * narrow,
    )
    const [tx, tz] = civicXZ(aim[0], aim[2])
    const target = new T.Vector3(tx, landing + aim[1], tz)
    const orbit = current === 2
    const offset = new T.Vector3(x, landing + eye[1], z).sub(target)
    if (orbit) offset.applyAxisAngle(new T.Vector3(0, 1, 0), turn)
    camera.position.copy(target).add(offset)
    camera.lookAt(target)
    camera.rotation.reorder('YXZ')
    if (!orbit) camera.rotation.y += turn
    camera.rotation.x += tilt
    const vertical = (fov * Math.PI) / 360
    camera.fov = Math.min(
      108,
      (Math.atan(Math.tan(vertical) * zoom * Math.max(1, 1.45 / camera.aspect)) * 360) / Math.PI,
    )
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
  }
  return {
    active: () => current >= 0,
    open: () => reset(0),
    leave: () => reset(-1),
    next: (step = 1) => reset((current + step + views.length) % views.length),
    update,
    water: () => current === 0 || current === 1 || current === 3,
  }
}
