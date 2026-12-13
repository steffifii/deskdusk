// UI checks: managers get a "Pay from" choice, employees don't; the rule form starts at the centre's %.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import App from '../App'
import { admin, auth } from '../api'
import { sgToday } from '../lib/time'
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

async function openCart() {
  const kopi = (await screen.findByText('Kopi', undefined, WAIT)).closest('li') as HTMLElement
  fireEvent.click(within(kopi).getByRole('button', { name: /Add/ }))
  fireEvent.click(await screen.findByRole('button', { name: /View cart/ }))
  return screen.findByRole('dialog', undefined, WAIT)
}

beforeEach(async () => {
  localStorage.clear()
  await auth.resetDemoData()
})
afterEach(cleanup)

describe('pay from', () => {
  it('a manager can pay for pantry from the company wallet', async () => {
    const me = await auth.loginAsDemo('mei@acme.test')
    await auth.setActiveContext(me.contexts.find((c) => c.orgName === 'Acme')!.key)
    renderAt('/manager/pantry')
    const cart = await openCart()
    fireEvent.click(within(cart).getByRole('button', { name: 'Company wallet' }))
    await within(cart).findByText('Company wallet balance', undefined, WAIT)
    fireEvent.click(within(cart).getByRole('button', { name: /from company wallet/ }))
    expect(await screen.findByText(/New balance in Acme company wallet/, undefined, WAIT)).toBeTruthy()
  })

  it('an employee only ever pays from their own wallet', async () => {
    await auth.loginAsDemo('ali@acme.test')
    renderAt('/employee/pantry')
    const cart = await openCart()
    expect(within(cart).queryByRole('button', { name: 'Company wallet' })).toBeNull()
    expect(within(cart).getByRole('button', { name: /from wallet/ })).toBeTruthy()
  })
})

describe('revenue share rule form', () => {
  it("starts at the centre's current %", async () => {
    await auth.loginAsDemo('admin@workspaceapp.test')
    const bright = (await admin.listRuleTargets()).find((t) => t.orgName === 'Bright Tuition')!
    await admin.addAgreement({ orgId: bright.orgId, teacherUserId: null, classId: null, shareBps: 1750, effectiveFrom: sgToday() })
    renderAt('/admin/revenue')
    const card = (await screen.findByRole('heading', { name: 'Bright Tuition' }, WAIT)).closest('section, div') as HTMLElement
    fireEvent.click(await within(card.parentElement ?? card).findByRole('button', { name: /Change %/ }, WAIT))
    const field = (await screen.findByLabelText('Share (%)', undefined, WAIT)) as HTMLInputElement
    await waitFor(() => expect(field.value).toBe('17.5'))
  })
})
