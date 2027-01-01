import * as T from 'three'
import type { Batches } from '../batch.ts'
import { food } from '../commerce.ts'
import { createBacklitSignFaceMaterial } from '../lookdev.ts'
import { hash32, hashPick } from './contract.ts'

export interface SignAtlasEntry {
  id: string
  name: string
  kind: string
  x: number
  y: number
  z: number
  yaw: number
  width: number
  height: number
  depth: number
}

export interface SignPalette {
  bg: string
  bgAlt: string
  fg: string
  accent: string
}

const FOOD_PALETTES: readonly SignPalette[] = [
  { bg: '#5a1e1c', bgAlt: '#3b1210', fg: '#fff1d6', accent: '#d89b48' },
  { bg: '#3e271e', bgAlt: '#261711', fg: '#ffe8c2', accent: '#cf7d4a' },
  { bg: '#6e2d1a', bgAlt: '#481b0e', fg: '#fff6e4', accent: '#e4b358' },
  { bg: '#1e3a34', bgAlt: '#112420', fg: '#f6eedc', accent: '#c99c52' },
]

const CIVIC_HEALTH_PALETTES: readonly SignPalette[] = [
  { bg: '#18324d', bgAlt: '#0e2033', fg: '#f4f8fc', accent: '#62a4d6' },
  { bg: '#173f3a', bgAlt: '#0d2623', fg: '#f2faf8', accent: '#62baa8' },
  { bg: '#203048', bgAlt: '#121d2e', fg: '#fffcf4', accent: '#94b8de' },
]

const MARKET_PALETTES: readonly SignPalette[] = [
  { bg: '#1d4428', bgAlt: '#112b19', fg: '#f8f7eb', accent: '#8fc26e' },
  { bg: '#6d1d24', bgAlt: '#461016', fg: '#fff7ea', accent: '#e8b45a' },
  { bg: '#1c3b64', bgAlt: '#102440', fg: '#f7f9ff', accent: '#e0b84c' },
]

const DEFAULT_PALETTES: readonly SignPalette[] = [
  { bg: '#222832', bgAlt: '#151920', fg: '#f7f2e8', accent: '#c79a52' },
  { bg: '#2c3544', bgAlt: '#1a202a', fg: '#f5f8fc', accent: '#84b0d8' },
  { bg: '#382a34', bgAlt: '#22181f', fg: '#fff3ea', accent: '#d198a4' },
  { bg: '#3c3128', bgAlt: '#241d17', fg: '#fff4df', accent: '#cfa46a' },
]

const HEALTH_BANK_RE = /bank|credit|pharmacy|clinic|dentist|optician|medical|doctor|health|chiro|hospital/i
const MARKET_RE = /supermarket|marketplace|convenience|grocery|liquor|alcohol|department_store|variety_store/i

const SLOT_W = 512
const SLOT_H = 64
const ATLAS_COLS = 2
const ATLAS_W = SLOT_W * ATLAS_COLS
const MAX_SIGNS_PER_CELL = 32

function nextPow2(v: number): number {
  let p = 64
  while (p < v && p < 1024) p <<= 1
  return Math.min(1024, p)
}

