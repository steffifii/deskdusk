// =====================================================================
// DeskDusk — TypeScript mirror of deskdusk_schema.sql
// Same tables/columns, camelCase. Don't change without asking the user.
//
// Conventions:
//   UUID        -> string
//   BIGINT cents -> number (integer cents, never floats)
//   TIMESTAMPTZ -> ISO 8601 string with offset, e.g. "2026-12-12T09:00:00+08:00"
//   DATE        -> "YYYY-MM-DD"
//   TIME        -> "HH:MM"
//   TSTZRANGE   -> { start, end } (start inclusive, end exclusive)
//   JSONB       -> unknown
// =====================================================================

export type UUID = string
export type Cents = number
export type Timestamp = string
export type DateString = string
export type TimeString = string

export interface TstzRange {
  start: Timestamp
  end: Timestamp
}

// ---------------------------------------------------------------------
// 1. USERS, ORGANISATIONS, MEMBERSHIPS
// ---------------------------------------------------------------------
export type OrgType = 'company' | 'tuition_centre'

export type RoleCode = 'employee' | 'manager' | 'teacher' | 'student' | 'centre_admin'

/** roles */
export interface Role {
  id: number
  code: RoleCode
  name: string
  orgType: OrgType | null
  dashboardRoute: string
}

/** users */
export interface User {
  id: UUID
  fullName: string
  email: string
  phone: string | null
  passwordHash: string | null
  isPlatformAdmin: boolean
  createdAt: Timestamp
  updatedAt: Timestamp
  lastActiveMembershipId: UUID | null
}

/** organisations */
export interface Organisation {
  id: UUID
  name: string
  orgType: OrgType
  uen: string | null
  billingEmail: string | null
  isActive: boolean
  createdAt: Timestamp
}

/** org_memberships — one row = one user + one role + one org */
export interface OrgMembership {
  id: UUID
  orgId: UUID
  userId: UUID
  roleId: number
  reportsToMembershipId: UUID | null
  isActive: boolean
  joinedAt: Timestamp
}

/** user_devices */
export interface UserDevice {
  id: UUID
  userId: UUID
  platform: 'android' | 'web'
  pushToken: string | null
  lastSeenAt: Timestamp
}

// ---------------------------------------------------------------------
// 2. WALLETS + LEDGER
// ---------------------------------------------------------------------
/** wallets — owned by exactly one user OR one organisation */
export interface Wallet {
  id: UUID
  userId: UUID | null
  orgId: UUID | null
  currency: string
  balanceCents: Cents
  createdAt: Timestamp
}

export type WalletTxnType =
  | 'topup'
  | 'pantry_purchase'
  | 'room_booking'
  | 'refund'
  | 'revenue_share'
  | 'transfer_in'
  | 'transfer_out'
  | 'adjustment'

export type WalletTxnReferenceType = 'wallet_topup' | 'pantry_order' | 'booking' | 'revenue_share'

/** wallet_transactions — append-only. + credit / - debit */
export interface WalletTransaction {
  id: UUID
  seq: number // running number: the true order of the ledger
  walletId: UUID
  txnType: WalletTxnType
  amountCents: Cents
  balanceAfterCents: Cents
  referenceType: WalletTxnReferenceType | null
  referenceId: UUID | null
  createdByUserId: UUID | null
  description: string | null
  createdAt: Timestamp
}

// ---------------------------------------------------------------------
// 3. STRIPE TOP-UPS
// ---------------------------------------------------------------------
/** stripe_customers */
export interface StripeCustomer {
  userId: UUID
  stripeCustomerId: string
}

export type TopupStatus = 'pending' | 'succeeded' | 'failed' | 'refunded'

/** wallet_topups — paidByUserId can differ from the wallet owner */
export interface WalletTopup {
  id: UUID
  walletId: UUID
  paidByUserId: UUID
  amountCents: Cents
  currency: string
  stripePaymentIntentId: string | null
  stripeCheckoutSessionId: string | null
  status: TopupStatus
  walletTransactionId: UUID | null
  createdAt: Timestamp
  completedAt: Timestamp | null
}

/** stripe_webhook_events */
export interface StripeWebhookEvent {
  stripeEventId: string
  eventType: string
  payload: unknown
  receivedAt: Timestamp
  processedAt: Timestamp | null
}

// ---------------------------------------------------------------------
// 4. ROOMS, SEATS, PRICING
// ---------------------------------------------------------------------
export type SeatingMode = 'free' | 'assigned' | 'both'

/** rooms */
export interface Room {
  id: UUID
  name: string
  capacity: number
  seatingMode: SeatingMode
  isActive: boolean
}

/** seats */
export interface Seat {
  id: UUID
  roomId: UUID
  label: string
  isActive: boolean
}

export type PriceBasis = 'room_per_hour' | 'seat_per_hour'

/** room_rates — day rates for companies, night rates for tuition */
export interface RoomRate {
  id: UUID
  roomId: UUID
  audience: OrgType
  dayOfWeek: number | null // 0-6, null = every day
  startTime: TimeString
  endTime: TimeString
  priceBasis: PriceBasis
  priceCents: Cents
  effectiveFrom: DateString
  effectiveTo: DateString | null
}

