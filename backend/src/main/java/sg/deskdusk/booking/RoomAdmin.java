package sg.deskdusk.booking;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import sg.deskdusk.auth.CurrentUser;
import sg.deskdusk.common.ApiException;
import sg.deskdusk.common.AuditLog;
import sg.deskdusk.common.SgTime;

/** The platform admin's rooms, seats, prices and calendar (checked in SecurityConfig). Every change is audited. */
@RestController
class RoomAdmin {

  record View(UUID id, String name, int capacity, String seatingMode, boolean isActive, List<Rooms.Seat> seats, List<Rooms.Rate> rates) {}

  /** A missing field stays as it is. */
  record RoomPatch(String name, Integer capacity, String seatingMode, Boolean isActive) {}

  record NewRoom(
      String name, Integer capacity, String seatingMode, Long dayRoomCents, Long daySeatCents, Long nightRoomCents, Long nightSeatCents) {}

  record SeatPatch(Boolean isActive) {}

  record RatePatch(Long priceCents, String startTime, String endTime) {}

  private final JdbcClient jdbc;
  private final Rooms rooms;
  private final Bookings bookings;
  private final AuditLog audit;

  RoomAdmin(JdbcClient jdbc, Rooms rooms, Bookings bookings, AuditLog audit) {
    this.jdbc = jdbc;
    this.rooms = rooms;
    this.bookings = bookings;
    this.audit = audit;
  }

  @GetMapping("/api/admin/bookings")
  List<BookingView> calendar(@RequestParam LocalDate date) {
    return bookings.on(date);
  }

  @GetMapping("/api/admin/rooms")
  List<View> all() {
    List<Rooms.Rate> rates = rooms.rates();
    return rooms.all().stream().map(r -> view(r, rates)).toList();
  }

  @PatchMapping("/api/admin/rooms/{id}")
  @Transactional
  public View change(@AuthenticationPrincipal CurrentUser admin, @PathVariable UUID id, @RequestBody RoomPatch in) {
    Rooms.Room old = rooms.lock(id);
    var next = new Rooms.Room(id, in.name() == null ? old.name() : in.name().strip(), in.capacity() == null ? old.capacity() : in.capacity(),
        in.seatingMode() == null ? old.seatingMode() : mode(in.seatingMode()), in.isActive() == null ? old.isActive() : in.isActive());
    if (next.name().isEmpty()) throw ApiException.invalid("Give the room a name.");
    if (nameTaken(next.name(), id)) throw ApiException.conflict("bad_request", "Another room already has that name.");
    if (next.capacity() < 1) throw ApiException.invalid("Capacity must be at least 1.");
    int seats = rooms.seats(id).size();
    if (!next.seatingMode().equals("free") && seats > next.capacity()) {
      throw ApiException.invalid("This room has " + seats + " seats. Remove seats before lowering capacity.");
    }
    if (!next.seatingMode().equals("free") && seats == 0) throw ApiException.invalid("Add seats before allowing chosen seats.");
    jdbc.sql("UPDATE rooms SET name = :name, capacity = :capacity, seating_mode = CAST(:mode AS seating_mode), is_active = :active WHERE id = :id")
        .param("name", next.name()).param("capacity", next.capacity()).param("mode", next.seatingMode()).param("active", next.isActive()).param("id", id).update();
    audit.record(admin.id(), "room.updated", "room", id, old, next);
    return view(next, rooms.rates());
  }

