/**
 * The hero sky.
 * - Moving gradient: shadergradient by ruucm (MIT), https://github.com/ruucm/shadergradient
 * - Sun / moon: our own react-three-fiber object (https://github.com/pmndrs/react-three-fiber) in the same scene.
 * Loaded lazily by MovingGradient.tsx so Three.js only downloads when a sky is on screen.
 * When `side` changes, the colours tween and the sun sets while the moon rises.
 */
import { useFrame, useThree } from '@react-three/fiber'
import { ShaderGradient, ShaderGradientCanvas } from '@shadergradient/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import type { Side } from './MovingGradient'

// Based on the library's "Halo" plane preset.
const BASE = {
  type: 'plane',
  uAmplitude: 1,
  uDensity: 1.3,
  uSpeed: 0.22,
  uStrength: 3.4,
  uFrequency: 5.5,
  cAzimuthAngle: 180,
  cDistance: 3.6,
  cPolarAngle: 90,
  cameraZoom: 1,
  envPreset: 'city',
  grain: 'off',
  lightType: '3d',
  positionX: -1.4,
  positionY: 0,
  positionZ: 0,
  reflection: 0.1,
  rotationX: 0,
  rotationY: 10,
  rotationZ: 50,
  shader: 'defaults',
} as const

export const SKY: Record<Side, { colors: [string, string, string]; brightness: number }> = {
  // golden hour: coral, peach, soft pink
  day: { colors: ['#ff6a5c', '#ffb48c', '#ff8fb8'], brightness: 1.05 },
  // violet hour: deep purple, violet, a little pink glow
  dusk: { colors: ['#3b1d7a', '#8b5cf6', '#e57bc8'], brightness: 0.85 },
}

const lerpHex = (a: string, b: string, t: number) => `#${new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString()}`
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)

/** 0 = day, 1 = dusk, tweened over `ms` whenever the side changes. */
function useDuskAmount(side: Side, ms: number) {
  const target = side === 'dusk' ? 1 : 0
  const [t, setT] = useState(target)
  const from = useRef(target)
  useEffect(() => {
    const start = performance.now()
    const begin = from.current
    if (begin === target) return
    let raf = 0
    const step = (now: number) => {
      const k = Math.min(1, (now - start) / ms)
      const v = begin + (target - begin) * ease(k)
      from.current = v
      setT(v)
      if (k < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [target, ms])
  return t
}

/** A soft round glow texture for the sun and the moon. */
function useGlowTexture() {
  return useMemo(() => {
    const c = document.createElement('canvas')
    c.width = c.height = 128
    const g = c.getContext('2d')!
    const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64)
    grd.addColorStop(0, 'rgba(255,255,255,1)')
    grd.addColorStop(0.32, 'rgba(255,255,255,0.95)')
    grd.addColorStop(0.36, 'rgba(255,255,255,0.35)')
    grd.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = grd
    g.fillRect(0, 0, 128, 128)
    const tex = new THREE.CanvasTexture(c)
    tex.colorSpace = THREE.SRGBColorSpace
    return tex
  }, [])
}

/** Sun by day, moon by dusk: kept in front of the camera, it sets on the right as the moon rises on the left. */
function SunMoon({ dusk, still }: { dusk: number; still: boolean }) {
  const { camera, size } = useThree()
  const sun = useRef<THREE.Sprite>(null)
  const moon = useRef<THREE.Sprite>(null)
  const tex = useGlowTexture()
  const tmp = useMemo(() => ({ dir: new THREE.Vector3(), right: new THREE.Vector3(), up: new THREE.Vector3() }), [])

  useFrame(({ clock }) => {
    const aspect = size.width / Math.max(1, size.height)
    const drift = still ? 0 : Math.sin(clock.elapsedTime * 0.25) * 0.03
    const place = (s: THREE.Sprite | null, x: number, y: number, scale: number, opacity: number) => {
      if (!s) return
      camera.getWorldDirection(tmp.dir)
      tmp.right.crossVectors(tmp.dir, camera.up).normalize()
      tmp.up.crossVectors(tmp.right, tmp.dir).normalize()
      const d = 1.2
      const h = Math.tan(THREE.MathUtils.degToRad((camera as THREE.PerspectiveCamera).fov / 2)) * d
      s.position
        .copy(camera.position)
        .addScaledVector(tmp.dir, d)
        .addScaledVector(tmp.right, x * h * aspect)
        .addScaledVector(tmp.up, y * h)
      s.scale.setScalar(scale * h)
      ;(s.material as THREE.SpriteMaterial).opacity = opacity
    }
    // the sun sinks below the bottom-right edge; the moon climbs in from the left
    place(sun.current, 0.62, 0.42 - dusk * 1.5 + drift, 0.62, 1 - dusk)
    place(moon.current, -0.55, -1.1 + dusk * 1.5 - drift, 0.42, dusk)
  })

  return (
    <>
      <sprite ref={sun} renderOrder={10}>
        <spriteMaterial map={tex} color="#fff1d6" transparent depthTest={false} depthWrite={false} />
      </sprite>
      <sprite ref={moon} renderOrder={10}>
        <spriteMaterial map={tex} color="#efe6ff" transparent depthTest={false} depthWrite={false} />
      </sprite>
    </>
  )
}

export default function MovingGradientCanvas({ side, still }: { side: Side; still: boolean }) {
  const dusk = useDuskAmount(side, still ? 1 : 1400)
  const [c1, c2, c3] = SKY.day.colors.map((c, i) => lerpHex(c, SKY.dusk.colors[i], dusk))
  const brightness = SKY.day.brightness + (SKY.dusk.brightness - SKY.day.brightness) * dusk
  return (
    <ShaderGradientCanvas style={{ position: 'absolute', inset: 0 }} pixelDensity={1} fov={45} pointerEvents="none" lazyLoad>
      <ShaderGradient {...BASE} animate={still ? 'off' : 'on'} brightness={brightness} color1={c1} color2={c2} color3={c3} />
      <SunMoon dusk={dusk} still={still} />
    </ShaderGradientCanvas>
  )
}
