import { useState } from 'react'
import { useCreatePantryItem, usePantryAdmin, useUpdatePantryItem } from '../../api/hooks'
import { Icon } from '../../components/icons'
import { Money } from '../../components/Money'
import { Badge, Button, ErrorBanner, Field, LoadingBlock, PageHeader, Sheet, cx, inputClass } from '../../components/ui'
import { parseDollarsToCents } from '../../lib/money'
import type { PantryItem } from '../../types'

export default function PantryAdminPage() {
  const items = usePantryAdmin()
  const update = useUpdatePantryItem()
  const [editing, setEditing] = useState<PantryItem | 'new' | null>(null)

  return (
    <div className="space-y-4">
      <PageHeader title="Pantry" subtitle="Items, prices and stock." />
      <Button icon="plus" onClick={() => setEditing('new')}>
        Add an item
      </Button>
      <ErrorBanner error={update.error} />
      {items.isPending ? (
        <LoadingBlock />
      ) : (
        <ul className="divide-y divide-slate-100 rounded-2xl glass px-4 shadow-glass inset-shadow-glass ring-1 ring-sky-200/70">
          {items.data?.map((i) => (
            <li key={i.id} className={cx('flex flex-wrap items-center gap-3 py-3', !i.isActive && 'opacity-50')}>
              <button onClick={() => setEditing(i)} className="min-w-0 flex-1 text-left">
                <span className="flex items-center gap-2 font-semibold">
                  {i.name} <Icon name="edit" className="size-3.5 text-slate-400" />
                </span>
                <span className="text-sm text-slate-500">
                  <Money cents={i.priceCents} /> {!i.isActive && '· hidden from menu'}
                </span>
              </button>
              <div className="flex items-center gap-2">
                {i.stockQty === 0 ? <Badge tone="rose">Sold out</Badge> : i.stockQty <= 5 ? <Badge tone="amber">Low</Badge> : null}
                <div className="inline-flex items-center rounded-xl bg-slate-100 p-1">
                  <button
                    className="grid size-10 place-items-center rounded-lg hover:bg-white disabled:text-slate-300"
                    disabled={i.stockQty === 0}
                    onClick={() => update.mutate({ id: i.id, patch: { stockQty: i.stockQty - 1 } })}
                    aria-label={`One fewer ${i.name}`}
                  >
                    <Icon name="minus" />
                  </button>
                  <span className="w-10 text-center font-bold tabular-nums">{i.stockQty}</span>
                  <button className="grid size-10 place-items-center rounded-lg hover:bg-white" onClick={() => update.mutate({ id: i.id, patch: { stockQty: i.stockQty + 1 } })} aria-label={`One more ${i.name}`}>
                    <Icon name="plus" />
                  </button>
                </div>
                <Button size="md" variant="secondary" onClick={() => update.mutate({ id: i.id, patch: { stockQty: i.stockQty + 10 } })}>
                  +10
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <Sheet open={!!editing} onClose={() => setEditing(null)} title={editing === 'new' ? 'Add an item' : 'Edit item'}>
        {editing && <ItemForm key={editing === 'new' ? 'new' : editing.id} item={editing === 'new' ? null : editing} onDone={() => setEditing(null)} />}
      </Sheet>
    </div>
  )
}

function ItemForm({ item, onDone }: { item: PantryItem | null; onDone: () => void }) {
  const update = useUpdatePantryItem()
  const create = useCreatePantryItem()
  const [name, setName] = useState(item?.name ?? '')
  const [price, setPrice] = useState(item ? (item.priceCents / 100).toFixed(2) : '')
  const [stock, setStock] = useState(String(item?.stockQty ?? 20))
  const cents = parseDollarsToCents(price)
  const valid = name.trim() && cents !== null && /^\d+$/.test(stock)
  const save = async () => {
    if (item) await update.mutateAsync({ id: item.id, patch: { name, priceCents: cents ?? 0, stockQty: Number(stock) } })
    else await create.mutateAsync({ name, priceCents: cents ?? 0, stockQty: Number(stock) })
    onDone()
  }
  return (
    <div className="space-y-4">
      <Field label="Name">
        <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} placeholder="Milo Peng" />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Price (S$)">
          <input className={inputClass} inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} />
        </Field>
        <Field label="In stock">
          <input className={inputClass} inputMode="numeric" value={stock} onChange={(e) => setStock(e.target.value)} />
        </Field>
      </div>
      <ErrorBanner error={update.error ?? create.error} />
      <Button className="w-full" disabled={!valid} loading={update.isPending || create.isPending} onClick={save}>
        {item ? 'Save changes' : 'Add item'}
      </Button>
      {item && (
        <Button
          className="w-full"
          variant="secondary"
          onClick={async () => {
            await update.mutateAsync({ id: item.id, patch: { isActive: !item.isActive } })
            onDone()
          }}
        >
          {item.isActive ? 'Hide from pantry menu' : 'Show on pantry menu'}
        </Button>
      )}
    </div>
  )
}
