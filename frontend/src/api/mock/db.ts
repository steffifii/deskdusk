// In-memory mock database, persisted to localStorage.
// One array per table in deskdusk_schema.sql. Only src/api/* may import this.
import type {
  Booking,
  BookingSeat,
  Class,
  ClassEnrolment,
  ClassIncome,
  ClassSession,
  Organisation,
  OrgMembership,
  PantryItem,
  PantryOrder,
  PantryOrderItem,
  RefundRequest,
  RevenueShareAgreement,
  RevenueShareSettlement,
  Role,
  Room,
  RoomRate,
  Seat,
  SessionAttendance,
  StripeCustomer,
  StripeWebhookEvent,
  Student,
  User,
  UserDevice,
  Wallet,
  WalletTopup,
  WalletTransaction,
} from '../../types'
import { buildSeed } from './seed'

/** Every table except audit_log, which only the real backend writes. */
export interface MockDb {
  roles: Role[]
  users: User[]
  organisations: Organisation[]
  orgMemberships: OrgMembership[]
  userDevices: UserDevice[]
  wallets: Wallet[]
  walletTransactions: WalletTransaction[]
  stripeCustomers: StripeCustomer[]
  walletTopups: WalletTopup[]
  stripeWebhookEvents: StripeWebhookEvent[]
  rooms: Room[]
  seats: Seat[]
  roomRates: RoomRate[]
  bookings: Booking[]
  bookingSeats: BookingSeat[]
  refundRequests: RefundRequest[]
  pantryItems: PantryItem[]
  pantryOrders: PantryOrder[]
  pantryOrderItems: PantryOrderItem[]
  students: Student[]
  classes: Class[]
  classEnrolments: ClassEnrolment[]
  classSessions: ClassSession[]
  sessionAttendance: SessionAttendance[]
  classIncome: ClassIncome[]
  revenueShareAgreements: RevenueShareAgreement[]
  revenueShareSettlements: RevenueShareSettlement[]
}

// v4: the tables got new columns, so returning visitors start from the new seed
const STORAGE_KEY = 'deskdusk.db.v4'
const OLD_STORAGE_KEYS = ['deskdusk.db.v1', 'deskdusk.db.v2', 'deskdusk.db.v3']

let cache: MockDb | null = null

export function db(): MockDb {
  if (cache) return cache
  for (const k of OLD_STORAGE_KEYS) localStorage.removeItem(k)
  const raw = localStorage.getItem(STORAGE_KEY)
  if (raw) {
    try {
      cache = JSON.parse(raw) as MockDb
      return cache
    } catch {
      // fall through to a fresh seed
    }
  }
  cache = buildSeed()
  save()
  return cache
}

export function save(): void {
  if (cache) localStorage.setItem(STORAGE_KEY, JSON.stringify(cache))
}

export function resetDb(): void {
  cache = buildSeed()
  save()
}
