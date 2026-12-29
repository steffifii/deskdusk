package sg.deskdusk.booking;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import sg.deskdusk.MoneyTest;

/** One test per booking rule, with the same messages as the app's mock. */
class BookingRulesTest extends MoneyTest {

  @Test
  void dayRatesForCompaniesAndNightRatesForTuition() {
    UUID room = room("both", 6);
    var day = post("/api/bookings/quote", ali.token(), wholeRoom(acme, room, "10:00", "11:30")).body();
    assertThat(day.path("audience").asString()).isEqualTo("company");
    assertThat(day.path("rateCents").asLong()).isEqualTo(4000);
    assertThat(day.path("hours").asDouble()).isEqualTo(1.5);
    assertThat(day.path("priceCents").asLong()).isEqualTo(6000);
    var seats = post("/api/bookings/quote", ali.token(), freeSeats(acme, room, "10:00", "12:00", 3)).body();
    assertThat(seats.path("units").asInt()).isEqualTo(3);
    assertThat(seats.path("priceCents").asLong()).isEqualTo(4800);
    var night = post("/api/bookings/quote", raj.token(), wholeRoom(centre, room, "19:00", "21:00")).body();
    assertThat(night.path("priceCents").asLong()).isEqualTo(7000);
    assertThat(jdbc.sql("SELECT count(*) FROM bookings WHERE room_id = :r").param("r", room).query(Long.class).single()).as("a quote books nothing").isZero();
  }

  @Test
  void halfACentRoundsUp() {
    UUID room = room("both", 6);
    jdbc.sql("UPDATE room_rates SET price_cents = 4001 WHERE room_id = :r").param("r", room).update();
    assertThat(post("/api/bookings/quote", ali.token(), wholeRoom(acme, room, "10:00", "10:30")).body().path("priceCents").asLong()).isEqualTo(2001);
  }

  @Test
  void bookingOutsideTheRateHoursIsRefused() {
    UUID room = room("both", 6);
    String dayHours = "Day rates for this room apply 8 am–6 pm. Please pick a time inside those hours.";
    refused(book(ali, wholeRoom(acme, room, "07:30", "09:00")), 422, "no_rate", dayHours);
    refused(book(ali, wholeRoom(acme, room, "17:30", "18:30")), 422, "no_rate", dayHours);
    refused(book(raj, wholeRoom(centre, room, "10:00", "11:00")), 422, "no_rate",
        "Night rates for this room apply 6 pm–10 pm. Please pick a time inside those hours.");
    jdbc.sql("DELETE FROM room_rates WHERE room_id = :r").param("r", room).update();
    refused(book(ali, wholeRoom(acme, room, "10:00", "11:00")), 422, "no_rate", "This room has no day rate for that day.");
    // into the next day
    rate(room, "company", "08:00", "18:00", "room_per_hour", 4000);
    var twoDays = with(wholeRoom(acme, room, "10:00", "11:00"), "end", day.plusDays(1) + "T11:00:00+08:00");
    refused(book(ali, twoDays), 422, "no_rate", dayHours);
  }

  @Test
  void aRateCanBeForOneWeekdayAndCertainDates() {
    UUID room = room("both", 6);
    int weekday = day.getDayOfWeek().getValue() % 7;
    jdbc.sql("UPDATE room_rates SET day_of_week = :d WHERE room_id = :r").param("d", (weekday + 1) % 7).param("r", room).update();
    refused(book(ali, wholeRoom(acme, room, "10:00", "11:00")), 422, "no_rate", "This room has no day rate for that day.");
    jdbc.sql("UPDATE room_rates SET day_of_week = :d, effective_to = :end WHERE room_id = :r").param("d", weekday).param("end", day.minusDays(1)).param("r", room).update();
    refused(book(ali, wholeRoom(acme, room, "10:00", "11:00")), 422, "no_rate", "This room has no day rate for that day.");
    jdbc.sql("UPDATE room_rates SET effective_to = :end WHERE room_id = :r").param("end", day).param("r", room).update();
    assertThat(post("/api/bookings/quote", ali.token(), wholeRoom(acme, room, "10:00", "11:00")).status()).isEqualTo(200);
  }

