package sg.deskdusk.booking;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;
import sg.deskdusk.MoneyTest;

/** Paying, retrying, cancelling and refunding, including many people at the same moment. */
class BookingMoneyTest extends MoneyTest {

  // --- paying -----------------------------------------------------------

  @Test
  void aBookingTakesTheMoneyAndWritesOneLedgerRow() {
    give(ali.wallet(), 10000);
    UUID room = room("both", 6);
    Reply booked = book(ali, chosenSeats(acme, room, "10:00", "12:00", seats(room).get(1), seats(room).get(0)));
    UUID id = id(booked);
    assertThat(booked.body().path("status").asString()).isEqualTo("confirmed");
    assertThat(booked.body().path("seatLabels").toString()).isEqualTo("[\"A1\",\"A2\"]");
    assertThat(booked.body().path("paidFrom").asString()).isEqualTo("own");
    assertThat(get("/api/wallets/me", ali.token()).body().path("balanceCents").asLong()).isEqualTo(6800);
    var row = get("/api/wallets/me/transactions", ali.token()).body().get(0);
    assertThat(row.path("amountCents").asLong()).isEqualTo(-3200);
    assertThat(row.path("balanceAfterCents").asLong()).isEqualTo(6800);
    assertThat(row.path("referenceId").asString()).isEqualTo(id.toString());
    assertThat(row.path("description").asString()).isEqualTo(roomName(room) + " booking");
    assertThat(row.path("walletName").asString()).isEqualTo("My wallet");
  }

  @Test
  void withoutEnoughMoneyNothingIsBooked() {
    give(ali.wallet(), 3999);
    UUID room = room("both", 6);
    refused(book(ali, wholeRoom(acme, room, "10:00", "11:00")), 402, "insufficient_funds", "Not enough money in your wallet. Top up and try again.");
    assertThat(bookings(room)).isZero();
    assertThat(balance(ali.wallet())).isEqualTo(3999);
    give(ali.wallet(), 1);
    id(book(ali, wholeRoom(acme, room, "10:00", "11:00")));
    assertThat(balance(ali.wallet())).as("the last cent can be spent").isZero();
  }

  @Test
  void onlyManagersPayFromTheirOwnCompanysWallet() {
    give(acmeWallet, 10000);
    UUID room = room("both", 6);
    refused(book(ali, with(wholeRoom(acme, room, "10:00", "11:00"), "payFrom", "company")), 403, "forbidden", "You don't have access to that organisation.");
    UUID other = org("company");
    jdbc.sql("INSERT INTO wallets (org_id) VALUES (:o)").param("o", other).update();
    refused(book(mei, with(wholeRoom(other, room, "10:00", "11:00"), "payFrom", "company")), 403, "forbidden", "You don't have access to that organisation.");
    refused(book(mei, with(wholeRoom(acme, room, "10:00", "11:00"), "payFrom", "someone else")), 422, "bad_request", "Pick a wallet to pay from.");
    assertThat(balance(acmeWallet)).isEqualTo(10000);

    Reply booked = book(mei, with(wholeRoom(acme, room, "10:00", "11:00"), "payFrom", "company"));
    id(booked);
    assertThat(booked.body().path("paidFrom").asString()).isEqualTo("company");
    assertThat(balance(acmeWallet)).isEqualTo(6000);
    assertThat(balance(mei.wallet())).isZero();
    var seen = get("/api/wallets/me/transactions", mei.token()).body();
    assertThat(seen.size()).isEqualTo(1);
    assertThat(seen.get(0).path("ownWallet").asBoolean()).isFalse();
    assertThat(seen.get(0).path("byName").asString()).isEqualTo("Mei");
    assertThat(get("/api/wallets/me/transactions", ali.token()).body().size()).as("not visible to employees").isZero();
  }

  @Test
  void aFreeRoomNeedsNoMoneyAndNoLedgerRow() {
    UUID room = room("both", 6);
    jdbc.sql("UPDATE room_rates SET price_cents = 0 WHERE room_id = :r").param("r", room).update();
    UUID id = id(book(ali, wholeRoom(acme, room, "10:00", "11:00")));
    assertThat(book(ali, wholeRoom(acme, room, "10:00", "11:00")).status()).isEqualTo(409);
    UUID request = askToCancel(ali, id);
    assertThat(decide(request, Map.of("action", "approve_full")).status()).isEqualTo(200);
    assertThat(get("/api/wallets/me/transactions", ali.token()).body().size()).isZero();
  }

