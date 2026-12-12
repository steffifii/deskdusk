import { formatCents } from '../lib/money'
import type { Cents } from '../types'

export function Money({ cents, signed, className }: { cents: Cents; signed?: boolean; className?: string }) {
  return <span className={['tabular-nums', className].filter(Boolean).join(' ')}>{formatCents(cents, { signed })}</span>
}
