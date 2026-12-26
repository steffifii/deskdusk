import { useEffect, useId, useRef, useState } from 'react'
import { cx } from '../components/ui'
import { FRAGMENT_SHADER, VERTEX_SHADER } from './liquidLogoShader'
import { useLiquidGlass } from './liquidGlass'
import { GLYPH_PATH, GLYPH_STROKE, MARK, TILE_PATH } from './mark'

/** The metal's colour: coral by day, violet by dusk (matches brand-* in index.css). */
const TINTS = {
  day: [1.0, 0.42, 0.36],
  dusk: [0.55, 0.36, 0.98],
  neutral: [1.0, 0.42, 0.36],
} as const

type Tint = keyof typeof TINTS

/**
 * The DeskDusk mark in animated liquid metal (WebGL).
 * Falls back to the static mark when WebGL isn't available, and draws a single
 * still frame when the user prefers reduced motion. Pauses when off-screen.
 */
export function LiquidLogo({ size = 36, tint = 'neutral', className, label }: { size?: number; tint?: Tint; className?: string; label?: string }) {
  const hostRef = useRef<HTMLSpanElement>(null)
  const [live, setLive] = useState(false)
  const tintRef = useRef<readonly number[]>(TINTS[tint])
  tintRef.current = TINTS[tint]
  // a liquid-glass lens over the metal: its rim bends the flowing metal underneath (Chromium)
  const lens = useLiquidGlass<HTMLSpanElement>({ strength: Math.max(1, Math.round(size * 0.03)), blur: 0, saturate: 1.2 })
  const radius = Math.round(size * 0.24)

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    // a fresh canvas per run: a canvas whose WebGL context was lost can't be reused
    const canvas = document.createElement('canvas')
    canvas.className = 'absolute inset-0 size-full'
    host.appendChild(canvas)
    const stop = startLiquidLogo(canvas, size, tintRef)
    if (!stop) canvas.remove()
    setLive(stop !== null)
    return () => {
      stop?.()
      canvas.remove()
    }
  }, [size])

  return (
    <span
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={cx('relative inline-block shrink-0', className)}
      style={{ width: size, height: size }}
    >
      {/* the "D" seen through the cut-out: frosted glass, so the page behind shows faintly */}
      <span
        className="absolute rounded-[24%] backdrop-blur-[2px] transition-colors duration-[900ms]"
        style={{ inset: '2%', background: `color-mix(in srgb, ${MARK[tint === 'dusk' ? 'dusk' : 'day'].glyph} ${tint === 'dusk' ? 95 : 92}%, transparent)` }}
      />
      {!live && <StaticMark side={tint === 'dusk' ? 'dusk' : 'day'} className="absolute inset-0 size-full opacity-90" />}
      <span ref={hostRef} className="absolute inset-0" />
      {/* the glass lens: clear, with a bright rim and a curved highlight across the top */}
      <span
        ref={lens}
        className="pointer-events-none absolute inset-0"
        style={{
          borderRadius: radius,
          border: '0.5px solid rgb(255 255 255 / 0.4)',
          backgroundImage:
            'linear-gradient(170deg, rgb(255 255 255 / 0.16) 0%, transparent 42%)',
          boxShadow:
            'inset 0 1px 0.5px rgb(255 255 255 / 0.7), inset 0 -1px 1px rgb(0 0 0 / 0.12), 0 4px 12px -5px color-mix(in srgb, var(--brand-700) 50%, transparent)',
        }}
      />
    </span>
  )
}

/** The static mark (also used for favicons): coloured metal tile, light "D". */
export function StaticMark({ className, side = 'day' }: { className?: string; side?: 'day' | 'dusk' }) {
  const m = MARK[side]
  // unique per instance: a gradient defined inside a hidden copy (e.g. the sidebar on a phone) wouldn't paint
  const gradient = `wa-metal-${useId().replace(/:/g, '')}`
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={gradient} x1="0" y1="0" x2="1" y2="1">
          {m.metal.map((c, i) => (
            <stop key={i} offset={i / (m.metal.length - 1)} stopColor={c} />
          ))}
        </linearGradient>
      </defs>
      <path d={TILE_PATH} fill={`url(#${gradient})`} />
      <path d={GLYPH_PATH} fill={m.glyph} stroke={m.glyph} strokeWidth={GLYPH_STROKE} strokeLinejoin="round" />
    </svg>
  )
}

