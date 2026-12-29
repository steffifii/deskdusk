// @vitest-environment node
// Loads the demo data into a real PostgreSQL (PGlite, in memory) built from the backend's migrations.
// Fails when the mock and the database drift apart: a missing column, or demo data that breaks a rule.
import { PGlite } from '@electric-sql/pglite'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { afterEach, beforeAll, expect, it, vi } from 'vitest'
import { DEMO_ACCOUNTS } from '../api/auth'
import type { MockDb } from '../api/mock/db'
import { buildSeed } from '../api/mock/seed'

const migrations = import.meta.glob<string>('../../../backend/src/main/resources/db/migration/V*.sql', { query: '?raw', import: 'default', eager: true })
const version = (path: string) => Number(/V(\d+)__/.exec(path)![1])

/** Parents before children, so foreign keys hold. */
const TABLES: [keyof MockDb, string][] = [
  ['users', 'users'],
  ['organisations', 'organisations'],
  ['orgMemberships', 'org_memberships'],
  ['userDevices', 'user_devices'],
  ['wallets', 'wallets'],
  ['walletTransactions', 'wallet_transactions'],
  ['stripeCustomers', 'stripe_customers'],
  ['walletTopups', 'wallet_topups'],
  ['stripeWebhookEvents', 'stripe_webhook_events'],
  ['rooms', 'rooms'],
  ['seats', 'seats'],
  ['roomRates', 'room_rates'],
  ['bookings', 'bookings'],
  ['bookingSeats', 'booking_seats'],
  ['refundRequests', 'refund_requests'],
  ['pantryItems', 'pantry_items'],
  ['pantryOrders', 'pantry_orders'],
  ['pantryOrderItems', 'pantry_order_items'],
  ['students', 'students'],
  ['classes', 'classes'],
  ['classEnrolments', 'class_enrolments'],
  ['classSessions', 'class_sessions'],
  ['sessionAttendance', 'session_attendance'],
  ['classIncome', 'class_income'],
  ['revenueShareAgreements', 'revenue_share_agreements'],
  ['revenueShareSettlements', 'revenue_share_settlements'],
]
const snake = (s: string) => s.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)

let pg: PGlite
beforeAll(async () => {
  pg = new PGlite({ extensions: { btree_gist, pgcrypto } })
  for (const path of Object.keys(migrations).sort((a, b) => version(a) - version(b))) await pg.exec(migrations[path])
}, 60_000) // starting PostgreSQL takes a while on a busy computer
afterEach(() => {
  vi.useRealTimers()
})

async function load(d: MockDb) {
  for (const [key, table] of TABLES) {
    for (const row of d[key] as object[]) {
      const cols = Object.entries(row)
      const names = cols.map(([k]) => snake(k)).join(', ')
      const marks = cols.map((_, i) => '$' + (i + 1)).join(', ')
      const values = cols.map(([k, v]) => (k === 'period' ? `[${v.start},${v.end})` : v))
      await pg.query(`INSERT INTO ${table} (${names}) OVERRIDING SYSTEM VALUE VALUES (${marks})`, values)
    }
  }
}

const count = async (from: string) => Number((await pg.query<{ n: unknown }>(`SELECT count(*) AS n FROM ${from}`)).rows[0].n)

// early in a month, in January, on a leap day, and today
it.each(['2027-01-01', '2027-01-05', '2027-03-08', '2028-02-29', null])('the demo data loads under every database rule (today = %s)', async (date) => {
  if (date) vi.useFakeTimers({ now: new Date(`${date}T10:00:00+08:00`), toFake: ['Date'] })
  const d = buildSeed()
  const tested = TABLES.map(([key]) => key as string)
  expect(Object.keys(d).filter((k) => k !== 'roles').sort()).toEqual(tested.sort())

  await pg.exec('BEGIN')
  try {
    await load(d)
    for (const [key, table] of TABLES) expect(await count(table), table).toBe(d[key].length)
    for (const a of DEMO_ACCOUNTS) expect(await count(`users WHERE email = '${a.email}'`), a.email).toBe(1)
    // every balance equals its ledger
    expect(
      await count(`wallets w WHERE balance_cents <>
        (SELECT coalesce(sum(amount_cents), 0) FROM wallet_transactions t WHERE t.wallet_id = w.id)`),
    ).toBe(0)
    // a settled month holds exactly the income it was settled on
    expect(
      await count(`revenue_share_settlements s WHERE gross_income_cents <>
        (SELECT coalesce(sum(amount_cents), 0) FROM class_income i WHERE i.class_id = s.class_id
          AND (i.received_at AT TIME ZONE 'Asia/Singapore')::date BETWEEN s.period_start AND s.period_end)`),
    ).toBe(0)
  } finally {
    await pg.exec('ROLLBACK')
  }
})

it('the roles match', async () => {
  const { rows } = await pg.query<Record<string, unknown>>('SELECT * FROM roles ORDER BY id')
  expect(rows).toEqual(buildSeed().roles.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [snake(k), v]))))
})
