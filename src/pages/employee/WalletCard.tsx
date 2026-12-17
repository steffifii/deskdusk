import { Link } from 'react-router'
import { useMyWallet } from '../../api/hooks'
import { Icon } from '../../components/icons'
import { Money } from '../../components/Money'
import { Spinner } from '../../components/ui'
import { useBase } from './useBase'

export function WalletCard({ showHistoryLink = true }: { showHistoryLink?: boolean }) {
  const base = useBase()
  const wallet = useMyWallet()
  return (
    <div className="relative overflow-hidden rounded-2xl bg-brand-50 p-5 text-navy ring-1 ring-brand-200 sm:p-6">
      <p className="flex items-center gap-2 text-sm font-medium text-brand-700">
        <Icon name="wallet" className="size-4" /> My wallet
      </p>
      <div className="mt-1 min-h-11 text-4xl font-semibold tracking-tight tabular-nums">
        {wallet.data ? <Money countUp cents={wallet.data.balanceCents} /> : <Spinner className="size-8 text-brand-700" />}
      </div>
      <div className="relative mt-4 flex flex-wrap gap-2">
        <Link
          to={`${base}/topup`}
          className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-brand-700 px-5 font-semibold text-white transition hover:bg-brand-800"
        >
          <Icon name="plus" /> Top up
        </Link>
        {showHistoryLink && (
          <Link to={`${base}/wallet`} className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-white px-4 font-semibold text-navy ring-1 ring-slate-300 hover:bg-slate-50">
            History
          </Link>
        )}
      </div>
    </div>
  )
}
