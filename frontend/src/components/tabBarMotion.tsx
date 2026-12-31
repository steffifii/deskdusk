import { useCallback, useEffect, useLayoutEffect, useRef, type PointerEvent, type RefObject } from 'react'
import { useLiquidGlass } from '../brand/liquidGlass'

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

/**
 * The tab bar gives a little under the finger, then springs back. Only a transform on the compositor: the tap itself is
 * handled by the link as always. The spot under the finger is the fixed point, so the tab under it can't move away.
 */
export function bendTabBar(e: PointerEvent<HTMLElement>) {
  const bar = e.currentTarget
  if (!bar.animate || reducedMotion() || !(e.target as Element).closest('a')) return
  bar.getAnimations().forEach((a) => a.id === 'bend' && a.cancel())
  const r = bar.getBoundingClientRect()
  bar.style.transformOrigin = `${e.clientX - r.left}px ${e.clientY - r.top}px`
  bar.animate(
    [
      { transform: 'scale(1)', easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)' },
      { transform: 'scale(0.96)', offset: 0.28, easing: 'cubic-bezier(0.3, 0, 0.3, 1)' },
      { transform: 'scale(1.012)', offset: 0.68, easing: 'ease-in-out' },
      { transform: 'scale(1)' },
    ],
    { duration: 420, id: 'bend' },
  )
}

/**
 * The glass highlight behind the current tab: it stretches towards the new tab, then settles.
 * The size is set once; every movement is transform and opacity only.
 */
export function TabLens({ container, pathname }: { container: RefObject<HTMLElement | null>; pathname: string }) {
  const lens = useLiquidGlass<HTMLSpanElement>({ strength: 9, blur: 1, saturate: 1.8 })
  const at = useRef<number | null>(null)

  const place = useCallback(
    (move: boolean) => {
      const el = lens.current
      const tab = container.current?.querySelector<HTMLElement>('[aria-current="page"]')
      if (!el) return
      const from = at.current
      // read before anything changes: a quick second tap starts from where the lens is now
      const now = from === null ? '' : getComputedStyle(el).transform
      if (!tab) {
        at.current = null
        el.style.opacity = '0'
        return
      }
      const x = tab.offsetLeft
      const w = tab.offsetWidth
      const y = tab.offsetTop
      Object.assign(el.style, { width: `${w}px`, height: `${tab.offsetHeight}px`, transform: `translate(${x}px, ${y}px)`, opacity: '1' })
      at.current = x
      if (!move || !el.animate || from === x) return
      el.getAnimations().forEach((a) => a.id === 'stretch' && a.cancel())
      if (from === null || reducedMotion()) {
        el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, id: 'stretch' })
        return
      }
      const stretch = Math.min(1.9, 1 + (0.45 * Math.abs(x - from)) / Math.max(1, w))
      const mid = from + (x - from) * 0.55
      el.animate(
        [
          { transform: now && now !== 'none' ? now : `translate(${from}px, ${y}px)`, easing: 'cubic-bezier(0.4, 0, 0.6, 1)' },
          { transform: `translate(${mid}px, ${y}px) scale(${stretch}, 0.9)`, offset: 0.38, easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)' },
          { transform: `translate(${x}px, ${y}px) scale(0.95, 1.03)`, offset: 0.74, easing: 'ease-in-out' },
          { transform: `translate(${x}px, ${y}px)` },
        ],
        { duration: 520, id: 'stretch' },
      )
    },
    [container, lens],
  )

  useLayoutEffect(() => place(true), [place, pathname])
  useEffect(() => {
    if (!container.current || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => place(false))
    ro.observe(container.current)
    return () => ro.disconnect()
  }, [container, place])

  return <span ref={lens} aria-hidden="true" className="glass-sky tab-lens pointer-events-none absolute top-0 left-0 rounded-[20px]" style={{ opacity: 0 }} />
}