  @Test
  void everyoneSeesOnlyTheirOwnBookingsAndLedger() {
    give(ali.wallet(), 10000);
    UUID booking = id(book(ali, wholeRoom(acme, room("both", 6), "10:00", "11:00")));
    assertThat(get("/api/bookings/mine?orgId=" + acme, ali.token()).body().get(0).path("id").asString()).isEqualTo(booking.toString());
    assertThat(get("/api/bookings/mine?orgId=" + acme, mei.token()).body().size()).isZero();
    assertThat(get("/api/bookings/mine?orgId=" + acme, raj.token()).status()).isEqualTo(403);
    assertThat(get("/api/wallets/me/transactions", mei.token()).body().size()).isZero();
    refused(post("/api/bookings/" + booking + "/refund-requests", mei.token(), Map.of("reason", "x")), 404, "not_found", "Booking not found.");
  }

  // --- the same request sent again ------------------------------------------

  @Test
  void sendingTheSameRequestAgainNeverPaysTwice() {
    give(ali.wallet(), 50000);
    UUID room = room("both", 6);
    var request = with(chosenSeats(acme, room, "10:00", "11:00", seats(room).get(0)), "clientRequestId", UUID.randomUUID());
    UUID first = id(book(ali, request));
    assertThat(id(book(ali, request))).isEqualTo(first);
    assertThat(balance(ali.wallet())).isEqualTo(49200);
    // a different booking with the same id is a mistake, not a retry
    String used = "That request was already used for another booking.";
    refused(book(ali, with(request, "end", at("12:00"))), 409, "duplicate_request", used);
    refused(book(ali, with(request, "seatIds", List.of(seats(room).get(1)))), 409, "duplicate_request", used);
    // someone else's id doesn't get them Ali's booking
    give(mei.wallet(), 10000);
    assertThat(id(book(mei, with(request, "seatIds", List.of(seats(room).get(1)))))).isNotEqualTo(first);
    assertThat(bookings(room)).isEqualTo(2);
  }

  @Test
  void theSameRequestTwentyTimesAtOnceBooksAndPaysOnce() {
    give(ali.wallet(), 50000);
    UUID room = room("both", 20);
    var request = with(freeSeats(acme, room, "10:00", "11:00", 1), "clientRequestId", UUID.randomUUID());
    List<Reply> replies = together(20, i -> book(ali, request));
    assertThat(count(replies, 201)).isEqualTo(20);
    assertThat(replies.stream().map(MoneyTest::id).distinct()).hasSize(1);
    assertThat(bookings(room)).isEqualTo(1);
    assertThat(balance(ali.wallet())).isEqualTo(49200);
  }

  // --- many people at the same moment ----------------------------------------

  @Test
  void twentyPeopleWantTheSameSeat() {
    UUID room = room("assigned", 6);
    UUID seat = seats(room).get(0);
    List<Person> people = crowd(20, 5000);
    List<Reply> replies = together(20, i -> book(people.get(i), chosenSeats(acme, room, "10:00", "11:00", seat)));
    assertThat(count(replies, 201)).isEqualTo(1);
    assertThat(count(replies, 409)).isEqualTo(19);
    assertThat(bookings(room)).isEqualTo(1);
    assertThat(people.stream().mapToLong(p -> balance(p.wallet())).sum()).as("only the winner paid").isEqualTo(20 * 5000 - 800);
  }

  @Test
  void twentyPeopleWantTheSameRoomAtOverlappingTimes() {
    UUID room = room("both", 6);
    List<Person> people = crowd(20, 10000);
    String[] starts = {"10:00", "10:30", "11:00", "11:30"};
    List<Reply> replies = together(20, i -> book(people.get(i), wholeRoom(acme, room, starts[i % 4], "12:00")));
    assertThat(count(replies, 201)).isEqualTo(1);
    assertThat(count(replies, 409)).isEqualTo(19);
  }

  @Test
  void theWholeRoomAndItsSeatsAreNeverSoldTogether() {
    UUID room = room("both", 20);
    List<Person> people = crowd(20, 10000);
    List<Reply> replies = together(20, i -> book(people.get(i),
        i % 2 == 0 ? wholeRoom(acme, room, "10:00", "11:00") : freeSeats(acme, room, "10:00", "11:00", 1)));
    assertThat(count(replies, 201) + count(replies, 409)).isEqualTo(20);
    long whole = jdbc.sql("SELECT count(*) FROM bookings WHERE room_id = :r AND scope = 'whole_room'").param("r", room).query(Long.class).single();
    long seats = bookings(room) - whole;
    assertThat(whole == 1 && seats == 0 || whole == 0 && seats == 10).as("whole=%s seats=%s", whole, seats).isTrue();
  }