  @PostMapping("/api/admin/rooms")
  @ResponseStatus(HttpStatus.CREATED)
  @Transactional
  public View create(@AuthenticationPrincipal CurrentUser admin, @RequestBody NewRoom in) {
    String name = in.name() == null ? "" : in.name().strip();
    if (name.isEmpty()) throw ApiException.invalid("Give the room a name.");
    if (nameTaken(name, new UUID(0, 0))) throw ApiException.conflict("bad_request", "A room with that name already exists.");
    if (in.capacity() == null || in.capacity() < 1 || in.capacity() > 200) throw ApiException.invalid("Capacity must be 1–200.");
    for (Long price : new Long[] {in.dayRoomCents(), in.daySeatCents(), in.nightRoomCents(), in.nightSeatCents()}) {
      if (price == null || price < 0) throw ApiException.invalid("Enter all four prices.");
    }
    var room = new Rooms.Room(UUID.randomUUID(), name, in.capacity(), mode(in.seatingMode()), true);
    jdbc.sql("INSERT INTO rooms (id, name, capacity, seating_mode) VALUES (:id, :name, :capacity, CAST(:mode AS seating_mode))")
        .param("id", room.id()).param("name", name).param("capacity", room.capacity()).param("mode", room.seatingMode()).update();
    if (!room.seatingMode().equals("free")) {
      for (int i = 1; i <= room.capacity(); i++) insertSeat(room.id(), letter(name) + i);
    }
    rate(room.id(), "company", "08:00", "18:00", "room_per_hour", in.dayRoomCents());
    rate(room.id(), "company", "08:00", "18:00", "seat_per_hour", in.daySeatCents());
    rate(room.id(), "tuition_centre", "18:00", "22:00", "room_per_hour", in.nightRoomCents());
    rate(room.id(), "tuition_centre", "18:00", "22:00", "seat_per_hour", in.nightSeatCents());
    audit.record(admin.id(), "room.created", "room", room.id(), null, in);
    return view(room, rooms.rates());
  }

  /** Brings back a removed seat first, otherwise makes the next number. */
  @PostMapping("/api/admin/rooms/{id}/seats")
  @ResponseStatus(HttpStatus.CREATED)
  @Transactional
  public Rooms.Seat addSeat(@AuthenticationPrincipal CurrentUser admin, @PathVariable UUID id) {
    Rooms.Room room = rooms.lock(id);
    List<Rooms.Seat> seats = rooms.allSeats(id);
    if (seats.stream().filter(Rooms.Seat::isActive).count() >= room.capacity()) {
      throw ApiException.invalid("All seats are in use — raise the capacity first.");
    }
    Rooms.Seat removed = seats.stream().filter(s -> !s.isActive()).findFirst().orElse(null);
    if (removed != null) return switchSeat(admin, removed, true);
    String prefix = seats.isEmpty() ? letter(room.name()) : seats.getFirst().label().replaceAll("\\d+$", "");
    int last = seats.stream().map(s -> s.label().replaceAll("^\\D+", "")).filter(n -> n.matches("\\d{1,6}")).mapToInt(Integer::parseInt).max().orElse(0);
    var seat = new Rooms.Seat(insertSeat(id, prefix + (last + 1)), id, prefix + (last + 1), true);
    audit.record(admin.id(), "seat.created", "seat", seat.id(), null, seat);
    return seat;
  }

  @PatchMapping("/api/admin/seats/{id}")
  @Transactional
  public Rooms.Seat changeSeat(@AuthenticationPrincipal CurrentUser admin, @PathVariable UUID id, @RequestBody SeatPatch in) {
    UUID roomId = jdbc.sql("SELECT room_id FROM seats WHERE id = :id").param("id", id).query(UUID.class).optional()
        .orElseThrow(() -> ApiException.notFound("Seat not found."));
    if (in.isActive() == null) throw ApiException.invalid("Choose whether the seat is in use.");
    // the room's lock keeps someone from booking the seat while we remove it
    Rooms.Room room = rooms.lock(roomId);
    List<Rooms.Seat> seats = rooms.allSeats(roomId);
    Rooms.Seat seat = seats.stream().filter(s -> s.id().equals(id)).findFirst().orElseThrow();
    if (seat.isActive() == in.isActive()) return seat;
    if (in.isActive() && seats.stream().filter(Rooms.Seat::isActive).count() >= room.capacity()) {
      throw ApiException.invalid("All seats are in use — raise the capacity first.");
    }
    if (!in.isActive()) {
      boolean booked = jdbc.sql("SELECT EXISTS (SELECT 1 FROM booking_seats WHERE seat_id = :id AND is_active AND upper(period) > now())")
          .param("id", id).query(Boolean.class).single();
      if (booked) throw ApiException.conflict("bad_request", "Seat " + seat.label() + " has upcoming bookings, so it can't be removed yet.");
    }
    return switchSeat(admin, seat, in.isActive());
  }

