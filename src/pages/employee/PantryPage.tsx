import { useState } from 'react'
import { Link } from 'react-router'
import { usePantryItems, usePlacePantryOrder } from '../../api/hooks'
import { PayFromPicker, usePayFrom } from '../../components/PayFrom'
import { Icon } from '../../components/icons'
import { Money } from '../../components/Money'
import { Badge, Button, ErrorBanner, LoadingBlock, PageHeader, QtyStepper, Sheet, cx } from '../../components/ui'
import type { Cents, PantryItem } from '../../types'
import { useBase } from './useBase'

const EMOJI: [RegExp, string][] = [
  [/kopi/i, '☕'],
  [/teh/i, '🍵'],
  [/sandwich/i, '🥪'],
  [/toast/i, '🍞'],
  [/chips/i, '🥔'],
  [/biscuit/i, '🍪'],
]
const emojiFor = (name: string) => EMOJI.find(([re]) => re.test(name))?.[1] ?? '🛒'

export default function PantryPage() {
  const base = useBase()
  const items = usePantryItems()
  const payWith = usePayFrom()
  const order = usePlacePantryOrder()
  const [cart, setCart] = useState<Record<string, number>>({})
  const [reviewOpen, setReviewOpen] = useState(false)
  const [paid, setPaid] = useState<{ total: Cents; balance: Cents; walletLabel: string } | null>(null)

  const lines = (items.data ?? []).filter((i) => (cart[i.id] ?? 0) > 0).map((i) => ({ item: i, qty: cart[i.id] }))
  const count = lines.reduce((n, l) => n + l.qty, 0)
  const total = lines.reduce((n, l) => n + l.qty * l.item.priceCents, 0)
  const balance = payWith.balanceCents
  const short = total > balance

  const setQty = (item: PantryItem, qty: number) => setCart((c) => ({ ...c, [item.id]: Math.max(0, Math.min(qty, item.stockQty)) }))

  const pay = async () => {
    const res = await order.mutateAsync({
      lines: lines.map((l) => ({ itemId: l.item.id, qty: l.qty })),
      orgId: payWith.orgId,
      payFrom: payWith.payFrom,
    })
    setPaid({ total: res.order.totalCents, balance: res.balanceCents, walletLabel: payWith.walletLabel })
    setCart({})
    setReviewOpen(false)
  }

  return (
    <div>
      <PageHeader title="Pantry" subtitle="Grab a drink or a snack. Pay from your wallet, pick up at the counter." />

      {items.isPending ? (
        <LoadingBlock />
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {items.data?.map((item) => {
            const qty = cart[item.id] ?? 0
            const soldOut = item.stockQty === 0
            return (
              <li key={item.id} className={cx('flex flex-col rounded-2xl glass p-3 shadow-glass inset-shadow-glass ring-1 ring-sky-200/70', qty > 0 && 'ring-2 ring-brand-500')}>
                <div className={cx('grid aspect-[4/3] place-items-center rounded-xl bg-slate-50 text-5xl', soldOut && 'opacity-40 grayscale')}>{emojiFor(item.name)}</div>
                <div className="mt-2 flex-1">
                  <p className="leading-tight font-bold">{item.name}</p>
                  <div className="mt-0.5 flex items-center justify-between gap-2">
                    <Money cents={item.priceCents} className="font-semibold text-slate-700" />
                    {soldOut ? (
                      <Badge tone="rose">Sold out</Badge>
                    ) : item.stockQty <= 5 ? (
                      <span className="text-xs font-semibold text-amber-700">{item.stockQty} left</span>
                    ) : null}
                  </div>
                </div>
                <div className="mt-3">
                  {qty === 0 ? (
                    <Button size="md" variant="secondary" className="w-full" disabled={soldOut} onClick={() => setQty(item, 1)} icon="plus">
                      Add
                    </Button>
                  ) : (
                    <div className="flex justify-center">
                      <QtyStepper label={item.name} value={qty} onChange={(n) => setQty(item, n)} max={item.stockQty} />
                    </div>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}

      {count > 0 && <div className="h-20" aria-hidden="true" />}
      {count > 0 && (
        <div className="fixed inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-20 px-4 pb-3 lg:bottom-0 lg:left-[19.5rem]">
          <div className="mx-auto max-w-3xl">
            <button
              onClick={() => setReviewOpen(true)}
              className="flex min-h-14 w-full items-center gap-3 rounded-full btn-gloss px-4 text-white shadow-brand inset-shadow-gloss transition hover:brightness-110 active:scale-[.98] active:inset-shadow-pressed"
            >
              <span className="grid size-8 place-items-center rounded-full bg-white/20 text-sm font-bold">{count}</span>
              <span className="flex-1 text-left font-semibold">View cart</span>
              <Money cents={total} className="font-bold" />
              <Icon name="chevronRight" />
            </button>
          </div>
        </div>
      )}

      <Sheet open={reviewOpen} onClose={() => setReviewOpen(false)} title="Your order">
        <ul className="divide-y divide-slate-100">
          {lines.map(({ item, qty }) => (
            <li key={item.id} className="flex items-center gap-3 py-3">
              <span className="text-2xl">{emojiFor(item.name)}</span>
              <span className="flex-1">
                <span className="block font-semibold">{item.name}</span>
                <Money cents={item.priceCents} className="text-sm text-slate-500" />
              </span>
              <QtyStepper label={item.name} value={qty} onChange={(n) => setQty(item, n)} max={item.stockQty} />
            </li>
          ))}
        </ul>
        <div className="mt-3">
          <PayFromPicker pay={payWith} />
        </div>
        <div className="mt-3 space-y-1 rounded-xl bg-slate-50 p-3 text-sm">
          <div className="flex justify-between text-base font-bold">
            <span>Total</span>
            <Money cents={total} />
          </div>
          <div className="flex justify-between text-slate-500">
            <span>{payWith.payFrom === 'company' ? 'Company wallet balance' : 'Wallet balance'}</span>
            <Money cents={balance} />
          </div>
          {!short && (
            <div className="flex justify-between text-slate-500">
              <span>After paying</span>
              <Money cents={balance - total} />
            </div>
          )}
        </div>
        {short && (
          <div className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
            You need <Money cents={total - balance} className="font-bold" /> more.{' '}
            <Link to={`${base}/topup`} className="font-bold underline">
              Top up {payWith.walletLabel}
            </Link>
          </div>
        )}
        <div className="mt-3">
          <ErrorBanner error={order.error} />
        </div>
        <Button className="mt-3 w-full" disabled={short || count === 0} loading={order.isPending} onClick={pay} icon="wallet">
          Pay <Money cents={total} /> from {payWith.payFrom === 'company' ? 'company wallet' : 'wallet'}
        </Button>
      </Sheet>

      <Sheet open={!!paid} onClose={() => setPaid(null)} title="Order paid">
        {paid && (
          <div className="text-center">
            <div className="mx-auto mb-3 grid size-14 place-items-center rounded-full bg-emerald-100 text-emerald-600">
              <Icon name="check" className="size-7" />
            </div>
            <p className="font-semibold">
              Paid <Money cents={paid.total} />. Collect your order at the pantry counter.
            </p>
            <p className="mt-1 text-sm text-slate-500">
              New balance in {paid.walletLabel}: <Money cents={paid.balance} className="font-semibold text-slate-700" />
            </p>
            <Button className="mt-5 w-full" onClick={() => setPaid(null)}>
              Done
            </Button>
          </div>
        )}
      </Sheet>
    </div>
  )
}
