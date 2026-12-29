package sg.deskdusk.booking;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import sg.deskdusk.auth.CurrentUser;
import sg.deskdusk.common.ApiException;

@RestController
class BookingController {

  record Cancellation(String reason) {}

  private final Rooms rooms;
  private final Bookings bookings;
  private final Refunds refunds;

  BookingController(Rooms rooms, Bookings bookings, Refunds refunds) {
    this.rooms = rooms;
    this.bookings = bookings;
    this.refunds = refunds;
  }

  @GetMapping("/api/rooms")
  List<Rooms.Room> rooms() {
    return rooms.active();
  }

  @GetMapping("/api/rooms/{id}/seats")
  List<Rooms.Seat> seats(@PathVariable UUID id) {
    return rooms.seats(id);
  }

  @GetMapping("/api/room-rates")
  List<Rooms.Rate> rates() {
    return rooms.rates();
  }

  @GetMapping("/api/rooms/{id}/availability")
  Rooms.Availability availability(@PathVariable UUID id, @RequestParam OffsetDateTime start, @RequestParam OffsetDateTime end) {
    if (!end.isAfter(start)) throw ApiException.invalid("End time must be after start time.");
    return rooms.availability(rooms.get(id), start, end);
  }

  @PostMapping("/api/bookings/quote")
  BookingRules.Quote quote(@AuthenticationPrincipal CurrentUser user, @RequestBody BookingRequest body) {
    return bookings.quote(user, body);
  }

  @PostMapping("/api/bookings")
  @ResponseStatus(HttpStatus.CREATED)
  BookingView book(@AuthenticationPrincipal CurrentUser user, @RequestBody BookingRequest body) {
    return bookings.book(user, body);
  }

  @GetMapping("/api/bookings/mine")
  List<BookingView> mine(@AuthenticationPrincipal CurrentUser user, @RequestParam UUID orgId) {
    return bookings.mine(user, orgId);
  }

  @PostMapping("/api/bookings/{id}/refund-requests")
  @ResponseStatus(HttpStatus.CREATED)
  BookingView.Refund cancel(@AuthenticationPrincipal CurrentUser user, @PathVariable UUID id, @RequestBody Cancellation body) {
    return bookings.askToCancel(user, id, body.reason());
  }

  // --- platform admin (checked in SecurityConfig) ---

  @GetMapping("/api/admin/refund-requests")
  List<Refunds.View> refundRequests() {
    return refunds.all();
  }

  @PostMapping("/api/admin/refund-requests/{id}/decision")
  Refunds.View decide(@AuthenticationPrincipal CurrentUser admin, @PathVariable UUID id, @RequestBody Refunds.Decision body) {
    return refunds.decide(admin, id, body);
  }
}
