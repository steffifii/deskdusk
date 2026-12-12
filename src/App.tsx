import { Navigate, Route, Routes } from 'react-router'
import { AppShell } from './components/AppShell'
import { FullScreenLoader } from './components/ui'
import { useSession } from './session/SessionContext'
import type { AppContextOption } from './types/api'
import LoginPage from './pages/LoginPage'
import ChooseContextPage from './pages/ChooseContextPage'
import ComingSoonPage from './pages/ComingSoonPage'
import EmployeeHomePage from './pages/employee/HomePage'
import BookRoomPage from './pages/employee/BookRoomPage'
import MyBookingsPage from './pages/employee/MyBookingsPage'
import PantryPage from './pages/employee/PantryPage'
import WalletPage from './pages/employee/WalletPage'
import TopUpPage from './pages/employee/TopUpPage'

/** Guards a role's section: must be logged in and working as that role. */
function RoleRoute({ role }: { role: AppContextOption['roleCode'] }) {
  const { status, active } = useSession()
  if (status === 'loading') return <FullScreenLoader />
  if (status === 'anonymous') return <Navigate to="/login" replace />
  if (!active) return <Navigate to="/choose" replace />
  if (active.roleCode !== role) return <Navigate to={active.dashboardRoute} replace />
  return <AppShell />
}

function RootRedirect() {
  const { status, active } = useSession()
  if (status === 'loading') return <FullScreenLoader />
  if (status === 'anonymous') return <Navigate to="/login" replace />
  return <Navigate to={active ? active.dashboardRoute : '/choose'} replace />
}

const comingSoon: [string, AppContextOption['roleCode']][] = [
  ['/manager', 'manager'],
  ['/teacher', 'teacher'],
  ['/student', 'student'],
  ['/centre', 'centre_admin'],
  ['/admin', 'platform_admin'],
]

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/choose" element={<ChooseContextPage />} />

      <Route path="/employee" element={<RoleRoute role="employee" />}>
        <Route index element={<Navigate to="home" replace />} />
        <Route path="home" element={<EmployeeHomePage />} />
        <Route path="book" element={<BookRoomPage />} />
        <Route path="bookings" element={<MyBookingsPage />} />
        <Route path="pantry" element={<PantryPage />} />
        <Route path="wallet" element={<WalletPage />} />
        <Route path="topup" element={<TopUpPage />} />
      </Route>

      {comingSoon.map(([path, role]) => (
        <Route key={path} path={path} element={<RoleRoute role={role} />}>
          <Route index element={<Navigate to="home" replace />} />
          <Route path="home" element={<ComingSoonPage />} />
        </Route>
      ))}

      <Route path="*" element={<RootRedirect />} />
    </Routes>
  )
}
