// Talks to the Spring Boot server: adds the login token and turns every failure into an ApiError.
import { ApiError } from '../error'

const BASE = (import.meta.env.VITE_API_URL ?? 'http://localhost:8080').replace(/\/$/, '') + '/api'
const TOKEN_KEY = 'deskdusk.token'
/** Sent to the window when the server no longer accepts our login (expired, or the password changed). */
export const LOGGED_OUT = 'deskdusk:logged-out'

export const getToken = () => localStorage.getItem(TOKEN_KEY)
export function setToken(token: string | null): void {
  if (token) localStorage.setItem(TOKEN_KEY, token)
  else localStorage.removeItem(TOKEN_KEY)
  unanswered.clear()
}

export async function call<T>(method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, body?: unknown): Promise<T> {
  const token = getToken()
  const headers: Record<string, string> = {}
  if (token) headers.Authorization = `Bearer ${token}`
  if (body !== undefined) headers['Content-Type'] = 'application/json'

  let status: number
  let text: string
  try {
    // a sleeping server can need half a minute to wake up
    const res = await fetch(BASE + path, { method, headers, body: JSON.stringify(body), signal: AbortSignal.timeout(60_000) })
    status = res.status
    text = await res.text()
  } catch {
    throw new ApiError("Can't reach DeskDusk. Check your connection and try again.", 0, 'offline')
  }
  let data: unknown
  try {
    data = text ? JSON.parse(text) : undefined
  } catch {
    throw new ApiError('Something went wrong. Please try again.', status >= 400 ? status : 502, 'internal')
  }
  if (status < 400) return data as T

  const error = (data ?? {}) as { message?: string; code?: string }
  // an answer to an old request must not end a newer login
  if (status === 401 && error.code === 'unauthenticated' && token && getToken() === token) {
    setToken(null)
    window.dispatchEvent(new Event(LOGGED_OUT))
  }
  throw new ApiError(error.message ?? 'Something went wrong. Please try again.', status, error.code ?? 'internal')
}

const unanswered = new Map<string, string>()

/**
 * For requests that take money. If the answer got lost, pressing the button again sends the same request id, so the
 * server returns the first booking or order instead of charging twice. A clear answer (yes or no) ends that.
 */
export async function payOnce<T>(path: string, body: object): Promise<T> {
  const key = path + JSON.stringify(body)
  const clientRequestId = unanswered.get(key) ?? crypto.randomUUID()
  unanswered.set(key, clientRequestId)
  try {
    const result = await call<T>('POST', path, { ...body, clientRequestId })
    unanswered.delete(key)
    return result
  } catch (e) {
    if (e instanceof ApiError && e.status >= 400 && e.status < 500) unanswered.delete(key)
    throw e
  }
}
