// The side menu on phones: every page of every role, Back, the keyboard and the scroll lock.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, useLocation, useNavigate } from 'react-router'
import { afterEach, beforeEach, expect, it } from 'vitest'
import App from '../App'
import { auth } from '../api'
import { SessionProvider } from '../session/SessionContext'

const WAIT = { timeout: 8000 }
let back: () => void

function Probe() {
  const navigate = useNavigate()
  back = () => navigate(-1)
  return <output data-testid="path">{useLocation().pathname}</output>
}

async function start(email: string, path: string, org?: string) {
  const me = await auth.loginAsDemo(email)
  if (org) await auth.setActiveContext(me.contexts.find((c) => c.orgName === org)!.key)
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={['/start', path]} initialIndex={1}>
        <SessionProvider>
          <App />
          <Probe />
        </SessionProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  )
  await screen.findByRole('button', { name: 'Menu' }, WAIT)
}
const openMenu = () => {
  fireEvent.click(screen.getByRole('button', { name: 'Menu' }))
  return screen.findByRole('dialog', { name: 'Menu' }, WAIT)
}
const closed = () => waitFor(() => expect(screen.queryByRole('dialog', { name: 'Menu' })).toBeNull(), WAIT)
const path = () => screen.getByTestId('path').textContent

beforeEach(async () => {
  // the test window counts as a laptop, where the menu closes itself; pretend it is a phone
  window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList
  localStorage.clear()
  await auth.resetDemoData()
})
afterEach(cleanup)

const ROLES: [string, string, string | undefined, string[]][] = [
  ['ali@acme.test', '/employee', undefined, ['home', 'book', 'bookings', 'pantry', 'wallet']],
  ['mei@acme.test', '/manager', 'Acme', ['home', 'book', 'bookings', 'team', 'wallet', 'pantry', 'company']],
  ['raj@tutors.test', '/teacher', 'Bright Tuition', ['home', 'classes', 'book', 'income', 'wallet', 'bookings']],
  ['zoe@students.test', '/student', undefined, ['home', 'classes']],
  ['grace@brighttuition.test', '/centre', undefined, ['home', 'teachers', 'classes', 'students']],
  ['admin@deskdusk.test', '/admin', undefined, ['home', 'calendar', 'refunds', 'revenue', 'settlements', 'rooms', 'pantry', 'topups']],
]
it.each(ROLES)('%s reaches every page of the role from the menu, and only those', async (email, base, org, pages) => {
  await start(email, `${base}/home`, org)
  for (const page of pages) {
    const menu = await openMenu()
    expect(within(menu).getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(pages.map((p) => `${base}/${p}`))
    fireEvent.click(within(menu).getAllByRole('link').find((a) => a.getAttribute('href') === `${base}/${page}`)!)
    await closed()
    expect(path()).toBe(`${base}/${page}`)
    const again = await openMenu()
    expect(again.querySelector('[aria-current="page"]')?.getAttribute('href')).toBe(`${base}/${page}`)
    fireEvent.click(within(again).getByRole('button', { name: 'Close menu' }))
    await closed()
  }
}, 60000)

it('Back closes the menu and stays on the page, also from the Android app', async () => {
  await start('ali@acme.test', '/employee/wallet')
  await openMenu()
  act(() => back())
  await closed()
  expect(path()).toBe('/employee/wallet')

  expect(window.deskduskBack).toBeUndefined() // closed: Android does what it always did
  await openMenu()
  act(() => {
    expect(window.deskduskBack!()).toBe(true)
    window.deskduskBack!() // a second quick press must not leave the page
  })
  await closed()
  expect(path()).toBe('/employee/wallet')

  // after choosing a page, Back goes to the page before, not to an open menu
  fireEvent.click(within(await openMenu()).getByRole('link', { name: 'Pantry' }))
  await closed()
  act(() => back())
  await waitFor(() => expect(path()).toBe('/employee/wallet'))
  await closed()
}, 30000)

it('locks the page behind it, and gives the scrolling and the focus back', async () => {
  await start('raj@tutors.test', '/teacher/home', 'Bright Tuition')
  const button = screen.getByRole('button', { name: 'Menu' })
  const menu = await openMenu()
  expect(document.body.style.overflow).toBe('hidden')
  expect(button.closest('[inert]')).not.toBeNull()
  expect(document.activeElement).toBe(within(menu).getByRole('button', { name: 'Close menu' }))
  fireEvent.keyDown(window, { key: 'Escape' })
  await closed()
  expect(document.body.style.overflow).toBe('')
  expect(button.closest('[inert]')).toBeNull()
  expect(document.activeElement).toBe(button)

  // the switcher opens its usual sheet, and the page scrolls again after that too
  fireEvent.click(within(await openMenu()).getByRole('button', { name: 'Switch role, company or centre' }))
  const sheet = await screen.findByRole('dialog', { name: 'Switch role or place' }, WAIT)
  await closed()
  expect(document.body.style.overflow).toBe('hidden')
  fireEvent.click(within(sheet).getByRole('button', { name: 'Close' }))
  await waitFor(() => expect(document.body.style.overflow).toBe(''))
}, 30000)

it('logs out from the menu', async () => {
  await start('zoe@students.test', '/student/home')
  const menu = await openMenu()
  expect(within(menu).queryByRole('button', { name: /^Switch role/ })).toBeNull() // one place only
  fireEvent.click(within(menu).getByRole('button', { name: 'Log out' }))
  await waitFor(() => expect(path()).toBe('/login'), WAIT)
  expect(document.body.style.overflow).toBe('')
}, 30000)
