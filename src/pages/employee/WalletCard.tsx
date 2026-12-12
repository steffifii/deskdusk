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
    <div className="bg-brand-gradient relative overflow-hidden rounded-3xl p-5 text-white shadow-lg sm:p-6">
      <div className="absolute -right-10 -bottom-16 size-48 rounded-full bg-white/10" />
      <p className="flex items-center gap-2 text-sm font-medium text-white/80">
        <Icon name="wallet" className="size-4" /> My wallet
      </p>
      <div className="mt-1 min-h-11 text-4xl font-extrabold tracking-tight">
        {wallet.data ? <Money cents={wallet.data.balanceCents} /> : <Spinner className="size-8 text-white/70" />}
      </div>
      <div className="relative mt-4 flex flex-wrap gap-2">
        <Link
          to={`${base}/topup`}
          className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-white px-5 font-semibold text-brand-700 shadow-sm transition hover:bg-brand-50 active:scale-[.98]"
        >
          <Icon name="plus" /> Top up
        </Link>
        {showHistoryLink && (
          <Link to={`${base}/wallet`} className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-white/15 px-4 font-semibold text-white hover:bg-white/25">
            History
          </Link>
        )}
      </div>
    </div>
  )
}
