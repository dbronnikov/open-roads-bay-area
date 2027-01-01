import './garage.css'
import * as T from 'three'
import { Car, dt, type Handling } from './drive'
import { el } from './hud'
import { isVehicleLoaded, makeModel, preloadVehicle, type CarModel } from './roadster'
import { vehicles, defaultVehicle, mph, type Vehicle } from './vehicles'
import { TIRE_COMPOUND_ORDER, TIRE_COMPOUNDS, type TireCompoundId } from './tires'
import { applyStudioEnvironment } from './cars/automotiveShader'
import {
  CAR_CATEGORIES,
  computePerformanceRating,
  getCarDefinition,
  getCarPaints,
  getOemTire,
  onPaintChange,
  resolveCarPaint,
  resolveCarPaintSwatch,
  resolveCarTire,
  setSavedPaint,
  setSavedTire,
  type CarCategory,
  type CarDefinition,
  type PaintSwatch,
  type PerfClass,
  type VisualSource,
} from './cars/registry'

const storageKey = 'open-roads.vehicle'
const handlingKey = 'open-roads.handling'
const favoritesKey = 'open-roads.favorites'

const FRONT_YAW = 2.34
const REAR_YAW = 0.84
const THUMB_YAW = 2.08
const DRIVE_ORDER: readonly Vehicle['drive'][] = ['RWD', 'AWD', 'FWD', '4WD']

type SortKey = 'featured' | 'pi' | 'power' | 'weight' | 'sprint' | 'top' | 'year'
type CategoryFilter = 'all' | 'favorites' | CarCategory
type DriveFilter = 'all' | Vehicle['drive']

interface ThumbManifest {
  version?: number
  thumbs?: Record<string, string>
}

interface ThumbBakerApi {
  list: () => {
    id: string
    make: string
    model: string
    year: number
    source: string
    defaultPaint: string
  }[]
  bake: (
    id: string,
    options?: { width?: number; height?: number; quality?: number; mime?: string; yaw?: number; paint?: string },
  ) => Promise<string | null>
}

declare global {
  interface Window {
    __garageThumbBaker?: ThumbBakerApi
  }
}

export function lastHandling(): Handling {
  try {
    const mode = localStorage.getItem(handlingKey) ?? localStorage.getItem('milpitas-after-hours.handling')
    return mode === 'arcade' ? 'arcade' : 'sim'
  } catch {
    return 'sim'
  }
}

export function lastVehicle() {
  try {
    const id = localStorage.getItem(storageKey) ?? localStorage.getItem('milpitas-after-hours.vehicle')
    return vehicles.find((v) => v.id === id) ?? defaultVehicle
  } catch {
    return defaultVehicle
  }
}

function loadFavorites(): Set<string> {
  try {
    const raw = localStorage.getItem(favoritesKey)
    if (!raw) return new Set()
    const parsed = JSON.parse(raw)
    if (Array.isArray(parsed)) {
      return new Set(parsed.filter((v): v is string => typeof v === 'string'))
    }
  } catch {
    // Private browsing or malformed storage.
  }
  return new Set()
}

function saveFavorites(ids: Set<string>) {
  try {
    localStorage.setItem(favoritesKey, JSON.stringify([...ids]))
  } catch {
    // Private browsing can disallow storage.
  }
}

// Cache 0-60 mph times per (vehicle id, handling mode) so sorting 200+ cars is instantaneous.
const sprintCache = new Map<string, number | null>()

function sprintSeconds(spec: Vehicle, handling: Handling, tire?: TireCompoundId): number | null {
  const compound = tire ?? getOemTire(spec)
  const key = handling === 'sim' ? `${spec.id}:${handling}:${compound}` : `${spec.id}:${handling}`
  const cached = sprintCache.get(key)
  if (cached !== undefined) return cached
  const car = new Car(spec, handling, compound)
  const full = { gas: true, steer: 0, hand: false, brake: false }
  for (let i = 1; i <= 30 / dt; i++) {
    car.step(full, 0, 0)
    if (car.speed * mph >= 60) {
      const value = i * dt
      sprintCache.set(key, value)
      return value
    }
  }
  sprintCache.set(key, null)
  return null
}

function sprintText(spec: Vehicle, handling: Handling, tire?: TireCompoundId) {
  const value = sprintSeconds(spec, handling, tire)
  return value === null ? '—' : value.toFixed(1)
}

let manifestPromise: Promise<Record<string, string>> | null = null
function loadThumbManifest(): Promise<Record<string, string>> {
  if (!manifestPromise) {
    manifestPromise = fetch('./data/car-thumbs/manifest.json')
      .then((res) => (res.ok ? (res.json() as Promise<ThumbManifest>) : ({} as ThumbManifest)))
      .then((data) => (data && typeof data === 'object' && data.thumbs ? data.thumbs : {}))
      .catch(() => ({}))
  }
  return manifestPromise
}

function formatFinish(finish?: PaintSwatch['finish']): string {
  if (!finish || finish === 'solid') return ''
  return finish.charAt(0).toUpperCase() + finish.slice(1)
}

function tierSummary(def: CarDefinition | undefined): { text: string; tier: 'hero' | 'studio' } {
  if (def?.source === 'glb') {
    const cockpit = def.cockpit?.glbUrl ? 'Bespoke Cockpit' : def.hasCockpit ? 'Cockpit' : 'Exterior'
    return { text: `1:1 GLB · ${cockpit}`, tier: 'hero' }
  }
  return {
    text: def?.hasCockpit !== false ? 'Studio Model · Bespoke Cockpit' : 'Studio Model',
    tier: 'studio',
  }
}

function setPiBadge(target: HTMLElement, perfClass: PerfClass, pi: number) {
  target.dataset.class = perfClass
  target.setAttribute('aria-label', `Class ${perfClass}, PI ${pi}`)
  let cls = target.querySelector('.piClass') as HTMLElement | null
  let num = target.querySelector('.piNum') as HTMLElement | null
  if (!cls || !num) {
    target.textContent = ''
    cls = document.createElement('span')
    cls.className = 'piClass'
    num = document.createElement('span')
    num.className = 'piNum'
    target.append(cls, num)
  }
  cls.textContent = perfClass
  num.textContent = String(pi)
}

