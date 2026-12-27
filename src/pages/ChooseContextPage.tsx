import { Navigate } from 'react-router'
import { ContextList, Logo } from '../components/AppShell'
import { useSession } from '../session/SessionContext'
import { FullScreenLoader } from '../components/ui'
import { MovingGradient } from '../brand/MovingGradient'

/** Shown after login when a user has several roles / companies / centres and hasn't picked one yet. */
export default function ChooseContextPage() {
  const { status, me, active } = useSession()
  if (status === 'loading') return <FullScreenLoader />
  if (!me) return <Navigate to="/login" replace />
  return (
    <div data-side="day" className="sky-theme relative isolate min-h-dvh">
      <div className="fixed inset-0 -z-10">
        <MovingGradient side="day" calm pearl />
        <div aria-hidden="true" className="absolute inset-0 bg-[#f7f6f6]/[.3]" />
      </div>
      <div className="mx-auto max-w-md px-4 py-8">
        <Logo className="mb-8" />
        <div className="surface rounded-[26px] p-5 sm:p-6">
          <h1 className="font-display text-[2rem] leading-tight">Hi {me.user.fullName.split(' ')[0]}, where are you working today?</h1>
          <p className="mt-1 mb-6 text-slate-500">You can switch any time from the top of the app. We'll remember your choice.</p>
          <ContextList contexts={me.contexts} activeKey={active?.key ?? null} />
        </div>
      </div>
    </div>
  )
}
