import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, it } from 'vitest'
import App from '../App'
import { auth } from '../api'
import { SessionProvider } from '../session/SessionContext'

const WAIT = { timeout: 8000 }
// one person or more for each role
const COLOURS = {
  'Ali Rahman': 'blue', // employee
  'Mei Tan': 'blue', // manager, of two companies
  'Lina Ong': 'purple', // teacher
  'Zoe Chen': 'purple', // student
  'Grace Ho': 'orange', // centre admin
  'Sam Lee': 'orange', // platform admin
} as const

beforeEach(async () => {
  localStorage.clear()
  await auth.resetDemoData()
})
afterEach(cleanup)

it('each account keeps its own colour when people log out and in without reloading', async () => {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={['/login']}>
        <SessionProvider>
          <App />
        </SessionProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  )
  // every change between orange, purple and blue, both ways
  const people: (keyof typeof COLOURS)[] = ['Sam Lee', 'Lina Ong', 'Ali Rahman', 'Zoe Chen', 'Grace Ho', 'Mei Tan', 'Sam Lee']
  for (const [i, name] of people.entries()) {
    fireEvent.click(await screen.findByRole('button', { name: new RegExp(name) }, WAIT))
    if (name === 'Mei Tan') fireEvent.click(await screen.findByRole('button', { name: /Beta Co/ }, WAIT))
    await screen.findByRole('heading', { name: new RegExp(`, ${name.split(' ')[0]}`) }, WAIT)
    if (i === 1) fireEvent.click(screen.getAllByRole('switch', { name: 'Dark mode' })[0]) // the rest in the other mode
    const colour = COLOURS[name]
    await waitFor(() => expect(document.body.dataset.accent).toBe(colour))
    expect(document.querySelector<HTMLElement>('aside')?.dataset.accent, name).toBe(colour)
    expect(document.querySelector<HTMLElement>('.sky-theme')?.dataset.accent, name).toBe(colour)
    fireEvent.click(screen.getAllByRole('button', { name: 'Log out' })[0])
  }
}, 60000)
