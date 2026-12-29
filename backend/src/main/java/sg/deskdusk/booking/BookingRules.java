package sg.deskdusk.booking;

import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.OffsetDateTime;
import java.time.format.DateTimeFormatter;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import sg.deskdusk.common.ApiException;
import sg.deskdusk.common.SgTime;

/** Every booking rule and the price. Same rules and messages as frontend/src/api/mock/rules.ts. */
@Component
class BookingRules {

  record Quote(String audience, String priceBasis, long rateCents, double hours, int units, long priceCents) {}

  /** seatCount is null for a whole room. */
  record Checked(Quote quote, Integer seatCount, OffsetDateTime start, OffsetDateTime end) {}

  private final JdbcClient jdbc;
  private final Rooms rooms;

  BookingRules(JdbcClient jdbc, Rooms rooms) {
    this.jdbc = jdbc;
    this.rooms = rooms;
  }

  /** When booking, the caller must hold the room's lock, so nothing can change between this check and the save. */
  Checked check(BookingRequest request, Rooms.Room room) {
    if (!room.isActive()) throw Rooms.notFound();
    if (request.start() == null || request.end() == null || !request.end().isAfter(request.start())) {
      throw refuse("invalid_period", "End time must be after start time.");
    }
    OffsetDateTime start = SgTime.of(request.start());
    OffsetDateTime end = SgTime.of(request.end());
    if (start.isBefore(OffsetDateTime.now())) throw refuse("in_past", "That time has already passed.");
    Duration length = Duration.between(start, end);
    if (start.getSecond() != 0 || start.getNano() != 0 || length.getNano() != 0 || length.toSeconds() % 1800 != 0) {
      throw refuse("invalid_period", "Bookings are in 30-minute steps.");
    }

    Integer seatCount = switch (request.scope() == null ? "" : request.scope()) {
      case "whole_room" -> {
        checkWholeRoom(room, rooms.availability(room, start, end));
        yield null;
      }
      case "seats" -> checkSeats(request, room, rooms.availability(room, start, end));
      default -> throw ApiException.invalid("Choose the whole room or seats.");
    };

    // companies pay day rates, tuition centres night rates
    String audience = jdbc.sql("SELECT org_type::text FROM organisations WHERE id = :id").param("id", request.orgId()).query(String.class).single();
    String basis = seatCount == null ? "room_per_hour" : "seat_per_hour";
    Rooms.Rate rate = findRate(room, audience, basis, start, end);
    int units = seatCount == null ? 1 : seatCount;
    long halfHours = length.toMinutes() / 30;
    long each = (rate.priceCents() * halfHours + 1) / 2; // half a cent rounds up
    return new Checked(new Quote(audience, basis, rate.priceCents(), halfHours / 2.0, units, each * units), seatCount, start, end);
  }

  private static void checkWholeRoom(Rooms.Room room, Rooms.Availability now) {
    if (now.wholeRoomTaken()) throw ApiException.conflict("conflict", room.name() + " is already booked for part of that time.");
    if (now.anyBookingOverlaps()) {
      throw ApiException.conflict("conflict", "Some seats in " + room.name() + " are already booked then, so the whole room isn't free.");
    }
  }

  private int checkSeats(BookingRequest request, Rooms.Room room, Rooms.Availability now) {
    if (now.wholeRoomTaken()) throw ApiException.conflict("conflict", room.name() + " is booked as a whole room at that time.");
    int seatCount;
    List<UUID> chosen = request.chosenSeats();
    if (!chosen.isEmpty()) {
      if (room.seatingMode().equals("free")) throw ApiException.invalid(room.name() + " is free sitting only — choose a seat count.");
      if (new HashSet<>(chosen).size() != chosen.size()) throw ApiException.invalid("A seat was chosen twice.");
      List<Rooms.Seat> seats = rooms.seats(room.id());
      for (UUID id : chosen) {
        Rooms.Seat seat = seats.stream().filter(s -> s.id().equals(id)).findFirst()
            .orElseThrow(() -> ApiException.invalid("That seat is not in this room."));
        if (now.takenSeatIds().contains(id)) {
          throw ApiException.conflict("conflict", "Seat " + seat.label() + " was just booked by someone else. Please pick another.");
        }
      }
      seatCount = chosen.size();
    } else {
      if (room.seatingMode().equals("assigned")) throw ApiException.invalid(room.name() + " needs chosen seats — tap seats on the map.");
      if (request.seatCount() == null || request.seatCount() < 1) throw ApiException.invalid("Choose at least one seat.");
      seatCount = request.seatCount();
    }
    if (seatCount > now.seatsLeft()) {
      throw ApiException.conflict("capacity", now.seatsLeft() == 0
          ? room.name() + " is full at that time."
          : "Only " + now.seatsLeft() + " of " + room.capacity() + " seats are left in " + room.name() + " at that time.");
    }
    return seatCount;
  }

  /** The price that covers the whole booking: one day, inside the rate's hours. */
  private Rooms.Rate findRate(Rooms.Room room, String audience, String basis, OffsetDateTime start, OffsetDateTime end) {
    LocalDate day = start.toLocalDate();
    List<Rooms.Rate> rates = rooms.rates(room.id(), audience, basis, day);
    boolean sameDay = end.toLocalDate().equals(day);
    return rates.stream()
        .filter(r -> sameDay && !LocalTime.parse(r.startTime()).isAfter(start.toLocalTime()) && !LocalTime.parse(r.endTime()).isBefore(end.toLocalTime()))
        .findFirst()
        .orElseThrow(() -> {
          String label = audience.equals("company") ? "Day" : "Night";
          if (rates.isEmpty()) return refuse("no_rate", "This room has no " + label.toLowerCase() + " rate for that day.");
          String hours = rates.stream().map(r -> clock(r.startTime()) + "–" + clock(r.endTime())).distinct().collect(Collectors.joining(", "));
          return refuse("no_rate", label + " rates for this room apply " + hours + ". Please pick a time inside those hours.");
        });
  }

  private static String clock(String time) {
    LocalTime t = LocalTime.parse(time);
    return t.format(DateTimeFormatter.ofPattern(t.getMinute() == 0 ? "h a" : "h:mm a", Locale.ENGLISH)).toLowerCase(Locale.ENGLISH);
  }

  private static ApiException refuse(String code, String message) {
    return new ApiException(HttpStatus.UNPROCESSABLE_CONTENT, code, message);
  }
}