  @Test
  void timesMustMakeSense() {
    UUID room = room("both", 6);
    refused(book(ali, wholeRoom(acme, room, "11:00", "10:00")), 422, "invalid_period", "End time must be after start time.");
    refused(book(ali, wholeRoom(acme, room, "11:00", "11:00")), 422, "invalid_period", "End time must be after start time.");
    refused(book(ali, wholeRoom(acme, room, "11:00", "11:45")), 422, "invalid_period", "Bookings are in 30-minute steps.");
    var past = with(wholeRoom(acme, room, "10:00", "11:00"), "start", "2025-01-06T10:00:00+08:00", "end", "2025-01-06T11:00:00+08:00");
    refused(book(ali, past), 422, "in_past", "That time has already passed.");
    assertThat(book(ali, with(past, "start", "soon")).status()).isEqualTo(400);
    // the same moment written in another time zone is fine
    give(ali.wallet(), 10000);
    var utc = with(wholeRoom(acme, room, "10:00", "11:00"), "start", day + "T02:00:00Z", "end", day + "T03:00:00Z");
    assertThat(book(ali, utc).body().path("period").path("start").asString()).startsWith(day + "T10:00").endsWith("+08:00");
  }

  @Test
  void wholeRoomAndSeatBookingsCannotOverlap() {
    give(ali.wallet(), 50000);
    UUID room = room("both", 6);
    String name = roomName(room);
    id(book(ali, wholeRoom(acme, room, "10:00", "12:00")));
    refused(book(ali, wholeRoom(acme, room, "11:00", "13:00")), 409, "conflict", name + " is already booked for part of that time.");
    refused(book(ali, freeSeats(acme, room, "11:30", "12:30", 1)), 409, "conflict", name + " is booked as a whole room at that time.");
    id(book(ali, freeSeats(acme, room, "12:00", "13:00", 1))); // straight after is fine
    refused(book(ali, wholeRoom(acme, room, "12:30", "14:00")), 409, "conflict",
        "Some seats in " + name + " are already booked then, so the whole room isn't free.");
    id(book(ali, wholeRoom(acme, room, "13:00", "14:00")));
  }

  @Test
  void seatRules() {
    give(ali.wallet(), 50000);
    UUID both = room("both", 4), free = room("free", 4), assigned = room("assigned", 4);
    UUID a1 = seats(both).get(0), a2 = seats(both).get(1);
    id(book(ali, chosenSeats(acme, both, "10:00", "11:00", a1)));
    refused(book(ali, chosenSeats(acme, both, "10:30", "11:30", a2, a1)), 409, "conflict", "Seat A1 was just booked by someone else. Please pick another.");
    refused(book(ali, chosenSeats(acme, both, "10:00", "11:00", a2, a2)), 422, "bad_request", "A seat was chosen twice.");
    refused(book(ali, chosenSeats(acme, both, "10:00", "11:00", seats(assigned).get(0))), 422, "bad_request", "That seat is not in this room.");
    refused(book(ali, chosenSeats(acme, free, "10:00", "11:00", a1)), 422, "bad_request", roomName(free) + " is free sitting only — choose a seat count.");
    refused(book(ali, freeSeats(acme, assigned, "10:00", "11:00", 1)), 422, "bad_request", roomName(assigned) + " needs chosen seats — tap seats on the map.");
    refused(book(ali, freeSeats(acme, free, "10:00", "11:00", 0)), 422, "bad_request", "Choose at least one seat.");
    refused(book(ali, freeSeats(acme, free, "10:00", "11:00", -2)), 422, "bad_request", "Choose at least one seat.");
    assertThat(book(ali, with(freeSeats(acme, free, "10:00", "11:00", 1), "seatCount", 1.5)).status()).as("half a seat").isEqualTo(400);
    refused(book(ali, freeSeats(acme, both, "10:00", "11:00", 4)), 409, "capacity",
        "Only 3 of 4 seats are left in " + roomName(both) + " at that time.");
    id(book(ali, freeSeats(acme, both, "10:00", "11:00", 3)));
    refused(book(ali, freeSeats(acme, both, "10:00", "11:00", 1)), 409, "capacity", roomName(both) + " is full at that time.");
    refused(book(ali, with(wholeRoom(acme, free, "10:00", "11:00"), "scope", "sofa")), 422, "bad_request", "Choose the whole room or seats.");
    jdbc.sql("UPDATE seats SET is_active = FALSE WHERE id = :s").param("s", a2).update();
    refused(book(ali, chosenSeats(acme, both, "14:00", "15:00", a2)), 422, "bad_request", "That seat is not in this room.");
  }

