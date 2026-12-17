import { useEffect, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { motion } from 'motion/react'
import { sheetSpring } from './motion'
import { Link } from 'react-router'
import { Icon, type IconName } from './icons'

export function cx(...classes: (string | false | null | undefined)[]) {
  return classes.filter(Boolean).join(' ')
}

type Variant = 'primary' | 'cta' | 'secondary' | 'ghost' | 'danger'
const variants: Record<Variant, string> = {
  primary: 'bg-brand-700 text-white hover:bg-brand-800 active:inset-shadow-pressed disabled:bg-slate-300',
  /** the single main action on a screen */
  cta: 'btn-gloss text-white shadow-accent hover:brightness-105',
  secondary: 'bg-white text-slate-800 ring-1 ring-slate-300 hover:bg-slate-50 active:bg-slate-100 disabled:text-slate-400',
  ghost: 'text-brand-700 hover:bg-brand-50 active:bg-brand-100 disabled:text-slate-400',
  danger: 'bg-white text-error ring-1 ring-red-300 hover:bg-red-50 active:inset-shadow-pressed disabled:text-slate-400 disabled:ring-slate-200',
}

export function Button({
  variant = 'primary',
  size = 'lg',
  loading,
  icon,
  className,
  children,
  disabled,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant
  size?: 'md' | 'lg'
  loading?: boolean
  icon?: IconName
}) {
  return (
    <button
      className={cx(
        'inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition-[transform,filter,background-color] duration-150 select-none active:scale-[.97] disabled:cursor-not-allowed disabled:active:scale-100',
        size === 'lg' ? 'min-h-12 px-5 text-base' : 'min-h-10 px-4 text-sm',
        variants[variant],
        className,
      )}
      disabled={disabled || loading}
      {...rest}
    >
      {loading ? <Spinner className="size-5" /> : icon && <Icon name={icon} />}
      {children}
    </button>
  )
}

export function Spinner({ className = 'size-6' }: { className?: string }) {
  return (
    <svg className={cx('animate-spin', className)} viewBox="0 0 24 24" fill="none" aria-label="Loading">
      <circle cx="12" cy="12" r="10" stroke="currentColor" strokeOpacity=".25" strokeWidth="3" />
      <path d="M22 12a10 10 0 0 0-10-10" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  )
}

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cx('rounded-2xl glass p-4 shadow-glass ring-1 ring-slate-200 sm:p-6', className)}>{children}</div>
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      <h2 className="text-lg font-bold text-slate-900">{children}</h2>
      {action}
    </div>
  )
}

export function PageHeader({ title, subtitle, back }: { title: string; subtitle?: ReactNode; back?: string }) {
  return (
    <header className="mb-5">
      {back && (
        <Link to={back} className="-ml-2 mb-1 inline-flex min-h-10 items-center gap-1 rounded-lg px-2 text-sm font-medium text-slate-500 hover:text-slate-800">
          <Icon name="arrowLeft" className="size-4" /> Back
        </Link>
      )}
      <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">{title}</h1>
      {subtitle && <p className="mt-1 text-slate-500">{subtitle}</p>}
    </header>
  )
}

type Tone = 'slate' | 'green' | 'amber' | 'rose' | 'brand' | 'violet'
const tones: Record<Tone, string> = {
  slate: 'bg-slate-100 text-slate-700',
  green: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200',
  amber: 'bg-amber-50 text-amber-800 ring-1 ring-amber-200',
  rose: 'bg-red-50 text-error ring-1 ring-red-200',
  brand: 'bg-brand-50 text-brand-700 ring-1 ring-brand-200',
  violet: 'bg-indigo-50 text-indigo-800 ring-1 ring-indigo-200',
  }
export function Badge({ tone = 'slate', children }: { tone?: Tone; children: ReactNode }) {
  return <span className={cx('inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold', tones[tone])}>{children}</span>
}

export function ErrorBanner({ error }: { error: unknown }) {
  if (!error) return null
  const message = error instanceof Error ? error.message : String(error)
  return (
    <div role="alert" className="flex gap-2 rounded-2xl bg-red-50/95 p-3 text-sm font-medium text-error ring-1 ring-red-300">
      <Icon name="alert" className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span>{message}</span>
    </div>
  )
}

export function InfoBanner({ children, tone = 'brand' }: { children: ReactNode; tone?: 'brand' | 'amber' }) {
  return (
    <div className={cx('flex gap-2 rounded-xl p-3 text-sm', tone === 'brand' ? 'bg-brand-50 text-brand-800' : 'bg-amber-50 text-amber-900')}>
      <Icon name="info" className="mt-0.5 size-4 shrink-0" />
      <div>{children}</div>
    </div>
  )
}

