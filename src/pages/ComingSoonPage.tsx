import { Card } from '../components/ui'
import { Icon } from '../components/icons'
import { contextIcon } from '../components/AppShell'
import { useActiveContext, useSession } from '../session/SessionContext'

export default function ComingSoonPage() {
  const ctx = useActiveContext()
  const { me } = useSession()
  return (
    <div>
      <div className="bg-brand-gradient mb-6 rounded-3xl p-6 text-white shadow-lg">
        <div className="mb-4 grid size-12 place-items-center rounded-2xl bg-white/20">
          <Icon name={contextIcon(ctx)} className="size-6" />
        </div>
        <p className="text-sm font-medium text-white/80">{ctx.orgName}</p>
        <h1 className="text-2xl font-bold">
          Hi {me?.user.fullName.split(' ')[0]} — {ctx.roleName} dashboard
        </h1>
      </div>
      <Card>
        <p className="font-semibold">This dashboard is coming in stage 2.</p>
        <p className="mt-1 text-slate-500">
          Login, roles and the switcher already work for every account. Use the switcher at the top to try another role,
          or log in as <strong>Ali (Employee)</strong> to see the finished employee dashboard.
        </p>
      </Card>
    </div>
  )
}
