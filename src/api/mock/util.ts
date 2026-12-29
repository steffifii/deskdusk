import type { Cents, Timestamp, UUID, WalletTransaction, WalletTxnReferenceType, WalletTxnType } from '../../types'
import { db, save, type MockDb } from './db'

export class ApiError extends Error {
  readonly status: number
  readonly code: string
  constructor(message: string, status = 400, code = 'bad_request') {
    super(message)
    this.status = status
    this.code = code
  }
}

export function uuid(): UUID {
  return crypto.randomUUID()
}

export function nowIso(): Timestamp {
  return new Date().toISOString()
}

/** Simulates network latency so loading states are visible. */
export function delay(ms = 250): Promise<void> {
  return new Promise((r) => setTimeout(r, ms))
}

/**
 * Wraps a mock "endpoint": waits, runs the handler against the DB, saves,
 * and returns a deep copy (so the UI can never mutate the DB by accident).
 */
export async function endpoint<T>(handler: (d: MockDb) => T, latency?: number): Promise<T> {
  await delay(latency)
  const result = handler(db())
  save()
  return result === undefined ? result : (structuredClone(result) as T)
}

// --- session (the mock equivalent of a bearer token) ------------------
const SESSION_KEY = 'deskdusk.session'

export function getSessionUserId(): UUID | null {
  return localStorage.getItem(SESSION_KEY)
}
export function setSessionUserId(id: UUID | null): void {
  if (id) localStorage.setItem(SESSION_KEY, id)
  else localStorage.removeItem(SESSION_KEY)
}

export function requireUser(d: MockDb) {
  const id = getSessionUserId()
  const user = id ? d.users.find((u) => u.id === id) : undefined
  if (!user) throw new ApiError('Please log in again.', 401, 'unauthenticated')
  return user
}

/** Membership check: the current user must belong to orgId (optionally with one of the given roles). */
export function requireMembership(d: MockDb, userId: UUID, orgId: UUID, roleCodes?: string[]) {
  const m = d.orgMemberships.find(
    (x) =>
      x.userId === userId &&
      x.orgId === orgId &&
      x.isActive &&
      (!roleCodes || roleCodes.includes(d.roles.find((r) => r.id === x.roleId)?.code ?? '')),
  )
  if (!m) throw new ApiError("You don't have access to that organisation.", 403, 'forbidden')
  return m
}

export function userWallet(d: MockDb, userId: UUID) {
  const w = d.wallets.find((x) => x.userId === userId)
  if (!w) throw new ApiError('Wallet not found.', 404, 'not_found')
  return w
}

/**
 * Appends a ledger row and updates the cached balance — the only way money moves.
 * Throws if the wallet would go negative (CHECK balance_after_cents >= 0).
 */
export function postTxn(
  d: MockDb,
  args: {
    walletId: UUID
    txnType: WalletTxnType
    amountCents: Cents
    referenceType?: WalletTxnReferenceType
    referenceId?: UUID
    createdByUserId?: UUID
    description?: string
    createdAt?: Timestamp
  },
): WalletTransaction {
  if (!Number.isInteger(args.amountCents) || args.amountCents === 0) {
    throw new ApiError('Amount must be a non-zero whole number of cents.')
  }
  const wallet = d.wallets.find((w) => w.id === args.walletId)
  if (!wallet) throw new ApiError('Wallet not found.', 404, 'not_found')
  const after = wallet.balanceCents + args.amountCents
  if (after < 0) throw new ApiError('Not enough money in your wallet. Top up and try again.', 402, 'insufficient_funds')
  const txn: WalletTransaction = {
    id: uuid(),
    seq: d.walletTransactions.length + 1,
    walletId: wallet.id,
    txnType: args.txnType,
    amountCents: args.amountCents,
    balanceAfterCents: after,
    referenceType: args.referenceType ?? null,
    referenceId: args.referenceId ?? null,
    createdByUserId: args.createdByUserId ?? null,
    description: args.description ?? null,
    createdAt: args.createdAt ?? nowIso(),
  }
  wallet.balanceCents = after
  d.walletTransactions.push(txn)
  return txn
}

/**
 * The wallet that pays for a booking or pantry order. Everyone can pay from their own wallet;
 * only a manager of the company may pay from the company wallet.
 */
export function payingWallet(d: MockDb, userId: UUID, orgId: UUID | null | undefined, payFrom: 'own' | 'company' = 'own') {
  if (payFrom !== 'company') return userWallet(d, userId)
  if (!orgId) throw new ApiError('Pick the company to pay for.', 422)
  requireMembership(d, userId, orgId, ['manager'])
  const w = d.wallets.find((x) => x.orgId === orgId)
  if (!w) throw new ApiError('This company has no wallet yet.', 404, 'not_found')
  return w
}

export function requireAdmin(d: MockDb) {
  const user = requireUser(d)
  if (!user.isPlatformAdmin) throw new ApiError('Only DeskDusk staff can do that.', 403, 'forbidden')
  return user
}
