// The Android app's Back button (window.deskduskBack, called by MainActivity.java): false = Android closes the app.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router'
import { afterEach, beforeEach, expect, it } from 'vitest'
import App from '../App'
import { auth } from '../api'
import { SessionProvider } from '../session/SessionContext'

const WAIT = { timeout: 8000 }

function Path() {
  return <output data-testid="path">{useLocation().pathname}</output>
}
const at = (path: string) => waitFor(() => expect(screen.getByTestId('path').textContent).toBe(path), WAIT)
function start(entries: string[]) {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={entries}>
        <SessionProvider>
          <App />
          <Path />
        </SessionProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}
function press() {
  let handled!: boolean
  act(() => {
    handled = window.deskduskBack!()
  })
  return handled
}
const tab = (name: string) => fireEvent.click(document.querySelector('nav.fixed')!.querySelectorAll('a')[[...document.querySelectorAll('nav.fixed a')].findIndex((a) => a.textContent === name)])
const logIn = async (name: RegExp) => fireEvent.click(await screen.findByRole('button', { name }, WAIT))
const greeted = (first: string) => screen.findByRole('heading', { name: new RegExp(`, ${first}`) }, WAIT)

beforeEach(async () => {
  localStorage.clear()
  await auth.resetDemoData()
  window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList
})
afterEach(cleanup)

it('goes back page by page, then closes the app on Home', async () => {
  start(['/login'])
  await screen.findByRole('button', { name: /Ali Rahman/ }, WAIT)
  expect(press()).toBe(false) // the login page
  await logIn(/Ali Rahman/)
  await greeted('Ali')
  expect(press()).toBe(false)
  tab('Pantry')
  tab('Wallet')
  await at('/employee/wallet')
  expect(press()).toBe(true)
  await at('/employee/pantry')
  expect(press()).toBe(true)
  await at('/employee/home')
  expect(press()).toBe(false)
}, 30000)

it('after logging out, never returns to a page of the previous account, even one with the same role', async () => {
  start(['/login'])
  await logIn(/Ali Rahman/)
  await greeted('Ali')
  tab('Pantry')
  tab('Wallet')
  fireEvent.click(screen.getAllByRole('button', { name: 'Log out' })[0])
  await at('/login')
  expect(press()).toBe(false)
  await at('/login')
  await logIn(/Siti/)
  await greeted('Siti')
  expect(press()).toBe(false)
  tab('Bookings')
  expect(press()).toBe(true)
  await at('/employee/home')
  await greeted('Siti')
  expect(press()).toBe(false)
}, 30000)

it('goes Home when there is no earlier page, and closes the app from the other Home pages too', async () => {
  await auth.loginAsDemo('grace@brighttuition.test')
  start(['/centre/students'])
  await screen.findByRole('heading', { name: 'Students' }, WAIT)
  expect(press()).toBe(true)
  await at('/centre/home')
  expect(press()).toBe(false)
}, 30000)

it('two quick presses are one step, and an open sheet closes before the page changes', async () => {
  await auth.loginAsDemo('ali@acme.test')
  start(['/employee/home'])
  await greeted('Ali')
  tab('Book')
  tab('Pantry')
  tab('Wallet')
  fireEvent.click(screen.getAllByRole('button', { name: 'Account' })[0])
  await screen.findByRole('dialog', { name: 'Account' })
  expect(press()).toBe(true)
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  await at('/employee/wallet')
  act(() => {
    expect(window.deskduskBack!()).toBe(true)
    expect(window.deskduskBack!()).toBe(true)
  })
  await at('/employee/pantry')
}, 30000)

it('starts again after switching role or centre', async () => {
  const me = await auth.loginAsDemo('raj@tutors.test')
  await auth.setActiveContext(me.contexts.find((c) => c.orgName === 'Bright Tuition')!.key)
  start(['/teacher/home'])
  await greeted('Raj')
  tab('Income')
  await at('/teacher/income')
  fireEvent.click(screen.getAllByRole('button', { name: /^Switch role/ })[0])
  fireEvent.click(await screen.findByRole('button', { name: /Star Academy/ }, WAIT))
  await at('/teacher/home')
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull(), WAIT)
  expect(press()).toBe(false)
  tab('Wallet')
  expect(press()).toBe(true)
  await at('/teacher/home')
}, 30000)
