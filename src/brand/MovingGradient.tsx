import { Component, lazy, Suspense, type ReactNode } from 'react'
import { cx } from '../components/ui'

export type Side = 'day' | 'dusk'

const MovingGradientCanvas = lazy(() => import('./MovingGradientCanvas'))

/** Still versions of the two skies: shown while Three.js loads and without WebGL. They crossfade too. */
const STILL: Record<Side, string> = {
  day: 'radial-gradient(60% 70% at 82% 22%, #fff1d6 0%, transparent 35%), radial-gradient(120% 90% at 10% 100%, #ff9ebb 0%, transparent 60%), linear-gradient(135deg, #ff7a5c 0%, #ffc59e 100%)',
  dusk: 'radial-gradient(40% 50% at 22% 70%, #efe6ff55 0%, transparent 40%), radial-gradient(120% 90% at 90% 100%, #e57bc8aa 0%, transparent 60%), linear-gradient(135deg, #3b1d7a 0%, #8b5cf6 100%)',
}

let webgl: boolean | null = null
function hasWebGL(): boolean {
  if (webgl !== null) return webgl
  try {
    const c = document.createElement('canvas')
    webgl = !!(c.getContext('webgl2') || c.getContext('webgl'))
  } catch {
    webgl = false
  }
  return webgl
}

/** If Three.js fails for any reason, keep the still sky instead of breaking the page. */
class Fallback extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? null : this.props.children
  }
}

/**
 * The moving sky (shadergradient + a react-three-fiber sun/moon). Put it first inside a
 * `relative overflow-hidden` box; content after it sits on top. Changing `side` crossfades day ↔ dusk.
 */
export function MovingGradient({ side, className, calm, moonRight, pearl, bare, tall, colors }: { side: Side; className?: string; calm?: boolean; moonRight?: boolean; pearl?: boolean; bare?: boolean; tall?: boolean; colors?: [string, string, string] }) {
  const still = typeof window !== 'undefined' && (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false)
  return (
    <div aria-hidden="true" className={cx('pointer-events-none absolute inset-0', className)}>
      {/* cards (moonRight) get the day sky without the painted sun glow */}
      {colors && <div className="absolute inset-0" style={{ background: `linear-gradient(135deg, ${colors[2]} 0%, ${colors[1]} 55%, ${colors[0]} 100%)` }} />}
      {!colors && <div className="absolute inset-0 transition-opacity duration-[1400ms]" style={{ background: pearl ? 'linear-gradient(135deg, #c3c8d0 0%, #f5f2ee 50%, #d6cfc8 100%)' : moonRight ? STILL.day.slice(STILL.day.indexOf('), ') + 3) : STILL.day, opacity: side === 'day' ? 1 : 0 }} />}
      {!colors && <div className="absolute inset-0 transition-opacity duration-[1400ms]" style={{ background: STILL.dusk, opacity: side === 'dusk' ? 1 : 0 }} />}
      {hasWebGL() && (
        <Fallback>
          <Suspense fallback={null}>
            <MovingGradientCanvas side={side} still={still} calm={calm} moonRight={moonRight} pearl={pearl} bare={bare} tall={tall} colors={colors} />
          </Suspense>
        </Fallback>
      )}
    </div>
  )
}
