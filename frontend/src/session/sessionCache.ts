import { notifyManager, type QueryClient } from '@tanstack/react-query'
import { qk } from '../api/hooks'
import type { Me } from '../types/api'

/**
 * TanStack Query tells the screen about new data a moment later. Wait for that before navigating: otherwise the
 * next page's guard still sees the old session and sends the user back.
 */
function sessionShown(): Promise<void> {
  return new Promise((resolve) => notifyManager.schedule(resolve))
}

/**
 * Puts a new session (or null = logged out) into the query cache so the UI updates at once.
 *
 * Don't call queryClient.clear() here. It deletes the ['me'] query object that
 * SessionProvider's useQuery is subscribed to. A later setQueryData then creates a new
 * query that nobody is watching, so the UI only catches up after a page refresh.
 * Instead, remove the previous user's other cached data and update ['me'] in place.
 */
export async function applySession(qc: QueryClient, me: Me | null): Promise<void> {
  qc.removeQueries({ predicate: (q) => q.queryKey[0] !== qk.me[0] })
  qc.setQueryData(qk.me, me)
  await sessionShown()
}

/** Switching role/company/centre: same user, so keep their cached data and just update ['me']. */
export async function applySwitch(qc: QueryClient, me: Me): Promise<void> {
  qc.setQueryData(qk.me, me)
  await sessionShown()
}
