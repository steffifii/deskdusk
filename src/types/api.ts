// View / request / response shapes returned by the API layer.
// These are NOT tables — they're what a real backend's endpoints would return.
import type {
  Booking,
  BookingScope,
  Cents,
  OrgType,
  PriceBasis,
  RefundRequest,
  RoleCode,
  Room,
  Timestamp,
  User,
  UUID,
  WalletTopup,
} from './index'

/** A place a user can "be": one membership, or the platform-admin console. */
export interface AppContextOption {
  key: string // membershipId, or 'platform_admin'
  membershipId: UUID | null
  roleCode: RoleCode | 'platform_admin'
  roleName: string
  orgId: UUID | null
  orgName: string | null
  orgType: OrgType | null
  dashboardRoute: string
}

export const PLATFORM_ADMIN_KEY = 'platform_admin'

/** GET /me */
export interface Me {
  user: Omit<User, 'passwordHash'>
  contexts: AppContextOption[]
  /** null = user has several and hasn't picked one yet */
  activeContextKey: string | null
}

export interface DemoAccount {
  email: string
  fullName: string
  label: string
  description: string
}

export interface WalletSummary {
  walletId: UUID
  balanceCents: Cents
  currency: string
}

/** Someone whose wallet you may top up. */
export interface TopupTarget {
  walletId: UUID
  ownerName: string
  relation: 'self' | 'manager' | 'team_member' | 'company'
  /** Only returned for wallets you're allowed to see the balance of. */
  balanceCents: Cents | null
}

export interface TopupResult {
  topup: WalletTopup
  /** null when you aren't allowed to see that wallet's balance */
  newBalanceCents: Cents | null
}

export interface BookingRequest {
  orgId: UUID
  roomId: UUID
  start: Timestamp
  end: Timestamp
  scope: BookingScope
  /** free sitting: number of seats */
  seatCount?: number
  /** chosen seats: seat ids (seatCount is derived) */
  seatIds?: UUID[]
}

export interface BookingQuote {
  audience: OrgType
  priceBasis: PriceBasis
  rateCents: Cents
  hours: number
  units: number // seats, or 1 for whole room
  priceCents: Cents
}

export interface RoomAvailability {
  roomId: UUID
  capacity: number
  /** an active whole-room booking overlaps */
  wholeRoomTaken: boolean
  /** any active booking overlaps (so whole room can't be booked) */
  anyBookingOverlaps: boolean
  seatsInUse: number
  seatsLeft: number
  takenSeatIds: UUID[]
}

export interface BookingView extends Booking {
  room: Room
  orgName: string
  seatLabels: string[]
  refundRequest: RefundRequest | null
}
