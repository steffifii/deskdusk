import { Component, lazy, Suspense, type ReactNode } from 'react'
import type { Accent } from '../components/theme'
import { cx } from '../components/ui'

export type Side = 'day' | 'dusk'

const MovingGradientCanvas = lazy(() => import('./MovingGradientCanvas'))

/** Still versions of the two skies: shown while Three.js loads and without WebGL. They crossfade too. */
const STILL: Record<Side, string> = {
  day: 'radial-gradient(120% 90% at 10% 100%, #1b6be0 0%, transparent 60%), linear-gradient(135deg, #0b3a86 0%, #1552b5 100%)',
  dusk: 'radial-gradient(120% 90% at 90% 100%, #4c2391aa 0%, transparent 60%), linear-gradient(135deg, #231052 0%, #3c1c7a 100%)',
}

/** Dark mode behind the pages, in the account's colour. */
export const NIGHT: Record<Accent, [string, string, string]> = {
  blue: ['#08204d', '#12489c', '#0c3070'],
  purple: ['#231052', '#4c2391', '#361a70'],
  orange: ['#2e1407', '#7a3410', '#4d200a'],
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
export function MovingGradient({ side, className, calm, moonRight, pearl, bare, colors, accent = 'purple' }: { side: Side; accent?: Accent; className?: string; calm?: boolean; moonRight?: boolean; pearl?: boolean; bare?: boolean; colors?: [string, string, string] }) {
  const still = typeof window !== 'undefined' && (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false)
  return (
    <div aria-hidden="true" className={cx('pointer-events-none absolute inset-0', className)}>
      {/* cards (moonRight) get the day sky without the painted sun glow */}
      {colors && <div className="absolute inset-0" style={{ background: `linear-gradient(135deg, ${colors[2]} 0%, ${colors[1]} 55%, ${colors[0]} 100%)` }} />}
      {!colors && <div className="absolute inset-0 transition-opacity duration-[1400ms]" style={{ background: pearl ? 'linear-gradient(135deg, #c3c8d0 0%, #f5f2ee 50%, #d6cfc8 100%)' : moonRight ? STILL.day.slice(STILL.day.indexOf('), ') + 3) : STILL.day, opacity: side === 'day' ? 1 : 0 }} />}
      {!colors && <div className="absolute inset-0 transition-opacity duration-[1400ms]" style={{ background: accent === 'purple' ? STILL.dusk : `linear-gradient(135deg, ${NIGHT[accent][0]} 0%, ${NIGHT[accent][2]} 100%)`, opacity: side === 'dusk' ? 1 : 0 }} />}
      {hasWebGL() && (
        <Fallback>
          <Suspense fallback={null}>
            <MovingGradientCanvas side={side} still={still} calm={calm} moonRight={moonRight} pearl={pearl} bare={bare} colors={colors} night={NIGHT[accent]} />
          </Suspense>
        </Fallback>
      )}
    </div>
  )
}
