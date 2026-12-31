// The tab bar on phones: the bend and the stretchy highlight never hold up a tap.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router'
import { afterEach, beforeEach, expect, it } from 'vitest'
import App from '../App'
import { auth } from '../api'
import { SessionProvider } from '../session/SessionContext'

function Path() {
  return <output data-testid="path">{useLocation().pathname}</output>
}
const path = () => screen.getByTestId('path').textContent

beforeEach(async () => {
  localStorage.clear()
  await auth.resetDemoData()
})
afterEach(cleanup)

it('one tap on a tab opens the page straight away, whatever the animation is doing', async () => {
  const played: string[] = []
  Element.prototype.animate = function (_k: unknown, o?: number | KeyframeAnimationOptions) {
    played.push((o as KeyframeAnimationOptions).id!)
    return { cancel() {} } as Animation
  }
  Element.prototype.getAnimations = () => []
  try {
    await auth.loginAsDemo('ali@acme.test')
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter initialEntries={['/employee/home']}>
          <SessionProvider>
            <App />
            <Path />
          </SessionProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    )
    await screen.findByRole('heading', { name: /, Ali/ }, { timeout: 8000 })
    const bar = document.querySelector<HTMLElement>('nav.fixed')!
    for (const [name, to] of [['Pantry', 'pantry'], ['Wallet', 'wallet'], ['Book', 'book'], ['Home', 'home']]) {
      const tab = within(bar).getByRole('link', { name })
      fireEvent.pointerDown(tab)
      fireEvent.click(tab)
      expect(path()).toBe(`/employee/${to}`) // no waiting
    }
    expect(played.filter((p) => p === 'bend')).toHaveLength(4)
    expect(played.filter((p) => p === 'stretch').length).toBeGreaterThanOrEqual(1)
  } finally {
    // jsdom has neither; leave it as it was
    delete (Element.prototype as Partial<Element>).animate
    delete (Element.prototype as Partial<Element>).getAnimations
  }
}, 30000)
