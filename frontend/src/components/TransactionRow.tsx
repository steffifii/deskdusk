import { formatDateTime } from '../lib/time'
import type { WalletTxnType } from '../types'
import type { TransactionView } from '../types/api'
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

/** showWallet: name the wallet that paid (a list mixing own + company-wallet rows). */
export function TransactionRow({ t, showBalance, showWallet }: { t: TransactionView; showBalance?: boolean; showWallet?: boolean }) {
  const m = meta[t.txnType]
  const credit = t.amountCents > 0
  return (
    <li className="flex items-baseline gap-3 py-3">
      <Icon name={m.icon} className={cx('size-4 shrink-0 translate-y-0.5', credit ? 'text-emerald-700' : 'text-slate-400')} />
      <div className="min-w-0 flex-1">
        <p className="line-clamp-2 font-medium">{t.description ?? m.label}</p>
        <p className="text-xs text-slate-500">
          {m.label} · {formatDateTime(t.createdAt)}
        </p>
        {(showWallet || t.byName) && (
          <p className="text-xs text-slate-500">
            {showWallet && <span className={cx('font-medium', !t.ownWallet && 'text-brand-700')}>{t.walletName}</span>}
            {showWallet && t.byName && ' · '}
            {t.byName && <span>By {t.byName}</span>}
          </p>
        )}
      </div>
      <div className="text-right">
        <Money cents={t.amountCents} signed className={cx('font-semibold tabular-nums', credit ? 'text-emerald-700' : 'text-slate-900')} />
        {showBalance && (!showWallet || t.ownWallet) && (
          <p className="text-xs text-slate-500">
            Bal. <Money cents={t.balanceAfterCents} />
          </p>
        )}
      </div>
    </li>
  )
}
