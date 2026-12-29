// View / request / response shapes returned by the API layer.
// These are NOT tables — they're what a real backend's endpoints would return.
import type {
  Booking,
  BookingScope,
  Cents,
  Class,
  ClassIncome,
  ClassSession,
  DateString,
  OrgType,
  PriceBasis,
  RefundRequest,
  RevenueShareAgreement,
  RoleCode,
  Room,
  RoomRate,
  Seat,
  SessionAttendance,
  SettlementStatus,
  Student,
  Timestamp,
  TstzRange,
  User,
  UUID,
  WalletTopup,
  WalletTransaction,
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

export interface StartedTopup {
  topup: WalletTopup
  /** Stripe's payment page; null on the mock, which shows its own */
  checkoutUrl: string | null
}

/** GET /topups/:id, after coming back from Stripe. */
export interface TopupStatusView extends TopupResult {
  walletName: string
  ownWallet: boolean
}

export interface TopupResult {
  topup: WalletTopup
  /** null when you aren't allowed to see that wallet's balance */
  newBalanceCents: Cents | null
}

/** Which wallet pays: your own, or (managers only) the company's. */
export type PayFrom = 'own' | 'company'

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
  /** default 'own'; 'company' is for managers only */
  payFrom?: PayFrom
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
  /** company = day booking, tuition_centre = night booking */
  orgType: OrgType
  seatLabels: string[]
  refundRequest: RefundRequest | null
  /** which wallet paid */
  paidFrom: PayFrom
}

/** A ledger row with the wallet it moved money in. */
export interface TransactionView extends WalletTransaction {
  /** "My wallet" or "Acme company wallet" */
  walletName: string
  /** false = a company-wallet payment you made (its balance isn't yours) */
  ownWallet: boolean
  /** who made it, for shared (company) wallets */
  byName: string | null
}

export interface PantryOrderRequest {
  lines: { itemId: UUID; qty: number }[]
  /** needed when paying from the company wallet */
  orgId?: UUID | null
  payFrom?: PayFrom
}

// ---------------------------------------------------------------------
// Stage 2 views
// ---------------------------------------------------------------------

/** A booking seen by someone other than the booker (manager, admin). */
export interface OrgBookingView extends BookingView {
  bookedByName: string
}

export interface TeamMemberView {
  membershipId: UUID
  userId: UUID
  fullName: string
  email: string
  roleName: string
  walletId: UUID
  balanceCents: Cents
  monthSpendCents: Cents
}

export interface SpendingLine {
  userId: UUID
  fullName: string
  bookingsCents: Cents
  pantryCents: Cents
  refundsCents: Cents
  totalCents: Cents
  /** part of totalCents paid from the company wallet */
  companyWalletCents: Cents
}

export interface TeamSpendingSummary {
  month: string // YYYY-MM
  bookingsCents: Cents
  pantryCents: Cents
  refundsCents: Cents
  totalCents: Cents
  companyWalletCents: Cents
  byMember: SpendingLine[]
}

export interface CompanyWalletView {
  walletId: UUID
  orgName: string
  balanceCents: Cents
  transactions: TransactionView[]
}

export interface ClassView extends Class {
  teacherName: string
  orgName: string
  students: Student[]
  upcomingSessionCount: number
  nextSession: { period: TstzRange; roomName: string } | null
  /** % that applies to income reported today (class > teacher > centre rule) */
  currentShareBps: number | null
}

export interface SessionView {
  session: ClassSession
  classId: UUID
  className: string
  classFormat: Class['classFormat']
  booking: BookingView
  students: Student[]
  attendance: SessionAttendance[]
}

export interface IncomeView extends ClassIncome {
  className: string
  studentName: string | null
}

/** Revenue share for one class in one month. */
export interface RevenueMonthRow {
  month: string // YYYY-MM
  classId: UUID
  className: string
  teacherName: string
  orgId: UUID
  orgName: string
  grossIncomeCents: Cents
  /** null when the % changed part-way through the month */
  shareBps: number | null
  shareAmountCents: Cents
  /** open = month still running; unsettled = month over, no settlement yet */
  status: 'open' | 'unsettled' | SettlementStatus
  settlementId: UUID | null
}

