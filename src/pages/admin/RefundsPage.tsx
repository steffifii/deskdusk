import { useState } from 'react'
import { useDecideRefund, useRefundRequests } from '../../api/hooks'
import { BookingCard } from '../../components/BookingCard'
import { Money } from '../../components/Money'
import { Badge, Button, EmptyState, ErrorBanner, Field, LoadingBlock, PageHeader, Segmented, Sheet, cx, inputClass } from '../../components/ui'
import { formatCents, parseDollarsToCents } from '../../lib/money'
import { formatDateTime } from '../../lib/time'
import type { RefundRequestView } from '../../types/api'

type Mode = 'full' | 'partial' | 'reject'

export default function RefundsPage() {
  const refunds = useRefundRequests()
  const [tab, setTab] = useState<'pending' | 'decided'>('pending')
  const [deciding, setDeciding] = useState<{ r: RefundRequestView; mode: Mode } | null>(null)
  const list = (refunds.data ?? []).filter((r) => (tab === 'pending' ? r.status === 'pending' : r.status !== 'pending'))
  const pendingCount = (refunds.data ?? []).filter((r) => r.status === 'pending').length

  return (
    <div>
      <PageHeader title="Refund requests" subtitle="Cancellations never refund automatically — you decide each one." />
      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: 'pending', label: `Waiting (${pendingCount})` },
          { value: 'decided', label: 'Decided' },
        ]}
      />
      <div className="mt-4 space-y-3">
        {refunds.isPending ? (
          <LoadingBlock />
        ) : list.length === 0 ? (
          <EmptyState icon="refresh" title={tab === 'pending' ? 'No requests waiting' : 'Nothing decided yet'} />
        ) : (
          list.map((r) => (
            <BookingCard
              key={r.id}
              b={r.booking}
              footer={
                <div className="mt-3 space-y-1 rounded-xl surface-inset p-3 text-sm">
                  <p>
                    <span className="font-semibold">{r.requestedByName}</span> ({r.booking.orgName}) asked on {formatDateTime(r.createdAt)}
                  </p>
                  {r.reason && <p className="text-slate-600 italic">“{r.reason}”</p>}
                  <p className="text-slate-500">
                    Paid <Money cents={r.requestedCents} className="font-semibold text-slate-700" />
                  </p>
                  {r.status !== 'pending' && (
                    <p className="pt-1">
                      {r.status === 'approved' ? (
                        <Badge tone="green">
                          Approved · refunded {formatCents(r.approvedCents ?? 0)}
                          {(r.approvedCents ?? 0) < r.requestedCents && ' (partial)'}
                        </Badge>
                      ) : (
                        <Badge tone="rose">Rejected</Badge>
                      )}{' '}
                      <span className="text-xs text-slate-500">
                        by {r.decidedByName}, {r.decidedAt && formatDateTime(r.decidedAt)}
                      </span>
                    </p>
                  )}
                </div>
              }
              action={
                r.status === 'pending' ? (
                  <div className="grid w-full grid-cols-3 gap-2">
                    <Button size="md" onClick={() => setDeciding({ r, mode: 'full' })}>
                      Approve full
                    </Button>
                    <Button size="md" variant="secondary" onClick={() => setDeciding({ r, mode: 'partial' })}>
                      Approve part
                    </Button>
                    <Button size="md" variant="secondary" className="text-rose-700" onClick={() => setDeciding({ r, mode: 'reject' })}>
                      Reject
                    </Button>
                  </div>
                ) : undefined
              }
            />
          ))
        )}
      </div>
      <Sheet
        open={!!deciding}
        onClose={() => setDeciding(null)}
        title={deciding?.mode === 'full' ? 'Approve full refund' : deciding?.mode === 'partial' ? 'Approve part refund' : 'Reject request'}
      >
        {deciding && <DecideForm key={deciding.r.id + deciding.mode} r={deciding.r} mode={deciding.mode} onDone={() => setDeciding(null)} />}
      </Sheet>
    </div>
  )
}

function DecideForm({ r, mode, onDone }: { r: RefundRequestView; mode: Mode; onDone: () => void }) {
  const decide = useDecideRefund()
  const [amount, setAmount] = useState(((r.requestedCents / 2) / 100).toFixed(2))
  const cents = parseDollarsToCents(amount)
  const partialValid = cents !== null && cents < r.requestedCents

  const submit = async () => {
    const decision = mode === 'full' ? { action: 'approve_full' as const } : mode === 'reject' ? { action: 'reject' as const } : { action: 'approve_partial' as const, amountCents: cents ?? 0 }
    await decide.mutateAsync({ id: r.id, decision })
    onDone()
  }

  return (
    <div className="space-y-4">
      <p className="text-slate-600">
        {r.requestedByName} · {r.booking.room.name} · paid <Money cents={r.requestedCents} className="font-semibold" />
      </p>
      {mode === 'partial' && (
        <Field label="Amount to refund (S$)" hint={
            partialValid ? (
              `Up to ${formatCents(r.requestedCents - 1)}. S$0 cancels the booking without a refund.`
            ) : (
              <span className="font-semibold text-rose-600">
                {cents === null ? 'Enter an amount, e.g. 7.50.' : `A part refund must be less than ${formatCents(r.requestedCents)}. Use "Approve full" for the whole amount.`}
              </span>
            )
          }
        >
          <input className={cx(inputClass, !partialValid && 'ring-rose-400')} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus />
        </Field>
      )}
      <p className="text-sm text-slate-500">
        {mode === 'reject'
          ? 'The booking stays in place and nothing is refunded.'
          : mode === 'partial' && !partialValid
            ? 'The booking is cancelled, its room and seats are freed, and the amount you enter goes back to the wallet it was paid from.'
            : `The booking is cancelled, its room and seats are freed, and ${formatCents(mode === 'full' ? r.requestedCents : (cents ?? 0))} goes back to the wallet it was paid from.`}
      </p>
      <ErrorBanner error={decide.error} />
      <Button className="w-full" variant={mode === 'reject' ? 'danger' : 'primary'} disabled={mode === 'partial' && !partialValid} loading={decide.isPending} onClick={submit}>
        {mode === 'full' ? `Refund ${formatCents(r.requestedCents)}` : mode === 'partial' ? (partialValid && cents !== null ? `Refund ${formatCents(cents)}` : 'Refund')  : 'Reject request'}
      </Button>
    </div>
  )
}
