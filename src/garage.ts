import './garage.css'
import * as T from 'three'
import { Car, dt } from './drive'
import { el } from './hud'
import { makeModel } from './roadster'
import { vehicles, defaultVehicle, mph, type Vehicle } from './vehicles'

const storageKey = 'milpitas-after-hours.vehicle'
export function lastVehicle() {
  try {
    const id = localStorage.getItem(storageKey)
    return vehicles.find((v) => v.id === id) ?? defaultVehicle
  } catch {
    return defaultVehicle
  }
}

// Time the same 120 Hz car used on the street, on level pavement with no wind-up.
function sprint(spec: Vehicle) {
  const car = new Car(spec)
  const full = { gas: true, steer: 0, hand: false, brake: false }
  for (let i = 1; i <= 30 / dt; i++) {
    car.step(full, 0, 0)
    if (car.speed * mph >= 60) return (i * dt).toFixed(1)
  }
  return '—'
}

// Share the game's WebGL context while driving is paused. Only keep the
// selected preview in 3D. The eleven small side views are rendered once.
function studio(renderer: T.WebGLRenderer) {
  const scene = new T.Scene()
  const key = new T.DirectionalLight(0xffe2c1, 2.15)
  key.position.set(5, 7, -2)
  scene.add(key, new T.HemisphereLight(0xfff2f0, 0x9d8ac9, 2.15))
  const camera = new T.PerspectiveCamera(23, 1, 0.1, 100)
  const shade = new T.Mesh(
    new T.PlaneGeometry(1, 1),
    new T.ShaderMaterial({
      uniforms: { axles: { value: new T.Vector2() } },
      transparent: true,
      depthWrite: false,
      vertexShader: `
        varying vec2 p;
        void main(){
          p=uv*2.-1.;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }`,
      fragmentShader: `
        uniform vec2 axles;
        varying vec2 p;
        void main(){
          vec2 toTire=(abs(p)-axles)*vec2(5.,8.);
          float contact=1.-smoothstep(.16,1.,length(toTire));
          float base=1.-smoothstep(.13,1.,length(pow(abs(p),vec2(2.5))));
          gl_FragColor=vec4(.032,.02,.078,max(.87*base,.99*contact));
        }`,
    }),
  )
  shade.rotation.x = -Math.PI / 2
  scene.add(shade)
  let model: ReturnType<typeof makeModel> | undefined

  function show(spec: Vehicle) {
    model?.dispose()
    model = makeModel(spec)
    scene.add(model.root)
  }

  function render(canvas: HTMLCanvasElement, spec: Vehicle, yaw: number, thumb = false) {
    const ratio = renderer.getPixelRatio()
    const source = renderer.domElement
    const w = thumb ? 200 : Math.min(source.width, Math.round(canvas.clientWidth * ratio))
    const h = thumb ? 84 : Math.min(source.height, Math.round(canvas.clientHeight * ratio))
    if (!w || !h) return
    if (canvas.width !== w) canvas.width = w
    if (canvas.height !== h) canvas.height = h
    shade.scale.set(spec.width * 1.44, spec.length * 1.34, 1)
    shade.material.uniforms.axles.value.set(spec.track / shade.scale.x, spec.wheelbase / shade.scale.y)
    camera.fov = thumb ? 10 : 22
    camera.aspect = w / h
    const span = Math.max(
      (spec.length * (thumb ? 1.22 : 1.26)) / camera.aspect,
      spec.height * (thumb ? 1.2 : 1.29) + spec.length * (thumb ? 0.07 : 0.202),
    )
    const distance = span / (2 * Math.tan((camera.fov * Math.PI) / 360))
    const lift = thumb ? 0.09 : 0.203
    const target = spec.height * 0.46
    camera.position.set(Math.sin(yaw) * distance, target + lift * distance, Math.cos(yaw) * distance)
    camera.lookAt(0, target, 0)
    camera.updateProjectionMatrix()
    const viewport = renderer.getViewport(new T.Vector4())
    const alpha = renderer.getClearAlpha()
    try {
      renderer.setClearAlpha(0)
      renderer.setViewport(0, 0, w / ratio, h / ratio)
      renderer.render(scene, camera)
      const ctx = canvas.getContext('2d')!
      ctx.clearRect(0, 0, w, h)
      ctx.drawImage(source, 0, source.height - h, w, h, 0, 0, w, h)
    } finally {
      renderer.setViewport(viewport)
      renderer.setClearAlpha(alpha)
    }
  }

  function thumbnail(canvas: HTMLCanvasElement, spec: Vehicle) {
    const small = makeModel(spec)
    scene.add(small.root)
    if (model) model.root.visible = false
    render(canvas, spec, 1.83, true)
    if (model) model.root.visible = true
    small.dispose()
  }

  function clear() {
    model?.dispose()
    model = undefined
  }
  return { show, render, clear, thumbnail }
}

