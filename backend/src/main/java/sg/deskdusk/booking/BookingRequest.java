package sg.deskdusk.booking;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

/**
 * scope: "whole_room" or "seats". Seats are either chosen (seatIds) or free sitting (seatCount).
 * payFrom: "own" (default) or "company". clientRequestId: made by the app for each booking, so sending the same
 * request again after a lost reply returns the first booking instead of paying twice.
 */
public record BookingRequest(
    UUID orgId, UUID roomId, OffsetDateTime start, OffsetDateTime end, String scope, Integer seatCount,
    List<UUID> seatIds, String payFrom, UUID clientRequestId) {

  List<UUID> chosenSeats() {
    return seatIds == null ? List.of() : seatIds;
  }
}
