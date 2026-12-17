import { useTimetable } from '../../api/hooks'
import { Icon } from '../../components/icons'
import { Greeting } from '../../components/shared'
import { Badge, EmptyState, LoadingBlock, SectionTitle } from '../../components/ui'
import { formatRange, friendlyDate, sgParts } from '../../lib/time'
import { useActiveContext } from '../../session/SessionContext'
import type { StudentSessionView } from '../../types/api'

export default function TimetablePage() {
  const ctx = useActiveContext()
  const tt = useTimetable(ctx.orgId!)
  const sessions = tt.data?.sessions ?? []
  const upcoming = sessions.filter((s) => Date.parse(s.period.end) > Date.now())
  const past = sessions.filter((s) => Date.parse(s.period.end) <= Date.now()).reverse()
  const next = upcoming[0]

  const byDay = new Map<string, StudentSessionView[]>()
  for (const s of upcoming) {
    const day = sgParts(s.period.start).date
    byDay.set(day, [...(byDay.get(day) ?? []), s])
  }

  return (
    <div className="space-y-8">
      <Greeting>Here's your timetable.</Greeting>
      {tt.isPending ? (
        <LoadingBlock />
      ) : (
        <>
          {next ? (
            <div className="bg-brand-gradient rounded-[28px] p-5 text-on-brand shadow-brand inset-shadow-gloss ring-1 ring-white/40">
              <p className="text-sm font-medium text-on-brand/80">Next class · {friendlyDate(next.period.start)}</p>
              <p className="mt-1 text-2xl font-extrabold">{next.className}</p>
              <div className="mt-3 grid gap-1 text-on-brand/90">
                <span className="flex items-center gap-2">
                  <Icon name="clock" className="size-4" /> {formatRange(next.period)}
                </span>
                <span className="flex items-center gap-2">
                  <Icon name="door" className="size-4" /> {next.roomName}
                </span>
                <span className="flex items-center gap-2">
                  <Icon name="user" className="size-4" /> {next.teacherName}
                </span>
              </div>
            </div>
          ) : (
            <EmptyState icon="calendar" title="No classes coming up" />
          )}

          <section>
            <SectionTitle>Coming up</SectionTitle>
            {upcoming.length === 0 ? (
              <p className="text-sm text-slate-500">Nothing scheduled yet.</p>
            ) : (
              <div className="space-y-4">
                {[...byDay.entries()].map(([day, list]) => (
                  <div key={day}>
                    <h3 className="mb-1 text-xs font-bold tracking-wide text-slate-500 uppercase">{friendlyDate(day)}</h3>
                    <ul className="space-y-2">
                      {list.map((s) => (
                        <SessionRow key={s.sessionId} s={s} />
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </section>

          {past.length > 0 && (
            <section>
              <SectionTitle>Last two weeks</SectionTitle>
              <ul className="space-y-2">
                {past.map((s) => (
                  <SessionRow key={s.sessionId} s={s} past />
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  )
}

function SessionRow({ s, past }: { s: StudentSessionView; past?: boolean }) {
  return (
    <li className="flex items-center gap-3 rounded-2xl glass p-3 shadow-glass inset-shadow-glass ring-1 ring-sky-200/70">
      <div className="min-w-0 flex-1">
        <p className="font-bold">{s.className}</p>
        <p className="text-sm text-slate-500">
          {past && `${friendlyDate(s.period.start)} · `}
          {formatRange(s.period)} · {s.roomName} · {s.teacherName}
        </p>
      </div>
      {past && s.present !== null && <Badge tone={s.present ? 'green' : 'rose'}>{s.present ? 'Present' : 'Absent'}</Badge>}
    </li>
  )
}