function hashId(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

/**
 * Formats a real OSM business directory `m.name` for fascia signage.
 * Never fabricates names; only trims redundant city suffixes and long overflow.
 */
export function formatSignLabel(name: string): string {
  let s = name.replace(/\s+/g, ' ').trim()
  if (!s) return ''
  if (s.length > 18) {
    const stripped = s
      .replace(/\s*(?:[-–—]\s*milpitas|\(\s*milpitas\s*\)|,\s*milpitas|\s+milpitas)\s*$/i, '')
      .trim()
    if (stripped.length >= 3) s = stripped
  }
  if (s.length > 30) {
    const slice = s.slice(0, 29)
    const lastSpace = slice.lastIndexOf(' ')
    const cut = lastSpace >= 16 ? slice.slice(0, lastSpace) : slice
    s = cut.replace(/[,.;:&-]+$/, '').trim() + '…'
  }
  return s
}

/** Deterministic category-harmonized backlit fascia color palette. */
export function getSignPalette(id: string, kind: string): SignPalette {
  const seed = hash32(hashId(id), hashId(kind))
  if (food.has(kind)) return hashPick(FOOD_PALETTES, seed, 1)
  if (HEALTH_BANK_RE.test(kind)) return hashPick(CIVIC_HEALTH_PALETTES, seed, 2)
  if (MARKET_RE.test(kind)) return hashPick(MARKET_PALETTES, seed, 3)
  return hashPick(DEFAULT_PALETTES, seed, 4)
}

interface CellGroup {
  cx: number
  cz: number
  group: T.Group
  entries: (SignAtlasEntry & { label: string; palette: SignPalette })[]
}

/**
 * Packs real OSM business names into one power-of-two CanvasTexture atlas
 * per 192m batch cell and renders them onto a single merged BufferGeometry mesh.
 * In Node/headless tests without DOM canvas, `add()` safely returns `false`
 * so callers fall back cleanly to unlettered `placeSignCabinet`.
 */
export class SignAtlasBatcher {
  private cells = new Map<T.Group, CellGroup>()
  private batch: Batches

  constructor(batch: Batches) {
    this.batch = batch
  }

  add(entry: SignAtlasEntry): boolean {
    if (typeof document === 'undefined') return false
    const label = formatSignLabel(entry.name)
    if (!label) return false
    const cell = this.batch.cell(entry.x, entry.z)
    let grp = this.cells.get(cell.group)
    if (!grp) {
      grp = { cx: cell.x, cz: cell.z, group: cell.group, entries: [] }
      this.cells.set(cell.group, grp)
    }
    if (grp.entries.length >= MAX_SIGNS_PER_CELL) return false
    grp.entries.push({ ...entry, label, palette: getSignPalette(entry.id, entry.kind) })
    return true
  }

  finish(): void {
    if (typeof document === 'undefined' || this.cells.size === 0) return

    for (const grp of this.cells.values()) {
      const count = grp.entries.length
      if (count === 0) continue

      const rows = Math.ceil(count / ATLAS_COLS)
      const texH = nextPow2(rows * SLOT_H)
      const canvas = document.createElement('canvas')
      canvas.width = ATLAS_W
      canvas.height = texH
      const ctx = canvas.getContext('2d')
      if (!ctx) continue

      ctx.fillStyle = '#181c22'
      ctx.fillRect(0, 0, ATLAS_W, texH)

      const pos: number[] = []
      const norm: number[] = []
      const uv: number[] = []
      const idx: number[] = []

      for (let i = 0; i < count; i++) {
        const e = grp.entries[i]
        const col = i % ATLAS_COLS
        const row = Math.floor(i / ATLAS_COLS)
        const sx = col * SLOT_W
        const sy = row * SLOT_H

        // Subtle vertical backlit gradient inside cabinet acrylic face
        const grad = ctx.createLinearGradient(sx, sy, sx, sy + SLOT_H)
        grad.addColorStop(0, e.palette.bgAlt)
        grad.addColorStop(0.5, e.palette.bg)
        grad.addColorStop(1, e.palette.bgAlt)
        ctx.fillStyle = grad
        ctx.fillRect(sx, sy, SLOT_W, SLOT_H)

        // Subtle accent pinstripe frame inside slot
        ctx.strokeStyle = e.palette.accent
        ctx.lineWidth = 2
        ctx.strokeRect(sx + 6, sy + 5, SLOT_W - 12, SLOT_H - 10)

        // Auto-fitted bold crisp fascia lettering with safe horizontal padding
        const maxTextW = SLOT_W - 44
        let fontSize = 32
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillStyle = e.palette.fg
        const displayText = e.label.length <= 22 ? e.label.toUpperCase() : e.label
        ctx.font = `700 ${fontSize}px "Inter", "Helvetica Neue", Arial, sans-serif`
        const measured = ctx.measureText(displayText).width
        if (measured > maxTextW && measured > 0) {
          fontSize = Math.max(16, Math.floor((fontSize * maxTextW) / measured))
          ctx.font = `700 ${fontSize}px "Inter", "Helvetica Neue", Arial, sans-serif`
        }
        ctx.shadowColor = 'rgba(0,0,0,0.45)'
        ctx.shadowBlur = 4
        ctx.shadowOffsetY = 1
        ctx.fillText(displayText, sx + SLOT_W * 0.5, sy + SLOT_H * 0.5 + 1, maxTextW)
        ctx.shadowColor = 'transparent'
        ctx.shadowBlur = 0
        ctx.shadowOffsetY = 0

        // UV mapping with 1px inner gutter inset to prevent bilinear bleed between atlas slots
        const u0 = (sx + 1) / ATLAS_W
        const u1 = (sx + SLOT_W - 1) / ATLAS_W
        const vTop = 1 - (sy + 1) / texH
        const vBot = 1 - (sy + SLOT_H - 1) / texH

        // World-space faceplate quad matching kitSignBox recessed bezel opening at z = depth * 0.94
        const fwdX = Math.sin(e.yaw)
        const fwdZ = Math.cos(e.yaw)
        const rightX = Math.cos(e.yaw)
        const rightZ = -Math.sin(e.yaw)
        const glowW = Math.max(e.width * 0.72, Math.min(e.width * 0.968, e.width - 0.12))
        const glowH = Math.max(e.height * 0.72, Math.min(e.height * 0.85, e.height - 0.1))
        const hw = glowW * 0.5
        const hh = glowH * 0.5
        const cx = e.x + fwdX * (e.depth * 0.94) - grp.cx
        const cy = e.y
        const cz = e.z + fwdZ * (e.depth * 0.94) - grp.cz

        const vBase = pos.length / 3
        // BL, BR, TR, TL (CCW outward normal = +fwd)
        pos.push(
          cx - rightX * hw, cy - hh, cz - rightZ * hw,
          cx + rightX * hw, cy - hh, cz + rightZ * hw,
          cx + rightX * hw, cy + hh, cz + rightZ * hw,
          cx - rightX * hw, cy + hh, cz - rightZ * hw,
        )
        for (let k = 0; k < 4; k++) norm.push(fwdX, 0, fwdZ)
        uv.push(u0, vBot, u1, vBot, u1, vTop, u0, vTop)
        idx.push(vBase, vBase + 1, vBase + 2, vBase, vBase + 2, vBase + 3)
      }

      const tex = new T.CanvasTexture(canvas)
      tex.colorSpace = T.SRGBColorSpace
      tex.flipY = true
      tex.generateMipmaps = true
      tex.minFilter = T.LinearMipmapLinearFilter
      tex.magFilter = T.LinearFilter
      tex.anisotropy = 4
      tex.needsUpdate = true

      const geo = new T.BufferGeometry()
      geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
      geo.setAttribute('normal', new T.Float32BufferAttribute(norm, 3))
      geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
      geo.setIndex(idx)
      geo.computeBoundingSphere()

      const mat = createBacklitSignFaceMaterial(tex)
      const mesh = new T.Mesh(geo, mat)
      mesh.position.set(grp.cx, 0, grp.cz)
      mesh.castShadow = false
      mesh.receiveShadow = false
      mesh.userData.noShadow = true
      mesh.userData.release = () => {
        tex.dispose()
        mat.dispose()
      }
      grp.group.add(mesh)
    }
    this.cells.clear()
  }
}