// Share the game's WebGL context while driving is paused. Only keep the
// selected preview in 3D, with studio PMREM environment lighting and a
// subtle reflective showroom turntable plinth beneath the contact shadow.
function studio(renderer: T.WebGLRenderer) {
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(23, 1, 0.1, 250)

  // Subtle showroom turntable plinth with radial sheen & warm dusk rim ring.
  const plinth = new T.Mesh(
    new T.PlaneGeometry(1, 1),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader: `
        varying vec2 p;
        void main() {
          p = uv * 2.0 - 1.0;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        varying vec2 p;
        void main() {
          float r = length(p);
          if (r > 1.0) discard;
          float disc = smoothstep(0.98, 0.72, r);
          float innerGlow = exp(-r * r * 3.1) * 0.24;
          float ring = smoothstep(0.024, 0.0, abs(r - 0.86)) * 0.48;
          float outerFade = smoothstep(1.0, 0.88, r);
          vec3 baseCol = mix(vec3(0.075, 0.08, 0.095), vec3(0.16, 0.125, 0.12), innerGlow * 2.2);
          vec3 rimCol = vec3(1.0, 0.72, 0.34);
          vec3 col = mix(baseCol, rimCol, ring);
          float alpha = max(disc * 0.52, ring * 0.72) * outerFade;
          gl_FragColor = vec4(col, alpha);
        }`,
    }),
  )
  plinth.rotation.x = -Math.PI / 2
  plinth.position.y = 0.001
  scene.add(plinth)

  // Ground contact & chassis AO shadow.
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
  shade.position.y = 0.003
  scene.add(shade)

  let envHandle: { envMap: T.Texture; dispose: () => void } | null = null
  let model: CarModel | undefined
  let shown: Vehicle | undefined

  function ensureEnv() {
    if (envHandle) return envHandle.envMap
    envHandle = applyStudioEnvironment(scene, renderer, 'studio')
    // Keep scene transparent so the Milpitas dusk foothills stage shows behind the car.
    scene.background = null
    return envHandle.envMap
  }

  function show(spec: Vehicle) {
    if (!isVehicleLoaded(spec)) return false
    const envMap = ensureEnv()
    const swatch = resolveCarPaintSwatch(spec)
    if (shown === spec && model) {
      model.setPaint(swatch.hex, swatch)
      return true
    }
    model?.dispose()
    model = makeModel(spec, { paint: swatch.hex, preset: 'studio', envMap })
    model.setEnvMap(envMap, 1.15)
    model.setPaint(swatch.hex, swatch)
    shown = spec
    scene.add(model.root)
    return true
  }

  function setPaint(hex: string, swatch?: PaintSwatch) {
    if (!model) return
    model.setPaint(hex, swatch)
  }

  function render(
    canvas: HTMLCanvasElement,
    spec: Vehicle,
    yaw: number,
    thumb = false,
    overrideSize?: { w: number; h: number },
  ) {
    if (!model && !thumb) return
    const ratio = renderer.getPixelRatio()
    const source = renderer.domElement
    const targetW = overrideSize?.w ?? (thumb ? 220 : Math.round(canvas.clientWidth * ratio))
    const targetH = overrideSize?.h ?? (thumb ? 92 : Math.round(canvas.clientHeight * ratio))
    const w = Math.min(source.width, targetW)
    const h = Math.min(source.height, targetH)
    if (!w || !h) return
    if (canvas.width !== w) canvas.width = w
    if (canvas.height !== h) canvas.height = h
    const footprint = Math.max(spec.length, spec.width) * 1.46
    plinth.visible = !thumb
    plinth.scale.set(footprint, footprint, 1)
    shade.scale.set(spec.width * 1.44, spec.length * 1.34, 1)
    shade.material.uniforms.axles.value.set(spec.track / shade.scale.x, spec.wheelbase / shade.scale.y)
    camera.fov = thumb ? 11 : 22
    camera.aspect = w / h
    const lift = thumb ? 0.115 : 0.205
    const tanHalfV = Math.tan((camera.fov * Math.PI) / 360)
    const tanHalfH = tanHalfV * camera.aspect
    const diag = Math.hypot(spec.length, spec.width)
    const span = Math.max(
      spec.id === 'gt310' && !thumb ? 2.72 : 0,
      Math.max(spec.length * (thumb ? 1.2 : 1.25), diag * (thumb ? 1.03 : 1.08)) / camera.aspect,
      spec.height * (thumb ? 1.24 : 1.3) + spec.length * (thumb ? 0.08 : 0.202),
    )
    const baseDistance = span / (2 * tanHalfV)
    // Account for near-corner perspective expansion so long/tall vehicles
    // (e.g. 10m school bus, Sprinter, heavy pickups) never clip at any aspect.
    const pitchRad = Math.atan(lift)
    const nearHalfDepth = diag * 0.42
    const projH = spec.height * Math.cos(pitchRad) + diag * 0.72 * Math.sin(pitchRad)
    const projW = Math.max(spec.length * 0.92, diag * 0.88)
    const safeDistV = (projH * (thumb ? 0.62 : 0.66)) / tanHalfV + nearHalfDepth
    const safeDistH = (projW * (thumb ? 0.58 : 0.61)) / tanHalfH + nearHalfDepth
    const distance = Math.max(baseDistance, safeDistV, safeDistH)
    const target = spec.height * 0.45
    camera.position.set(Math.sin(yaw) * distance, target + lift * distance, Math.cos(yaw) * distance)
    camera.lookAt(0, target, 0)
    camera.updateProjectionMatrix()

    const viewport = renderer.getViewport(new T.Vector4())
    const alpha = renderer.getClearAlpha()
    const prevToneMapping = renderer.toneMapping
    const prevExposure = renderer.toneMappingExposure
    try {
      renderer.setClearAlpha(0)
      renderer.toneMapping = T.ACESFilmicToneMapping
      renderer.toneMappingExposure = 1.08
      renderer.setViewport(0, 0, w / ratio, h / ratio)
      renderer.render(scene, camera)
      const ctx = canvas.getContext('2d')!
      ctx.clearRect(0, 0, w, h)
      ctx.drawImage(source, 0, source.height - h, w, h, 0, 0, w, h)
    } finally {
      renderer.toneMapping = prevToneMapping
      renderer.toneMappingExposure = prevExposure
      renderer.setViewport(viewport)
      renderer.setClearAlpha(alpha)
    }
  }

  function thumbnail(
    canvas: HTMLCanvasElement,
    spec: Vehicle,
    options?: { yaw?: number; paint?: string; width?: number; height?: number },
  ) {
    if (!isVehicleLoaded(spec)) return false
    const envMap = ensureEnv()
    const paintHex = options?.paint ?? resolveCarPaint(spec)
    const swatch = resolveCarPaintSwatch(spec, paintHex)
    const small = makeModel(spec, { paint: swatch.hex, preset: 'studio', envMap })
    small.setEnvMap(envMap, 1.15)
    small.setPaint(swatch.hex, swatch)
    scene.add(small.root)
    if (model) model.root.visible = false
    const size = options?.width && options?.height ? { w: options.width, h: options.height } : undefined
    render(canvas, spec, options?.yaw ?? THUMB_YAW, true, size)
    if (model) model.root.visible = true
    small.dispose()
    return true
  }

  function clear() {
    model?.dispose()
    model = undefined
    shown = undefined
  }

  return { show, setPaint, render, clear, thumbnail }
}

