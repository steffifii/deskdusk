import { AndroidBack } from './lib/androidBack'
import { Navigate, Route, Routes } from 'react-router'
import { SERVER } from './api/mode'
import { AppShell } from './components/AppShell'
import { FullScreenLoader } from './components/ui'
import { useSession } from './session/SessionContext'
import type { AppContextOption } from './types/api'
import LoginPage from './pages/LoginPage'
import ChooseContextPage from './pages/ChooseContextPage'
import SetPasswordPage from './pages/SetPasswordPage'
import TopupReturnPage from './pages/TopupReturnPage'
// employee (reused by managers and teachers)
import EmployeeHomePage from './pages/employee/HomePage'
import BookRoomPage from './pages/employee/BookRoomPage'
import MyBookingsPage from './pages/employee/MyBookingsPage'
import PantryPage from './pages/employee/PantryPage'
import WalletPage from './pages/employee/WalletPage'
import TopUpPage from './pages/employee/TopUpPage'
// manager
import ManagerHomePage from './pages/manager/ManagerHomePage'
import TeamPage from './pages/manager/TeamPage'
import CompanyWalletPage from './pages/manager/CompanyWalletPage'
// teacher
import TeacherHomePage from './pages/teacher/TeacherHomePage'
import ClassesPage from './pages/teacher/ClassesPage'
import IncomePage from './pages/teacher/IncomePage'
// student
import TimetablePage from './pages/student/TimetablePage'
import StudentClassesPage from './pages/student/StudentClassesPage'
// centre admin
import { CentreClassesPage, CentreHomePage, CentreStudentsPage, CentreTeachersPage } from './pages/centre/CentrePages'
// platform admin
import AdminHomePage from './pages/admin/AdminHomePage'
import CalendarPage from './pages/admin/CalendarPage'
import RefundsPage from './pages/admin/RefundsPage'
import RevenueSettingsPage from './pages/admin/RevenueSettingsPage'
import SettlementsPage from './pages/admin/SettlementsPage'
import RoomsPage from './pages/admin/RoomsPage'
import PantryAdminPage from './pages/admin/PantryAdminPage'
import TopupsPage from './pages/admin/TopupsPage'
import OrganisationsPage from './pages/admin/OrganisationsPage'
import PeoplePage from './pages/admin/PeoplePage'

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

/** Pages every company member gets (employees and managers). */
function companyPages() {
  return (
    <>
      <Route path="book" element={<BookRoomPage />} />
      <Route path="bookings" element={<MyBookingsPage />} />
      <Route path="pantry" element={<PantryPage />} />
      <Route path="wallet" element={<WalletPage />} />
      <Route path="topup" element={<TopUpPage />} />
    </>
  )
}

export default function App() {
  return (
    <>
    <AndroidBack />
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/choose" element={<ChooseContextPage />} />
      {SERVER && <Route path="/set-password" element={<SetPasswordPage />} />}
      {SERVER && <Route path="/topup/:id" element={<TopupReturnPage />} />}

      <Route path="/employee" element={<RoleRoute role="employee" />}>
        <Route index element={<Navigate to="home" replace />} />
        <Route path="home" element={<EmployeeHomePage />} />
        {companyPages()}
      </Route>

      <Route path="/manager" element={<RoleRoute role="manager" />}>
        <Route index element={<Navigate to="home" replace />} />
        <Route path="home" element={<ManagerHomePage />} />
        <Route path="team" element={<TeamPage />} />
        <Route path="company" element={<CompanyWalletPage />} />
        {companyPages()}
      </Route>

      <Route path="/teacher" element={<RoleRoute role="teacher" />}>
        <Route index element={<Navigate to="home" replace />} />
        <Route path="home" element={<TeacherHomePage />} />
        <Route path="classes" element={<ClassesPage />} />
        <Route path="book" element={<BookRoomPage forClass />} />
        <Route path="bookings" element={<MyBookingsPage />} />
        <Route path="income" element={<IncomePage />} />
        <Route path="wallet" element={<WalletPage />} />
        <Route path="topup" element={<TopUpPage />} />
      </Route>

      <Route path="/student" element={<RoleRoute role="student" />}>
        <Route index element={<Navigate to="home" replace />} />
        <Route path="home" element={<TimetablePage />} />
        <Route path="classes" element={<StudentClassesPage />} />
      </Route>

      <Route path="/centre" element={<RoleRoute role="centre_admin" />}>
        <Route index element={<Navigate to="home" replace />} />
        <Route path="home" element={<CentreHomePage />} />
        <Route path="teachers" element={<CentreTeachersPage />} />
        <Route path="classes" element={<CentreClassesPage />} />
        <Route path="students" element={<CentreStudentsPage />} />
      </Route>

      <Route path="/admin" element={<RoleRoute role="platform_admin" />}>
        <Route index element={<Navigate to="home" replace />} />
        <Route path="home" element={<AdminHomePage />} />
        <Route path="calendar" element={<CalendarPage />} />
        <Route path="refunds" element={<RefundsPage />} />
        <Route path="revenue" element={<RevenueSettingsPage />} />
        <Route path="settlements" element={<SettlementsPage />} />
        <Route path="rooms" element={<RoomsPage />} />
        <Route path="pantry" element={<PantryAdminPage />} />
        <Route path="topups" element={<TopupsPage />} />
        {SERVER && <Route path="organisations" element={<OrganisationsPage />} />}
        {SERVER && <Route path="people" element={<PeoplePage />} />}
      </Route>

      <Route path="*" element={<RootRedirect />} />
    </Routes>
    </>
  )
}
