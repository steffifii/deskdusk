import { basePath } from '../../components/AppShell'
import { useActiveContext } from '../../session/SessionContext'

/** "/employee" (or "/manager" when these pages are reused for managers). */
export function useBase(): string {
  return basePath(useActiveContext())
}