interface CardEntry {
  spec: Vehicle
  def: CarDefinition | undefined
  index: number
  featured: number
  perfClass: PerfClass
  pi: number
  source: VisualSource
  categories: readonly CarCategory[]
  searchText: string
  button: HTMLButtonElement
  thumbImg: HTMLImageElement
  thumbCanvas: HTMLCanvasElement
  paintDot: HTMLElement
  piBadge: HTMLElement
  favBadge: HTMLElement
  hasStaticThumb: boolean
  liveRendered: boolean
}

export function garage(
  renderer: T.WebGLRenderer,
  car: Car,
  exit: (choice?: Vehicle, handling?: Handling, tire?: TireCompoundId) => void,
) {
  const panel = el('garage') as HTMLDialogElement
  const fleet = el('fleet')
  const canvas = el('turntable') as HTMLCanvasElement
  const arcade = el('handlingArcade') as HTMLInputElement
  const sim = el('handlingSim') as HTMLInputElement
  const searchInput = el('garageSearch') as HTMLInputElement
  const searchClear = el('garageSearchClear') as HTMLButtonElement
  const sortSelect = el('garageSort') as HTMLSelectElement
  const randomBtn = el('garageRandom') as HTMLButtonElement
  const makeSelect = el('garageMake') as HTMLSelectElement
  const driveBar = el('garageDrives')
  const glbToggle = el('garageGlbOnly') as HTMLButtonElement
  const categoryBar = el('garageCategories')
  const paintNameEl = el('paintName')
  const paintFinishEl = el('paintFinish')
  const swatchList = el('paintSwatches')
  const tireBarEl = el('tireBar')
  const tireNameEl = el('tireName')
  const tireBadgeEl = el('tireBadge')
  const tireOptionsEl = el('tireOptions')
  const vehicleFavBtn = el('vehicleFav') as HTMLButtonElement
  const vehicleClassEl = el('vehicleClass')
  const vehicleTierEl = el('vehicleTier')
  const stageLoadingEl = el('stageLoading')
  const stageFlipBtn = el('stageFlip') as HTMLButtonElement

  const handling = (): Handling => (sim.checked ? 'sim' : 'arcade')
  const stage = studio(renderer)

  let selected: Vehicle = car.spec
  let selectedTire: TireCompoundId = car.tireCompound
  const pendingTires = new Map<string, TireCompoundId>()
  let yaw = FRONT_YAW
  let activeCategory: CategoryFilter = 'all'
  let activeMake = 'all'
  let activeDrive: DriveFilter = 'all'
  let glbOnly = false
  let searchQuery = ''
  let sortBy: SortKey = 'featured'
  let searchAutoPreviewTimer = 0
  let favorites = loadFavorites()

  const cardMap = new Map<string, CardEntry>()
  let allCards: CardEntry[] = []
  let visibleCards: CardEntry[] = []
  let thumbManifest: Record<string, string> = {}
  let manifestLoaded = false
  let lastMakeFleetKey = ''

  const visibleIds = new Set<string>()
  let pendingThumbFrame = 0
  let loadingThumb = false
  let observer: IntersectionObserver | undefined

  const emptyState = document.createElement('div')
  emptyState.className = 'fleetEmpty'
  const emptyMsg = document.createElement('p')
  const emptyReset = document.createElement('button')
  emptyReset.type = 'button'
  emptyReset.textContent = 'Reset filters'
  emptyReset.onclick = () => {
    resetFilters()
    applyFilters({ autoSelect: false })
    searchInput.focus()
  }
  emptyState.append(emptyMsg, emptyReset)

  function resetFilters() {
    activeCategory = 'all'
    activeMake = 'all'
    activeDrive = 'all'
    glbOnly = false
    searchQuery = ''
    searchInput.value = ''
    makeSelect.value = 'all'
    glbToggle.setAttribute('aria-pressed', 'false')
  }

  function buildSearchText(
    spec: Vehicle,
    def: CarDefinition | undefined,
    perfClass: PerfClass,
    pi: number,
    source: VisualSource,
  ): string {
    const cats = def?.categories ?? []
    const catLabels = cats.map((cid) => CAR_CATEGORIES.find((c) => c.id === cid)?.label ?? cid).join(' ')
    const paintNames = (def?.paints ?? []).map((p) => p.name).join(' ')
    return [
      spec.id,
      spec.make,
      spec.model,
      String(spec.year),
      spec.engine,
      spec.drive,
      spec.feel,
      source === 'glb' ? 'glb 1:1 hero' : 'studio',
      `class ${perfClass}`,
      `${perfClass}${pi}`,
      cats.join(' '),
      catLabels,
      paintNames,
    ]
      .join(' ')
      .toLowerCase()
  }

  function applyStaticThumbIfAvailable(card: CardEntry) {
    const file = thumbManifest[card.spec.id]
    if (!file) return
    const url = file.startsWith('./') || file.startsWith('/') ? file : './data/car-thumbs/' + file
    if (card.thumbImg.dataset.src === url && card.hasStaticThumb) return
    card.hasStaticThumb = true
    card.thumbImg.dataset.src = url
    card.thumbImg.src = url
    card.thumbImg.hidden = false
    card.thumbCanvas.hidden = true
  }

  function makeCard(spec: Vehicle, index: number): CardEntry {
    const def = getCarDefinition(spec.id)
    const rating = def ? { perfClass: def.perfClass, pi: def.pi } : computePerformanceRating(spec)
    const source: VisualSource = def?.source ?? 'procedural'
    const button = document.createElement('button')
    button.type = 'button'
    button.dataset.vehicle = spec.id
    button.setAttribute('aria-label', `${spec.make} ${spec.model}, ${spec.year}, Class ${rating.perfClass} ${rating.pi}`)

    const favBadge = document.createElement('span')
    favBadge.className = 'cardFav'
    favBadge.setAttribute('aria-hidden', 'true')
    favBadge.textContent = '★'
    favBadge.hidden = !favorites.has(spec.id)

    const piBadge = document.createElement('span')
    piBadge.className = 'piBadge cardPi'
    setPiBadge(piBadge, rating.perfClass, rating.pi)

    const thumbWrap = document.createElement('div')
    thumbWrap.className = 'thumbWrap'
    thumbWrap.setAttribute('aria-hidden', 'true')

    const thumbImg = document.createElement('img')
    thumbImg.className = 'thumbImg'
    thumbImg.alt = ''
    thumbImg.loading = 'lazy'
    thumbImg.decoding = 'async'
    thumbImg.hidden = true

    const thumbCanvas = document.createElement('canvas')
    thumbCanvas.className = 'thumbCanvas'
    thumbCanvas.width = 220
    thumbCanvas.height = 92

    thumbWrap.append(thumbImg, thumbCanvas)

    const meta = document.createElement('span')
    meta.className = 'cardMeta'
    const modelEl = document.createElement('span')
    modelEl.className = 'cardModel'
    modelEl.textContent = spec.model
    const details = document.createElement('small')
    const paintDot = document.createElement('i')
    paintDot.className = 'cardPaintDot'
    paintDot.style.backgroundColor = resolveCarPaint(spec)
    details.append(paintDot, document.createTextNode(`${spec.make} · ${spec.year}`))
    meta.append(modelEl, details)

    button.append(favBadge, piBadge, thumbWrap, meta)

    const entry: CardEntry = {
      spec,
      def,
      index,
      featured: def?.featured ?? index,
      perfClass: rating.perfClass,
      pi: rating.pi,
      source,
      categories: def?.categories ?? [],
      searchText: buildSearchText(spec, def, rating.perfClass, rating.pi, source),
      button,
      thumbImg,
      thumbCanvas,
      paintDot,
      piBadge,
      favBadge,
      hasStaticThumb: false,
      liveRendered: false,
    }

    thumbImg.onerror = () => {
      entry.hasStaticThumb = false
      thumbImg.hidden = true
      thumbCanvas.hidden = false
      if (panel.open) scheduleThumbs()
    }

    button.onclick = () => {
      if (spec !== selected) choose(spec)
    }

    applyStaticThumbIfAvailable(entry)
    return entry
  }

  function syncMakeDropdown() {
    const key = `${allCards.length}:${allCards.map((c) => c.spec.make).join('|')}`
    if (key === lastMakeFleetKey) return
    lastMakeFleetKey = key

    const counts = new Map<string, number>()
    for (const card of allCards) {
      counts.set(card.spec.make, (counts.get(card.spec.make) ?? 0) + 1)
    }
    const makes = [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0]))
    const frag = document.createDocumentFragment()
    const allOpt = document.createElement('option')
    allOpt.value = 'all'
    allOpt.textContent = `All Makes (${makes.length})`
    frag.append(allOpt)

    for (const [make, count] of makes) {
      const opt = document.createElement('option')
      opt.value = make
      opt.textContent = `${make} (${count})`
      frag.append(opt)
    }
    makeSelect.replaceChildren(frag)
    if (activeMake !== 'all' && !counts.has(activeMake)) activeMake = 'all'
    makeSelect.value = activeMake
  }

  function renderDrivePills() {
    const present = new Set(allCards.map((c) => c.spec.drive))
    const frag = document.createDocumentFragment()
    const makeBtn = (value: DriveFilter, label: string) => {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.dataset.drive = value
      btn.setAttribute('aria-pressed', String(activeDrive === value))
      btn.textContent = label
      btn.onclick = () => {
        if (activeDrive === value) return
        activeDrive = value
        applyFilters({ autoSelect: true, focusCard: false })
      }
      frag.append(btn)
    }
    makeBtn('all', 'All')
    for (const drv of DRIVE_ORDER) {
      if (present.has(drv)) makeBtn(drv, drv)
    }
    driveBar.replaceChildren(frag)
  }

  function syncFleetCards() {
    let changed = false
    for (let i = 0; i < vehicles.length; i++) {
      const spec = vehicles[i]
      const existing = cardMap.get(spec.id)
      if (!existing) {
        const created = makeCard(spec, i)
        cardMap.set(spec.id, created)
        changed = true
      } else {
        // Refresh definition metadata if an existing car was upgraded (e.g. procedural -> GLB).
        const def = getCarDefinition(spec.id)
        if (def !== existing.def) {
          existing.def = def
          if (def) {
            existing.featured = def.featured
            existing.perfClass = def.perfClass
            existing.pi = def.pi
            existing.source = def.source
            existing.categories = def.categories
            setPiBadge(existing.piBadge, def.perfClass, def.pi)
            existing.searchText = buildSearchText(spec, def, def.perfClass, def.pi, def.source)
          }
        }
        existing.paintDot.style.backgroundColor = resolveCarPaint(spec)
        existing.favBadge.hidden = !favorites.has(spec.id)
        applyStaticThumbIfAvailable(existing)
      }
    }
    if (changed || allCards.length !== vehicles.length) {
      allCards = vehicles.map((v) => cardMap.get(v.id)!).filter(Boolean)
    }
    syncMakeDropdown()
    const hasGlb = allCards.some((c) => c.source === 'glb')
    glbToggle.hidden = !hasGlb
  }

  function updateSprint() {
    el('carSprint').textContent = sprintText(selected, handling(), selectedTire)
  }

  arcade.onchange = sim.onchange = () => {
    renderTireOptions(selected)
    updateSprint()
    if (sortBy === 'sprint') applyFilters({ autoSelect: false })
  }

  function matchesSecondaryFilters(card: CardEntry, queryTokens: readonly string[]): boolean {
    if (activeMake !== 'all' && card.spec.make !== activeMake) return false
    if (activeDrive !== 'all' && card.spec.drive !== activeDrive) return false
    if (glbOnly && card.source !== 'glb') return false
    if (queryTokens.length && !queryTokens.every((t) => card.searchText.includes(t))) return false
    return true
  }

  function renderCategoryPills(baseMatched: readonly CardEntry[]) {
    const frag = document.createDocumentFragment()
    const makePill = (id: CategoryFilter, label: string, count: number, star = false) => {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.dataset.category = id
      btn.setAttribute('aria-pressed', String(activeCategory === id))
      if (count === 0 && activeCategory !== id) btn.dataset.empty = 'true'
      if (star) {
        const starEl = document.createElement('i')
        starEl.className = 'favStar'
        starEl.setAttribute('aria-hidden', 'true')
        starEl.textContent = '★'
        btn.append(starEl)
      }
      const countEl = document.createElement('span')
      countEl.textContent = String(count)
      btn.append(document.createTextNode(label), countEl)
      btn.onclick = () => {
        if (activeCategory === id) return
        activeCategory = id
        applyFilters({ autoSelect: true, focusCard: false })
      }
      frag.append(btn)
    }

    makePill('all', 'All', baseMatched.length)

    const favCount = baseMatched.reduce((n, c) => n + (favorites.has(c.spec.id) ? 1 : 0), 0)
    makePill('favorites', 'Favorites', favCount, true)

    for (const cat of CAR_CATEGORIES) {
      // Auto-hide categories that have zero registered cars in the entire fleet.
      const totalInCat = allCards.reduce((n, c) => n + (c.categories.includes(cat.id) ? 1 : 0), 0)
      if (totalInCat === 0) continue
      const count = baseMatched.reduce((n, c) => n + (c.categories.includes(cat.id) ? 1 : 0), 0)
      makePill(cat.id, cat.label, count)
    }

    categoryBar.replaceChildren(frag)
  }

  function sortCards(cards: CardEntry[]): CardEntry[] {
    const mode = handling()
    return [...cards].sort((a, b) => {
      switch (sortBy) {
        case 'pi':
          return b.pi - a.pi || b.spec.power - a.spec.power || a.index - b.index
        case 'power':
          return b.spec.power - a.spec.power || b.pi - a.pi || a.index - b.index
        case 'weight':
          return a.spec.mass - b.spec.mass || b.pi - a.pi || a.index - b.index
        case 'sprint': {
          const sa = sprintSeconds(a.spec, mode) ?? 999
          const sb = sprintSeconds(b.spec, mode) ?? 999
          return sa - sb || b.pi - a.pi || a.index - b.index
        }
        case 'top':
          return b.spec.topSpeed - a.spec.topSpeed || b.pi - a.pi || a.index - b.index
        case 'year':
          return b.spec.year - a.spec.year || b.pi - a.pi || a.index - b.index
        case 'featured':
        default:
          return a.featured - b.featured || a.index - b.index
      }
    })
  }

  function observeVisibleCards() {
    if (!panel.open) return
    observer?.disconnect()
    visibleIds.clear()
    if (typeof IntersectionObserver !== 'undefined') {
      if (!observer) {
        observer = new IntersectionObserver(
          (entries) => {
            for (const entry of entries) {
              const id = (entry.target as HTMLElement).dataset.vehicle
              if (!id) continue
              if (entry.isIntersecting) visibleIds.add(id)
              else visibleIds.delete(id)
            }
            scheduleThumbs()
          },
          { root: fleet, rootMargin: '160px 0px' },
        )
      }
      for (const card of visibleCards) {
        if (!card.hasStaticThumb && !card.liveRendered) observer.observe(card.button)
      }
    }
    // Seed immediate viewport overlap so the first visible row renders without waiting for IO callback.
    const box = fleet.getBoundingClientRect()
    if (box.height > 0) {
      for (const card of visibleCards) {
        if (card.hasStaticThumb || card.liveRendered) continue
        const r = card.button.getBoundingClientRect()
        if (r.bottom >= box.top - 160 && r.top <= box.bottom + 160) visibleIds.add(card.spec.id)
      }
    }
    scheduleThumbs()
  }

  function applyFilters(options?: { autoSelect?: boolean; focusCard?: boolean }) {
    syncFleetCards()
    searchClear.hidden = searchQuery.length === 0
    glbToggle.setAttribute('aria-pressed', String(glbOnly))
    makeSelect.value = activeMake
    renderDrivePills()

    const tokens = searchQuery.trim().toLowerCase().split(/\s+/).filter(Boolean)
    const baseMatched = allCards.filter((card) => matchesSecondaryFilters(card, tokens))

    const matched = baseMatched.filter((card) => {
      if (activeCategory === 'all') return true
      if (activeCategory === 'favorites') return favorites.has(card.spec.id)
      return card.categories.includes(activeCategory)
    })

    visibleCards = sortCards(matched)
    renderCategoryPills(baseMatched)

    const total = allCards.length
    const shown = visibleCards.length
    el('garageCount').textContent = shown === total ? `${total} cars` : `${shown} / ${total} cars`
    randomBtn.disabled = shown === 0

    if (visibleCards.length === 0) {
      if (activeCategory === 'favorites' && favorites.size === 0) {
        emptyMsg.textContent = 'No favorite cars yet — tap ★ on any car to bookmark it.'
      } else if (searchQuery) {
        emptyMsg.textContent = `No vehicles match “${searchQuery.trim()}”.`
      } else {
        emptyMsg.textContent = 'No vehicles match the active filters.'
      }
      fleet.replaceChildren(emptyState)
    } else {
      const frag = document.createDocumentFragment()
      for (const card of visibleCards) {
        const active = card.spec === selected
        card.button.setAttribute('aria-pressed', String(active))
        card.button.tabIndex = active ? 0 : -1
        frag.append(card.button)
      }
      fleet.replaceChildren(frag)
    }

    if (options?.autoSelect && visibleCards.length > 0 && !visibleCards.some((c) => c.spec === selected)) {
      choose(visibleCards[0].spec, { focus: options.focusCard ?? false, scroll: false })
    }

    if (panel.open) observeVisibleCards()
  }

  function syncFavoriteButton(spec: Vehicle) {
    const isFav = favorites.has(spec.id)
    vehicleFavBtn.setAttribute('aria-pressed', String(isFav))
    vehicleFavBtn.setAttribute(
      'aria-label',
      isFav ? `Remove ${spec.model} from favorites` : `Bookmark ${spec.model} as favorite`,
    )
  }

  function toggleFavorite(spec: Vehicle) {
    const isFav = favorites.has(spec.id)
    if (isFav) favorites.delete(spec.id)
    else favorites.add(spec.id)
    saveFavorites(favorites)
    const card = cardMap.get(spec.id)
    if (card) card.favBadge.hidden = isFav
    if (selected === spec) syncFavoriteButton(spec)
    if (activeCategory === 'favorites') {
      applyFilters({ autoSelect: true, focusCard: false })
    } else {
      const tokens = searchQuery.trim().toLowerCase().split(/\s+/).filter(Boolean)
      const baseMatched = allCards.filter((c) => matchesSecondaryFilters(c, tokens))
      renderCategoryPills(baseMatched)
    }
  }

  function renderPaintSwatches(spec: Vehicle) {
    const paints = getCarPaints(spec.id)
    const activeSwatch = resolveCarPaintSwatch(spec)
    paintNameEl.textContent = activeSwatch.name
    paintFinishEl.textContent = formatFinish(activeSwatch.finish)

    const frag = document.createDocumentFragment()
    const list: readonly PaintSwatch[] =
      paints.length > 0 ? paints : [{ name: 'Factory Finish', hex: spec.color, finish: 'metallic' }]

    for (const swatch of list) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.setAttribute('role', 'radio')
      const isCurrent = swatch.hex.toLowerCase() === activeSwatch.hex.toLowerCase()
      btn.setAttribute('aria-checked', String(isCurrent))
      btn.setAttribute('aria-label', swatch.name)
      btn.title = swatch.finish ? `${swatch.name} (${formatFinish(swatch.finish)})` : swatch.name
      btn.style.setProperty('--swatch', swatch.hex)
      btn.onclick = () => selectPaint(spec, swatch)
      frag.append(btn)
    }
    swatchList.replaceChildren(frag)
  }

  function selectPaint(spec: Vehicle, swatch: PaintSwatch) {
    setSavedPaint(spec.id, swatch.hex)
    paintNameEl.textContent = swatch.name
    paintFinishEl.textContent = formatFinish(swatch.finish)
    for (const child of Array.from(swatchList.children)) {
      const btn = child as HTMLButtonElement
      const checked = btn.getAttribute('aria-label') === swatch.name
      btn.setAttribute('aria-checked', String(checked))
    }
    if (selected === spec) {
      stage.setPaint(swatch.hex, swatch)
      draw()
    }
    const card = cardMap.get(spec.id)
    if (card) {
      card.paintDot.style.backgroundColor = swatch.hex
      // Immediately update the card's thumbnail live with the newly chosen OEM paint!
      if (isVehicleLoaded(spec) && panel.open) {
        if (stage.thumbnail(card.thumbCanvas, spec, { paint: swatch.hex })) {
          card.thumbImg.hidden = true
          card.thumbCanvas.hidden = false
          card.liveRendered = true
        }
      }
    }
  }

  function draw() {
    if (panel.open && isVehicleLoaded(selected)) stage.render(canvas, selected, yaw)
  }

  function showSelected(spec: Vehicle) {
    if (isVehicleLoaded(spec)) {
      stageLoadingEl.hidden = true
      if (stage.show(spec)) draw()
      return
    }
    stageLoadingEl.hidden = false
    void preloadVehicle(spec)
      .then(() => {
        if (selected === spec) stageLoadingEl.hidden = true
        if (panel.open && selected === spec && stage.show(spec)) draw()
      })
      .catch((err) => {
        console.error(err)
        if (selected === spec) stageLoadingEl.hidden = true
      })
  }

  function choose(spec: Vehicle, options?: { focus?: boolean; scroll?: boolean }) {
    const shouldFocus = options?.focus ?? true
    const shouldScroll = options?.scroll ?? true
    selected = spec
    for (const card of allCards) {
      const active = card.spec === spec
      card.button.setAttribute('aria-pressed', String(active))
      card.button.tabIndex = active ? 0 : -1
      if (active && card.button.isConnected) {
        if (shouldFocus) card.button.focus({ preventScroll: true })
        if (shouldScroll) card.button.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      }
    }
    const def = getCarDefinition(spec.id)
    const rating = def ? { perfClass: def.perfClass, pi: def.pi } : computePerformanceRating(spec)
    const tier = tierSummary(def)

    el('vehicleMake').textContent = spec.year + '  /  ' + spec.make
    el('vehicleName').textContent = spec.model
    el('vehicleEngine').textContent = spec.engine + '   ·   ' + spec.drive
    syncFavoriteButton(spec)
    setPiBadge(vehicleClassEl, rating.perfClass, rating.pi)
    vehicleTierEl.textContent = tier.text
    vehicleTierEl.dataset.tier = tier.tier

    el('carPower').textContent = spec.power.toLocaleString('en-US')
    el('carMass').textContent = Math.round(spec.mass * 2.20462).toLocaleString('en-US')
    updateSprint()
    el('carTop').textContent = String(Math.round(spec.topSpeed * mph))
    el('carRadius').textContent = (spec.turnRadius / 0.3048).toFixed(1)
    el('carFeel').textContent = spec.feel
    renderPaintSwatches(spec)
    renderTireOptions(spec)
    showSelected(spec)
  }

  function renderTireOptions(spec: Vehicle) {
    const oem = getOemTire(spec)
    const active = pendingTires.get(spec.id) ?? (spec === car.spec ? car.tireCompound : resolveCarTire(spec).compound)
    selectedTire = active
    const info = TIRE_COMPOUNDS[active]
    const isOem = active === oem
    const isArcade = handling() === 'arcade'
    tireBarEl.dataset.arcade = String(isArcade)
    tireNameEl.textContent = info.name
    tireBadgeEl.textContent = isArcade ? 'Sim only' : isOem ? 'Factory OEM' : 'Custom'
    tireNameEl.title = `${info.summary} (~${info.nominalG.toFixed(2)}g)`

    const frag = document.createDocumentFragment()
    for (const id of TIRE_COMPOUND_ORDER) {
      const comp = TIRE_COMPOUNDS[id]
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.setAttribute('role', 'radio')
      btn.dataset.tire = id
      btn.dataset.oem = String(id === oem)
      btn.setAttribute('aria-checked', String(id === active))
      btn.textContent = comp.shortName
      btn.title = `${comp.name} — ${comp.summary} (~${comp.nominalG.toFixed(2)}g)${id === oem ? ' · Factory OEM' : ''}`
      btn.onclick = () => selectTire(spec, id)
      frag.append(btn)
    }
    tireOptionsEl.replaceChildren(frag)
  }

  function selectTire(spec: Vehicle, compound: TireCompoundId) {
    pendingTires.set(spec.id, compound)
    selectedTire = compound
    if (selected === spec) {
      renderTireOptions(spec)
      updateSprint()
    }
  }

  // Strictly viewport-only fallback for cards that do not have a pre-baked static thumbnail.
  // Off-screen cards are NEVER eagerly downloaded or rendered.
  function nextThumbnailCandidate(): CardEntry | undefined {
    const needsLive = (c: CardEntry) => !c.hasStaticThumb && !c.liveRendered

    const sel = cardMap.get(selected.id)
    if (sel && sel.button.isConnected && needsLive(sel)) return sel

    const drv = cardMap.get(car.spec.id)
    if (drv && drv.button.isConnected && needsLive(drv)) return drv

    // Prefer already-loaded visible cards first (instant zero-network render),
    // then unloaded cards currently inside/near the IntersectionObserver viewport.
    for (const c of visibleCards) {
      if (needsLive(c) && visibleIds.has(c.spec.id) && isVehicleLoaded(c.spec)) return c
    }
    for (const c of visibleCards) {
      if (needsLive(c) && visibleIds.has(c.spec.id)) return c
    }
    return undefined
  }

  function fillList() {
    pendingThumbFrame = 0
    if (!panel.open || loadingThumb || !manifestLoaded) return
    const next = nextThumbnailCandidate()
    if (!next) return
    const { thumbCanvas, spec } = next
    if (isVehicleLoaded(spec)) {
      if (stage.thumbnail(thumbCanvas, spec)) {
        next.liveRendered = true
        next.thumbImg.hidden = true
        thumbCanvas.hidden = false
        observer?.unobserve(next.button)
      }
      pendingThumbFrame = requestAnimationFrame(fillList)
    } else {
      loadingThumb = true
      void preloadVehicle(spec)
        .then(() => {
          if (!panel.open || next.liveRendered || next.hasStaticThumb) return
          if (!visibleIds.has(spec.id) && spec !== selected && spec !== car.spec) return
          if (stage.thumbnail(thumbCanvas, spec)) {
            next.liveRendered = true
            next.thumbImg.hidden = true
            thumbCanvas.hidden = false
            observer?.unobserve(next.button)
          }
        })
        .finally(() => {
          loadingThumb = false
          if (panel.open) pendingThumbFrame = requestAnimationFrame(fillList)
        })
    }
  }

  function scheduleThumbs() {
    if (!panel.open || !manifestLoaded || pendingThumbFrame || loadingThumb) return
    pendingThumbFrame = requestAnimationFrame(fillList)
  }

  // Keep paint dots synced if paint changes externally.
  onPaintChange((carId, hex) => {
    const card = cardMap.get(carId)
    if (card) card.paintDot.style.backgroundColor = hex
  })

  // Search, sort, make, drivetrain, GLB-only, and favorite controls
  searchInput.oninput = () => {
    searchQuery = searchInput.value
    applyFilters({ autoSelect: false })
    window.clearTimeout(searchAutoPreviewTimer)
    if (visibleCards.length > 0 && !visibleCards.some((c) => c.spec === selected)) {
      searchAutoPreviewTimer = window.setTimeout(() => {
        if (panel.open && visibleCards.length > 0 && !visibleCards.some((c) => c.spec === selected)) {
          choose(visibleCards[0].spec, { focus: false, scroll: false })
        }
      }, 140)
    }
  }

  searchClear.onclick = () => {
    searchQuery = ''
    searchInput.value = ''
    applyFilters({ autoSelect: false })
    searchInput.focus()
  }

  sortSelect.onchange = () => {
    sortBy = sortSelect.value as SortKey
    applyFilters({ autoSelect: false })
  }

  function pickRandomVehicle() {
    if (!visibleCards.length) return
    const pool =
      visibleCards.length > 1 ? visibleCards.filter((c) => c.spec !== selected) : visibleCards
    const pick = pool[Math.floor(Math.random() * pool.length)]
    if (pick) choose(pick.spec, { focus: false, scroll: true })
  }

  randomBtn.onclick = pickRandomVehicle

  makeSelect.onchange = () => {
    activeMake = makeSelect.value
    applyFilters({ autoSelect: true, focusCard: false })
  }

  glbToggle.onclick = () => {
    glbOnly = !glbOnly
    applyFilters({ autoSelect: true, focusCard: false })
  }

  vehicleFavBtn.onclick = () => toggleFavorite(selected)

  stageFlipBtn.onclick = () => {
    // Toggle cleanly between crisp Front 3/4 and Rear 3/4 studio angles.
    const distFront = Math.abs(Math.atan2(Math.sin(yaw - FRONT_YAW), Math.cos(yaw - FRONT_YAW)))
    yaw = distFront < 0.9 ? REAR_YAW : FRONT_YAW
    draw()
  }

  // Build initial card cache immediately (without downloading any car modules).
  syncFleetCards()

  function open() {
    yaw = FRONT_YAW
    favorites = loadFavorites()
    pendingTires.clear()
    pendingTires.set(car.spec.id, car.tireCompound)
    selectedTire = car.tireCompound
    resetFilters()
    sortBy = 'featured'
    sortSelect.value = 'featured'

    if (car.handling === 'sim') sim.checked = true
    else arcade.checked = true

    panel.showModal()
    syncFleetCards()

    for (const card of allCards) {
      const isDriving = card.spec === car.spec
      card.button.classList.toggle('driving', isDriving)
      if (isDriving) card.button.setAttribute('aria-current', 'true')
      else card.button.removeAttribute('aria-current')
    }

    applyFilters({ autoSelect: false })
    choose(car.spec)

    if (!manifestLoaded) {
      void loadThumbManifest().then((thumbs) => {
        manifestLoaded = true
        thumbManifest = thumbs
        for (const card of allCards) {
          if (!card.liveRendered) applyStaticThumbIfAvailable(card)
        }
        if (panel.open) observeVisibleCards()
      })
    } else {
      observeVisibleCards()
    }
  }

  function close(drive: boolean) {
    if (!panel.open) return
    window.clearTimeout(searchAutoPreviewTimer)
    cancelAnimationFrame(pendingThumbFrame)
    pendingThumbFrame = 0
    observer?.disconnect()
    visibleIds.clear()
    stageLoadingEl.hidden = true
    panel.close()
    stage.clear()
    if (!drive) return exit()
    const mode = handling()
    const oem = getOemTire(selected)
    const chosenTire = pendingTires.get(selected.id) ?? selectedTire
    setSavedTire(selected.id, chosenTire === oem ? null : chosenTire)
    try {
      localStorage.setItem(storageKey, selected.id)
      localStorage.setItem(handlingKey, mode)
    } catch {
      // Private browsing can disallow storage. The session still works.
    }
    exit(selected, mode, chosenTire)
  }

  panel.oncancel = (e) => {
    e.preventDefault()
    close(false)
  }
  el('garageBack').onclick = () => close(false)
  el('garageDrive').onclick = () => close(true)

  panel.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    const target = e.target as HTMLElement | null
    const inSearch = target === searchInput
    const inSelect = target === sortSelect || target === makeSelect
    const inSwatch = target !== null && swatchList.contains(target)
    const inTire = target !== null && tireOptionsEl.contains(target)
    const inHandling = target === arcade || target === sim

    if (e.key === '/' && !inSearch && !inSelect) {
      e.preventDefault()
      e.stopPropagation()
      searchInput.focus()
      searchInput.select()
      return
    }

    if (inSearch) {
      if (e.code === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        if (searchInput.value) {
          searchQuery = ''
          searchInput.value = ''
          applyFilters({ autoSelect: false })
        } else {
          close(false)
        }
        return
      }
      if ((e.code === 'ArrowDown' || e.code === 'Enter') && visibleCards.length > 0) {
        e.preventDefault()
        e.stopPropagation()
        choose(visibleCards[0].spec, { focus: true })
      }
      // Never trigger KeyG, KeyF, ArrowLeft/Right/Up, Home, End, or Enter-close while typing in search.
      return
    }

    if (inSelect) {
      if (e.code === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        close(false)
      }
      return
    }

    if (inTire) {
      if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
        const items = Array.from(tireOptionsEl.querySelectorAll('button')) as HTMLButtonElement[]
        const idx = items.indexOf(target as HTMLButtonElement)
        if (idx >= 0 && items.length > 1) {
          const next = items[(idx + (e.code === 'ArrowRight' ? 1 : -1) + items.length) % items.length]
          next.focus()
          next.click()
          e.preventDefault()
          e.stopPropagation()
        }
        return
      }
      if (e.code === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        close(false)
        return
      }
      return
    }

    if (inSwatch) {
      if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
        const items = Array.from(swatchList.querySelectorAll('button')) as HTMLButtonElement[]
        const idx = items.indexOf(target as HTMLButtonElement)
        if (idx >= 0 && items.length > 1) {
          const next = items[(idx + (e.code === 'ArrowRight' ? 1 : -1) + items.length) % items.length]
          next.focus()
          next.click()
          e.preventDefault()
          e.stopPropagation()
        }
        return
      }
      if (e.code === 'Enter' || e.code === 'Space') return
    }

    if (e.code === 'KeyF') {
      if (!e.repeat) toggleFavorite(selected)
    } else if (e.code.startsWith('Arrow') || e.code === 'Home' || e.code === 'End') {
      if (inHandling) return
      if (!visibleCards.length) return
      // Up and down stay in the same column, including after rotating the phone.
      const columns = Number(getComputedStyle(fleet).getPropertyValue('--columns')) || 1
      const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns }[e.code] ?? 0
      const currentIdx = visibleCards.findIndex((c) => c.spec === selected)
      const base = currentIdx >= 0 ? currentIdx : 0
      const nextIdx =
        e.code === 'Home'
          ? 0
          : e.code === 'End'
            ? visibleCards.length - 1
            : (base + step + visibleCards.length) % visibleCards.length
      choose(visibleCards[nextIdx].spec)
    } else if (e.code === 'KeyG' || e.code === 'Escape') {
      if (!e.repeat) close(false)
    } else if (
      e.code === 'Enter' &&
      target !== el('garageBack') &&
      target !== searchClear &&
      target !== randomBtn &&
      target !== stageFlipBtn &&
      target !== vehicleFavBtn &&
      target !== glbToggle &&
      target !== emptyReset &&
      !(target && categoryBar.contains(target)) &&
      !(target && driveBar.contains(target))
    ) {
      close(true)
    } else {
      return
    }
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

  const resize = new ResizeObserver((entries) => {
    if (!panel.open) return
    cardMap.get(selected.id)?.button.scrollIntoView({ block: 'nearest' })
    // Let the game's resize handler update the shared drawing buffer before
    // copying the preview. Otherwise a rotation can stretch the previous frame.
    if (entries.some((entry) => entry.target === canvas)) requestAnimationFrame(draw)
  })
  resize.observe(canvas)
  // Safe-area changes can shrink the list without changing the preview.
  resize.observe(fleet)

  // Headless thumbnail baker hook — exposed ONLY when ?bakeThumbs is in URL
  // (invoked by scripts/bake-car-thumbs.mjs to generate public/data/car-thumbs/*.webp).
  if (new URLSearchParams(location.search).has('bakeThumbs')) {
    const offscreen = document.createElement('canvas')
    window.__garageThumbBaker = {
      list: () =>
        vehicles.map((v) => {
          const def = getCarDefinition(v.id)
          return {
            id: v.id,
            make: v.make,
            model: v.model,
            year: v.year,
            source: def?.source ?? 'procedural',
            defaultPaint: def?.paints[0]?.hex ?? v.color,
          }
        }),
      bake: async (id, options) => {
        const spec = vehicles.find((v) => v.id === id)
        if (!spec) return null
        await preloadVehicle(spec)
        const def = getCarDefinition(spec.id)
        const width = options?.width ?? 360
        const height = options?.height ?? 152
        const mime = options?.mime ?? 'image/webp'
        const quality = options?.quality ?? 0.9
        const paint = options?.paint ?? def?.paints[0]?.hex ?? spec.color
        const ok = stage.thumbnail(offscreen, spec, {
          yaw: options?.yaw ?? THUMB_YAW,
          paint,
          width,
          height,
        })
        if (!ok) return null
        return offscreen.toDataURL(mime, quality)
      },
    }
  }

  return { open, active: () => panel.open }
}
