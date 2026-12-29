// Auth & "who am I" endpoints. A real backend would expose:
//   POST /auth/login, POST /auth/logout, GET /me, PUT /me/active-context
import type { User } from '../types'
import { PLATFORM_ADMIN_KEY, type AppContextOption, type DemoAccount, type Me } from '../types/api'
import { resetDb, type MockDb } from './mock/db'
import { ApiError, endpoint, getSessionUserId, nowIso, requireUser, setSessionUserId } from './mock/util'

export const DEMO_ACCOUNTS: DemoAccount[] = [
  { email: 'ali@acme.test', fullName: 'Ali Rahman', label: 'Employee', description: 'Acme · reports to Mei' },
  { email: 'siti@acme.test', fullName: 'Siti Nurhaliza', label: 'Employee', description: 'Acme · reports to Mei' },
  { email: 'ben@betaco.test', fullName: 'Ben Lim', label: 'Employee', description: 'Beta Co · reports to Mei' },
  { email: 'mei@acme.test', fullName: 'Mei Tan', label: 'Manager', description: 'Acme and Beta Co' },
  { email: 'raj@tutors.test', fullName: 'Raj Kumar', label: 'Teacher', description: 'Bright Tuition and Star Academy' },
  { email: 'lina@brighttuition.test', fullName: 'Lina Ong', label: 'Teacher', description: 'Bright Tuition' },
  { email: 'zoe@students.test', fullName: 'Zoe Chen', label: 'Student', description: 'Bright Tuition' },
  { email: 'grace@brighttuition.test', fullName: 'Grace Ho', label: 'Centre admin', description: 'Bright Tuition' },
  { email: 'admin@deskdusk.test', fullName: 'Sam Lee', label: 'Platform admin', description: 'DeskDusk staff' },
]

// The admin console isn't a membership row, so it can't live in users.last_active_membership_id.
// The mock remembers that one choice locally instead.
const ADMIN_PICK_KEY = 'deskdusk.adminContextPicked'

function contextsFor(d: MockDb, user: User): AppContextOption[] {
  const options: AppContextOption[] = []
  for (const m of d.orgMemberships) {
    if (m.userId !== user.id || !m.isActive) continue
    const org = d.organisations.find((o) => o.id === m.orgId && o.isActive)
    const role = d.roles.find((r) => r.id === m.roleId)
    if (!org || !role) continue
    options.push({
      key: m.id,
      membershipId: m.id,
      roleCode: role.code,
      roleName: role.name,
      orgId: org.id,
      orgName: org.name,
      orgType: org.orgType,
      dashboardRoute: role.dashboardRoute,
    })
  }
  options.sort((a, b) => (a.orgName ?? '').localeCompare(b.orgName ?? ''))
  if (user.isPlatformAdmin) {
    options.unshift({
      key: PLATFORM_ADMIN_KEY,
      membershipId: null,
      roleCode: 'platform_admin',
      roleName: 'Platform admin',
      orgId: null,
      orgName: 'DeskDusk',
      orgType: null,
      dashboardRoute: '/admin/home',
    })
  }
  return options
}

function toMe(d: MockDb, user: User): Me {
  const contexts = contextsFor(d, user)
  let activeContextKey: string | null = null
  if (user.lastActiveMembershipId && contexts.some((c) => c.key === user.lastActiveMembershipId)) {
    activeContextKey = user.lastActiveMembershipId
  } else if (user.isPlatformAdmin && localStorage.getItem(ADMIN_PICK_KEY) === user.id) {
    activeContextKey = PLATFORM_ADMIN_KEY
  } else if (contexts.length === 1) {
    activeContextKey = contexts[0].key
  }
  const { passwordHash: _omit, ...safeUser } = user
  void _omit
  return { user: safeUser, contexts, activeContextKey }
}

export async function listDemoAccounts(): Promise<DemoAccount[]> {
  return DEMO_ACCOUNTS
}

export function login(email: string, password: string): Promise<Me> {
  return endpoint((d) => {
    const user = d.users.find((u) => u.email.toLowerCase() === email.trim().toLowerCase())
    // Prototype: any non-empty password logs into a demo account.
    if (!user || !password) throw new ApiError('Wrong email or password.', 401, 'invalid_credentials')
    setSessionUserId(user.id)
    return toMe(d, user)
  }, 400)
}

/** Prototype only: one-tap login for the demo accounts, no password. Refuses any other email. */
export function loginAsDemo(email: string): Promise<Me> {
  return endpoint((d) => {
    if (!DEMO_ACCOUNTS.some((a) => a.email === email)) throw new ApiError('That is not a demo account.', 403, 'forbidden')
    const user = d.users.find((u) => u.email.toLowerCase() === email.toLowerCase())
    if (!user) throw new ApiError('Demo account not found. Try "Reset demo data".', 404, 'not_found')
    setSessionUserId(user.id)
    return toMe(d, user)
  }, 300)
}

export function logout(): Promise<void> {
  return endpoint(() => {
    setSessionUserId(null)
  }, 100)
}

/** Returns null when nobody is logged in. */
export function getMe(): Promise<Me | null> {
  return endpoint((d) => {
    if (!getSessionUserId()) return null
    const user = d.users.find((u) => u.id === getSessionUserId())
    if (!user) {
      setSessionUserId(null)
      return null
    }
    return toMe(d, user)
  }, 150)
}

/** Switch role / company / centre and remember it for next time. */
export function setActiveContext(key: string): Promise<Me> {
  return endpoint((d) => {
    const user = requireUser(d)
    const option = contextsFor(d, user).find((c) => c.key === key)
    if (!option) throw new ApiError("You don't have access to that.", 403, 'forbidden')
    if (option.membershipId) {
      user.lastActiveMembershipId = option.membershipId
      localStorage.removeItem(ADMIN_PICK_KEY)
    } else {
      user.lastActiveMembershipId = null
      localStorage.setItem(ADMIN_PICK_KEY, user.id)
    }
    user.updatedAt = nowIso()
    return toMe(d, user)
  }, 150)
}

/** Prototype only: restore the seed data. */
export function resetDemoData(): Promise<void> {
  return endpoint(() => {
    resetDb()
    setSessionUserId(null)
    localStorage.removeItem(ADMIN_PICK_KEY)
  }, 200)
}