  @Test
  void availabilityShowsWhatIsTaken() {
    give(ali.wallet(), 50000);
    UUID room = room("both", 6);
    UUID a3 = seats(room).get(2);
    id(book(ali, chosenSeats(acme, room, "10:00", "11:00", a3)));
    id(book(ali, freeSeats(acme, room, "10:30", "11:30", 2)));
    var now = get(availability(room, "10:30", "11:00"), mei.token()).body();
    assertThat(now.path("seatsInUse").asInt()).isEqualTo(3);
    assertThat(now.path("seatsLeft").asInt()).isEqualTo(3);
    assertThat(now.path("takenSeatIds").get(0).asString()).isEqualTo(a3.toString());
    assertThat(now.path("anyBookingOverlaps").asBoolean()).isTrue();
    assertThat(now.path("wholeRoomTaken").asBoolean()).isFalse();
    var later = get(availability(room, "11:30", "12:00"), mei.token()).body();
    assertThat(later.path("seatsLeft").asInt()).isEqualTo(6);
    assertThat(later.path("anyBookingOverlaps").asBoolean()).isFalse();
  }

  @Test
  void roomsThatAreClosedOrUnknownCannotBeBooked() {
    UUID room = room("both", 6);
    assertThat(get("/api/rooms", ali.token()).body().toString()).contains(room.toString());
    jdbc.sql("UPDATE rooms SET is_active = FALSE WHERE id = :r").param("r", room).update();
    refused(book(ali, wholeRoom(acme, room, "10:00", "11:00")), 404, "not_found", "Room not found.");
    refused(book(ali, wholeRoom(acme, UUID.randomUUID(), "10:00", "11:00")), 404, "not_found", "Room not found.");
    assertThat(get("/api/rooms", ali.token()).body().toString()).doesNotContain(room.toString());
  }

  @Test
  void onlyEmployeesManagersAndTeachersOfThatPlaceCanBook() {
    UUID room = room("both", 6);
    Person zoe = person("Zoe", centre, "student"), grace = person("Grace", centre, "centre_admin");
    String no = "You don't have access to that organisation.";
    for (Person who : List.of(zoe, grace, ali)) {
      give(who.wallet(), 10000);
      refused(book(who, wholeRoom(centre, room, "19:00", "20:00")), 403, "forbidden", no);
      refused(post("/api/bookings/quote", who.token(), wholeRoom(centre, room, "19:00", "20:00")), 403, "forbidden", no);
    }
    assertThat(post("/api/bookings", null, wholeRoom(acme, room, "10:00", "11:00")).status()).isEqualTo(401);
    jdbc.sql("UPDATE org_memberships SET is_active = FALSE WHERE user_id = :u").param("u", raj.id()).update();
    refused(book(raj, wholeRoom(centre, room, "19:00", "20:00")), 403, "forbidden", no);
    for (Person who : List.of(zoe, grace, ali)) assertThat(balance(who.wallet())).isEqualTo(10000);
  }

  private String availability(UUID room, String from, String to) {
    return "/api/rooms/" + room + "/availability?start=" + at(from).replace("+", "%2B") + "&end=" + at(to).replace("+", "%2B");
  }
}
