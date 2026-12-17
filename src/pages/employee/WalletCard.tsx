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
    <div className="bg-brand-gradient relative overflow-hidden rounded-[28px] p-5 text-on-brand shadow-brand inset-shadow-gloss ring-1 ring-white/40 sm:p-6">
      <div className="absolute -top-16 -right-10 size-48 rounded-full bg-white/25 blur-2xl" />
      <div className="absolute -bottom-20 -left-10 size-48 rounded-full bg-white/10" />
      <p className="flex items-center gap-2 text-sm font-medium text-on-brand/80">
        <Icon name="wallet" className="size-4" /> My wallet
      </p>
      <div className="mt-1 min-h-11 text-4xl font-extrabold tracking-tight">
        {wallet.data ? <Money cents={wallet.data.balanceCents} /> : <Spinner className="size-8 text-on-brand/70" />}
      </div>
      <div className="relative mt-4 flex flex-wrap gap-2">
        <Link
          to={`${base}/topup`}
          className="inline-flex min-h-12 items-center gap-2 rounded-full bg-white px-5 font-semibold text-brand-700 shadow-[0_6px_16px_-8px_rgb(30_10_60/.5)] inset-shadow-glass transition hover:bg-white/90 active:scale-[.97] active:inset-shadow-pressed"
        >
          <Icon name="plus" /> Top up
        </Link>
        {showHistoryLink && (
          <Link to={`${base}/wallet`} className="inline-flex min-h-12 items-center gap-2 rounded-full bg-white/25 px-4 font-semibold text-on-brand ring-1 ring-white/50 inset-shadow-gloss hover:bg-white/35 active:bg-white/15">
            History
          </Link>
        )}
      </div>
    </div>
  )
}