  @Test
  void freeSittingNeverGoesOverTheRoomsCapacity() {
    UUID room = room("both", 10);
    UUID a1 = seats(room).get(0);
    List<Person> people = crowd(20, 10000);
    // chosen seats count towards the same limit
    List<Reply> replies = together(20, i -> book(people.get(i),
        i == 0 ? chosenSeats(acme, room, "10:00", "11:00", a1) : freeSeats(acme, room, "10:00", "11:00", 1)));
    assertThat(count(replies, 201)).isEqualTo(10);
    assertThat(count(replies, 409)).isEqualTo(10);
    assertThat(jdbc.sql("SELECT sum(seat_count) FROM bookings WHERE room_id = :r").param("r", room).query(Long.class).single()).isEqualTo(10);
  }

  @Test
  void thirtyPaymentsFromOneWalletNeverOverspendIt() {
    give(ali.wallet(), 7 * 4000 + 3999);
    List<UUID> rooms = IntStream.range(0, 30).mapToObj(i -> room("free", 5)).toList();
    List<Reply> replies = together(30, i -> book(ali, wholeRoom(acme, rooms.get(i), "10:00", "11:00")));
    assertThat(count(replies, 201)).isEqualTo(7);
    assertThat(count(replies, 402)).isEqualTo(23);
    assertThat(balance(ali.wallet())).isEqualTo(3999);
    assertThat(rooms.stream().mapToLong(this::bookings).sum()).isEqualTo(7);
  }

  @Test
  void twoManagersSpendTheCompanyWalletAtTheSameTime() {
    give(acmeWallet, 5 * 4000);
    Person second = person("Second", acme, "manager");
    List<UUID> rooms = IntStream.range(0, 16).mapToObj(i -> room("free", 5)).toList();
    List<Reply> replies = together(16, i -> book(i % 2 == 0 ? mei : second,
        with(wholeRoom(acme, rooms.get(i), "10:00", "11:00"), "payFrom", "company")));
    assertThat(count(replies, 201)).isEqualTo(5);
    assertThat(count(replies, 402)).isEqualTo(11);
    assertThat(balance(acmeWallet)).isZero();
  }

  @Test
  void bookingPayingAndRefundingAtOnceNeverGetsStuck() {
    give(ali.wallet(), 100000);
    UUID one = room("both", 20), two = room("both", 20);
    List<UUID> requests = IntStream.range(0, 8)
        .mapToObj(i -> askToCancel(ali, id(book(ali, freeSeats(acme, i % 2 == 0 ? one : two, "10:00", "11:00", 1))))).toList();
    List<Reply> replies = together(24, i -> i < 8
        ? decide(requests.get(i), Map.of("action", "approve_full"))
        : book(ali, freeSeats(acme, i % 2 == 0 ? two : one, "10:00", "11:00", 1)));
    assertThat(replies).allMatch(r -> r.status() == 200 || r.status() == 201);
    assertThat(balance(ali.wallet())).isEqualTo(100000 - 16 * 800);
  }

  // --- cancelling and refunds --------------------------------------------------

  @Test
  void askingToCancelRefundsNothingByItself() {
    give(ali.wallet(), 10000);
    UUID room = room("both", 6);
    UUID booking = id(book(ali, wholeRoom(acme, room, "10:00", "11:00")));
    refused(cancel(ali, booking, "  "), 422, "bad_request", "Please tell us why you want to cancel.");
    Reply asked = cancel(ali, booking, " Meeting moved ");
    assertThat(asked.status()).isEqualTo(201);
    assertThat(asked.body().path("reason").asString()).isEqualTo("Meeting moved");
    assertThat(asked.body().path("requestedCents").asLong()).isEqualTo(4000);
    assertThat(balance(ali.wallet())).isEqualTo(6000);
    refused(cancel(ali, booking, "again"), 409, "bad_request", "You already asked to cancel this booking.");
    assertThat(book(ali, wholeRoom(acme, room, "10:00", "11:00")).status()).as("still booked until approved").isEqualTo(409);
  }

  @Test
  void aBookingThatHasStartedCannotBeCancelled() {
    give(ali.wallet(), 10000);
    UUID booking = id(book(ali, wholeRoom(acme, room("both", 6), "10:00", "11:00")));
    jdbc.sql("UPDATE bookings SET period = tstzrange(now() - interval '1 minute', now() + interval '1 hour') WHERE id = :b").param("b", booking).update();
    refused(cancel(ali, booking, "Late"), 409, "bad_request", "This booking has already started, so it can no longer be cancelled.");
  }

