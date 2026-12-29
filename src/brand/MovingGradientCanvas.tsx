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

const SKY: Record<Side, { colors: [string, string, string]; brightness: number }> = {
  // day: dark professional blue, navy to deep azure (no pale whitish blue: too glaring)
  day: { colors: ['#0e2149', '#1f3d73', '#16305e'], brightness: 1.0 },
  // night: dark professional purple, aubergine to deep violet (no pink: too distracting)
  dusk: { colors: ['#1d1638', '#35295f', '#271e48'], brightness: 0.82 },
}

/** The app background by day: a neutral sky (cool silver, warm white, greige) with enough contrast to visibly drift, so glass has something to blur without colour. */
const PEARL: [string, string, string] = ['#a9b1bd', '#ffffff', '#cbbfb3']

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

/*
 * The sun / moon disc and its glow, drawn by our own tiny shader. Three's built-in sprite shader
 * showed up as coloured noise on iPhone (shadergradient rewrites some of Three's shared shader
 * chunks); this one uses none of them, and computes the disc mathematically, so it stays smooth.
 */
const ORB_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`
const ORB_FRAGMENT = /* glsl */ `
precision highp float;
uniform vec3 uColor;
uniform float uOpacity;
varying vec2 vUv;
void main() {
  float d = length(vUv - 0.5) * 2.0;            // 0 at the centre, 1 at the edge of the quad
  float disc = 1.0 - smoothstep(0.3, 0.335, d);  // the crisp body
  float glow = pow(max(0.0, 1.0 - d), 2.2) * 0.5; // soft halo around it
  float a = clamp(disc + glow, 0.0, 1.0) * uOpacity;
  gl_FragColor = vec4(uColor, a);
}`

function Orb({ color, orbRef }: { color: string; orbRef: React.RefObject<THREE.Mesh | null> }) {
  const uniforms = useMemo(() => ({ uColor: { value: new THREE.Color(color) }, uOpacity: { value: 1 } }), [color])
  return (
    <mesh ref={orbRef} renderOrder={10} frustumCulled={false}>
      <planeGeometry args={[1, 1]} />
      <shaderMaterial
        vertexShader={ORB_VERTEX}
        fragmentShader={ORB_FRAGMENT}
        uniforms={uniforms}
        transparent
        depthTest={false}
        depthWrite={false}
        toneMapped={false}
      />
    </mesh>
  )
}

/** Sun by day, moon by dusk: kept in front of the camera, it sets on the right as the moon rises on the left. */
function SunMoon({ dusk, still, moonX = -0.55, tall = false }: { dusk: number; still: boolean; moonX?: number; tall?: boolean }) {
  const { camera, size } = useThree()
  const sun = useRef<THREE.Mesh>(null)
  const moon = useRef<THREE.Mesh>(null)
  const tmp = useMemo(() => ({ dir: new THREE.Vector3(), right: new THREE.Vector3(), up: new THREE.Vector3() }), [])

  useFrame(({ clock }) => {
    const aspect = size.width / Math.max(1, size.height)
    const drift = still ? 0 : Math.sin(clock.elapsedTime * 0.25) * 0.03
    const place = (m: THREE.Mesh | null, x: number, y: number, scale: number, opacity: number) => {
      if (!m) return
      camera.getWorldDirection(tmp.dir)
      tmp.right.crossVectors(tmp.dir, camera.up).normalize()
      tmp.up.crossVectors(tmp.right, tmp.dir).normalize()
      const d = 1.2
      const h = Math.tan(THREE.MathUtils.degToRad((camera as THREE.PerspectiveCamera).fov / 2)) * d
      m.position
        .copy(camera.position)
        .addScaledVector(tmp.dir, d)
        .addScaledVector(tmp.right, x * h * aspect)
        .addScaledVector(tmp.up, y * h)
      m.quaternion.copy(camera.quaternion) // always face the camera
      m.scale.setScalar(scale * h)
      ;(m.material as THREE.ShaderMaterial).uniforms.uOpacity.value = opacity
      m.visible = opacity > 0.001
    }
    // the sun sinks below the bottom-right edge; the moon climbs in from the left
    if (tall) {
      // the laptop sidebar: sun or moon in the open space between the menu and the profile, crossfading in place
      place(sun.current, 0, -0.42 + drift, 0.62, 1 - dusk)
      place(moon.current, 0, -0.42 - drift, 0.5, dusk)
      return
    }
    place(sun.current, 0.62, 0.42 - dusk * 1.5 + drift, 0.62, moonX > 0 ? 0 : 1 - dusk) // cards (moonX > 0) show only the moon
    place(moon.current, moonX, -1.1 + dusk * 1.5 - drift, moonX > 0 ? 1.15 : 0.42, dusk)
  })

  return (
    <>
      <Orb color="#ece8de" orbRef={sun} />
      <Orb color="#dcd8e8" orbRef={moon} />
    </>
  )
}

/** `calm` is the in-app sky: deeper, slower, no sun or moon, so it sits behind work without glaring. */
export default function MovingGradientCanvas({ side, still, calm = false, moonRight = false, pearl = false, bare = false, tall = false, colors }: { side: Side; still: boolean; calm?: boolean; moonRight?: boolean; pearl?: boolean; bare?: boolean; tall?: boolean; colors?: [string, string, string] }) {
  const dusk = useDuskAmount(side, still ? 1 : 1400)
  // `colors` (e.g. the graphite wallet card) replaces the day/dusk sky palette
  const [c1, c2, c3] = colors ?? (pearl ? PEARL : SKY.day.colors).map((c, i) => lerpHex(c, SKY.dusk.colors[i], dusk))
  const brightness = (SKY.day.brightness + (SKY.dusk.brightness - SKY.day.brightness) * dusk) * (calm ? (pearl ? 1 + 0.5 * (1 - dusk) : 1) * 0.72 : 1) * (colors ? 1.15 : 1)
  return (
    <ShaderGradientCanvas style={{ position: 'absolute', inset: 0 }} pixelDensity={1} fov={45} pointerEvents="none" lazyLoad>
      <ShaderGradient {...BASE} uSpeed={calm ? (pearl ? 0.16 : 0.08) : BASE.uSpeed} uStrength={calm ? (pearl ? 2.4 : 1.6) : BASE.uStrength} uDensity={calm ? 0.9 : BASE.uDensity} animate={still ? 'off' : 'on'} brightness={brightness} color1={c1} color2={c2} color3={c3} />
      {!calm && !bare && <SunMoon dusk={dusk} still={still} moonX={moonRight ? 0.6 : -0.55} tall={tall} />}
    </ShaderGradientCanvas>
  )
}