  /** New bookings pay the new price. Bookings already made keep theirs. */
  @PutMapping("/api/admin/room-rates/{id}")
  @Transactional
  public Rooms.Rate changeRate(@AuthenticationPrincipal CurrentUser admin, @PathVariable UUID id, @RequestBody RatePatch in) {
    UUID roomId = jdbc.sql("SELECT room_id FROM room_rates WHERE id = :id").param("id", id).query(UUID.class).optional()
        .orElseThrow(() -> ApiException.notFound("Rate not found."));
    rooms.lock(roomId);
    Rooms.Rate old = rate(id);
    if (in.priceCents() == null || in.priceCents() < 0) throw ApiException.invalid("Enter a valid price.");
    LocalTime start = time(in.startTime()), end = time(in.endTime());
    if (!end.isAfter(start)) throw ApiException.invalid("End time must be after start time.");
    jdbc.sql("UPDATE room_rates SET price_cents = :price, start_time = :start, end_time = :end WHERE id = :id")
        .param("price", in.priceCents()).param("start", start).param("end", end).param("id", id).update();
    Rooms.Rate next = rate(id);
    audit.record(admin.id(), "room_rate.updated", "room_rate", id, old, next);
    return next;
  }

  private Rooms.Rate rate(UUID id) {
    return rooms.rates().stream().filter(r -> r.id().equals(id)).findFirst().orElseThrow();
  }

  private View view(Rooms.Room r, List<Rooms.Rate> rates) {
    return new View(r.id(), r.name(), r.capacity(), r.seatingMode(), r.isActive(), rooms.allSeats(r.id()),
        rates.stream().filter(x -> x.roomId().equals(r.id())).toList());
  }

  private Rooms.Seat switchSeat(CurrentUser admin, Rooms.Seat seat, boolean active) {
    jdbc.sql("UPDATE seats SET is_active = :active WHERE id = :id").param("active", active).param("id", seat.id()).update();
    var next = new Rooms.Seat(seat.id(), seat.roomId(), seat.label(), active);
    audit.record(admin.id(), "seat.updated", "seat", seat.id(), seat, next);
    return next;
  }

  private UUID insertSeat(UUID room, String label) {
    return jdbc.sql("INSERT INTO seats (room_id, label) VALUES (:room, :label) RETURNING id").param("room", room).param("label", label).query(UUID.class).single();
  }

  private void rate(UUID room, String audience, String from, String to, String basis, long cents) {
    jdbc.sql("""
            INSERT INTO room_rates (room_id, audience, start_time, end_time, price_basis, price_cents, effective_from)
            VALUES (:room, CAST(:audience AS org_type), CAST(:from AS time), CAST(:to AS time), :basis, :cents, :today)""")
        .param("room", room).param("audience", audience).param("from", from).param("to", to).param("basis", basis).param("cents", cents)
        .param("today", SgTime.today()).update();
  }

  private boolean nameTaken(String name, UUID exceptId) {
    return jdbc.sql("SELECT EXISTS (SELECT 1 FROM rooms WHERE lower(name) = lower(:name) AND id <> :id)").param("name", name).param("id", exceptId).query(Boolean.class).single();
  }

  private static String letter(String name) {
    return name.substring(0, name.offsetByCodePoints(0, 1)).toUpperCase();
  }

  private static String mode(String mode) {
    if (mode == null || !List.of("free", "assigned", "both").contains(mode)) throw ApiException.invalid("Choose free sitting, chosen seats, or both.");
    return mode;
  }

  private static LocalTime time(String text) {
    try {
      if (text != null && text.matches("\\d{2}:\\d{2}")) return LocalTime.parse(text);
    } catch (java.time.format.DateTimeParseException e) {
      // falls through
    }
    throw ApiException.invalid("Enter times as HH:MM.");
  }
}
