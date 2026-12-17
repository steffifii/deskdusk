import { formatCents } from '../lib/money'
import type { Cents } from '../types'
import { CountUpMoney } from './motion'

/** S$ amount. `countUp`: counts up from 0 when it first appears (wallet balances and dashboard totals). */
export function Money({ cents, signed, className, countUp }: { cents: Cents; signed?: boolean; className?: string; countUp?: boolean }) {
  if (countUp && !signed) return <CountUpMoney cents={cents} className={className} />
  return <span className={['tabular-nums', className].filter(Boolean).join(' ')}>{formatCents(cents, { signed })}</span>
}
