import { Link } from 'react-router'
import { useCompanyWallet } from '../../api/hooks'
import { Icon } from '../../components/icons'
import { Money } from '../../components/Money'
import { TransactionRow } from '../../components/TransactionRow'
import { EmptyState, LoadingBlock, PageHeader } from '../../components/ui'
import { useActiveContext } from '../../session/SessionContext'
import { useBase } from '../employee/useBase'

export default function CompanyWalletPage() {
  const ctx = useActiveContext()
  const base = useBase()
  const wallet = useCompanyWallet(ctx.orgId!)
  return (
    <div>
      <PageHeader title="Company wallet" subtitle={`Shared money for ${ctx.orgName}.`} back={`${base}/home`} />
      {wallet.isPending ? (
        <LoadingBlock />
      ) : wallet.data ? (
        <>
          <div className="bg-brand-gradient rounded-[28px] p-5 text-on-brand shadow-brand inset-shadow-gloss ring-1 ring-white/40 sm:p-6">
            <p className="flex items-center gap-2 text-sm text-on-brand/80">
              <Icon name="building" className="size-4" /> {wallet.data.orgName}
            </p>
            <p className="mt-1 text-4xl font-extrabold tracking-tight">
              <Money cents={wallet.data.balanceCents} />
            </p>
            <Link
              to={`${base}/topup?wallet=${wallet.data.walletId}`}
              className="mt-4 inline-flex min-h-12 items-center gap-2 rounded-full bg-white px-5 font-semibold text-brand-700 shadow-[0_6px_16px_-8px_rgb(30_10_60/.5)] inset-shadow-glass hover:bg-white/90 active:scale-[.97] active:inset-shadow-pressed"
            >
              <Icon name="plus" /> Top up company wallet
            </Link>
          </div>
          <h2 className="mt-8 mb-2 text-lg font-bold">Transactions</h2>
          {wallet.data.transactions.length === 0 ? (
            <EmptyState icon="wallet" title="No transactions yet" />
          ) : (
            <ul className="divide-y divide-slate-100 rounded-2xl glass px-4 shadow-glass inset-shadow-glass ring-1 ring-sky-200/70">
              {wallet.data.transactions.map((t) => (
                <TransactionRow key={t.id} t={t} showBalance />
              ))}
            </ul>
          )}
        </>
      ) : null}
    </div>
  )
}
