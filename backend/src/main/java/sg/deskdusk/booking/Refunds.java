package sg.deskdusk.booking;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import sg.deskdusk.auth.CurrentUser;
import sg.deskdusk.common.ApiException;
import sg.deskdusk.common.AuditLog;
import sg.deskdusk.common.SgTime;
import sg.deskdusk.wallet.Ledger;

/** The platform admin's side of cancellations. */
@Service
class Refunds {

  /** action: "approve_full", "approve_partial" (with amountCents) or "reject". */
  record Decision(String action, Long amountCents) {}

  record View(
      UUID id, UUID bookingId, UUID requestedByUserId, String reason, long requestedCents, Long approvedCents, String status,
      UUID decidedByUserId, OffsetDateTime decidedAt, UUID walletTransactionId, OffsetDateTime createdAt,
      BookingView booking, String requestedByName, String decidedByName) {}

  private record Target(UUID bookingId, UUID roomId) {}

  private record Request(long requestedCents, String status) {}

  private static final String VIEW = """
      SELECT q.*, asker.full_name AS asker, decider.full_name AS decider
        FROM refund_requests q
        JOIN users asker ON asker.id = q.requested_by_user_id
        LEFT JOIN users decider ON decider.id = q.decided_by_user_id
      """;

  private final JdbcClient jdbc;
  private final Rooms rooms;
  private final Bookings bookings;
  private final Ledger ledger;
  private final AuditLog audit;

  Refunds(JdbcClient jdbc, Rooms rooms, Bookings bookings, Ledger ledger, AuditLog audit) {
    this.jdbc = jdbc;
    this.rooms = rooms;
    this.bookings = bookings;
    this.ledger = ledger;
    this.audit = audit;
  }

  /** Waiting requests first, then the newest. */
  @Transactional(readOnly = true)
  List<View> all() {
    return views("ORDER BY q.status <> 'pending', q.created_at DESC", null);
  }

  /** Approving cancels the booking, frees the room and seats, and pays the money back to the wallet that paid. */
  @Transactional
  View decide(CurrentUser admin, UUID id, Decision decision) {
    Target target = jdbc.sql("SELECT b.id AS booking_id, b.room_id FROM refund_requests q JOIN bookings b ON b.id = q.booking_id WHERE q.id = :id")
        .param("id", id).query(Target.class).optional().orElseThrow(() -> ApiException.notFound("Refund request not found."));
    // the usual order: room, booking, then (in the ledger) wallet
    rooms.lock(target.roomId());
    jdbc.sql("SELECT id FROM bookings WHERE id = :id FOR UPDATE").param("id", target.bookingId()).query(UUID.class).single();
    Request request = jdbc.sql("SELECT requested_cents, status FROM refund_requests WHERE id = :id FOR UPDATE")
        .param("id", id).query(Request.class).single();
    if (!request.status().equals("pending")) throw ApiException.conflict("bad_request", "This request has already been decided.");

    long amount = switch (decision.action() == null ? "" : decision.action()) {
      case "reject" -> 0;
      case "approve_full" -> request.requestedCents();
      case "approve_partial" -> partial(decision.amountCents(), request.requestedCents());
      default -> throw ApiException.invalid("Choose approve or reject.");
    };
    UUID txn = null;
    boolean approved = !decision.action().equals("reject");
    if (approved) txn = cancelAndPayBack(admin, bookings.get(target.bookingId()), amount, amount < request.requestedCents());

    jdbc.sql("""
            UPDATE refund_requests SET status = :status, approved_cents = :amount, wallet_transaction_id = :txn,
                   decided_by_user_id = :admin, decided_at = now() WHERE id = :id""")
        .param("status", approved ? "approved" : "rejected").param("amount", amount).param("txn", txn)
        .param("admin", admin.id()).param("id", id).update();
    audit.record(admin.id(), approved ? "refund_request.approved" : "refund_request.rejected", "refund_request", id,
        Map.of("bookingId", target.bookingId(), "requestedCents", request.requestedCents(), "approvedCents", amount));
    return views("WHERE q.id = :id", id).getFirst();
  }

  private static long partial(Long amount, long requested) {
    if (amount == null || amount < 0 || amount > requested) {
      throw ApiException.invalid("Refund must be between S$0.00 and the %d.%02d paid.".formatted(requested / 100, requested % 100));
    }
    if (amount == requested) throw ApiException.invalid("That is the full amount — use \"Approve full refund\".");
    return amount;
  }

  private UUID cancelAndPayBack(CurrentUser admin, BookingView booking, long amount, boolean partial) {
    if (!booking.status().equals("confirmed") && !booking.status().equals("pending_payment")) {
      throw ApiException.conflict("bad_request", "This booking is no longer active.");
    }
    UUID txn = null;
    if (amount > 0) {
      if (booking.paidFromWalletId() == null) throw ApiException.conflict("bad_request", "No wallet to refund to.");
      txn = ledger.post(new Ledger.Entry(booking.paidFromWalletId(), "refund", amount, "booking", booking.id(), admin.id(),
          "Refund: " + booking.room().name() + " booking" + (partial ? " (partial)" : ""), null));
    }
    jdbc.sql("UPDATE bookings SET status = 'cancelled', cancelled_at = now() WHERE id = :id").param("id", booking.id()).update();
    jdbc.sql("UPDATE booking_seats SET is_active = FALSE WHERE booking_id = :id").param("id", booking.id()).update();
    jdbc.sql("UPDATE class_sessions SET status = 'cancelled' WHERE booking_id = :id").param("id", booking.id()).update();
    return txn;
  }

  private List<View> views(String filter, UUID id) {
    var query = jdbc.sql(VIEW + filter);
    if (id != null) query = query.param("id", id);
    List<View> views = query.query((rs, n) -> new View(
        rs.getObject("id", UUID.class), rs.getObject("booking_id", UUID.class), rs.getObject("requested_by_user_id", UUID.class),
        rs.getString("reason"), rs.getLong("requested_cents"), rs.getObject("approved_cents", Long.class), rs.getString("status"),
        rs.getObject("decided_by_user_id", UUID.class), SgTime.read(rs, "decided_at"), rs.getObject("wallet_transaction_id", UUID.class),
        SgTime.read(rs, "created_at"), null, rs.getString("asker"), rs.getString("decider")))
        .list();
    var booked = bookings.byId(views.stream().map(View::bookingId).toList());
    return views.stream().map(v -> new View(v.id, v.bookingId, v.requestedByUserId, v.reason, v.requestedCents, v.approvedCents, v.status, v.decidedByUserId,
        v.decidedAt, v.walletTransactionId, v.createdAt, booked.get(v.bookingId), v.requestedByName, v.decidedByName)).toList();
  }
}