export interface AgreementView extends RevenueShareAgreement {
  orgName: string
  level: 'centre' | 'teacher' | 'class'
  teacherName: string | null
  className: string | null
  /** today falls inside effectiveFrom..effectiveTo */
  isCurrent: boolean
}

export interface StudentSessionView {
  sessionId: UUID
  classId: UUID
  className: string
  subject: string | null
  teacherName: string
  roomName: string
  period: TstzRange
  status: ClassSession['status']
  /** only the student's own attendance */
  present: boolean | null
}

export interface StudentClassView {
  classId: UUID
  className: string
  subject: string | null
  classFormat: Class['classFormat']
  teacherName: string
  classmates: number
  nextSession: StudentSessionView | null
}

export interface StudentTimetable {
  student: Student
  classes: StudentClassView[]
  sessions: StudentSessionView[]
}

export interface CentreTeacherView {
  userId: UUID
  fullName: string
  email: string
  phone: string | null
  classCount: number
  studentCount: number
  monthIncomeCents: Cents
}

export interface CentreStudentView extends Student {
  classNames: string[]
}

export interface CentreOverview {
  orgName: string
  teachers: CentreTeacherView[]
  classes: ClassView[]
  students: CentreStudentView[]
  revenue: RevenueMonthRow[]
  rules: AgreementView[]
}

export interface RefundRequestView extends RefundRequest {
  booking: OrgBookingView
  requestedByName: string
  decidedByName: string | null
}

export interface TopupView extends WalletTopup {
  paidByName: string
  walletOwnerName: string
}

export interface RoomAdminView extends Room {
  seats: Seat[]
  rates: RoomRate[]
}

export interface AdminOverview {
  pendingRefunds: number
  bookingsToday: number
  topupsThisMonthCents: Cents
  unsettledShareCents: Cents
  lowStockItems: number
}

export type RefundDecision =
  | { action: 'approve_full' }
  | { action: 'approve_partial'; amountCents: Cents }
  | { action: 'reject' }

// ---------------------------------------------------------------------
// Setting up real users and places (server only)
// ---------------------------------------------------------------------

export interface Organisation {
  id: UUID
  name: string
  orgType: OrgType
  uen: string | null
  billingEmail: string | null
  isActive: boolean
  peopleCount: number
}

export interface OrganisationForm {
  name?: string
  orgType?: OrgType
  uen?: string
  billingEmail?: string
  isActive?: boolean
}

export interface PersonMembership {
  id: UUID
  userId: UUID
  orgId: UUID
  orgName: string
  roleCode: RoleCode
  roleName: string
  isActive: boolean
  managerMembershipId: UUID | null
  managerName: string | null
}

export interface Person {
  id: UUID
  fullName: string
  email: string
  phone: string | null
  isPlatformAdmin: boolean
  /** false until they have used their password link */
  hasPassword: boolean
  memberships: PersonMembership[]
}

export interface NewPerson {
  fullName: string
  email: string
  phone?: string
  orgId: UUID
  roleCode: RoleCode
  managerMembershipId?: UUID
  studentId?: UUID
}

export interface StudentWithoutLogin {
  id: UUID
  orgId: UUID
  fullName: string
}

export interface PasswordLink {
  link: string
  expiresAt: Timestamp
}

export interface StudentForm {
  fullName?: string
  guardianName?: string
  guardianPhone?: string
  guardianEmail?: string
  isActive?: boolean
}

export type ClassForm = Partial<Pick<Class, 'teacherUserId' | 'name' | 'classFormat' | 'feeModel' | 'feeCents' | 'isActive'>> & { subject?: string }

/** Who a revenue share rule can apply to, per centre. */
export interface RuleTargets {
  orgId: UUID
  orgName: string
  /** the centre default % in effect today */
  centreShareBps: number | null
  teachers: { userId: UUID; fullName: string }[]
  classes: { id: UUID; name: string; teacherName: string; currentShareBps: number | null }[]
}

export interface NewAgreement {
  orgId: UUID
  teacherUserId: UUID | null
  classId: UUID | null
  shareBps: number
  effectiveFrom: DateString
}
