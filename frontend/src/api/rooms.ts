// Rooms & availability. Real backend: GET /rooms, /rooms/:id/seats, /rooms/:id/rates, /rooms/:id/availability
import type { Room, RoomRate, Seat, Timestamp, UUID } from '../types'
import type { RoomAvailability } from '../types/api'
import { getAvailability } from './mock/rules'
import { endpoint, requireUser } from './mock/util'

export function listRooms(): Promise<Room[]> {
  return endpoint((d) => {
    requireUser(d)
    return d.rooms.filter((r) => r.isActive)
  })
}

export function listSeats(roomId: UUID): Promise<Seat[]> {
  return endpoint((d) => {
    requireUser(d)
    return d.seats
      .filter((s) => s.roomId === roomId && s.isActive)
      .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }))
  })
}

export function listRoomRates(): Promise<RoomRate[]> {
  return endpoint((d) => {
    requireUser(d)
    return d.roomRates
  })
}

export function getRoomAvailability(roomId: UUID, start: Timestamp, end: Timestamp): Promise<RoomAvailability> {
  return endpoint((d) => {
    requireUser(d)
    return getAvailability(d, roomId, { start, end })
  }, 150)
}
