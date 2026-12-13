import { useState } from 'react'
import { useCompanyWallet, useMyWallet } from '../api/hooks'
import { useActiveContext } from '../session/SessionContext'
import type { PayFrom } from '../types/api'
import { Segmented } from './ui'

/**
 * Which wallet pays. Managers can pick "My wallet" or "Company wallet";
 * everyone else always pays from their own wallet.
 */
export function usePayFrom() {
  const ctx = useActiveContext()
  const canUseCompany = ctx.roleCode === 'manager' && !!ctx.orgId
  const [choice, setChoice] = useState<PayFrom>('own')
  const payFrom: PayFrom = canUseCompany ? choice : 'own'
  const own = useMyWallet()
  const company = useCompanyWallet(ctx.orgId ?? '', canUseCompany)
  const wallet = payFrom === 'company' ? company : own
  return {
    payFrom,
    setPayFrom: setChoice,
    canUseCompany,
    orgId: ctx.orgId,
    balanceCents: wallet.data?.balanceCents ?? 0,
    walletLabel: payFrom === 'company' ? `${ctx.orgName ?? 'Company'} company wallet` : 'your wallet',
  }
}

export function PayFromPicker({ pay }: { pay: ReturnType<typeof usePayFrom> }) {
  if (!pay.canUseCompany) return null
  return (
    <div>
      <span className="mb-1.5 block text-sm font-semibold text-slate-700">Pay from</span>
      <Segmented<PayFrom>
        value={pay.payFrom}
        onChange={pay.setPayFrom}
        options={[
          { value: 'own', label: 'My wallet' },
          { value: 'company', label: 'Company wallet' },
        ]}
      />
    </div>
  )
}
