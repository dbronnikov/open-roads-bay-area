import * as T from 'three'
import { STRIDE } from './map'
import { treeGeo } from './trees'
import { createArchitecturalMaterial, createFoliageMaterial } from './lookdev'
function roof(hip: boolean) {
  const a = hip ? 0.27 : 0.5
  const geometry = new T.BufferGeometry()
  const p = [
    [-0.5, 0, -0.5],
    [0.5, 0, -0.5],
    [0.5, 0, 0.5],
    [-0.5, 0, 0.5],
    [-a, 1, 0],
    [a, 1, 0],
  ]
  geometry.setAttribute(
    'position',
    new T.Float32BufferAttribute(
      [0, 4, 5, 5, 1, 0, 3, 2, 5, 5, 4, 3, 0, 3, 4, 1, 5, 2].flatMap((i) => p[i]),
      3,
    ),
  )
  geometry.computeVertexNormals()
  return geometry
}
export type Form = 'box' | 'cylinder' | 'hip' | 'gable'
export type Plant = 'oak' | 'cypress' | 'shrub' | 'palm'
export type Add = (
  shape: Form,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  color: string,
  yaw?: number,
  lit?: boolean,
) => void
type Instance = { model: T.Matrix4; col: T.Color }
const span = 192
const id = (x: number, z: number) => Math.floor(x / span) + STRIDE * Math.floor(z / span)
const brick = createArchitecturalMaterial({ vertexColors: false, side: T.DoubleSide }),
  litMat = new T.MeshBasicMaterial(),
  leaves = createFoliageMaterial()

function applyShadowFlags(o: T.Object3D) {
  o.traverse((child) => {
    if (child.userData?.noShadow) return
    if (child instanceof T.Mesh && !(child instanceof T.Sprite)) {
      const mats = Array.isArray(child.material) ? child.material : [child.material]
      const opaqueLit = mats.every(
        (m) => m && !m.transparent && !(m instanceof T.MeshBasicMaterial) && !(m instanceof T.ShaderMaterial),
      )
      if (opaqueLit) {
        child.castShadow = true
        child.receiveShadow = true
      }
    }
  })
}
export class Batches {
  parts = new Map<string, { geo: T.BufferGeometry; mat: T.Material }>()
  cells = new Map<number, { x: number; z: number; group: T.Group; pieces: Map<string, Instance[]> }>()
  obj = new T.Object3D()
  constructor(shared?: Batches) {
    if (shared) {
      this.parts = shared.parts
      return
    }

    const cube = new T.BoxGeometry(),
      cyl = new T.CylinderGeometry(0.5, 0.5, 1, 7)
    for (const [name, geo] of Object.entries({
      box: cube,
      cylinder: cyl,
      hip: roof(true),
      gable: roof(false),
    })) {
      this.parts.set(name, { geo, mat: brick })
      this.parts.set(name + 'Lit', { geo, mat: litMat })
    }
    for (const k of ['palm', 'oak', 'cypress', 'shrub'] as Plant[])
      for (let i = 0; i < 2; i++) this.parts.set(k + i, { geo: treeGeo(k, i), mat: leaves })
  }
  cell(x: number, z: number) {
    const key = id(x, z)
    if (!this.cells.has(key))
      this.cells.set(key, {
        x: span * (Math.floor(x / span) + 0.5),
        z: span * (Math.floor(z / span) + 0.5),
        group: new T.Group(),
        pieces: new Map(),
      })
    return this.cells.get(key)!
  }
  attach(o: T.Object3D) {
    applyShadowFlags(o)
    this.cell(o.position.x, o.position.z).group.add(o)
  }
  put(form: string, color: string) {
    const obj = this.obj,
      parts = this.cell(obj.position.x, obj.position.z).pieces
    if (!parts.has(form)) parts.set(form, [])
    obj.updateMatrix()
    parts.get(form)!.push({ model: obj.matrix.clone(), col: new T.Color(color) })
  }
  shape(
    form: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: string,
    yaw = 0,
    lit = false,
  ) {
    const o = this.obj
    o.position.set(x, y, z)
    o.rotation.set(0, yaw, 0)
    o.scale.set(w, h, d)
    this.put(form + (lit ? 'Lit' : ''), color)
  }
  frame(x: number, y: number, z: number, rotation: number): Add {
    const c = Math.cos(rotation),
      s = Math.sin(rotation)
    return (f, u, v, t, w, h, d, color, yaw = 0, lit = false) =>
      this.shape(f, x + c * u + s * t, y + v, z - s * u + c * t, w, h, d, color, yaw + rotation, lit)
  }
  beam(a: number[], b: number[], r: number, color: string, form = 'cylinder') {
    const o = this.obj,
      dir = new T.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2])
    o.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2)
    o.scale.set(r, dir.length(), r)
    o.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), dir.normalize())
    this.put(form, color)
  }
  finish(scene: T.Scene) {
    for (const { group, pieces } of this.cells.values()) {
      for (const [key, items] of pieces) {
        const { geo, mat } = this.parts.get(key)!
        const mesh = new T.InstancedMesh(geo, mat, items.length)
        items.forEach(({ model, col }, i) => {
          mesh.setMatrixAt(i, model)
          mesh.setColorAt(i, col)
        })
        if (mat !== litMat && !mat.transparent) {
          mesh.castShadow = true
          mesh.receiveShadow = true
        }
        mesh.computeBoundingSphere()
        group.add(mesh)
      }
      pieces.clear()
      group.updateMatrixWorld(true)
      group.matrixWorldAutoUpdate = false
      scene.add(group)
    }
  }
  destroy(scene: T.Scene) {
    for (const { group } of this.cells.values()) {
      scene.remove(group)
      group.traverse((o) => {
        if (o instanceof T.InstancedMesh) o.dispose()
        else if (o instanceof T.Sprite) o.material.dispose()
        else if (o instanceof T.Mesh) o.geometry.dispose()
        o.userData.release?.()
      })
    }
    this.cells.clear()
  }
  update(x: number, z: number) {
    for (const cell of this.cells.values()) cell.group.visible = Math.hypot(cell.x - x, cell.z - z) < 634
  }
}