// ---------------------------------------------------------------------
// 5. BOOKINGS
//   scope = whole_room            -> entire room
//   scope = seats, no seat rows   -> free sitting (seatCount only)
//   scope = seats, with seat rows -> chosen seats
// ---------------------------------------------------------------------
export type BookingScope = 'whole_room' | 'seats'
export type BookingStatus = 'pending_payment' | 'confirmed' | 'cancelled' | 'completed' | 'no_show'

/** bookings */
export interface Booking {
  id: UUID
  roomId: UUID
  bookedByUserId: UUID
  orgId: UUID
  scope: BookingScope
  seatCount: number | null
  period: TstzRange
  status: BookingStatus
  priceCents: Cents
  paidFromWalletId: UUID | null
  walletTransactionId: UUID | null
  createdAt: Timestamp
  cancelledAt: Timestamp | null
  clientRequestId: UUID | null // a retry with the same id can't book or pay twice
}

/** booking_seats */
export interface BookingSeat {
  bookingId: UUID
  seatId: UUID
  period: TstzRange
  isActive: boolean
}

export type RefundRequestStatus = 'pending' | 'approved' | 'rejected'

/** refund_requests */
export interface RefundRequest {
  id: UUID
  bookingId: UUID
  requestedByUserId: UUID
  reason: string | null
  requestedCents: Cents
  approvedCents: Cents | null
  status: RefundRequestStatus
  decidedByUserId: UUID | null
  decidedAt: Timestamp | null
  walletTransactionId: UUID | null
  createdAt: Timestamp
}

// ---------------------------------------------------------------------
// 6. PANTRY
// ---------------------------------------------------------------------
/** pantry_items */
export interface PantryItem {
  id: UUID
  name: string
  sku: string | null
  priceCents: Cents
  stockQty: number
  isActive: boolean
}

export type PantryOrderStatus = 'paid' | 'refunded' | 'cancelled'

/** pantry_orders */
export interface PantryOrder {
  id: UUID
  userId: UUID
  paidFromWalletId: UUID
  totalCents: Cents
  status: PantryOrderStatus
  walletTransactionId: UUID | null
  createdAt: Timestamp
  clientRequestId: UUID | null
}

/** pantry_order_items */
export interface PantryOrderItem {
  orderId: UUID
  itemId: UUID
  qty: number
  unitPriceCents: Cents
}

// ---------------------------------------------------------------------
// 7. TUITION: STUDENTS, CLASSES, SESSIONS
// ---------------------------------------------------------------------
/** students */
export interface Student {
  id: UUID
  orgId: UUID
  fullName: string
  guardianName: string | null
  guardianPhone: string | null
  guardianEmail: string | null
  userId: UUID | null
  isActive: boolean // false when they leave the centre
  createdAt: Timestamp
}

export type ClassFormat = 'one_to_one' | 'group'
export type FeeModel = 'per_session' | 'monthly' | 'per_term'

/** classes — each class belongs to ONE centre (orgId) */
export interface Class {
  id: UUID
  orgId: UUID
  teacherUserId: UUID
  name: string
  subject: string | null
  classFormat: ClassFormat
  feeModel: FeeModel
  feeCents: Cents
  isActive: boolean
}

export type EnrolmentStatus = 'active' | 'withdrawn'

/** class_enrolments */
export interface ClassEnrolment {
  classId: UUID
  studentId: UUID
  status: EnrolmentStatus
  enrolledAt: Timestamp
}

export type ClassSessionStatus = 'scheduled' | 'held' | 'cancelled'

/** class_sessions — each session sits on one room booking */
export interface ClassSession {
  id: UUID
  classId: UUID
  bookingId: UUID
  status: ClassSessionStatus
}

/** session_attendance */
export interface SessionAttendance {
  sessionId: UUID
  studentId: UUID
  present: boolean
}

// ---------------------------------------------------------------------
// 8. CLASS INCOME + REVENUE SHARE
// ---------------------------------------------------------------------
export type ClassIncomeSource = 'reported' | 'in_app'

/** class_income */
export interface ClassIncome {
  id: UUID
  classId: UUID
  sessionId: UUID | null
  studentId: UUID | null
  amountCents: Cents
  source: ClassIncomeSource
  reportedByUserId: UUID | null
  receivedAt: Timestamp
  /** a wrong entry is voided, never edited or deleted */
  voidedAt: Timestamp | null
  voidedByUserId: UUID | null
}

/** revenue_share_agreements — most specific wins: class > teacher > centre */
export interface RevenueShareAgreement {
  id: UUID
  orgId: UUID
  teacherUserId: UUID | null
  classId: UUID | null
  shareBps: number // 2000 = 20%
  effectiveFrom: DateString
  effectiveTo: DateString | null
}

export type SettlementStatus = 'pending' | 'invoiced' | 'paid'

/** revenue_share_settlements — % is snapshotted */
export interface RevenueShareSettlement {
  id: UUID
  classId: UUID
  agreementId: UUID
  periodStart: DateString
  periodEnd: DateString
  grossIncomeCents: Cents
  shareBps: number
  shareAmountCents: Cents
  status: SettlementStatus
  walletTransactionId: UUID | null
  createdAt: Timestamp
}

// ---------------------------------------------------------------------
// 9. AUDIT HISTORY
// ---------------------------------------------------------------------
/** audit_log — append-only. Who changed what, and when. */
export interface AuditLogEntry {
  id: number
  occurredAt: Timestamp
  actorUserId: UUID | null
  action: string
  entityType: string
  entityId: UUID | null
  oldValues: unknown
  newValues: unknown
}
