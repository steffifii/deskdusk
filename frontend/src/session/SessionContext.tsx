import { createContext, useContext, useEffect, useMemo, type ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { auth } from '../api'
import { LOGGED_OUT } from '../api/http/client'
import { qk } from '../api/hooks'
import { Button, ErrorBanner } from '../components/ui'
import type { AppContextOption, Me } from '../types/api'
import { applySession, applySwitch } from './sessionCache'

interface Session {
  status: 'loading' | 'anonymous' | 'authenticated'
  me: Me | null
  /** The role + company/centre the user is currently working as. */
  active: AppContextOption | null
  login: (email: string, password: string) => Promise<Me>
  /** One-tap demo login, no password. */
  loginAsDemo: (email: string) => Promise<Me>
  logout: () => Promise<void>
  switchTo: (key: string) => Promise<Me>
  switching: boolean
}

const SessionCtx = createContext<Session | null>(null)

export function SessionProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient()
  const meQuery = useQuery({ queryKey: qk.me, queryFn: auth.getMe, staleTime: Infinity })

  // the server ended this login (8 hours are over, or the password changed)
  useEffect(() => {
    const loggedOut = () => void applySession(qc, null)
    window.addEventListener(LOGGED_OUT, loggedOut)
    return () => window.removeEventListener(LOGGED_OUT, loggedOut)
  }, [qc])

  const switchMutation = useMutation({
    mutationFn: auth.setActiveContext,
    onSuccess: (me) => applySwitch(qc, me),
  })
  const switchAsync = switchMutation.mutateAsync

  const value = useMemo<Session>(() => {
    const me = meQuery.data ?? null
    return {
      status: meQuery.isPending ? 'loading' : me ? 'authenticated' : 'anonymous',
      me,
      active: me?.contexts.find((c) => c.key === me.activeContextKey) ?? null,
      login: async (email, password) => {
        const result = await auth.login(email, password)
        await applySession(qc, result)
        return result
      },
      loginAsDemo: async (email) => {
        const result = await auth.loginAsDemo(email)
        await applySession(qc, result)
        return result
      },
      logout: async () => {
        await auth.logout()
        await applySession(qc, null)
      },
      switchTo: (key) => switchAsync(key),
      switching: switchMutation.isPending,
    }
  }, [meQuery.data, meQuery.isPending, qc, switchAsync, switchMutation.isPending])

  // no connection is not the same as logged out
  if (meQuery.isError && !meQuery.data) {
    return (
      <div className="mx-auto grid min-h-dvh max-w-sm content-center gap-4 px-4">
        <ErrorBanner error={meQuery.error} />
        <Button onClick={() => meQuery.refetch()} loading={meQuery.isFetching}>
          Try again
        </Button>
      </div>
    )
  }
  return <SessionCtx.Provider value={value}>{children}</SessionCtx.Provider>
}

export function useSession(): Session {
  const s = useContext(SessionCtx)
  if (!s) throw new Error('useSession must be used inside <SessionProvider>')
  return s
}

/** For pages that only render inside a role layout: the active context is guaranteed. */
export function useActiveContext(): AppContextOption {
  const { active } = useSession()
  if (!active) throw new Error('No active context')
  return active
}
