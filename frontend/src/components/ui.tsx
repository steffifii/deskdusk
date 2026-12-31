import { useEffect, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useLiquidGlass } from '../brand/liquidGlass'
import { useBackCloses } from '../lib/androidBack'
import { Link } from 'react-router'
import { Icon, type IconName } from './icons'

export function cx(...classes: (string | false | null | undefined)[]) {
  return classes.filter(Boolean).join(' ')
}

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger'
const variants: Record<Variant, string> = {
  primary: 'bg-[var(--btn,var(--brand-600))] text-[var(--btn-ink,#fff)] [text-shadow:none] hover:brightness-95 disabled:opacity-50 shadow-[0_10px_24px_-12px_rgb(40_10_40/.55)]',
  secondary: 'tile text-slate-800 ring-1 ring-slate-200 hover:bg-slate-50 disabled:text-slate-400',
  ghost: 'text-brand-700 hover:bg-slate-100 disabled:text-slate-400',
  danger: 'bg-[#d23a55] text-white hover:bg-[#b82e47] disabled:bg-slate-300',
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
        'inline-flex items-center justify-center gap-2 rounded-lg font-semibold transition active:translate-y-px disabled:cursor-not-allowed disabled:active:translate-y-0',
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
  return <div className={cx('surface rounded-xl p-4 sm:p-5', className)}>{children}</div>
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-3 flex items-baseline justify-between gap-3">
      <h2 className="font-display text-[1.15rem] text-slate-900">{children}</h2>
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
      <h1 className="font-display text-[1.85rem] leading-[1.1] text-slate-900 sm:text-[2.2rem]">{title}</h1>
      {subtitle && <p className="mt-1.5 max-w-xl text-[15px] text-slate-500">{subtitle}</p>}
    </header>
  )
}

type Tone = 'slate' | 'green' | 'amber' | 'rose' | 'brand' | 'violet'
const tones: Record<Tone, string> = {
  slate: 'bg-slate-100 text-slate-700',
  green: 'bg-emerald-50 text-emerald-800',
  amber: 'bg-amber-50 text-amber-900',
  rose: 'bg-rose-50 text-rose-800',
  brand: 'bg-brand-50 text-brand-800',
  violet: 'bg-violet-50 text-violet-800',
}
export function Badge({ tone = 'slate', children }: { tone?: Tone; children: ReactNode }) {
  return <span className={cx('inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-semibold whitespace-nowrap', tones[tone])}>{children}</span>
}

export function ErrorBanner({ error }: { error: unknown }) {
  if (!error) return null
  const message = error instanceof Error ? error.message : String(error)
  return (
    <div role="alert" className="flex gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900">
      <Icon name="info" className="mt-0.5 size-4 shrink-0" />
      <span>{message}</span>
    </div>
  )
}

export function InfoBanner({ children, tone = 'brand' }: { children: ReactNode; tone?: 'brand' | 'amber' }) {
  return (
    <div className={cx('flex gap-2 rounded-lg border-l-2 p-3 text-sm', tone === 'brand' ? 'border-brand-500 bg-brand-50 text-brand-800' : 'border-amber-500 bg-amber-50 text-amber-900')}>
      <Icon name="info" className="mt-0.5 size-4 shrink-0" />
      <div>{children}</div>
    </div>
  )
}

export function EmptyState({ icon, title, children }: { icon: IconName; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-xl border border-dashed border-slate-300 px-6 py-10 text-center">
      <div className="mb-3 text-slate-400">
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

/** Bottom sheet on mobile, centred dialog on larger screens. */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const glassRef = useLiquidGlass<HTMLDivElement>({ strength: 10, active: open })
  useBackCloses(open, onClose)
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
  if (!open) return null
  // Portalled to <body> so a glass card (backdrop-filter) around it can't trap the fixed overlay.
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-[#1a0d24]/45 backdrop-blur-[2px]" onClick={onClose} />
      <div ref={glassRef} className="glass-strong pb-safe relative max-h-[90vh] w-full overflow-y-auto rounded-t-[28px] p-5 sm:max-w-md sm:rounded-[28px]">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="font-display text-[1.4rem] leading-tight">{title}</h2>
          <button onClick={onClose} className="-mr-2 grid size-10 place-items-center rounded-full text-slate-500 hover:bg-slate-900/5" aria-label="Close">
            <Icon name="x" />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  )
}

export function QtyStepper({ value, onChange, min = 0, max, label }: { value: number; onChange: (n: number) => void; min?: number; max?: number; label: string }) {
  return (
    <div className="inline-flex items-center rounded-lg bg-slate-100 p-1" aria-label={label}>
      <button
        type="button"
        className="grid size-10 place-items-center rounded-lg text-slate-700 hover:bg-[var(--surface)] disabled:text-slate-300 disabled:hover:bg-transparent"
        onClick={() => onChange(value - 1)}
        disabled={value <= min}
        aria-label={`Fewer ${label}`}
      >
        <Icon name="minus" />
      </button>
      <span className="w-10 text-center text-lg font-bold tabular-nums">{value}</span>
      <button
        type="button"
        className="grid size-10 place-items-center rounded-lg text-slate-700 hover:bg-[var(--surface)] disabled:text-slate-300 disabled:hover:bg-transparent"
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
      <span className="mb-1.5 block text-[13px] font-semibold text-slate-700">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
    </label>
  )
}

export const inputClass =
  'block min-h-12 w-full rounded-lg border border-slate-300 bg-[var(--surface)] px-3.5 text-base text-slate-900 placeholder:text-slate-400 focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 focus:outline-none'

/** Segmented control with big tap targets. */
export function Segmented<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { value: T; label: string; disabled?: boolean }[] }) {
  return (
    <div className="grid gap-1 rounded-lg bg-slate-100 p-1" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          disabled={o.disabled}
          onClick={() => onChange(o.value)}
          className={cx(
            'min-h-11 rounded-md px-2 text-sm font-semibold transition disabled:text-slate-300',
            value === o.value ? 'bg-[var(--surface)] text-slate-900 shadow-[0_1px_0_rgba(29,28,26,.08),0_0_0_1px_rgba(29,28,26,.06)]' : 'text-slate-500 hover:text-slate-900',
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
