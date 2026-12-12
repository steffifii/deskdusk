// TanStack Query wrappers around the API layer.
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Timestamp, UUID } from '../types'
import type { BookingRequest } from '../types/api'
import { bookings, pantry, rooms, wallets } from './index'
import type { CartLine } from './pantry'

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

export function useCreateBooking() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (req: BookingRequest) => bookings.createBooking(req),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['bookings'] })
      qc.invalidateQueries({ queryKey: ['rooms'] })
      qc.invalidateQueries({ queryKey: ['wallet'] })
    },
  })
}

export function useRequestCancellation() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (v: { bookingId: UUID; reason: string }) => bookings.requestCancellation(v.bookingId, v.reason),
    onSettled: () => qc.invalidateQueries({ queryKey: ['bookings'] }),
  })
}

export function usePlacePantryOrder() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (lines: CartLine[]) => pantry.placePantryOrder(lines),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['pantry'] })
      qc.invalidateQueries({ queryKey: ['wallet'] })
    },
  })
}

export function useCreateTopup() {
  return useMutation({ mutationFn: wallets.createTopup })
}

export function usePayTopup() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (v: { topupId: UUID; cardNumber: string }) => wallets.payTopup(v.topupId, v.cardNumber),
    onSettled: () => qc.invalidateQueries({ queryKey: ['wallet'] }),
  })
}
