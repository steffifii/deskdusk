// UI checks from the final pre-demo round: app name, scroll-to-top, part refund validation, calendar lanes.
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import { auth, bookings, rooms } from '../api'
import { DEMO_ACCOUNTS } from '../api/auth'
import { addDays, sgToday } from '../lib/time'
import { SessionProvider } from '../session/SessionContext'

const WAIT = { timeout: 8000 }

function renderAt(path: string) {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[path]}>
        <SessionProvider>
          <App />
        </SessionProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

beforeEach(async () => {
  localStorage.clear()
  await auth.resetDemoData()
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('app name', () => {
  it('says DeskDusk, not the old "Workspace App" name', async () => {
    renderAt('/login')
    expect((await screen.findAllByText('DeskDusk', undefined, WAIT)).length).toBeGreaterThan(0)
    expect(document.body.textContent).not.toMatch(/workspace app/i)
    expect(DEMO_ACCOUNTS.map((a) => a.email + a.description).join(' ')).not.toMatch(/workspace/i)
  })
})

describe('page changes', () => {
  it('a new page starts at the top', async () => {
    const scroll = vi.spyOn(window, 'scrollTo')
    await auth.loginAsDemo('ali@acme.test')
    renderAt('/employee/home')
    await screen.findByRole('heading', { name: /Good (morning|afternoon|evening), Ali/ }, WAIT)
    scroll.mockClear()
    fireEvent.click(screen.getAllByRole('link', { name: 'Bookings' })[0])
    await screen.findByRole('heading', { name: 'My bookings' }, WAIT)
    expect(scroll).toHaveBeenCalled()
  })
})

describe('part refund', () => {
  it('explains an amount that is too high instead of just disabling the button', async () => {
    await auth.loginAsDemo('admin@deskdusk.test')
    renderAt('/admin/refunds')
    fireEvent.click((await screen.findAllByRole('button', { name: 'Approve part' }, WAIT))[0])
    const sheet = await screen.findByRole('dialog', undefined, WAIT)
    fireEvent.change(within(sheet).getByLabelText(/Amount to refund/), { target: { value: '999' } })
    expect(within(sheet).getByText(/A part refund must be less than/)).toBeTruthy()
    const button = within(sheet).getByRole('button', { name: 'Refund' }) as HTMLButtonElement
    expect(button.disabled).toBe(true)
  })
})

describe('admin calendar', () => {
  it('shows overlapping seat bookings side by side, with "1 seat" in the singular', async () => {
    const me = await auth.loginAsDemo('ali@acme.test')
    const orgId = me.contexts.find((c) => c.orgName === 'Acme')!.orgId!
    const day = addDays(sgToday(), 1)
    const hotDesk = (await rooms.listRooms()).find((r) => r.name === 'Hot Desk Zone')!
    // overlaps Beta Co's 15 seats from 9 am to 5 pm in the seed
    await bookings.createBooking({ orgId, roomId: hotDesk.id, start: `${day}T10:00:00+08:00`, end: `${day}T11:00:00+08:00`, scope: 'seats', seatCount: 1 })
    await auth.loginAsDemo('admin@deskdusk.test')
    renderAt('/admin/calendar')
    fireEvent.click(await screen.findByRole('button', { name: 'Next day' }, WAIT))
    const block = await screen.findByText('1 seat', undefined, WAIT)
    const lane = block.closest('[title]') as HTMLElement
    expect(lane.style.top).toBe('calc(50% + 4px)') // second of two lanes
  })
})
