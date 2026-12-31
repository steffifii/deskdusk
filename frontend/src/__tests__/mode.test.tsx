// The light / dark switch at the top right: flips the whole app and is remembered.
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import App from '../App'
import { auth } from '../api'
import { SessionProvider } from '../session/SessionContext'

const WAIT = { timeout: 8000 }

function renderAt(path: string) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[path]}>
        <SessionProvider>
          <App />
        </SessionProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

const shellSide = () => document.querySelector('.sky-theme[data-side]')?.getAttribute('data-side')

beforeEach(async () => {
  localStorage.clear()
  await auth.resetDemoData()
})
afterEach(cleanup)

describe('light / dark switch', () => {
  it('starts from the account, flips the whole app, and remembers the choice', async () => {
    renderAt('/login')
    fireEvent.click(await screen.findByRole('button', { name: /Ali Rahman/ }, WAIT))
    await screen.findByRole('heading', { name: /Ali/ }, WAIT)

    // a company employee starts in light (day)
    const [toggle] = await screen.findAllByRole('switch', { name: 'Dark mode' }, WAIT)
    expect(toggle.getAttribute('aria-checked')).toBe('false')
    expect(shellSide()).toBe('day')

    fireEvent.click(toggle)
    expect(screen.getAllByRole('switch', { name: 'Dark mode' })[0].getAttribute('aria-checked')).toBe('true')
    expect(shellSide()).toBe('dusk')
    expect(document.body.dataset.side).toBe('dusk') // sheets follow too
    // the colour follows the account, not the mode: an office stays blue at night
    expect(document.querySelector('.sky-theme[data-side]')?.getAttribute('data-accent')).toBe('blue')

    // after a reload it stays dark
    cleanup()
    renderAt('/employee/home')
    await screen.findByRole('heading', { name: /Ali/ }, WAIT)
    expect(shellSide()).toBe('dusk')
    expect(screen.getAllByRole('switch', { name: 'Dark mode' })[0].getAttribute('aria-checked')).toBe('true')
  })
})
