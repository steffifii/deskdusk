import { Link } from 'react-router'
import { useCompanyWallet } from '../../api/hooks'
import { Icon } from '../../components/icons'
import { FitMoney } from '../../components/Money'
import { TransactionRow } from '../../components/TransactionRow'
import { EmptyState, LoadingBlock, PageHeader } from '../../components/ui'
import { useActiveContext } from '../../session/SessionContext'
import { useBase } from '../employee/useBase'
import { HeroCard } from '../../components/shared'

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
          <HeroCard gold>
            <p className="flex items-center gap-2 text-sm text-[#2b1d05]/85">
              <Icon name="building" className="size-4" /> {wallet.data.orgName}
            </p>
            <p className="mt-2 font-display text-[3.25rem] leading-none tabular-nums">
              <FitMoney cents={wallet.data.balanceCents} size="3.25rem" />
            </p>
            <Link
              to={`${base}/topup?wallet=${wallet.data.walletId}`}
              className="mt-5 inline-flex min-h-12 items-center gap-2 glass-sky glass-sky-solid rounded-full px-5 font-semibold text-[#2b1d05]"
            >
              <Icon name="plus" /> Top up company wallet
            </Link>
          </HeroCard>
          <h2 className="mt-8 mb-3 font-display text-[1.15rem]">Transactions</h2>
          {wallet.data.transactions.length === 0 ? (
            <EmptyState icon="wallet" title="No transactions yet" />
          ) : (
            <ul className="divide-y divide-slate-200 rounded-xl surface px-4 ">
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
