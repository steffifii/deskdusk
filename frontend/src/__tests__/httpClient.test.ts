// The part that talks to the real server, with fetch replaced: tokens, errors, and never paying twice.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { LOGGED_OUT, call, getToken, payOnce, setToken } from '../api/http/client'
import { server } from '../api/http'

const answer = (status: number, body?: unknown) => new Response(body === undefined ? null : JSON.stringify(body), { status })
const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>()
const sent = (n: number) => JSON.parse(fetchMock.mock.calls[n][1].body as string)

beforeEach(() => {
  localStorage.clear()
  setToken(null)
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})

describe('talking to the server', () => {
  it('sends the login token and reads the answer', async () => {
    setToken('abc')
    fetchMock.mockResolvedValue(answer(200, { balanceCents: 5 }))
    expect(await call('GET', '/wallets/me')).toEqual({ balanceCents: 5 })
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('http://localhost:8080/api/wallets/me')
    expect(init.headers).toMatchObject({ Authorization: 'Bearer abc' })
  })

  it("shows the server's own message, and a plain one for anything unexpected", async () => {
    fetchMock.mockResolvedValueOnce(answer(402, { message: 'Not enough money.', code: 'insufficient_funds', status: 402 }))
    await expect(call('POST', '/x', {})).rejects.toMatchObject({ message: 'Not enough money.', code: 'insufficient_funds', status: 402 })
    fetchMock.mockResolvedValueOnce(new Response('<html>Bad gateway</html>', { status: 502 }))
    await expect(call('GET', '/x')).rejects.toMatchObject({ message: 'Something went wrong. Please try again.', status: 502 })
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    await expect(call('GET', '/x')).rejects.toMatchObject({ status: 0, code: 'offline' })
  })

  it('logs out when the login has ended, but not for a wrong password or an old request', async () => {
    const loggedOut = vi.fn()
    window.addEventListener(LOGGED_OUT, loggedOut)
    setToken('one')
    fetchMock.mockResolvedValueOnce(answer(401, { code: 'invalid_credentials', message: 'Wrong' }))
    await expect(call('POST', '/auth/login', {})).rejects.toBeTruthy()
    expect(getToken()).toBe('one')

    // someone logs in again while an old request is still on its way
    let finish!: (r: Response) => void
    fetchMock.mockReturnValueOnce(new Promise((r) => (finish = r)))
    const old = call('GET', '/x')
    setToken('two')
    finish(answer(401, { code: 'unauthenticated' }))
    await expect(old).rejects.toBeTruthy()
    expect(getToken()).toBe('two')
    expect(loggedOut).not.toHaveBeenCalled()

    fetchMock.mockResolvedValueOnce(answer(401, { code: 'unauthenticated' }))
    await expect(call('GET', '/x')).rejects.toBeTruthy()
    expect(getToken()).toBeNull()
    expect(loggedOut).toHaveBeenCalledTimes(1)
  })

  it('has no demo buttons when the server has no demo data, and says so when it is offline', async () => {
    fetchMock.mockResolvedValueOnce(answer(401, { code: 'unauthenticated' }))
    expect(await server.auth.listDemoAccounts()).toEqual([])
    fetchMock.mockRejectedValueOnce(new TypeError())
    await expect(server.auth.listDemoAccounts()).rejects.toMatchObject({ code: 'offline' })
  })
})

describe('paying', () => {
  const body = { lines: [{ itemId: 'kopi', qty: 1 }] }

  it('keeps the same request id until the server has answered', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError()) // the answer got lost
    fetchMock.mockResolvedValueOnce(answer(503, {})) // the server was restarting
    fetchMock.mockImplementation(async () => answer(201, { ok: true }))
    await expect(payOnce('/pantry/orders', body)).rejects.toBeTruthy()
    await expect(payOnce('/pantry/orders', body)).rejects.toBeTruthy()
    await payOnce('/pantry/orders', body)
    expect(sent(1).clientRequestId).toBe(sent(0).clientRequestId)
    expect(sent(2).clientRequestId).toBe(sent(0).clientRequestId)
    // buying the same thing again on purpose is a new order
    await payOnce('/pantry/orders', body)
    expect(sent(3).clientRequestId).not.toBe(sent(0).clientRequestId)
  })

  it('starts fresh after a clear no, for a different order, and for another person', async () => {
    fetchMock.mockResolvedValueOnce(answer(402, { code: 'insufficient_funds' }))
    fetchMock.mockImplementation(async () => {
      throw new TypeError()
    })
    const order = (b: object) => payOnce('/pantry/orders', b).catch(() => {})
    await order(body)
    await order(body)
    await order({ lines: [{ itemId: 'kopi', qty: 2 }] })
    setToken('someone else')
    await order(body)
    expect(new Set([0, 1, 2, 3].map((n) => sent(n).clientRequestId)).size).toBe(4)
  })
})
