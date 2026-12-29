// TanStack Query wrappers around the API layer.
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Timestamp, UUID } from '../types'
import type { BookingRequest, PantryOrderRequest } from '../types/api'
import { admin, bookings, centre, manager, pantry, rooms, setup, student, teacher, wallets } from './index'

export const qk = {
  me: ['me'] as const,
  wallet: ['wallet', 'mine'] as const,
  transactions: ['wallet', 'mine', 'transactions'] as const,
  topupTargets: (orgId: UUID) => ['wallet', 'topup-targets', orgId] as const,
  rooms: ['rooms'] as const,
  roomRates: ['rooms', 'rates'] as const,
  seats: (roomId: UUID) => ['rooms', roomId, 'seats'] as const,
  availability: (roomId: UUID, start: string, end: string) => ['rooms', roomId, 'availability', start, end] as const,
  quote: (req: BookingRequest) => ['bookings', 'quote', req] as const,
  myBookings: (orgId: UUID) => ['bookings', 'mine', orgId] as const,
  pantryItems: ['pantry', 'items'] as const,
}

export const useMyWallet = () => useQuery({ queryKey: qk.wallet, queryFn: wallets.getMyWallet })
export const useMyTransactions = () => useQuery({ queryKey: qk.transactions, queryFn: wallets.listMyTransactions })
export const useTopupTargets = (orgId: UUID) =>
  useQuery({ queryKey: qk.topupTargets(orgId), queryFn: () => wallets.listTopupTargets(orgId) })

export const useRooms = () => useQuery({ queryKey: qk.rooms, queryFn: rooms.listRooms, staleTime: 60_000 })
export const useRoomRates = () => useQuery({ queryKey: qk.roomRates, queryFn: rooms.listRoomRates, staleTime: 60_000 })
export const useSeats = (roomId: UUID | null) =>
  useQuery({ queryKey: qk.seats(roomId ?? ''), queryFn: () => rooms.listSeats(roomId!), enabled: !!roomId })

export const useAvailability = (roomId: UUID | null, start: Timestamp | null, end: Timestamp | null) =>
  useQuery({
    queryKey: qk.availability(roomId ?? '', start ?? '', end ?? ''),
    queryFn: () => rooms.getRoomAvailability(roomId!, start!, end!),
    enabled: !!roomId && !!start && !!end,
    placeholderData: keepPreviousData,
  })

export const useQuote = (req: BookingRequest | null) =>
  useQuery({
    queryKey: qk.quote(req ?? ({} as BookingRequest)),
    queryFn: () => bookings.quoteBooking(req!),
    enabled: !!req,
    retry: false,
  })

export const useMyBookings = (orgId: UUID) =>
  useQuery({ queryKey: qk.myBookings(orgId), queryFn: () => bookings.listMyBookings(orgId) })

export const usePantryItems = () => useQuery({ queryKey: qk.pantryItems, queryFn: pantry.listPantryItems })

export const useCreateBooking = () => useDataMutation((req: BookingRequest) => bookings.createBooking(req))
export const useRequestCancellation = () =>
  useDataMutation((v: { bookingId: UUID; reason: string }) => bookings.requestCancellation(v.bookingId, v.reason))
export const usePlacePantryOrder = () => useDataMutation((req: PantryOrderRequest) => pantry.placePantryOrder(req))
export const useCreateTopup = () => useMutation({ mutationFn: wallets.createTopup })
export const usePayTopup = () =>
  useDataMutation((v: { topupId: UUID; cardNumber: string }) => wallets.payTopup(v.topupId, v.cardNumber))

/** A card payment on Stripe's page: keep asking until the server has heard from Stripe. */
export const useTopup = (id: UUID | null) =>
  useQuery({
    queryKey: ['topup', id],
    queryFn: () => setup.getTopup(id!),
    enabled: !!id,
    refetchInterval: (q) => (q.state.data && q.state.data.topup.status !== 'pending' ? false : 2000),
  })

/**
 * Mutation that refreshes all data (except the session) when it settles.
 * Data in this app is small and heavily cross-linked (a refund touches bookings,
 * wallets, sessions and revenue), so refreshing everything keeps every screen right.
 */
function useDataMutation<TVars, TResult>(fn: (v: TVars) => Promise<TResult>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSettled: () => qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== qk.me[0] }),
  })
}

// Manager
export const useTeam = (orgId: UUID) => useQuery({ queryKey: ['manager', orgId, 'team'], queryFn: () => manager.listTeam(orgId) })
export const useTeamSpending = (orgId: UUID, month: string) =>
  useQuery({ queryKey: ['manager', orgId, 'spending', month], queryFn: () => manager.getTeamSpending(orgId, month), placeholderData: keepPreviousData })
export const useTeamBookings = (orgId: UUID) => useQuery({ queryKey: ['manager', orgId, 'bookings'], queryFn: () => manager.listTeamBookings(orgId) })
export const useCompanyWallet = (orgId: UUID, enabled = true) =>
  useQuery({ queryKey: ['wallet', 'company', orgId], queryFn: () => manager.getCompanyWallet(orgId), enabled: enabled && !!orgId })

// Teacher (always per centre)
export const useMyClasses = (orgId: UUID, enabled = true) =>
  useQuery({ queryKey: ['teacher', orgId, 'classes'], queryFn: () => teacher.listMyClasses(orgId), enabled })
