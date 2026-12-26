import { createContext, useCallback, useContext, useState } from 'react'
import { Icon } from './icons'
import { cx } from './ui'

export type Side = 'day' | 'dusk'

/** The look the app is showing: day (light) or dusk (dark). Provided by AppShell. */
export const SideContext = createContext<Side>('day')
export const useSide = () => useContext(SideContext)

const KEY = 'deskdusk.mode'

/**
 * Light / dark choice. Until the user picks, it follows the account (companies by day,
 * tuition centres by dusk); after that the choice is remembered on this device.
 */
export function useMode(accountSide: Side): [Side, () => void] {
  const [saved, setSaved] = useState<Side | null>(() => {
    try {
      const v = localStorage.getItem(KEY)
      return v === 'day' || v === 'dusk' ? v : null
    } catch {
      return null
    }
  })
  const side = saved ?? accountSide
  const toggle = useCallback(() => {
    const next: Side = side === 'day' ? 'dusk' : 'day'
    setSaved(next)
    try {
      localStorage.setItem(KEY, next)
    } catch {
      /* private mode: keep it for this visit only */
    }
  }, [side])
  return [side, toggle]
}

/** A small glass switch: sun on the left, moon on the right, the knob slides between them. */
export function ModeToggle({ side, onToggle, className }: { side: Side; onToggle: () => void; className?: string }) {
  const dark = side === 'dusk'
  return (
    <button
      type="button"
      role="switch"
      aria-checked={dark}
      aria-label="Dark mode"
      title={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      onClick={onToggle}
      className={cx('glass-sky relative inline-flex h-10 w-[4.5rem] shrink-0 items-center rounded-full px-1 active:scale-95', className)}
    >
      <span
        aria-hidden="true"
        className="nav-lens absolute top-1 left-1 grid size-8 place-items-center rounded-full bg-white text-[#2a1640] shadow-[0_4px_10px_-4px_rgb(40_10_40/.5)]"
        style={{ transform: `translateX(${dark ? 2 : 0}rem)` }}
      >
        <Icon name={dark ? 'moon' : 'sun'} className="size-[18px]" />
      </span>
      <span aria-hidden="true" className={cx('grid size-8 place-items-center transition-opacity', dark ? 'opacity-70' : 'opacity-0')}>
        <Icon name="sun" className="size-4" />
      </span>
      <span aria-hidden="true" className={cx('ml-auto grid size-8 place-items-center transition-opacity', dark ? 'opacity-0' : 'opacity-70')}>
        <Icon name="moon" className="size-4" />
      </span>
    </button>
  )
}

/** The accent belongs to the account: desks (day side) are warm, classes (dusk side) are cool. */
export function accentFor(accountSide: Side): 'warm' | 'cool' {
  return accountSide === 'day' ? 'warm' : 'cool'
}

/** warm (desks) or cool (classes), whatever the light / dark mode. Provided by AppShell. */
export const AccentContext = createContext<'warm' | 'cool'>('warm')
export const useAccent = () => useContext(AccentContext)
