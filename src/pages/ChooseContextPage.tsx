import { Navigate } from 'react-router'
import { ContextList, Logo } from '../components/AppShell'
import { useSession } from '../session/SessionContext'
import { FullScreenLoader } from '../components/ui'

/** Shown after login when a user has several roles / companies / centres and hasn't picked one yet. */
export default function ChooseContextPage() {
  const { status, me, active } = useSession()
  if (status === 'loading') return <FullScreenLoader />
  if (!me) return <Navigate to="/login" replace />
  return (
    <div className="min-h-dvh bg-slate-50">
      <div className="bg-day-to-dusk h-1.5" />
      <div className="mx-auto max-w-md px-4 py-8">
        <Logo className="mb-8" />
        <h1 className="text-2xl font-bold">Hi {me.user.fullName.split(' ')[0]}, where are you working today?</h1>
        <p className="mt-1 mb-6 text-slate-500">You can switch any time from the top of the app. We'll remember your choice.</p>
        <ContextList contexts={me.contexts} activeKey={active?.key ?? null} />
      </div>
    </div>
  )
}