export function EmptyState({ icon, title, children }: { icon: IconName; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-3xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center">
      <div className="mb-3 rounded-full bg-brand-50 p-3 text-brand-600">
        <Icon name={icon} className="size-6" />
      </div>
      <p className="font-semibold text-slate-800">{title}</p>
      {children && <div className="mt-1 text-sm text-slate-500">{children}</div>}
    </div>
  )
}

export function LoadingBlock({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-3 py-12 text-slate-500">
      <Spinner /> {label}
    </div>
  )
}

/** Bottom sheet on mobile, centred dialog on larger screens.
 *  Rendered into <body>: a frosted (backdrop-filter) ancestor would otherwise trap the fixed overlay.
 *  It copies data-side from where it is used, so brand colours still follow day / dusk. */
/** Laptop-width screens show sheets as a centred dialog rather than a bottom sheet. */
const wide = () => typeof window.matchMedia === 'function' && window.matchMedia('(min-width: 640px)').matches

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const anchor = useRef<HTMLSpanElement>(null)
  const [side, setSide] = useState<string | undefined>()
  useLayoutEffect(() => {
    if (open) setSide(anchor.current?.closest('[data-side]')?.getAttribute('data-side') ?? undefined)
  }, [open])
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [open, onClose])
  return (
    <>
      <span ref={anchor} hidden />
      {open &&
        createPortal(
          <div data-side={side} className="fixed inset-0 z-50 flex items-end justify-center text-slate-900 sm:items-center" role="dialog" aria-modal="true" aria-label={title}>
            <motion.div className="absolute inset-0 bg-slate-900/30" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.2 }} />
            <motion.div
              initial={{ y: wide() ? 40 : '100%', opacity: wide() ? 0 : 1 }}
              animate={{ y: 0, opacity: 1 }}
              transition={sheetSpring}
              className="pb-safe glass-sheet relative max-h-[90vh] w-full overflow-y-auto rounded-t-2xl p-5 shadow-xl ring-1 ring-slate-200 sm:max-w-md sm:rounded-2xl"
            >
              <div className="mb-4 flex items-center justify-between gap-3">
                <h2 className="text-lg font-bold">{title}</h2>
                <button onClick={onClose} className="-mr-2 grid size-10 place-items-center rounded-full text-slate-500 hover:bg-slate-100" aria-label="Close">
                  <Icon name="x" />
                </button>
              </div>
              {children}
            </motion.div>
          </div>,
          document.body,
        )}
    </>
  )
}

export function QtyStepper({ value, onChange, min = 0, max, label }: { value: number; onChange: (n: number) => void; min?: number; max?: number; label: string }) {
  return (
    <div className="inline-flex items-center rounded-xl bg-slate-100 p-1" aria-label={label}>
      <button
        type="button"
        className="grid size-10 place-items-center rounded-lg text-slate-700 hover:bg-white disabled:text-slate-300 disabled:hover:bg-transparent"
        onClick={() => onChange(value - 1)}
        disabled={value <= min}
        aria-label={`Fewer ${label}`}
      >
        <Icon name="minus" />
      </button>
      <span className="w-10 text-center text-lg font-bold tabular-nums">{value}</span>
      <button
        type="button"
        className="grid size-10 place-items-center rounded-lg text-slate-700 hover:bg-white disabled:text-slate-300 disabled:hover:bg-transparent"
        onClick={() => onChange(value + 1)}
        disabled={max !== undefined && value >= max}
        aria-label={`More ${label}`}
      >
        <Icon name="plus" />
      </button>
    </div>
  )
}

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-semibold text-slate-700">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
    </label>
  )
}

export const inputClass =
  'block min-h-12 w-full rounded-xl border-0 bg-white px-3.5 text-base text-slate-900 ring-1 ring-slate-300 placeholder:text-slate-400 focus:ring-2 focus:ring-brand-500 focus:outline-none'

/** Segmented control with big tap targets. */
export function Segmented<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { value: T; label: string; disabled?: boolean }[] }) {
  return (
    <div className="grid gap-1 rounded-2xl bg-slate-100 p-1 ring-1 ring-white/60" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          disabled={o.disabled}
          onClick={() => onChange(o.value)}
          className={cx(
            'min-h-11 rounded-xl px-2 text-sm font-semibold transition disabled:text-slate-300',
            value === o.value ? 'bg-white text-brand-700 shadow-glass inset-shadow-glass' : 'text-slate-600 hover:text-slate-900',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function FullScreenLoader() {
  return (
    <div className="grid min-h-dvh place-items-center text-slate-400">
      <Spinner className="size-8" />
    </div>
  )
}