export function garage(renderer: T.WebGLRenderer, car: Car, exit: (choice?: Vehicle) => void) {
  const panel = el('garage') as HTMLDialogElement
  const canvas = el('turntable') as HTMLCanvasElement
  const stage = studio(renderer)
  let selected = car.spec
  let yaw = 0.86
  const choices = vehicles.map((spec) => {
    const button = document.createElement('button')
    const thumb = document.createElement('canvas')
    thumb.setAttribute('aria-hidden', 'true')
    thumb.width = 200
    thumb.height = 84
    const label = document.createElement('span')
    label.textContent = spec.make + ' ' + spec.model
    button.dataset.vehicle = spec.id
    button.append(thumb, label)
    button.onclick = () => {
      if (spec !== selected) choose(spec)
    }
    el('fleet').append(button)
    return { button, thumb, spec }
  })
  el('garageCount').textContent = vehicles.length + ' cars'
  function draw() {
    if (panel.open) stage.render(canvas, selected, yaw)
  }
  function choose(spec: Vehicle) {
    selected = spec
    for (const choice of choices) {
      const active = choice.spec === spec
      choice.button.setAttribute('aria-pressed', String(active))
      choice.button.tabIndex = active ? 0 : -1
      if (active) {
        choice.button.focus({ preventScroll: true })
        choice.button.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      }
    }
    el('vehicleMake').textContent = spec.year + '  /  ' + spec.make
    el('vehicleName').textContent = spec.model
    el('vehicleEngine').textContent = spec.engine + '   ·   ' + spec.drive
    el('carPower').textContent = spec.power.toLocaleString('en-US')
    el('carMass').textContent = Math.round(spec.mass * 2.20462).toLocaleString('en-US')
    el('carSprint').textContent = sprint(spec)
    el('carTop').textContent = String(Math.round(spec.topSpeed * mph))
    el('carRadius').textContent = (spec.turnRadius / 0.3048).toFixed(1)
    el('carFeel').textContent = spec.feel
    stage.show(spec)
    draw()
  }
  // Show the car immediately and fill in the list between interaction frames.
  let nextThumb = 0,
    pending = 0
  function fillList() {
    if (!panel.open || nextThumb >= choices.length) return
    const { thumb, spec } = choices[nextThumb++]
    stage.thumbnail(thumb, spec)
    pending = requestAnimationFrame(fillList)
  }
  function open() {
    yaw = 0.86
    panel.showModal()
    for (const { button, spec } of choices) {
      button.classList.toggle('driving', spec === car.spec)
      if (spec === car.spec) button.setAttribute('aria-current', 'true')
      else button.removeAttribute('aria-current')
    }
    choose(car.spec)
    pending = requestAnimationFrame(fillList)
  }
  function close(drive: boolean) {
    if (!panel.open) return
    cancelAnimationFrame(pending)
    panel.close()
    stage.clear()
    if (drive) {
      try {
        localStorage.setItem(storageKey, selected.id)
      } catch {
        // Private browsing can disallow storage. The session still works.
      }
    }
    exit(drive ? selected : undefined)
  }
  panel.oncancel = (e) => {
    e.preventDefault()
    close(false)
  }
  el('garageBack').onclick = () => close(false)
  el('garageDrive').onclick = () => close(true)
  panel.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    const step = ['ArrowLeft', 'ArrowUp'].includes(e.code)
      ? -1
      : ['ArrowRight', 'ArrowDown'].includes(e.code)
        ? 1
        : 0
    if (step) choose(vehicles[(vehicles.indexOf(selected) + step + vehicles.length) % vehicles.length])
    else if (e.code === 'KeyG' || e.code === 'Escape') {
      if (!e.repeat) close(false)
    } else if (e.code === 'Enter' && e.target !== el('garageBack')) close(true)
    else return
    e.preventDefault()
    e.stopPropagation()
  })
  let dragX = 0
  canvas.onpointerdown = (e) => {
    if (!e.isPrimary) return
    dragX = e.clientX
    canvas.setPointerCapture(e.pointerId)
  }
  canvas.onpointermove = (e) => {
    if (!canvas.hasPointerCapture(e.pointerId)) return
    yaw += ((e.clientX - dragX) / canvas.clientWidth) * Math.PI * 2
    dragX = e.clientX
    draw()
  }
  new ResizeObserver(draw).observe(canvas)
  return { open, active: () => panel.open }
}
