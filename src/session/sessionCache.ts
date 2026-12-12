import type { QueryClient } from '@tanstack/react-query'
import { qk } from '../api/hooks'
import type { Me } from '../types/api'

/**
 * Puts a new session (or null = logged out) into the query cache so the UI updates at once.
 *
 * Don't call queryClient.clear() here. It deletes the ['me'] query object that
 * SessionProvider's useQuery is subscribed to. A later setQueryData then creates a new
 * query that nobody is watching, so the UI only catches up after a page refresh.
 * Instead, remove the previous user's other cached data and update ['me'] in place.
 */
export function applySession(qc: QueryClient, me: Me | null): void {
  qc.removeQueries({ predicate: (q) => q.queryKey[0] !== qk.me[0] })
  qc.setQueryData(qk.me, me)
}

/** Switching role/company/centre: same user, so keep their cached data and just update ['me']. */
export function applySwitch(qc: QueryClient, me: Me): void {
  qc.setQueryData(qk.me, me)
}
