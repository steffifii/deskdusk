import { formatDateTime } from '../lib/time'
import type { WalletTransaction, WalletTxnType } from '../types'
import { Icon, type IconName } from './icons'
import { Money } from './Money'
import { cx } from './ui'

const meta: Record<WalletTxnType, { label: string; icon: IconName }> = {
  topup: { label: 'Top-up', icon: 'arrowDown' },
  pantry_purchase: { label: 'Pantry', icon: 'coffee' },
  room_booking: { label: 'Room booking', icon: 'calendarPlus' },
  refund: { label: 'Refund', icon: 'refresh' },
  revenue_share: { label: 'Revenue share', icon: 'school' },
  transfer_in: { label: 'Transfer in', icon: 'arrowDown' },
  transfer_out: { label: 'Transfer out', icon: 'arrowUp' },
  adjustment: { label: 'Adjustment', icon: 'info' },
}

export function TransactionRow({ t, showBalance }: { t: WalletTransaction; showBalance?: boolean }) {
  const m = meta[t.txnType]
  const credit = t.amountCents > 0
  return (
    <li className="flex items-center gap-3 py-3">
      <span className={cx('grid size-10 shrink-0 place-items-center rounded-full', credit ? 'bg-emerald-50 text-emerald-600' : 'bg-slate-100 text-slate-600')}>
        <Icon name={m.icon} className="size-5" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">{t.description ?? m.label}</p>
        <p className="text-xs text-slate-500">
          {m.label} · {formatDateTime(t.createdAt)}
        </p>
      </div>
      <div className="text-right">
        <Money cents={t.amountCents} signed className={cx('font-bold', credit ? 'text-emerald-600' : 'text-slate-900')} />
        {showBalance && (
          <p className="text-xs text-slate-400">
            Bal. <Money cents={t.balanceAfterCents} />
          </p>
        )}
      </div>
    </li>
  )
}
