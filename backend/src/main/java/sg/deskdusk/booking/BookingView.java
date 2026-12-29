package sg.deskdusk.booking;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

/** A booking with everything a screen needs. Same shape as OrgBookingView in the frontend's types/api.ts. */
public record BookingView(
    UUID id, UUID roomId, UUID bookedByUserId, UUID orgId, String scope, Integer seatCount, Period period, String status,
    long priceCents, UUID paidFromWalletId, UUID walletTransactionId, OffsetDateTime createdAt, OffsetDateTime cancelledAt,
    UUID clientRequestId, Rooms.Room room, String orgName, String orgType, List<String> seatLabels, Refund refundRequest,
    String paidFrom, String bookedByName) {

  /** The end isn't included: 10:00 to 11:00 and 11:00 to 12:00 don't overlap. */
  public record Period(OffsetDateTime start, OffsetDateTime end) {}

  /** A cancellation request. */
  public record Refund(
      UUID id, UUID bookingId, UUID requestedByUserId, String reason, long requestedCents, Long approvedCents, String status,
      UUID decidedByUserId, OffsetDateTime decidedAt, UUID walletTransactionId, OffsetDateTime createdAt) {}
}
