// Opens every page of every dashboard (for every company/centre a user belongs to),
// waits for its data, and fails on any crash or error message.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, useLocation } from 'react-router'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import App from '../App'
import { DEMO_ACCOUNTS } from '../api/auth'
import { SessionProvider } from '../session/SessionContext'

const WAIT = { timeout: 8000 }

function PathProbe() {
  return <output data-testid="path">{useLocation().pathname}</output>
}

async function settle() {
  await waitFor(() => {
    expect(screen.queryByText('Loading…')).toBeNull()
    expect(screen.queryByLabelText('Loading')).toBeNull()
  }, WAIT)
  expect(screen.queryByRole('alert')).toBeNull()
  expect(document.querySelector('main h1')).not.toBeNull()
}

/** Click through every link in the laptop sidebar for the current role/place. */
async function visitAllPages(): Promise<string[]> {
  const sidebar = document.querySelector('aside nav') as HTMLElement
  const links = within(sidebar).getAllByRole('link')
  const visited: string[] = []
  for (const name of links.map((l) => l.textContent!)) {
    fireEvent.click(within(document.querySelector('aside nav') as HTMLElement).getByRole('link', { name }))
    await settle()
    visited.push(screen.getByTestId('path').textContent!)
  }
  return visited
}

describe('every page of every dashboard renders', () => {
  beforeAll(() => {
    localStorage.clear()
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
  })
  afterAll(cleanup)

  for (const account of DEMO_ACCOUNTS) {
    it(`${account.fullName} (${account.label})`, async () => {
      fireEvent.click(await screen.findByRole('button', { name: new RegExp(account.fullName) }, WAIT))
      await waitFor(() => expect(screen.getByTestId('path').textContent).not.toBe('/login'), WAIT)

      if (screen.getByTestId('path').textContent === '/choose') {
        const places = screen.getAllByRole('button').map((b) => b.textContent!.trim()).filter(Boolean)
        for (let i = 0; i < places.length; i++) {
          if (i === 0) fireEvent.click(screen.getAllByRole('button')[0])
          else {
            fireEvent.click(screen.getAllByRole('button', { name: /switch role, company or centre/i })[0])
            const sheet = await screen.findByRole('dialog', undefined, WAIT)
            fireEvent.click(within(sheet).getAllByRole('button').filter((b) => b.getAttribute('aria-label') !== 'Close')[i])
          }
          await waitFor(() => expect(screen.getByTestId('path').textContent).toMatch(/\/home$/), WAIT)
          await settle()
          const visited = await visitAllPages()
          expect(visited.length).toBeGreaterThan(1)
        }
      } else {
        await settle()
        const visited = await visitAllPages()
        expect(visited.length).toBeGreaterThan(1)
      }
      fireEvent.click(screen.getAllByRole('button', { name: /log out/i })[0])
      await screen.findByText('Try a demo account', undefined, WAIT)
    })
  }
})
