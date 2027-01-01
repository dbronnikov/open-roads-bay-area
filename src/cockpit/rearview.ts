import * as T from 'three'

export type MirrorPass = (
  renderer: T.WebGLRenderer,
  scene: T.Scene,
  front: T.PerspectiveCamera,
  sky: (camera: T.PerspectiveCamera) => void,
  mobile: boolean,
  frame: number,
) => void

let contextGeneration = 0

/** Mark all active driver mirrors to rebuild their render targets after WebGL context restore. */
export function onMirrorContextRestored() {
  contextGeneration++
}

// Live driver-side mirror for any fitted cockpit's left glass mesh.
// Immediately reparents `lens` onto `cabin` so `batch(shell)` cannot merge it.
// Lazily allocates its WebGLRenderTarget only when enabled on desktop after warmup.
export function driverMirror(
  cabin: T.Group,
  lens: T.Mesh,
  origin: T.Vector3,
  aimYaw = 0.19,
  enabled: () => boolean = () => true,
): MirrorPass {
  cabin.add(lens)
  lens.updateMatrix()

  const original = lens.material as T.Material
  const geometry = lens.geometry
  geometry.computeBoundingBox()
  const bounds = geometry.boundingBox!
  const rightSide = aimYaw < 0
  const edgeA = new T.Vector3(bounds.min.x, bounds.min.y, bounds.min.z).applyMatrix4(lens.matrix)
  const edgeB = new T.Vector3(bounds.max.x, bounds.min.y, bounds.min.z).applyMatrix4(lens.matrix)
  const inner = rightSide ? (edgeA.x < edgeB.x ? edgeA : edgeB) : edgeA.x > edgeB.x ? edgeA : edgeB

  let target: T.WebGLRenderTarget | undefined
  let glass: T.MeshBasicMaterial | undefined
  let active = false
  let uvReady = false
  let disposed = false

  const cleanup = () => {
    if (disposed) return
    disposed = true
    target?.dispose()
    target = undefined
    glass?.dispose()
    glass = undefined
    original.dispose()
  }
  original.addEventListener('dispose', cleanup)

  const prepareUv = () => {
    if (uvReady) return
    uvReady = true
    // The rear camera's +X points to the driver's left. Flip U once across
    // the glass bounds so passing traffic stays on the driver's left.
    const position = geometry.getAttribute('position')
    const uv = new T.BufferAttribute(new Float32Array(2 * position.count), 2)
    const spanX = bounds.max.x - bounds.min.x
    const spanY = bounds.max.y - bounds.min.y
    for (let i = 0; i < position.count; i++) {
      const u = spanX > 0 ? (position.getX(i) - bounds.min.x) / spanX : 0.5
      const v = spanY > 0 ? (position.getY(i) - bounds.min.y) / spanY : 0.5
      uv.setXY(i, 1 - u, v)
    }
    geometry.setAttribute('uv', uv)
  }

  const ensureResources = () => {
    if (!target) target = new T.WebGLRenderTarget(192, 96)
    if (!glass) {
      glass = new T.MeshBasicMaterial({
        map: target.texture,
        color: 0xe6f2ff,
        fog: false,
        side: T.DoubleSide,
      })
      glass.addEventListener('dispose', cleanup)
    } else {
      glass.map = target.texture
      glass.needsUpdate = true
    }
  }

  const rear = new T.PerspectiveCamera(25, 2, 0.2, 110)
  const aim = new T.Quaternion().setFromEuler(new T.Euler(-0.065, Math.PI - aimYaw, 0, 'YXZ'))
  const p = new T.Vector3()
  const viewport = new T.Vector4()

  let due = 0
  let nextFrame = 0
  let warmupFrames = 1
  let lastSeenFrame = -2
  let seenEpoch = contextGeneration

  return (renderer, scene, front, sky, mobile, frame) => {
    if (disposed) return

    if (seenEpoch !== contextGeneration) {
      seenEpoch = contextGeneration
      target?.dispose()
      target = undefined
      if (glass) {
        glass.map = null
        glass.needsUpdate = true
      }
      if (active) {
        lens.material = original
        active = false
      }
      due = 0
      nextFrame = 0
      warmupFrames = 1
    }

    if (renderer.getContext().isContextLost()) return

    if (mobile || !enabled()) {
      if (active) {
        lens.material = original
        active = false
      }
      due = 0
      nextFrame = 0
      warmupFrames = 1
      return
    }

    // Eliminate cold-start stall: never render offscreen until frame >= 2
    // and skip the very first cockpit render after view/car switch so the
    // primary camera compiles scene shaders first.
    if (frame !== lastSeenFrame + 1) warmupFrames = 1
    lastSeenFrame = frame
    if (frame < 2 || warmupFrames > 0) {
      if (warmupFrames > 0) warmupFrames--
      return
    }

    // Cap at 10 Hz and every 3rd front frame. Never catch up.
    const now = performance.now()
    if (frame < nextFrame || now < due) return
    cabin.getWorldQuaternion(rear.quaternion)
    front.updateMatrixWorld()
    const projX = p.copy(inner).applyMatrix4(cabin.matrixWorld).project(front).x
    if (rightSide ? projX > 1 : projX < -1) return

    ensureResources()
    prepareUv()

    nextFrame = frame + 3
    due = now + 100
    rear.position.copy(origin).applyMatrix4(cabin.matrixWorld)
    rear.quaternion.multiply(aim)

    // Render current scene state without stepping simulation. Hide the cabin
    // so the rear pass cannot sample its own mirror framebuffer.
    const previous = renderer.getRenderTarget()
    renderer.getViewport(viewport)
    const visible = cabin.visible
    const prevShadowAuto = renderer.shadowMap.autoUpdate
    try {
      renderer.shadowMap.autoUpdate = false
      cabin.visible = false
      sky(rear)
      renderer.setRenderTarget(target!)
      renderer.render(scene, rear)
      if (!active) {
        lens.material = glass!
        active = true
      }
    } finally {
      renderer.shadowMap.autoUpdate = prevShadowAuto
      renderer.setRenderTarget(previous)
      // r180 floors the viewport on a target switch but rounds it on resize.
      // Reapply the logical viewport to preserve fractional pixel ratios.
      if (!previous) renderer.setViewport(viewport)
      cabin.visible = visible
      sky(front)
    }
  }
}
