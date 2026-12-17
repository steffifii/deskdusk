import { useTopups } from '../../api/hooks'
import { Money } from '../../components/Money'
import { Badge, LoadingBlock, PageHeader } from '../../components/ui'
import { formatDateTime } from '../../lib/time'

export default function TopupsPage() {
  const topups = useTopups()
  const ok = (topups.data ?? []).filter((t) => t.status === 'succeeded')
  return (
    <div>
      <PageHeader
        title="Top-ups"
        subtitle={
          <>
            {ok.length} successful · <Money cents={ok.reduce((n, t) => n + t.amountCents, 0)} className="font-semibold text-slate-700" /> in total (test mode)
          </>
        }
      />
      {topups.isPending ? (
        <LoadingBlock />
      ) : (
        <ul className="divide-y divide-slate-100 rounded-2xl glass px-4 shadow-glass inset-shadow-glass ring-1 ring-sky-200/70">
          {topups.data?.map((t) => (
            <li key={t.id} className="flex items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="truncate font-semibold">{t.walletOwnerName}</p>
                <p className="truncate text-xs text-slate-500">
                  {t.paidByName !== t.walletOwnerName && `Paid by ${t.paidByName} · `}
                  {formatDateTime(t.createdAt)} · {t.stripeCheckoutSessionId}
                </p>
              </div>
              <div className="text-right">
                <Money cents={t.amountCents} className="block font-bold" />
                <Badge tone={t.status === 'succeeded' ? 'green' : t.status === 'pending' ? 'amber' : 'rose'}>{t.status}</Badge>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
