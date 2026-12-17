import { useMemo, useState } from 'react'
import { useMyTransactions } from '../../api/hooks'
import { TransactionRow } from '../../components/TransactionRow'
import { EmptyState, LoadingBlock, PageHeader, Segmented } from '../../components/ui'
import { formatDate, sgParts } from '../../lib/time'
import type { TransactionView } from '../../types/api'
import { WalletCard } from './WalletCard'

type Filter = 'all' | 'in' | 'out'

export default function WalletPage() {
  const txns = useMyTransactions()
  const [filter, setFilter] = useState<Filter>('all')

  const groups = useMemo(() => {
    const list = (txns.data ?? []).filter((t) => filter === 'all' || (filter === 'in' ? t.amountCents > 0 : t.amountCents < 0))
    const byDay = new Map<string, TransactionView[]>()
    for (const t of list) {
      const day = sgParts(t.createdAt).date
      byDay.set(day, [...(byDay.get(day) ?? []), t])
    }
    return [...byDay.entries()]
  }, [txns.data, filter])

  return (
    <div>
      <PageHeader title="Wallet" subtitle="Your balance and every transaction." />
      <WalletCard showHistoryLink={false} />

      <h2 className="mt-8 mb-3 text-lg font-bold">Transaction history</h2>
      <Segmented<Filter>
        value={filter}
        onChange={setFilter}
        options={[
          { value: 'all', label: 'All' },
          { value: 'in', label: 'Money in' },
          { value: 'out', label: 'Money out' },
        ]}
      />
      <div className="mt-4 space-y-5">
        {txns.isPending ? (
          <LoadingBlock />
        ) : groups.length === 0 ? (
          <EmptyState icon="wallet" title="No transactions yet" />
        ) : (
          groups.map(([day, list]) => (
            <section key={day}>
              <h3 className="mb-1 text-xs font-bold tracking-wide text-slate-500 uppercase">{formatDate(day)}</h3>
              <ul className="divide-y divide-slate-100 rounded-2xl glass px-4 shadow-glass inset-shadow-glass ring-1 ring-sky-200/70">
                {list.map((t) => (
                  <TransactionRow key={t.id} t={t} showBalance showWallet />
                ))}
              </ul>
            </section>
          ))
        )}
      </div>
    </div>
  )
}
