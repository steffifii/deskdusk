// Pantry. Real backend: GET /pantry/items, POST /pantry/orders
import type { Cents, PantryItem, PantryOrder, UUID } from '../types'
import type { PantryOrderRequest } from '../types/api'
import { ApiError, endpoint, nowIso, payingWallet, postTxn, requireUser, uuid } from './mock/util'

export function listPantryItems(): Promise<PantryItem[]> {
  return endpoint((d) => {
    requireUser(d)
    return d.pantryItems.filter((i) => i.isActive)
  })
}

export interface CartLine {
  itemId: UUID
  qty: number
}

/** Pays from your own wallet, or (managers) the company wallet. balanceCents is that wallet's new balance. */
export function placePantryOrder(req: PantryOrderRequest): Promise<{ order: PantryOrder; balanceCents: Cents }> {
  return endpoint((d) => {
    const user = requireUser(d)
    const wanted = req.lines.filter((l) => l.qty > 0)
    if (wanted.length === 0) throw new ApiError('Your cart is empty.', 422)

    const priced = wanted.map((l) => {
      const item = d.pantryItems.find((i) => i.id === l.itemId && i.isActive)
      if (!item) throw new ApiError('An item in your cart is no longer available.', 409)
      if (!Number.isInteger(l.qty) || l.qty < 1) throw new ApiError('Invalid quantity.', 422)
      if (l.qty > item.stockQty) {
        throw new ApiError(
          item.stockQty === 0 ? `${item.name} just sold out.` : `Only ${item.stockQty} × ${item.name} left.`,
          409,
          'out_of_stock',
        )
      }
      return { item, qty: l.qty }
    })
    const total = priced.reduce((n, { item, qty }) => n + item.priceCents * qty, 0)
    const wallet = payingWallet(d, user.id, req.orgId, req.payFrom)
    const id = uuid()
    const txn = postTxn(d, {
      walletId: wallet.id,
      txnType: 'pantry_purchase',
      amountCents: -total,
      referenceType: 'pantry_order',
      referenceId: id,
      createdByUserId: user.id,
      description: `Pantry: ${priced.map(({ item, qty }) => `${qty}× ${item.name}`).join(', ')}`,
    })
    const order: PantryOrder = {
      id,
      userId: user.id,
      paidFromWalletId: wallet.id,
      totalCents: total,
      status: 'paid',
      walletTransactionId: txn.id,
      createdAt: nowIso(),
    }
    d.pantryOrders.push(order)
    for (const { item, qty } of priced) {
      item.stockQty -= qty
      d.pantryOrderItems.push({ orderId: id, itemId: item.id, qty, unitPriceCents: item.priceCents })
    }
    return { order, balanceCents: wallet.balanceCents }
  }, 500)
}
