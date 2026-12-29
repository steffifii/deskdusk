package sg.deskdusk.booking;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import sg.deskdusk.common.ApiException;

/** Rooms, seats, prices and what is free. */
@Service
public class Rooms {

  public record Room(UUID id, String name, int capacity, String seatingMode, boolean isActive) {}

  public record Seat(UUID id, UUID roomId, String label, boolean isActive) {}

  /** Times are "HH:MM". */
  record Rate(
      UUID id, UUID roomId, String audience, Integer dayOfWeek, String startTime, String endTime, String priceBasis,
      long priceCents, LocalDate effectiveFrom, LocalDate effectiveTo) {}

  record Availability(
      UUID roomId, int capacity, boolean wholeRoomTaken, boolean anyBookingOverlaps, int seatsInUse, int seatsLeft,
      List<UUID> takenSeatIds) {}

  private record Clashes(int wholeRoom, int all, int seatsInUse) {}

  private static final String ROOM = "SELECT id, name, capacity, seating_mode::text AS seating_mode, is_active FROM rooms ";
  private static final String RATE = """
      SELECT id, room_id, audience::text AS audience, day_of_week, to_char(start_time, 'HH24:MI') AS start_time,
             to_char(end_time, 'HH24:MI') AS end_time, price_basis, price_cents, effective_from, effective_to
        FROM room_rates
      """;

  private final JdbcClient jdbc;

  Rooms(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  List<Room> active() {
    return jdbc.sql(ROOM + "WHERE is_active ORDER BY lower(name)").query(Room.class).list();
  }

  Room get(UUID id) {
    return jdbc.sql(ROOM + "WHERE id = :id").param("id", id).query(Room.class).optional().orElseThrow(Rooms::notFound);
  }

  /** Everyone booking (or freeing) this room waits here for each other, until the transaction ends. */
  Room lock(UUID id) {
    return jdbc.sql(ROOM + "WHERE id = :id FOR UPDATE").param("id", id).query(Room.class).optional().orElseThrow(Rooms::notFound);
  }

  List<Seat> seats(UUID roomId) {
    return jdbc.sql("SELECT id, room_id, label, is_active FROM seats WHERE room_id = :room AND is_active ORDER BY length(label), label")
        .param("room", roomId).query(Seat.class).list();
  }

  /** For the admin: switched-off seats too. */
  List<Seat> allSeats(UUID roomId) {
    return jdbc.sql("SELECT id, room_id, label, is_active FROM seats WHERE room_id = :room ORDER BY length(label), label")
        .param("room", roomId).query(Seat.class).list();
  }

  List<Room> all() {
    return jdbc.sql(ROOM + "ORDER BY lower(name)").query(Room.class).list();
  }

  List<Rate> rates() {
    return jdbc.sql(RATE + "ORDER BY room_id, audience, price_basis, start_time").query(Rate.class).list();
  }

  /** Prices that apply to this room, kind of customer and day. 0 = Sunday, as in the app. */
  List<Rate> rates(UUID roomId, String audience, String basis, LocalDate day) {
    return jdbc.sql(RATE + """
             WHERE room_id = :room AND audience::text = :audience AND price_basis = :basis
               AND (day_of_week IS NULL OR day_of_week = :weekday)
               AND effective_from <= :day AND (effective_to IS NULL OR effective_to >= :day)
             ORDER BY start_time, effective_from DESC""")
        .param("room", roomId).param("audience", audience).param("basis", basis)
        .param("weekday", day.getDayOfWeek().getValue() % 7).param("day", day)
        .query(Rate.class).list();
  }

  Availability availability(Room room, OffsetDateTime start, OffsetDateTime end) {
    Clashes clashes = jdbc.sql("""
            SELECT count(*) FILTER (WHERE scope = 'whole_room') AS whole_room, count(*) AS "all",
                   coalesce(sum(seat_count) FILTER (WHERE scope = 'seats'), 0) AS seats_in_use
              FROM bookings
             WHERE room_id = :room AND status IN ('pending_payment', 'confirmed')
               AND period && tstzrange(:start, :end)""")
        .param("room", room.id()).param("start", start).param("end", end).query(Clashes.class).single();
    List<UUID> taken = jdbc.sql("""
            SELECT bs.seat_id FROM booking_seats bs JOIN seats s ON s.id = bs.seat_id
             WHERE s.room_id = :room AND bs.is_active AND bs.period && tstzrange(:start, :end)""")
        .param("room", room.id()).param("start", start).param("end", end).query(UUID.class).list();
    return new Availability(room.id(), room.capacity(), clashes.wholeRoom() > 0, clashes.all() > 0, clashes.seatsInUse(),
        Math.max(0, room.capacity() - clashes.seatsInUse()), taken);
  }

  static ApiException notFound() {
    return ApiException.notFound("Room not found.");
  }
}
