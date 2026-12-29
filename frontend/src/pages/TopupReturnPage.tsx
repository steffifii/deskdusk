import { Link, Navigate, useParams, useSearchParams } from 'react-router'
import { FullScreenLoader } from '../components/ui'
import { useSession } from '../session/SessionContext'

/** Where Stripe sends people back to: /topup/:id. Shows the result on the Top up page they came from. */
export default function TopupReturnPage() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const { status, active } = useSession()
  if (status === 'loading') return <FullScreenLoader />
  if (!active) {
    // paid from the Android app: this is the phone's browser, where nobody is logged in
    return (
      <div className="mx-auto grid min-h-dvh max-w-sm content-center gap-3 px-4 text-center">
        <h1 className="font-display text-[2rem] leading-tight">Go back to the DeskDusk app</h1>
        <p className="text-slate-500">It shows whether your top-up went through. You can close this page.</p>
        <Link to="/login" className="font-semibold text-brand-700 underline underline-offset-4">
          Or log in here
        </Link>
      </div>
    )
  }
  const base = active.dashboardRoute.replace(/\/home$/, '')
  return <Navigate to={`${base}/topup?result=${id}${params.has('cancelled') ? '&cancelled=1' : ''}`} replace />
}