function compile(gl: WebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type)
  if (!shader) return null
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader)
    return null
  }
  return shader
}

/** Starts the render loop. Returns a stop function, or null when WebGL can't be used. */
function startLiquidLogo(canvas: HTMLCanvasElement, size: number, tintRef: { current: readonly number[] }): (() => void) | null {
  let gl: WebGLRenderingContext | null = null
  try {
    gl = canvas.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: false, depth: false, stencil: false })
  } catch {
    gl = null
  }
  if (!gl) return null

  const px = Math.round(size * Math.min(window.devicePixelRatio || 1, 2) * 1.5)
  canvas.width = px
  canvas.height = px

  const vs = compile(gl, gl.VERTEX_SHADER, VERTEX_SHADER)
  const fs = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER)
  const program = gl.createProgram()
  if (!vs || !fs || !program) return null
  gl.attachShader(program, vs)
  gl.attachShader(program, fs)
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null
  gl.useProgram(program)

  const buffer = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
  const loc = gl.getAttribLocation(program, 'a_position')
  gl.enableVertexAttribArray(loc)
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0)

  // Mask texture: alpha = the tile with the (thickened) script D cut out (sharp);
  // red = the same shape blurred, a height map the shader turns into a bevel.
  const mask = document.createElement('canvas')
  mask.width = px
  mask.height = px
  const ctx = mask.getContext('2d')
  if (!ctx) return null
  const glyph = new Path2D(GLYPH_PATH)
  const tile = new Path2D(TILE_PATH)
  const shape = (c: CanvasRenderingContext2D) => {
    c.fillStyle = '#fff'
    c.fill(tile)
    c.globalCompositeOperation = 'destination-out'
    c.fill(glyph)
    c.lineWidth = GLYPH_STROKE
    c.lineJoin = 'round'
    c.stroke(glyph)
    c.globalCompositeOperation = 'source-over'
  }
  // blurred height: drawn far off-canvas and brought back as its shadow (shadowBlur works everywhere)
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, px, px)
  const height = document.createElement('canvas')
  height.width = px
  height.height = px
  const hctx = height.getContext('2d')
  if (!hctx) return null
  hctx.scale(px / 100, px / 100)
  shape(hctx)
  ctx.save()
  ctx.shadowColor = '#fff'
  ctx.shadowBlur = px * 0.05
  ctx.shadowOffsetX = px * 4
  ctx.drawImage(height, -px * 4, 0)
  ctx.restore()
  // keep only the sharp shape as alpha
  ctx.globalCompositeOperation = 'destination-in'
  ctx.drawImage(height, 0, 0)
  ctx.globalCompositeOperation = 'source-over'

  const texture = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, texture)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, mask)

  const uRes = gl.getUniformLocation(program, 'u_resolution')
  const uTime = gl.getUniformLocation(program, 'u_time')
  const uTex = gl.getUniformLocation(program, 'u_logoTexture')
  const uTint = gl.getUniformLocation(program, 'u_tint')
  gl.enable(gl.BLEND)
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
  gl.viewport(0, 0, px, px)

  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
  const start = performance.now() - 4000 // start mid-flow, not from a blank first frame
  let frame = 0
  let visible = true
  const tint = [...tintRef.current]

  const draw = (now: number) => {
    if (!gl) return
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.uniform2f(uRes, px, px)
    gl.uniform1f(uTime, (now - start) / 1000)
    gl.uniform1i(uTex, 0)
    // ease towards the current tint, so day -> dusk fades instead of jumping
    const target = tintRef.current
    for (let i = 0; i < 3; i++) tint[i] += (target[i] - tint[i]) * (reduceMotion ? 1 : 0.06)
    gl.uniform3f(uTint, tint[0], tint[1], tint[2])
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
  }
  const loop = (now: number) => {
    draw(now)
    frame = visible && !document.hidden ? requestAnimationFrame(loop) : 0
  }
  const resume = () => {
    if (!reduceMotion && visible && !document.hidden && !frame) frame = requestAnimationFrame(loop)
  }

  draw(performance.now())
  const observer = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    resume()
  })
  observer?.observe(canvas)
  document.addEventListener('visibilitychange', resume)
  resume()

  return () => {
    cancelAnimationFrame(frame)
    observer?.disconnect()
    document.removeEventListener('visibilitychange', resume)
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
    gl = null
  }
}
