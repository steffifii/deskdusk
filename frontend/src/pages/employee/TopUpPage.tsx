import { useEffect, useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { useCreateTopup, usePayTopup, useTopup, useTopupTargets } from '../../api/hooks'
import { DECLINE_CARD, TOPUP_MAX_CENTS, TOPUP_MIN_CENTS } from '../../api/wallets'
import { Icon } from '../../components/icons'
import { Money } from '../../components/Money'
import { Button, Card, ErrorBanner, Field, InfoBanner, LoadingBlock, PageHeader, Spinner, cx, inputClass } from '../../components/ui'
import { formatCents, parseDollarsToCents } from '../../lib/money'
import { useActiveContext, useSession } from '../../session/SessionContext'
import type { WalletTopup } from '../../types'
import type { TopupResult, TopupTarget } from '../../types/api'
import { useBase } from './useBase'

const PRESETS = [1000, 2000, 5000]

const relationLabel: Record<TopupTarget['relation'], string> = {
  self: 'Your own wallet',
  manager: 'Your manager',
  team_member: 'Team member',
  company: 'Company wallet',
}

export default function TopUpPage() {
  const ctx = useActiveContext()
  const base = useBase()
  const targets = useTopupTargets(ctx.orgId!)
  const createTopup = useCreateTopup()

  const [params, setParams] = useSearchParams()
  const paid = params.get('result')
  const cancelled = params.has('cancelled')
  const [walletId, setWalletId] = useState<string | null>(params.get('wallet'))
  const [preset, setPreset] = useState<number | 'custom'>(2000)
  const [custom, setCustom] = useState('')
  const [topup, setTopup] = useState<WalletTopup | null>(null)

  const target = targets.data?.find((t) => t.walletId === (walletId ?? targets.data?.[0]?.walletId))
  const customCents = parseDollarsToCents(custom)
  const amountCents = preset === 'custom' ? customCents : preset
  const amountError =
    preset === 'custom' && custom !== ''
      ? customCents === null
        ? 'Enter an amount like 25 or 25.50'
        : customCents < TOPUP_MIN_CENTS || customCents > TOPUP_MAX_CENTS
          ? `Between ${formatCents(TOPUP_MIN_CENTS)} and ${formatCents(TOPUP_MAX_CENTS)}`
          : null
      : null
  const valid = !!target && amountCents !== null && amountCents >= TOPUP_MIN_CENTS && amountCents <= TOPUP_MAX_CENTS

  if (paid && !cancelled) return <StripeResult id={paid} onAgain={() => setParams({}, { replace: true })} />
  if (topup && target) {
    return <Checkout topup={topup} target={target} onCancel={() => setTopup(null)} onAgain={() => setTopup(null)} />
  }

  const start = async () => {
    if (!valid || !target || amountCents === null) return
    const started = await createTopup.mutateAsync({ orgId: ctx.orgId!, walletId: target.walletId, amountCents })
    if (!started.checkoutUrl) return setTopup(started.topup)
    // this page waits for the result: in the Android app Stripe opens in the browser, beside it
    setParams({ result: started.topup.id }, { replace: true })
    window.location.assign(started.checkoutUrl)
  }

  return (
    <div>
      <PageHeader title="Top up" subtitle="Add money with a card. Payments go through Stripe." back={`${base}/home`} />
      {targets.isPending ? (
        <LoadingBlock />
      ) : (
        <div className="space-y-6">
          {cancelled && <InfoBanner>You left the payment page, so no money was taken.</InfoBanner>}
          <section>
            <h2 className="mb-2 font-bold">Whose wallet?</h2>
            <div className="space-y-2">
              {targets.data?.map((t) => {
                const selected = t.walletId === target?.walletId
                return (
                  <button
                    key={t.walletId}
                    onClick={() => setWalletId(t.walletId)}
                    className={cx(
                      'flex min-h-16 w-full items-center gap-3 rounded-lg tile p-3 text-left ring-1 transition',
                      selected ? 'ring-2 ring-brand-500' : 'ring-slate-200 hover:ring-slate-300',
                    )}
                  >
                    <span className={cx('grid size-6 shrink-0 place-items-center rounded-full border-2', selected ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-300')}>
                      {selected && <Icon name="check" className="size-3.5" />}
                    </span>
                    <span className="flex-1">
                      <span className="block font-semibold">{t.ownerName}</span>
                      <span className="block text-sm text-slate-500">{relationLabel[t.relation]}</span>
                    </span>
                    {t.balanceCents !== null && <Money cents={t.balanceCents} className="text-sm font-semibold text-slate-600" />}
                  </button>
                )
              })}
            </div>
          </section>

          <section>
            <h2 className="mb-2 font-bold">Amount</h2>
            <div className="grid grid-cols-4 gap-2">
              {PRESETS.map((p) => (
                <AmountChip key={p} selected={preset === p} onClick={() => setPreset(p)}>
                  {formatCents(p)}
                </AmountChip>
              ))}
              <AmountChip selected={preset === 'custom'} onClick={() => setPreset('custom')}>
                Custom
              </AmountChip>
            </div>
            {preset === 'custom' && (
              <div className="mt-3">
                <Field label="Custom amount (S$)" hint={amountError ?? `${formatCents(TOPUP_MIN_CENTS)} – ${formatCents(TOPUP_MAX_CENTS)}`}>
                  <div className="relative">
                    <span className="absolute top-1/2 left-3.5 -translate-y-1/2 font-semibold text-slate-500">S$</span>
                    <input
                      className={cx(inputClass, 'pl-10 text-lg font-semibold', amountError && 'ring-rose-400')}
                      inputMode="decimal"
                      placeholder="25.00"
                      value={custom}
                      onChange={(e) => setCustom(e.target.value)}
                      autoFocus
                    />
                  </div>
                </Field>
              </div>
            )}
          </section>

          <ErrorBanner error={createTopup.error} />
          <Button className="w-full" disabled={!valid} loading={createTopup.isPending} onClick={start} icon="lock">
            Continue to checkout{valid && amountCents !== null ? ` · ${formatCents(amountCents)}` : ''}
          </Button>
          <p className="text-center text-xs text-slate-500">Test mode: no real card is charged.</p>
        </div>
      )}
    </div>
  )
}

function AmountChip({ selected, onClick, children }: { selected: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={cx(
        'min-h-14 rounded-xl text-base font-bold ring-1 transition',
        selected ? 'bg-brand-600 text-white ring-brand-600' : 'tile text-slate-800 ring-slate-200 hover:ring-slate-300',
      )}
    >
      {children}
    </button>
  )
}

/** A mock Stripe Checkout page. Clearly labelled TEST MODE. */
function Checkout({ topup, target, onCancel, onAgain }: { topup: WalletTopup; target: TopupTarget; onCancel: () => void; onAgain: () => void }) {
  const { me } = useSession()
  const pay = usePayTopup()
  const [card, setCard] = useState('4242 4242 4242 4242')
  const [expiry, setExpiry] = useState('12 / 34')
  const [cvc, setCvc] = useState('123')
  const [result, setResult] = useState<TopupResult | null>(null)

  const submit = async () => {
    setResult(await pay.mutateAsync({ topupId: topup.id, cardNumber: card }))
  }

  if (result) return <TopupDone result={result} wallet={walletLabel(target)} onAgain={onAgain} />

  return (
    <div className="mx-auto max-w-md">
      <div className="mb-4 flex items-center justify-center gap-2 rounded-xl bg-amber-400 px-3 py-2 text-sm font-bold tracking-wide text-amber-950 uppercase">
        <Icon name="info" className="size-4" /> Test mode — no real money moves
      </div>
      <div className="force-light overflow-hidden rounded-xl bg-white shadow-xl ring-1 ring-slate-200">
        <div className="border-b border-slate-100 bg-slate-50 p-5">
          <p className="flex items-center gap-2 text-xs font-semibold text-slate-500">
            <Icon name="lock" className="size-3.5" /> Stripe Checkout (mock) · {topup.stripeCheckoutSessionId}
          </p>
          <p className="mt-3 text-sm text-slate-500">DeskDusk wallet top-up for {target.relation === 'self' ? 'you' : target.ownerName}</p>
          <p className="text-4xl font-bold tracking-tight">{formatCents(topup.amountCents)}</p>
        </div>

        {pay.isPending ? (
          <div className="flex flex-col items-center gap-3 px-6 py-14 text-center">
            <Spinner className="size-10 text-indigo-600" />
            <p className="font-bold">Payment pending…</p>
            <p className="text-sm text-slate-500">Waiting for Stripe to confirm. Your wallet is credited once the payment succeeds.</p>
          </div>
        ) : (
          <div className="space-y-3 p-5">
            <Field label="Email">
              <input className={inputClass} value={me?.user.email ?? ''} readOnly />
            </Field>
            <Field label="Card number" hint={<>Test cards: 4242 4242 4242 4242 succeeds · 4000 0000 0000 0002 is declined</>}>
              <input className={inputClass} inputMode="numeric" value={card} onChange={(e) => setCard(e.target.value)} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Expiry">
                <input className={inputClass} value={expiry} onChange={(e) => setExpiry(e.target.value)} />
              </Field>
              <Field label="CVC">
                <input className={inputClass} inputMode="numeric" value={cvc} onChange={(e) => setCvc(e.target.value)} />
              </Field>
            </div>
            <ErrorBanner error={pay.error} />
            <button
              onClick={submit}
              disabled={card.replace(/\s/g, '').length < 12}
              className="mt-2 min-h-12 w-full rounded-xl bg-indigo-600 font-bold text-white shadow-sm transition hover:bg-indigo-700 active:scale-[.98] disabled:bg-slate-300"
            >
              Pay {formatCents(topup.amountCents)}
            </button>
            <button onClick={onCancel} className="min-h-11 w-full rounded-xl text-sm font-semibold text-slate-500 hover:bg-slate-100">
              Cancel and go back
            </button>
          </div>
        )}
      </div>
      <p className="mt-3 text-center text-xs text-slate-500">Card details are not stored. {card.replace(/\s/g, '') === DECLINE_CARD && 'This card will be declined.'}</p>
    </div>
  )
}

function walletLabel(t: { relation: TopupTarget['relation']; ownerName: string }): string {
  return t.relation === 'self' ? 'your wallet' : t.relation === 'company' ? `the ${t.ownerName}` : `${t.ownerName}'s wallet`
}

/** Back from Stripe's page. The wallet is credited when Stripe tells the server, usually within seconds. */
function StripeResult({ id, onAgain }: { id: string; onAgain: () => void }) {
  const topup = useTopup(id)
  const qc = useQueryClient()
  const status = topup.data?.topup.status
  useEffect(() => {
    if (status === 'succeeded') void qc.invalidateQueries({ queryKey: ['wallet'] })
  }, [status, qc])

  if (topup.data && status !== 'pending') {
    const { walletName, ownWallet } = topup.data
    const relation = ownWallet ? 'self' : walletName.endsWith('company wallet') ? 'company' : 'team_member'
    return <TopupDone result={topup.data} wallet={walletLabel({ relation, ownerName: walletName })} onAgain={onAgain} />
  }
  return (
    <Card className="mx-auto max-w-md py-8 text-center">
      {topup.error ? (
        <ErrorBanner error={topup.error} />
      ) : (
        <>
          <Spinner className="mx-auto size-10 text-brand-700" />
          <h1 className="mt-4 text-2xl font-bold">Waiting for your payment</h1>
          <p className="mt-1 text-slate-500">Your wallet is updated as soon as Stripe confirms it. You can leave this page.</p>
        </>
      )}
      <Button variant="ghost" className="mt-6 w-full" onClick={onAgain}>
        Start a new top-up
      </Button>
    </Card>
  )
}

function TopupDone({ result, wallet, onAgain }: { result: TopupResult; wallet: string; onAgain: () => void }) {
  const base = useBase()
  const ok = result.topup.status === 'succeeded'
  return (
    <div className="mx-auto max-w-md">
      <Card className="py-8 text-center">
        <div className={cx('mx-auto mb-4 grid size-16 place-items-center rounded-full', ok ? 'bg-emerald-100 text-emerald-600' : 'bg-rose-100 text-rose-600')}>
          <Icon name={ok ? 'check' : 'x'} className="size-8" />
        </div>
        {ok ? (
          <>
            <h1 className="text-2xl font-bold">Top-up successful</h1>
            <p className="mt-1 text-slate-500">
              <Money cents={result.topup.amountCents} className="font-semibold text-slate-800" /> added to {wallet}.
            </p>
            {result.newBalanceCents !== null && (
              <div className="mt-6 rounded-lg bg-brand-50 p-4">
                <p className="text-sm font-medium text-brand-700">New balance</p>
                <p className="text-3xl font-bold text-brand-800">
                  <Money cents={result.newBalanceCents} />
                </p>
              </div>
            )}
          </>
        ) : (
          <>
            <h1 className="text-2xl font-bold">Payment declined</h1>
            <p className="mt-1 text-slate-500">Your card was declined and no money was added. Try another card.</p>
          </>
        )}
        <div className="mt-6 grid gap-2">
          <Link to={`${base}/home`} className="inline-flex min-h-12 items-center justify-center rounded-xl bg-brand-600 font-semibold text-white hover:brightness-110">
            Back to home
          </Link>
          <Button variant="ghost" onClick={onAgain}>
            {ok ? 'Top up again' : 'Try again'}
          </Button>
        </div>
      </Card>
    </div>
  )
}
