import { Link } from 'react-router'
import { useMyWallet } from '../../api/hooks'
import { Icon } from '../../components/icons'
import { FitMoney } from '../../components/Money'
import { Spinner } from '../../components/ui'
import { useBase } from './useBase'
import { HeroCard } from '../../components/shared'
import { useLiquidGlass } from '../../brand/liquidGlass'

export function WalletCard({ showHistoryLink = true }: { showHistoryLink?: boolean }) {
  const base = useBase()
  const wallet = useMyWallet()
  const topUpGlass = useLiquidGlass<HTMLAnchorElement>({ strength: 10, blur: 4 })
  return (
    <HeroCard gold>
      <p className="flex items-center gap-2 text-sm font-medium text-[#2b1d05]/85">
        <Icon name="wallet" className="size-4" /> My wallet
      </p>
      <div className="mt-2 min-h-12 font-display text-[3.25rem] leading-none tabular-nums">
        {wallet.data ? <FitMoney cents={wallet.data.balanceCents} size="3.25rem" /> : <Spinner className="size-8 text-[#2b1d05]/70" />}
      </div>
      <div className="relative mt-4 flex flex-wrap gap-2">
        <Link
          ref={topUpGlass}
          to={`${base}/topup`}
          className="glass-sky glass-sky-solid inline-flex min-h-11 items-center gap-2 rounded-xl px-4 font-semibold text-[#2b1d05] active:scale-[.98]"
        >
          <Icon name="plus" /> Top up
        </Link>
        {showHistoryLink && (
          <Link to={`${base}/wallet`} className="inline-flex min-h-11 items-center gap-2 rounded-xl px-4 font-semibold ring-1 ring-[#2b1d05]/45 transition hover:bg-[#2b1d05]/10 active:scale-[.98]">
            History
          </Link>
        )}
      </div>
    </HeroCard>
  )
}