  @Test
  void aFullRefundPaysBackAndFreesTheSeats() {
    give(ali.wallet(), 10000);
    UUID room = room("both", 6);
    var body = chosenSeats(acme, room, "10:00", "11:00", seats(room).get(0));
    UUID booking = id(book(ali, body));
    UUID request = askToCancel(ali, booking);
    Reply decided = decide(request, Map.of("action", "approve_full"));
    assertThat(decided.status()).isEqualTo(200);
    assertThat(decided.body().path("status").asString()).isEqualTo("approved");
    assertThat(decided.body().path("decidedByName").asString()).isEqualTo("Sam");
    assertThat(decided.body().path("booking").path("status").asString()).isEqualTo("cancelled");
    assertThat(decided.body().path("booking").path("bookedByName").asString()).isEqualTo("Ali");
    assertThat(balance(ali.wallet())).isEqualTo(10000);
    var row = get("/api/wallets/me/transactions", ali.token()).body().get(0);
    assertThat(row.path("txnType").asString()).isEqualTo("refund");
    assertThat(row.path("amountCents").asLong()).isEqualTo(800);
    refused(decide(request, Map.of("action", "approve_full")), 409, "bad_request", "This request has already been decided.");
    refused(cancel(ali, booking, "again"), 409, "bad_request", "Only confirmed bookings can be cancelled.");
    id(book(ali, body));
    assertThat(jdbc.sql("SELECT count(*) FROM audit_log WHERE entity_id = :q AND actor_user_id = :a AND action = 'refund_request.approved'")
        .param("q", request).param("a", sam.id()).query(Long.class).single()).isEqualTo(1);
  }

  @Test
  void aPartRefundPaysBackOnlyThatPart() {
    give(ali.wallet(), 4000);
    UUID request = askToCancel(ali, id(book(ali, wholeRoom(acme, room("both", 6), "10:00", "11:00"))));
    String range = "Refund must be between S$0.00 and the 40.00 paid.";
    refused(decide(request, Map.of("action", "approve_partial", "amountCents", 4001)), 422, "bad_request", range);
    refused(decide(request, Map.of("action", "approve_partial", "amountCents", -1)), 422, "bad_request", range);
    refused(decide(request, Map.of("action", "approve_partial")), 422, "bad_request", range);
    refused(decide(request, Map.of("action", "approve_partial", "amountCents", 4000)), 422, "bad_request", "That is the full amount — use \"Approve full refund\".");
    refused(decide(request, Map.of("action", "maybe")), 422, "bad_request", "Choose approve or reject.");
    assertThat(decide(request, Map.of("action", "approve_partial", "amountCents", 10.5)).status()).as("half a cent").isEqualTo(400);
    assertThat(balance(ali.wallet())).isZero();
    Reply decided = decide(request, Map.of("action", "approve_partial", "amountCents", 1500));
    assertThat(decided.body().path("approvedCents").asLong()).isEqualTo(1500);
    assertThat(balance(ali.wallet())).isEqualTo(1500);
    assertThat(get("/api/wallets/me/transactions", ali.token()).body().get(0).path("description").asString()).endsWith("(partial)");
  }

  @Test
  void aRejectedRequestKeepsTheBookingAndCanBeAskedAgain() {
    give(ali.wallet(), 4000);
    UUID booking = id(book(ali, wholeRoom(acme, room("both", 6), "10:00", "11:00")));
    Reply decided = decide(askToCancel(ali, booking), Map.of("action", "reject"));
    assertThat(decided.body().path("status").asString()).isEqualTo("rejected");
    assertThat(decided.body().path("booking").path("status").asString()).isEqualTo("confirmed");
    assertThat(balance(ali.wallet())).isZero();
    UUID second = askToCancel(ali, booking);
    assertThat(get("/api/bookings/mine?orgId=" + acme, ali.token()).body().get(0).path("refundRequest").path("id").asString()).isEqualTo(second.toString());
    assertThat(decide(second, Map.of("action", "approve_full")).status()).isEqualTo(200);
    assertThat(balance(ali.wallet())).isEqualTo(4000);
  }

