package sg.deskdusk.booking;

import java.sql.Array;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.Collection;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import sg.deskdusk.auth.Access;
import sg.deskdusk.auth.CurrentUser;
import sg.deskdusk.common.ApiException;
import sg.deskdusk.common.SgTime;
import sg.deskdusk.wallet.Ledger;
import sg.deskdusk.wallet.Wallets;

/**
 * Booking and asking to cancel. Locks are always taken in the same order (room, booking, wallet), so two requests
 * can wait for each other but never get stuck.
 */
@Service
public class Bookings {

  private static final String[] CAN_BOOK = {"employee", "manager", "teacher"};

  private static final String VIEW = """
      SELECT b.id, b.room_id, b.booked_by_user_id, b.org_id, b.scope::text AS scope, b.seat_count,
             lower(b.period) AS starts, upper(b.period) AS ends, b.status::text AS status, b.price_cents,
             b.paid_from_wallet_id, b.wallet_transaction_id, b.created_at, b.cancelled_at, b.client_request_id,
             r.name AS room_name, r.capacity, r.seating_mode::text AS seating_mode, r.is_active AS room_active,
             o.name AS org_name, o.org_type::text AS org_type, u.full_name AS booked_by_name, w.org_id IS NOT NULL AS company_paid,
             ARRAY(SELECT s.label FROM booking_seats bs JOIN seats s ON s.id = bs.seat_id
                    WHERE bs.booking_id = b.id ORDER BY length(s.label), s.label) AS seat_labels,
             q.id AS q_id, q.requested_by_user_id AS q_by, q.reason AS q_reason, q.requested_cents AS q_requested,
             q.approved_cents AS q_approved, q.status AS q_status, q.decided_by_user_id AS q_decided_by,
             q.decided_at AS q_decided_at, q.wallet_transaction_id AS q_txn, q.created_at AS q_created_at
        FROM bookings b
        JOIN rooms r ON r.id = b.room_id
        JOIN organisations o ON o.id = b.org_id
        JOIN users u ON u.id = b.booked_by_user_id
        LEFT JOIN wallets w ON w.id = b.paid_from_wallet_id
        LEFT JOIN LATERAL (SELECT * FROM refund_requests x WHERE x.booking_id = b.id ORDER BY x.created_at DESC LIMIT 1) q ON TRUE
      """;

  private final JdbcClient jdbc;
  private final Access access;
  private final Rooms rooms;
  private final BookingRules rules;
  private final Wallets wallets;
  private final Ledger ledger;

  Bookings(JdbcClient jdbc, Access access, Rooms rooms, BookingRules rules, Wallets wallets, Ledger ledger) {
    this.jdbc = jdbc;
    this.access = access;
    this.rooms = rooms;
    this.rules = rules;
    this.wallets = wallets;
    this.ledger = ledger;
  }

  /** The price, after checking every rule. Books nothing. */
  @Transactional(readOnly = true)
  BookingRules.Quote quote(CurrentUser user, BookingRequest request) {
    checkCanBook(user, request);
    return rules.check(request, rooms.get(request.roomId())).quote();
  }

  /** Checks every rule again, pays and books: all of it, or nothing. */
  @Transactional
  public BookingView book(CurrentUser user, BookingRequest request) {
    return book(user, request, null);
  }

