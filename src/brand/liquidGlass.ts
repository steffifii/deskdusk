import { useEffect, useRef } from 'react'

/**
 * Liquid glass refraction for a few key surfaces (sidebar, tab bar, header, sheets).
 *
 * The refraction model follows liquid-glass-js by Armagan Amcalar (dashersw), MIT License:
 * https://github.com/dashersw/liquid-glass-js — the backdrop is pushed along the shape's
 * normal, strongest at the rim and fading towards the middle (its edge/rim intensity terms).
 * Instead of a WebGL canvas over an html2canvas snapshot, the same displacement is baked into
 * a map and applied live with an SVG filter on `backdrop-filter`, which Chromium supports.
 * Other browsers keep the plain frosted glass from the `.glass*` CSS classes.
 */

let supported: boolean | null = null
export function supportsRefraction(): boolean {
  if (supported !== null) return supported
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return (supported = false)
  const ua = navigator.userAgent
  const chromium = /Chrome\/|Chromium\/|CriOS\//.test(ua) && !/Firefox\/|FxiOS/.test(ua) && !/jsdom/i.test(ua)
  supported = chromium && typeof CSS !== 'undefined' && CSS.supports('backdrop-filter', 'url(#a)')
  return supported
}

interface GlassOptions {
  /** px of backdrop shift at the very rim */
  strength?: number
  /** backdrop blur, px */
  blur?: number
  saturate?: number
  /** re-attach when this changes (e.g. a sheet that mounts its panel only when open) */
  active?: boolean
}

let counter = 0

/** Builds the displacement map (R = x shift, G = y shift, 128 = none) for a rounded rect. */
export function displacementMap(width: number, height: number, radius: number, strength: number): string | null {
  const scale = 0.5 // the map is smooth, half resolution is plenty
  const w = Math.max(2, Math.round(width * scale))
  const h = Math.max(2, Math.round(height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  const img = ctx.createImageData(w, h)
  const r = Math.min(radius, width / 2, height / 2)
  const halfW = width / 2
  const halfH = height / 2
  const falloff = Math.max(4, Math.min(18, Math.min(width, height) * 0.22))
  const rimFalloff = falloff * 0.3
  const range = strength * 2 + 2

  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const x = (i + 0.5) / scale - halfW
      const y = (j + 0.5) / scale - halfH
      const qx = Math.abs(x) - (halfW - r)
      const qy = Math.abs(y) - (halfH - r)
      // signed distance to the rounded rect (negative inside) and its outward normal
      let nx: number
      let ny: number
      let dist: number
      if (qx > 0 && qy > 0) {
        const len = Math.hypot(qx, qy) || 1
        nx = (qx / len) * Math.sign(x)
        ny = (qy / len) * Math.sign(y)
        dist = len - r
      } else if (qx > qy) {
        nx = Math.sign(x)
        ny = 0
        dist = qx - r
      } else {
        nx = 0
        ny = Math.sign(y)
        dist = qy - r
      }
      const depth = Math.max(0, -dist)
      // edge term + sharper rim term, as in liquid-glass-js
      const amount = dist > 0 ? 0 : strength * (0.75 * Math.exp(-depth / falloff) + 0.25 * Math.exp(-depth / rimFalloff))
      // sample from further inside, so the rim bends the backdrop like a lens edge
      const dx = -nx * amount
      const dy = -ny * amount
      const k = (j * w + i) * 4
      img.data[k] = 128 + (dx / range) * 255
      img.data[k + 1] = 128 + (dy / range) * 255
      img.data[k + 2] = 128
      img.data[k + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
  return canvas.toDataURL()
}

const SVG_NS = 'http://www.w3.org/2000/svg'

/** Attach to an element that already has a `.glass*` class; adds live refraction on Chromium. */
export function useLiquidGlass<T extends HTMLElement>({ strength = 14, blur = 14, saturate = 1.8, active = true }: GlassOptions = {}) {
  const ref = useRef<T>(null)

  useEffect(() => {
    const el = ref.current
    if (!active || !el || !supportsRefraction() || typeof ResizeObserver === 'undefined') return
    const id = `liquid-glass-${++counter}`
    const svg = document.createElementNS(SVG_NS, 'svg')
    svg.setAttribute('aria-hidden', 'true')
    svg.setAttribute('width', '0')
    svg.setAttribute('height', '0')
    svg.style.position = 'absolute'
    svg.style.pointerEvents = 'none'
    document.body.appendChild(svg)

    let last = ''
    const build = () => {
      const { width, height } = el.getBoundingClientRect()
      if (width < 4 || height < 4) return
      const radius = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0
      const key = `${Math.round(width)}x${Math.round(height)}r${radius}`
      if (key === last) return
      last = key
      const map = displacementMap(width, height, radius, strength)
      if (!map) return
      const W = Math.round(width)
      const H = Math.round(height)
      svg.innerHTML = `
        <filter id="${id}" x="0" y="0" width="${W}" height="${H}" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB">
          <feGaussianBlur in="SourceGraphic" stdDeviation="${blur / 2}" result="blur" />
          <feImage href="${map}" x="0" y="0" width="${W}" height="${H}" preserveAspectRatio="none" result="map" />
          <feDisplacementMap in="blur" in2="map" scale="${strength * 2 + 2}" xChannelSelector="R" yChannelSelector="G" result="bent" />
          <feColorMatrix in="bent" type="saturate" values="${saturate}" />
        </filter>`
      const value = `url(#${id})`
      el.style.backdropFilter = value
      el.style.setProperty('-webkit-backdrop-filter', value)
      el.dataset.liquidGlass = 'on'
    }

    build()
    const observer = new ResizeObserver(build)
    observer.observe(el)
    return () => {
      observer.disconnect()
      svg.remove()
      el.style.backdropFilter = ''
      el.style.removeProperty('-webkit-backdrop-filter')
      delete el.dataset.liquidGlass
    }
  }, [strength, blur, saturate, active])

  return ref
}
