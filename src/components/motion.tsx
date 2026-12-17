import { useEffect, useRef, useState, type ReactNode } from 'react'
import { MotionConfig, animate, useReducedMotion, type Transition, type Variants } from 'motion/react'
import type { Cents } from '../types'
import { formatCents } from '../lib/money'

/** Shared easing: quick out, soft landing. */
export const easeOut = [0.22, 1, 0.36, 1] as const

/**
 * App-wide motion settings. With "reduce motion" switched on in the OS, every animation
 * finishes instantly — not just the movement — so nothing slides, fades or counts.
 */
export function MotionRoot({ children }: { children: ReactNode }) {
  const reduce = useReducedMotion()
  return (
    <MotionConfig reducedMotion="user" transition={reduce ? { duration: 0 } : undefined}>
      {children}
    </MotionConfig>
  )
}

/** Parent of a staggered list: children slide up and fade in ~60ms apart. */
export const stagger: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.06, delayChildren: 0.05 } },
}
export const riseIn: Variants = {
  hidden: { opacity: 0, y: 14 },
  show: { opacity: 1, y: 0, transition: { duration: 0.4, ease: easeOut } },
}

/** Sheets and pop-ups spring up. */
export const sheetSpring: Transition = { type: 'spring', stiffness: 420, damping: 36, mass: 0.9 }

/**
 * Money that counts up from 0 the first time it appears, then glides between later values.
 * The exact amount is always in the DOM for screen readers (and tests); the counter is decorative.
 */
export function CountUpMoney({ cents, className }: { cents: Cents; className?: string }) {
  const reduce = useReducedMotion()
  const ref = useRef<HTMLSpanElement>(null)
  const shown = useRef(reduce ? cents : 0)
  // the first text React renders; after that the animation writes the text itself
  const [initial] = useState(() => formatCents(reduce ? cents : 0))

  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (reduce) {
      shown.current = cents
      el.textContent = formatCents(cents)
      return
    }
    const controls = animate(shown.current, cents, {
      duration: 0.9,
      ease: easeOut,
      onUpdate: (v) => {
        shown.current = v
        el.textContent = formatCents(Math.round(v))
      },
    })
    return () => controls.stop()
  }, [cents, reduce])

  return (
    <span className={['tabular-nums', className].filter(Boolean).join(' ')}>
      <span className="sr-only">{formatCents(cents)}</span>
      <span ref={ref} aria-hidden="true">
        {initial}
      </span>
    </span>
  )
}