export const useMySessions = (orgId: UUID) => useQuery({ queryKey: ['teacher', orgId, 'sessions'], queryFn: () => teacher.listMySessions(orgId) })
export const useMyIncome = (orgId: UUID) => useQuery({ queryKey: ['teacher', orgId, 'income'], queryFn: () => teacher.listMyIncome(orgId) })
export const useMyRevenueShare = (orgId: UUID) => useQuery({ queryKey: ['teacher', orgId, 'revenue'], queryFn: () => teacher.getMyRevenueShare(orgId) })
export const useBookClassSession = () => useDataMutation(teacher.bookClassSession)
export const useSaveAttendance = () =>
  useDataMutation((v: { orgId: UUID; sessionId: UUID; entries: { studentId: UUID; present: boolean }[] }) => teacher.saveAttendance(v.orgId, v.sessionId, v.entries))
export const useReportIncome = () => useDataMutation(teacher.reportIncome)

// Student
export const useTimetable = (orgId: UUID) => useQuery({ queryKey: ['student', orgId, 'timetable'], queryFn: () => student.getMyTimetable(orgId) })

// Centre admin
export const useCentreOverview = (orgId: UUID) => useQuery({ queryKey: ['centre', orgId], queryFn: () => centre.getCentreOverview(orgId) })

// Platform admin
export const useAdminOverview = () => useQuery({ queryKey: ['admin', 'overview'], queryFn: admin.getOverview })
export const useRefundRequests = () => useQuery({ queryKey: ['admin', 'refunds'], queryFn: admin.listRefundRequests })
export const useDecideRefund = () => useDataMutation((v: { id: UUID; decision: Parameters<typeof admin.decideRefund>[1] }) => admin.decideRefund(v.id, v.decision))
export const useAgreements = () => useQuery({ queryKey: ['admin', 'agreements'], queryFn: admin.listAgreements })
export const useRuleTargets = () => useQuery({ queryKey: ['admin', 'rule-targets'], queryFn: admin.listRuleTargets })
export const useAddAgreement = () => useDataMutation(admin.addAgreement)
export const useRemoveAgreement = () => useDataMutation(admin.removeAgreement)
export const useRevenueRows = () => useQuery({ queryKey: ['admin', 'revenue'], queryFn: admin.listRevenueRows })
export const useCreateSettlements = () => useDataMutation(admin.createSettlements)
export const useSetSettlementStatus = () =>
  useDataMutation((v: { id: UUID; status: 'invoiced' | 'paid' }) => admin.setSettlementStatus(v.id, v.status))
export const useBookingsOn = (date: string) =>
  useQuery({ queryKey: ['admin', 'calendar', date], queryFn: () => admin.listBookingsOn(date), placeholderData: keepPreviousData })
export const useTopups = () => useQuery({ queryKey: ['admin', 'topups'], queryFn: admin.listTopups })
export const useRoomsAdmin = () => useQuery({ queryKey: ['admin', 'rooms'], queryFn: admin.listRoomsAdmin })
export const useUpdateRoom = () =>
  useDataMutation((v: { id: UUID; patch: Parameters<typeof admin.updateRoom>[1] }) => admin.updateRoom(v.id, v.patch))
export const useAddSeat = () => useDataMutation(admin.addSeat)
export const useSetSeatActive = () => useDataMutation((v: { seatId: UUID; isActive: boolean }) => admin.setSeatActive(v.seatId, v.isActive))
export const useUpdateRate = () =>
  useDataMutation((v: { id: UUID; patch: Parameters<typeof admin.updateRate>[1] }) => admin.updateRate(v.id, v.patch))
export const useCreateRoom = () => useDataMutation(admin.createRoom)
export const usePantryAdmin = () => useQuery({ queryKey: ['admin', 'pantry'], queryFn: admin.listPantryAdmin })
export const useUpdatePantryItem = () =>
  useDataMutation((v: { id: UUID; patch: Parameters<typeof admin.updatePantryItem>[1] }) => admin.updatePantryItem(v.id, v.patch))
export const useCreatePantryItem = () => useDataMutation(admin.createPantryItem)

// Setting up real users and places (server only)
export const useVoidIncome = () => useDataMutation(setup.voidIncome)
export const useSaveStudent = () => useDataMutation(setup.saveStudent)
export const useSaveClass = () => useDataMutation(setup.saveClass)
export const useOrganisations = () => useQuery({ queryKey: ['admin', 'organisations'], queryFn: setup.listOrganisations })
export const useSaveOrganisation = () => useDataMutation(setup.saveOrganisation)
export const usePeople = () => useQuery({ queryKey: ['admin', 'people'], queryFn: setup.listPeople })
export const useStudentsWithoutLogin = () => useQuery({ queryKey: ['admin', 'students-without-login'], queryFn: setup.listStudentsWithoutLogin })
export const useAddPerson = () => useDataMutation(setup.addPerson)
export const useChangePerson = () => useDataMutation(setup.changePerson)
export const useChangeMembership = () => useDataMutation(setup.changeMembership)
export const useCreatePasswordLink = () => useMutation({ mutationFn: setup.createPasswordLink })
