import { Link } from 'react-router'
import { useMyWallet } from '../../api/hooks'
import { Icon } from '../../components/icons'
import { Money } from '../../components/Money'
import { Spinner } from '../../components/ui'
import { useBase } from './useBase'
import { HeroCard } from '../../components/shared'
import { useLiquidGlass } from '../../brand/liquidGlass'

export function WalletCard({ showHistoryLink = true }: { showHistoryLink?: boolean }) {
  const base = useBase()
  const wallet = useMyWallet()
  const topUpGlass = useLiquidGlass<HTMLAnchorElement>({ strength: 10, blur: 4 })
  const historyGlass = useLiquidGlass<HTMLAnchorElement>({ strength: 10, blur: 4 })
  return (
    <HeroCard>
      <p className="flex items-center gap-2 text-sm font-medium text-white/80">
        <Icon name="wallet" className="size-4" /> My wallet
      </p>
      <div className="mt-2 min-h-12 font-display text-[3.25rem] leading-none tabular-nums">
        {wallet.data ? <Money cents={wallet.data.balanceCents} /> : <Spinner className="size-8 text-white/70" />}
      </div>
      <div className="relative mt-4 flex flex-wrap gap-2">
        <Link
          ref={topUpGlass}
          to={`${base}/topup`}
          className="glass-sky glass-sky-solid inline-flex min-h-12 items-center gap-2 rounded-full px-5 font-semibold text-[#2a1640] active:scale-[.98]"
        >
          <Icon name="plus" /> Top up
        </Link>
        {showHistoryLink && (
          <Link ref={historyGlass} to={`${base}/wallet`} className="glass-sky inline-flex min-h-12 items-center gap-2 rounded-full px-5 font-semibold text-white active:scale-[.98]">
            History
          </Link>
        )}
      </div>
    </HeroCard>
  )
}
