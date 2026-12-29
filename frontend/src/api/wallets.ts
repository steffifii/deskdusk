// Wallet & top-up endpoints. Real backend equivalents:
//   GET /wallets/me, GET /wallets/me/transactions, GET /orgs/:orgId/topup-targets,
//   POST /topups (creates a Stripe Checkout Session), Stripe webhook credits the wallet.
import type { Cents, UUID, WalletTopup, WalletTransaction } from '../types'
import type { StartedTopup, TopupResult, TopupTarget, TransactionView, WalletSummary } from '../types/api'
import type { MockDb } from './mock/db'
import { ApiError, delay, endpoint, nowIso, postTxn, requireUser, userWallet, uuid } from './mock/util'
import { transactionView } from './mock/views'

export function getMyWallet(): Promise<WalletSummary> {
  return endpoint((d) => {
    const wallet = userWallet(d, requireUser(d).id)
    return { walletId: wallet.id, balanceCents: wallet.balanceCents, currency: wallet.currency }
  })
}

/**
 * My wallet's ledger, plus payments I made from a company wallet (and their refunds),
 * each labelled with the wallet that paid.
 */
export function listMyTransactions(): Promise<TransactionView[]> {
  return endpoint((d) => {
    const user = requireUser(d)
    const wallet = userWallet(d, user.id)
    const companyWalletIds = new Set(d.wallets.filter((w) => w.orgId).map((w) => w.id))
    const mine = (t: WalletTransaction) => {
      if (t.walletId === wallet.id) return true
      if (!companyWalletIds.has(t.walletId)) return false
      if (t.txnType === 'room_booking' || t.txnType === 'pantry_purchase') return t.createdByUserId === user.id
      if (t.txnType === 'refund') return d.bookings.find((b) => b.id === t.referenceId)?.bookedByUserId === user.id
      return false
    }
    return d.walletTransactions
      .filter(mine)
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .map((t) => transactionView(d, t, user.id))
  })
}

function targetsFor(d: MockDb, userId: UUID, orgId: UUID): TopupTarget[] {
  const self = userWallet(d, userId)
  const targets: TopupTarget[] = [
    { walletId: self.id, ownerName: 'My wallet', relation: 'self', balanceCents: self.balanceCents },
  ]
  const myMemberships = d.orgMemberships.filter((m) => m.userId === userId && m.orgId === orgId && m.isActive)
  for (const m of myMemberships) {
    const role = d.roles.find((r) => r.id === m.roleId)?.code
    if (role === 'employee' && m.reportsToMembershipId) {
      const mgr = d.orgMemberships.find((x) => x.id === m.reportsToMembershipId)
      const mgrUser = mgr && d.users.find((u) => u.id === mgr.userId)
      if (mgrUser) {
        targets.push({ walletId: userWallet(d, mgrUser.id).id, ownerName: mgrUser.fullName, relation: 'manager', balanceCents: null })
      }
    }
    if (role === 'manager') {
      for (const report of d.orgMemberships.filter((x) => x.reportsToMembershipId === m.id && x.isActive)) {
        const u = d.users.find((x) => x.id === report.userId)
        if (u) {
          const w = userWallet(d, u.id)
          targets.push({ walletId: w.id, ownerName: u.fullName, relation: 'team_member', balanceCents: w.balanceCents })
        }
      }
      const orgW = d.wallets.find((w) => w.orgId === orgId)
      const org = d.organisations.find((o) => o.id === orgId)
      if (orgW && org) {
        targets.push({ walletId: orgW.id, ownerName: `${org.name} company wallet`, relation: 'company', balanceCents: orgW.balanceCents })
      }
    }
  }
  return targets.filter((t, i) => targets.findIndex((x) => x.walletId === t.walletId) === i)
}

/** Whose wallets the current user may top up, within the active organisation. */
export function listTopupTargets(orgId: UUID): Promise<TopupTarget[]> {
  return endpoint((d) => targetsFor(d, requireUser(d).id, orgId))
}

export const TOPUP_MIN_CENTS = 500
export const TOPUP_MAX_CENTS = 100000

