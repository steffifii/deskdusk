// Renders the real app and clicks through login, switching and logout for every
// demo account in ONE continuous session — no page reloads — so the UI must update by itself.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, useLocation } from 'react-router'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import App from '../App'
import { DEMO_ACCOUNTS } from '../api/auth'
import { SessionProvider } from '../session/SessionContext'

const WAIT = { timeout: 5000 }

function PathProbe() {
  return <output data-testid="path">{useLocation().pathname}</output>
}

const path = () => screen.getByTestId('path').textContent
async function waitForPath(expected: string) {
  await screen.findByText(expected, { selector: 'output' }, WAIT)
}

async function logout() {
  fireEvent.click(screen.getAllByRole('button', { name: /log out/i })[0])
  await waitForPath('/login')
  await screen.findByText('Demo accounts', undefined, WAIT)
}

async function clickDemo(fullName: string) {
  fireEvent.click(await screen.findByRole('button', { name: new RegExp(fullName) }, WAIT))
}

/** Opens the switcher sheet and picks another place; checks the page updates in place. */
async function switchTo(orgName: string, route: string) {
  fireEvent.click(screen.getAllByRole('button', { name: /switch role, company or centre/i })[0])
  const sheet = await screen.findByRole('dialog', undefined, WAIT)
  fireEvent.click(within(sheet).getByRole('button', { name: new RegExp(`^${orgName}`) }))
  await waitFor(() => expect(screen.getByTestId('active-org').textContent).toBe(orgName), WAIT)
  expect(path()).toBe(route)
}

describe('session updates without a page refresh', () => {
  beforeAll(() => {
    localStorage.clear()
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/login']}>
          <SessionProvider>
            <App />
            <PathProbe />
          </SessionProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    )
  })
  afterAll(cleanup)

  it('starts on the login screen', async () => {
    await screen.findByText('Demo accounts', undefined, WAIT)
    expect(path()).toBe('/login')
  })

  const single: Record<string, { route: string; shows: RegExp }> = {
    'Ali Rahman': { route: '/employee/home', shows: /Good (morning|afternoon|evening), Ali/ },
    'Siti Nurhaliza': { route: '/employee/home', shows: /Good (morning|afternoon|evening), Siti/ },
    'Ben Lim': { route: '/employee/home', shows: /Good (morning|afternoon|evening), Ben/ },
    'Lina Ong': { route: '/teacher/home', shows: /Good (morning|afternoon|evening), Lina/ },
    'Zoe Chen': { route: '/student/home', shows: /Good (morning|afternoon|evening), Zoe/ },
    'Grace Ho': { route: '/centre/home', shows: /Good (morning|afternoon|evening), Grace/ },
    'Sam Lee': { route: '/admin/home', shows: /Good (morning|afternoon|evening), Sam/ },
  }
  const multi: Record<string, { first: string; second: string; route: string }> = {
    'Mei Tan': { first: 'Acme', second: 'Beta Co', route: '/manager/home' },
    'Raj Kumar': { first: 'Bright Tuition', second: 'Star Academy', route: '/teacher/home' },
  }

  for (const account of DEMO_ACCOUNTS) {
    it(`${account.fullName} (${account.label}): one-click login, switch, logout`, async () => {
      await clickDemo(account.fullName)
      const s = single[account.fullName]
      if (s) {
        await waitForPath(s.route)
        await screen.findByRole('heading', { name: s.shows }, WAIT)
      } else {
        const m = multi[account.fullName]
        // several places -> the switcher opens straight away
        await waitForPath('/choose')
        await screen.findByText(/where are you working today/i, undefined, WAIT)
        fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${m.first}`) }))
        await waitForPath(m.route)
        await waitFor(() => expect(screen.getByTestId('active-org').textContent).toBe(m.first), WAIT)
        // switch both ways, instantly
        await switchTo(m.second, m.route)
        await switchTo(m.first, m.route)
      }
      await logout()
    })
  }

  it('remembers the last place used: Mei goes straight back to Acme next time', async () => {
    await clickDemo('Mei Tan')
    await waitForPath('/manager/home')
    await waitFor(() => expect(screen.getByTestId('active-org').textContent).toBe('Acme'), WAIT)
    await switchTo('Beta Co', '/manager/home')
    await logout()
    await clickDemo('Mei Tan')
    await waitForPath('/manager/home')
    await waitFor(() => expect(screen.getByTestId('active-org').textContent).toBe('Beta Co'), WAIT)
    await logout()
  })

  it('employee pages load data for the new user after switching accounts (no stale cache)', async () => {
    await clickDemo('Ali Rahman')
    await waitForPath('/employee/home')
    await screen.findByText('S$83.90', undefined, WAIT)
    await logout()
    await act(async () => {})
  })
})