  @Test
  void aCompanyBookingIsRefundedToTheCompany() {
    give(acmeWallet, 4000);
    UUID booking = id(book(mei, with(wholeRoom(acme, room("both", 6), "10:00", "11:00"), "payFrom", "company")));
    decide(askToCancel(mei, booking), Map.of("action", "approve_full"));
    assertThat(balance(acmeWallet)).isEqualTo(4000);
    assertThat(balance(mei.wallet())).isZero();
    var seen = get("/api/wallets/me/transactions", mei.token()).body();
    assertThat(seen.size()).as("payment and refund").isEqualTo(2);
    assertThat(seen.get(0).path("txnType").asString()).isEqualTo("refund");
  }

  @Test
  void cancellingAClassBookingCancelsTheClassSession() {
    give(raj.wallet(), 10000);
    UUID booking = id(book(raj, wholeRoom(centre, room("both", 6), "19:00", "20:00")));
    UUID session = jdbc.sql("""
            WITH c AS (INSERT INTO classes (org_id, teacher_user_id, name, class_format, fee_model, fee_cents)
                       VALUES (:o, :t, 'Maths', 'group', 'per_session', 4000) RETURNING id)
            INSERT INTO class_sessions (class_id, booking_id) SELECT id, :b FROM c RETURNING id""")
        .param("o", centre).param("t", raj.id()).param("b", booking).query(UUID.class).single();
    decide(askToCancel(raj, booking), Map.of("action", "approve_full"));
    assertThat(jdbc.sql("SELECT status FROM class_sessions WHERE id = :s").param("s", session).query(String.class).single()).isEqualTo("cancelled");
  }

  @Test
  void tenApprovalsAtOncePayBackOnce() {
    give(ali.wallet(), 4000);
    UUID request = askToCancel(ali, id(book(ali, wholeRoom(acme, room("both", 6), "10:00", "11:00"))));
    List<Reply> replies = together(10, i -> decide(request, i % 2 == 0 ? Map.of("action", "approve_full") : Map.of("action", "reject")));
    assertThat(count(replies, 200)).isEqualTo(1);
    assertThat(count(replies, 409)).isEqualTo(9);
    String status = jdbc.sql("SELECT status FROM refund_requests WHERE id = :q").param("q", request).query(String.class).single();
    assertThat(balance(ali.wallet())).isEqualTo(status.equals("approved") ? 4000 : 0);
  }

  @Test
  void tenCancelTapsAtOnceMakeOneRequest() {
    give(ali.wallet(), 4000);
    UUID booking = id(book(ali, wholeRoom(acme, room("both", 6), "10:00", "11:00")));
    List<Reply> replies = together(10, i -> cancel(ali, booking, "Tap " + i));
    assertThat(count(replies, 201)).isEqualTo(1);
    assertThat(count(replies, 409)).isEqualTo(9);
  }

  @Test
  void onlyThePlatformAdminDecidesRefunds() {
    give(ali.wallet(), 4000);
    UUID request = askToCancel(ali, id(book(ali, wholeRoom(acme, room("both", 6), "10:00", "11:00"))));
    for (Person who : List.of(ali, mei, raj)) {
      assertThat(get("/api/admin/refund-requests", who.token()).status()).isEqualTo(403);
      assertThat(post("/api/admin/refund-requests/" + request + "/decision", who.token(), Map.of("action", "approve_full")).status()).isEqualTo(403);
    }
    assertThat(balance(ali.wallet())).isZero();
    var list = get("/api/admin/refund-requests", sam.token()).body();
    assertThat(list.valueStream().anyMatch(r -> r.path("id").asString().equals(request.toString()))).isTrue();
    assertThat(list.get(0).path("status").asString()).as("waiting requests first").isEqualTo("pending");
    refused(decide(UUID.randomUUID(), Map.of("action", "reject")), 404, "not_found", "Refund request not found.");
  }

  // --- helpers -------------------------------------------------------------------

  private List<Person> crowd(int size, long cents) {
    return IntStream.range(0, size).mapToObj(i -> {
      Person p = person("Person" + i, acme, "employee");
      give(p.wallet(), cents);
      return p;
    }).toList();
  }

  private Reply cancel(Person who, UUID booking, String reason) {
    return post("/api/bookings/" + booking + "/refund-requests", who.token(), Map.of("reason", reason));
  }

  private UUID askToCancel(Person who, UUID booking) {
    return id(cancel(who, booking, "Plans changed"));
  }

  private Reply decide(UUID request, Map<String, ?> decision) {
    return post("/api/admin/refund-requests/" + request + "/decision", sam.token(), decision);
  }

  private long bookings(UUID room) {
    return jdbc.sql("SELECT count(*) FROM bookings WHERE room_id = :r").param("r", room).query(Long.class).single();
  }
}