/** Step 1: create a pending top-up + (mock) Stripe Checkout Session. */
export function createTopup(input: { orgId: UUID; walletId: UUID; amountCents: Cents }): Promise<StartedTopup> {
  return endpoint((d) => {
    const user = requireUser(d)
    if (!targetsFor(d, user.id, input.orgId).some((t) => t.walletId === input.walletId)) {
      throw new ApiError("You can't top up that wallet.", 403, 'forbidden')
    }
    if (!Number.isInteger(input.amountCents) || input.amountCents < TOPUP_MIN_CENTS || input.amountCents > TOPUP_MAX_CENTS) {
      throw new ApiError('Top-ups must be between S$5 and S$1,000.', 422)
    }
    if (!d.stripeCustomers.some((c) => c.userId === user.id)) {
      d.stripeCustomers.push({ userId: user.id, stripeCustomerId: `cus_test_${user.id.slice(0, 8)}` })
    }
    const id = uuid()
    const topup: WalletTopup = {
      id,
      walletId: input.walletId,
      paidByUserId: user.id,
      amountCents: input.amountCents,
      currency: 'SGD',
      stripePaymentIntentId: null,
      stripeCheckoutSessionId: `cs_test_${id.replace(/-/g, '').slice(0, 24)}`,
      status: 'pending',
      walletTransactionId: null,
      createdAt: nowIso(),
      completedAt: null,
    }
    d.walletTopups.push(topup)
    return { topup, checkoutUrl: null }
  })
}

/** Test card that always declines, like Stripe's 4000 0000 0000 0002. */
export const DECLINE_CARD = '4000000000000002'

/**
 * Step 2: the user pays on the (mock) Stripe Checkout page.
 * Simulates Stripe processing + the webhook that credits the wallet exactly once.
 */
export async function payTopup(topupId: UUID, cardNumber: string): Promise<TopupResult> {
  await delay(1600) // "processing" at Stripe
  return endpoint((d) => {
    const user = requireUser(d)
    const topup = d.walletTopups.find((t) => t.id === topupId && t.paidByUserId === user.id)
    if (!topup) throw new ApiError('Top-up not found.', 404, 'not_found')
    if (topup.status !== 'pending') throw new ApiError('This top-up has already been processed.', 409)

    const declined = cardNumber.replace(/\s/g, '') === DECLINE_CARD
    const eventId = `evt_test_${uuid().replace(/-/g, '').slice(0, 24)}`
    const eventType = declined ? 'checkout.session.async_payment_failed' : 'checkout.session.completed'
    d.stripeWebhookEvents.push({
      stripeEventId: eventId,
      eventType,
      payload: { checkoutSessionId: topup.stripeCheckoutSessionId, amount: topup.amountCents, currency: 'sgd' },
      receivedAt: nowIso(),
      processedAt: nowIso(),
    })
    topup.stripePaymentIntentId = `pi_test_${uuid().replace(/-/g, '').slice(0, 24)}`
    topup.completedAt = nowIso()

    const wallet = d.wallets.find((w) => w.id === topup.walletId)!
    if (declined) {
      topup.status = 'failed'
    } else {
      const txn = postTxn(d, {
        walletId: wallet.id,
        txnType: 'topup',
        amountCents: topup.amountCents,
        referenceType: 'wallet_topup',
        referenceId: topup.id,
        createdByUserId: user.id,
        description: wallet.userId === user.id ? 'Wallet top-up' : `Top-up from ${user.fullName}`,
      })
      topup.status = 'succeeded'
      topup.walletTransactionId = txn.id
    }
    // Only show the new balance for wallets you're allowed to see.
    const canSee = wallet.userId === user.id || isManagerOfWallet(d, user.id, wallet.id)
    return { topup, newBalanceCents: canSee ? wallet.balanceCents : null }
  }, 0)
}

function isManagerOfWallet(d: MockDb, userId: UUID, walletId: UUID): boolean {
  const wallet = d.wallets.find((w) => w.id === walletId)
  if (!wallet) return false
  const mgrMemberships = d.orgMemberships.filter(
    (m) => m.userId === userId && m.isActive && d.roles.find((r) => r.id === m.roleId)?.code === 'manager',
  )
  if (wallet.orgId) return mgrMemberships.some((m) => m.orgId === wallet.orgId)
  return d.orgMemberships.some(
    (m) => m.userId === wallet.userId && mgrMemberships.some((mm) => mm.id === m.reportsToMembershipId),
  )
}
