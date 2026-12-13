import { useCreateSettlements, useRevenueRows, useSetSettlementStatus } from '../../api/hooks'
import { RevenueTable } from '../../components/shared'
import { Button, ErrorBanner, InfoBanner, LoadingBlock, PageHeader } from '../../components/ui'
import { formatMonth } from '../../lib/time'

export default function SettlementsPage() {
  const rows = useRevenueRows()
  const create = useCreateSettlements()
  const setStatus = useSetSettlementStatus()

  return (
    <div className="space-y-4">
      <PageHeader title="Revenue share settlements" subtitle="One line per class per month. The % is fixed when the settlement is created." />
      <InfoBanner>Create settlements once a month has ended, then mark each one invoiced and paid.</InfoBanner>
      <ErrorBanner error={create.error ?? setStatus.error} />
      {rows.isPending ? (
        <LoadingBlock />
      ) : (
        <RevenueTable
          rows={rows.data ?? []}
          showTeacher
          showCentre
          monthAction={(month, list) =>
            list.some((r) => r.status === 'unsettled') ? (
              <Button size="md" loading={create.isPending && create.variables === month} onClick={() => create.mutate(month)}>
                Create settlements for {formatMonth(month)}
              </Button>
            ) : null
          }
          actions={(r) =>
            r.settlementId && r.status === 'pending' ? (
              <Button size="md" variant="secondary" className="w-full" loading={setStatus.isPending && setStatus.variables?.id === r.settlementId} onClick={() => setStatus.mutate({ id: r.settlementId!, status: 'invoiced' })}>
                Mark invoiced
              </Button>
            ) : r.settlementId && r.status === 'invoiced' ? (
              <Button size="md" variant="secondary" className="w-full" loading={setStatus.isPending && setStatus.variables?.id === r.settlementId} onClick={() => setStatus.mutate({ id: r.settlementId!, status: 'paid' })}>
                Mark paid
              </Button>
            ) : null
          }
        />
      )}
    </div>
  )
}
