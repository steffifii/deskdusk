import { formatCents } from '../lib/money'
import type { Cents } from '../types'

export function Money({ cents, signed, className }: { cents: Cents; signed?: boolean; className?: string }) {
  return <span className={['tabular-nums', className].filter(Boolean).join(' ')}>{formatCents(cents, { signed })}</span>
}

/**
 * A big amount that always fits its box: `size` normally, smaller only when the amount is too long for the width.
 * (0.56 = the width of one character of the title font, in em, with a little to spare.)
 */
export function FitMoney({ cents, size }: { cents: Cents; size: string }) {
  const text = formatCents(cents)
  return (
    <span className="block [container-type:inline-size]">
      <span className="block whitespace-nowrap tabular-nums" style={{ fontSize: `min(${size}, calc(100cqi / ${(text.length * 0.56).toFixed(2)}))` }}>
        {text}
      </span>
    </span>
  )
}