  /** description: what the ledger says; null = the room's name. */
  @Transactional
  public BookingView book(CurrentUser user, BookingRequest request, String description) {
    checkCanBook(user, request);
    Rooms.Room room = rooms.lock(request.roomId());
    if (request.clientRequestId() != null) {
      var earlier = jdbc.sql(VIEW + "WHERE b.booked_by_user_id = :user AND b.client_request_id = :request")
          .param("user", user.id()).param("request", request.clientRequestId()).query(Bookings::view).optional();
      if (earlier.isPresent()) return sameBooking(earlier.get(), request);
    }
    var checked = rules.check(request, room);
    UUID wallet = wallets.paying(user, request.orgId(), request.payFrom());
    UUID id = UUID.randomUUID();
    long price = checked.quote().priceCents();
    // a free room has nothing to pay, so no ledger row
    UUID txn = price == 0 ? null
        : ledger.post(new Ledger.Entry(wallet, "room_booking", -price, "booking", id, user.id(),
            description == null ? room.name() + " booking" : description, null));
    jdbc.sql("""
            INSERT INTO bookings (id, room_id, booked_by_user_id, org_id, scope, seat_count, period, status, price_cents,
                                  paid_from_wallet_id, wallet_transaction_id, client_request_id)
            VALUES (:id, :room, :user, :org, CAST(:scope AS booking_scope), :seats, tstzrange(:start, :end), 'confirmed', :price,
                    :wallet, :txn, :request)""")
        .param("id", id).param("room", room.id()).param("user", user.id()).param("org", request.orgId())
        .param("scope", request.scope()).param("seats", checked.seatCount()).param("start", checked.start()).param("end", checked.end())
        .param("price", price).param("wallet", wallet).param("txn", txn).param("request", request.clientRequestId())
        .update();
    if (request.scope().equals("seats")) {
      for (UUID seat : request.chosenSeats()) {
        jdbc.sql("INSERT INTO booking_seats (booking_id, seat_id, period) VALUES (:id, :seat, tstzrange(:start, :end))")
            .param("id", id).param("seat", seat).param("start", checked.start()).param("end", checked.end()).update();
      }
    }
    return get(id);
  }

  /** Bookings I made for this company or centre. */
  List<BookingView> mine(CurrentUser user, UUID orgId) {
    access.requireMember(user, orgId);
    return jdbc.sql(VIEW + "WHERE b.booked_by_user_id = :user AND b.org_id = :org ORDER BY lower(b.period), b.created_at")
        .param("user", user.id()).param("org", orgId).query(Bookings::view).list();
  }

  /** Never refunds by itself: it only asks the platform admin. */
  @Transactional
  BookingView.Refund askToCancel(CurrentUser user, UUID bookingId, String reason) {
    // locked, so tapping twice can't make two requests
    jdbc.sql("SELECT id FROM bookings WHERE id = :id AND booked_by_user_id = :user FOR UPDATE")
        .param("id", bookingId).param("user", user.id()).query(UUID.class).optional()
        .orElseThrow(() -> ApiException.notFound("Booking not found."));
    BookingView booking = get(bookingId);
    if (!booking.status().equals("confirmed")) throw ApiException.conflict("bad_request", "Only confirmed bookings can be cancelled.");
    if (!booking.period().start().isAfter(OffsetDateTime.now())) {
      throw ApiException.conflict("bad_request", "This booking has already started, so it can no longer be cancelled.");
    }
    if (booking.refundRequest() != null && booking.refundRequest().status().equals("pending")) {
      throw ApiException.conflict("bad_request", "You already asked to cancel this booking.");
    }
    if (reason == null || reason.isBlank()) throw ApiException.invalid("Please tell us why you want to cancel.");
    jdbc.sql("""
            INSERT INTO refund_requests (booking_id, requested_by_user_id, reason, requested_cents, created_at)
            VALUES (:booking, :user, :reason, :cents, clock_timestamp())""")
        .param("booking", bookingId).param("user", user.id()).param("reason", reason.strip()).param("cents", booking.priceCents()).update();
    return get(bookingId).refundRequest();
  }

  /** These bookings, by id. */
  public Map<UUID, BookingView> byId(Collection<UUID> ids) {
    if (ids.isEmpty()) return Map.of();
    return jdbc.sql(VIEW + "WHERE b.id IN (:ids)").param("ids", ids).query(Bookings::view).list().stream()
        .collect(Collectors.toMap(BookingView::id, b -> b));
  }

