import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from './icons'
import type { Accent } from './theme'

declare global {
  interface Window {
    /** Called by the Android app's Back button (MainActivity.java). True = the menu was open and is closing. */
    deskduskBack?: () => boolean
  }
}

/** Long enough for the slide out (index.css: .phone-menu). */
const CLOSE_MS = 220

/**
 * The side menu on phones and tablets: a frosted panel in the account's colour that slides in from the left.
 * AppShell makes the page behind `inert` while it is open, so the keyboard and screen readers stay in here.
 */
export function PhoneMenu({ open, onClose, accent, opener, children }: {
  open: boolean
  onClose: () => void
  accent: Accent
  /** gets the focus back when the menu closes */
  opener: RefObject<HTMLButtonElement | null>
  children: ReactNode
}) {
  const [mounted, setMounted] = useState(open)
  const closeButton = useRef<HTMLButtonElement>(null)
  if (open && !mounted) setMounted(true)

  useEffect(() => {
    if (open || !mounted) return
    const t = setTimeout(() => setMounted(false), CLOSE_MS)
    return () => clearTimeout(t)
  }, [open, mounted])

  useEffect(() => {
    if (!open) return
    const returnTo = opener.current
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    closeButton.current?.focus({ preventScroll: true })
    return () => {
      document.body.style.overflow = prev
      returnTo?.focus({ preventScroll: true })
    }
  }, [open, opener])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    // the laptop has its own sidebar: don't leave the page locked behind a hidden menu
    const laptop = window.matchMedia?.('(min-width: 64rem)')
    const onLaptop = () => laptop?.matches && onClose()
    onLaptop()
    window.addEventListener('keydown', onKey)
    laptop?.addEventListener('change', onLaptop)
    window.deskduskBack = () => {
      onClose()
      return true
    }
    return () => {
      window.removeEventListener('keydown', onKey)
      laptop?.removeEventListener('change', onLaptop)
      delete window.deskduskBack
    }
  }, [open, onClose])

  if (!mounted) return null
  return createPortal(
    <div className="fixed inset-0 z-40 lg:hidden" data-state={open ? 'open' : 'closing'} inert={!open}>
      <div className="phone-menu-dim absolute inset-0 touch-none bg-[#0c0818]/50" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Menu"
        data-side="dusk"
        data-accent={accent}
        className="phone-menu sky-theme side-dark absolute inset-y-0 left-0 flex w-[min(19rem,86vw)] flex-col overflow-y-auto overscroll-contain rounded-r-[28px]"
      >
        <button
          ref={closeButton}
          onClick={onClose}
          aria-label="Close menu"
          className="glass-item absolute right-3 grid size-11 place-items-center rounded-full"
          style={{ top: 'calc(env(safe-area-inset-top) + 0.75rem)' }}
        >
          <Icon name="x" />
        </button>
        {children}
      </div>
    </div>,
    document.body,
  )
}
