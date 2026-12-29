// On a busy phone or laptop the session update can reach the screen late. Picking a centre must still open its
// dashboard: it used to open too early, and the guard sent the user back to the "choose" screen.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { notifyManager, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, useLocation } from 'react-router'
import { afterEach, beforeEach, expect, it } from 'vitest'
import App from '../App'
import { SessionProvider } from '../session/SessionContext'

const WAIT = { timeout: 8000 }
const paths: string[] = []

function PathProbe() {
  const { pathname } = useLocation()
  if (paths.at(-1) !== pathname) paths.push(pathname)
  return null
}

beforeEach(() => {
  localStorage.clear()
  paths.length = 0
  notifyManager.setScheduler((cb) => setTimeout(cb, 60))
})
afterEach(() => {
  cleanup()
  notifyManager.setScheduler((cb) => setTimeout(cb, 0))
})

it('goes straight from login to the choose screen to the dashboard when updates are slow', async () => {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={['/login']}>
        <SessionProvider>
          <App />
          <PathProbe />
        </SessionProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  )
  fireEvent.click(await screen.findByRole('button', { name: /Raj Kumar/ }, WAIT))
  fireEvent.click(await screen.findByRole('button', { name: /Bright Tuition/ }, WAIT))
  await waitFor(() => expect(document.querySelector('main h1')).not.toBeNull(), WAIT)
  expect(paths).toEqual(['/login', '/choose', '/teacher/home'])
})