  /** Every booking these people made for one company or centre. */
  public List<BookingView> madeBy(Collection<UUID> userIds, UUID orgId) {
    return jdbc.sql(VIEW + "WHERE b.booked_by_user_id IN (:users) AND b.org_id = :org ORDER BY lower(b.period), b.created_at")
        .param("users", userIds).param("org", orgId).query(Bookings::view).list();
  }

  /** For the admin's calendar: everything on that day that isn't cancelled. */
  List<BookingView> on(LocalDate day) {
    return jdbc.sql(VIEW + "WHERE b.status <> 'cancelled' AND b.period && tstzrange(:from, :to) ORDER BY lower(b.period), b.created_at")
        .param("from", SgTime.startOf(day)).param("to", SgTime.startOf(day.plusDays(1))).query(Bookings::view).list();
  }

  BookingView get(UUID id) {
    return jdbc.sql(VIEW + "WHERE b.id = :id").param("id", id).query(Bookings::view).single();
  }

  private void checkCanBook(CurrentUser user, BookingRequest request) {
    if (request.orgId() == null) throw ApiException.invalid("Pick a company or centre.");
    if (request.roomId() == null) throw ApiException.invalid("Pick a room.");
    access.requireRole(user, request.orgId(), CAN_BOOK);
  }

  /** The same request sent again gets the first booking back. A different one with the same id is a mistake. */
  private BookingView sameBooking(BookingView earlier, BookingRequest request) {
    Set<UUID> seats = jdbc.sql("SELECT seat_id FROM booking_seats WHERE booking_id = :id").param("id", earlier.id()).query(UUID.class).set();
    boolean same = earlier.roomId().equals(request.roomId()) && earlier.orgId().equals(request.orgId())
        && earlier.scope().equals(request.scope()) && request.start() != null && request.end() != null
        && earlier.period().start().isEqual(request.start()) && earlier.period().end().isEqual(request.end())
        && seats.equals(new HashSet<>(request.chosenSeats()))
        && (!seats.isEmpty() || Objects.equals(earlier.seatCount(), request.scope().equals("seats") ? request.seatCount() : null))
        && earlier.paidFrom().equals(request.payFrom() == null ? "own" : request.payFrom());
    if (!same) throw ApiException.conflict("duplicate_request", "That request was already used for another booking.");
    return earlier;
  }

  private static BookingView view(ResultSet rs, int n) throws SQLException {
    UUID refundId = uuid(rs, "q_id");
    var refund = refundId == null ? null : new BookingView.Refund(
        refundId, uuid(rs, "id"), uuid(rs, "q_by"), rs.getString("q_reason"), rs.getLong("q_requested"),
        rs.getObject("q_approved", Long.class), rs.getString("q_status"), uuid(rs, "q_decided_by"),
        SgTime.read(rs, "q_decided_at"), uuid(rs, "q_txn"), SgTime.read(rs, "q_created_at"));
    Array labels = rs.getArray("seat_labels");
    return new BookingView(
        uuid(rs, "id"), uuid(rs, "room_id"), uuid(rs, "booked_by_user_id"), uuid(rs, "org_id"), rs.getString("scope"),
        rs.getObject("seat_count", Integer.class), new BookingView.Period(SgTime.read(rs, "starts"), SgTime.read(rs, "ends")),
        rs.getString("status"), rs.getLong("price_cents"), uuid(rs, "paid_from_wallet_id"), uuid(rs, "wallet_transaction_id"),
        SgTime.read(rs, "created_at"), SgTime.read(rs, "cancelled_at"), uuid(rs, "client_request_id"),
        new Rooms.Room(uuid(rs, "room_id"), rs.getString("room_name"), rs.getInt("capacity"), rs.getString("seating_mode"), rs.getBoolean("room_active")),
        rs.getString("org_name"), rs.getString("org_type"), List.of((String[]) labels.getArray()), refund,
        rs.getBoolean("company_paid") ? "company" : "own", rs.getString("booked_by_name"));
  }

  private static UUID uuid(ResultSet rs, String column) throws SQLException {
    return rs.getObject(column, UUID.class);
  }
}
