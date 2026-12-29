package sg.deskdusk.tuition;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import sg.deskdusk.auth.CurrentUser;
import sg.deskdusk.booking.BookingRequest;

@RestController
class TuitionController {

  /** A BookingRequest plus the class. The centre comes from the address. */
  record NewSession(
      UUID classId, UUID roomId, OffsetDateTime start, OffsetDateTime end, String scope, Integer seatCount, List<UUID> seatIds,
      String payFrom, UUID clientRequestId) {}

  record Marks(List<Teaching.Mark> entries) {}

  record StudentIds(List<UUID> studentIds) {}

  record Month(String month) {}

  record Status(String status) {}

  private final Teaching teaching;
  private final Timetable timetable;
  private final CentreOffice office;
  private final Revenue revenue;
  private final Agreements agreements;

  TuitionController(Teaching teaching, Timetable timetable, CentreOffice office, Revenue revenue, Agreements agreements) {
    this.teaching = teaching;
    this.timetable = timetable;
    this.office = office;
    this.revenue = revenue;
    this.agreements = agreements;
  }

  // --- teacher ---

  @GetMapping("/api/centres/{orgId}/my/classes")
  List<Classes.ClassView> myClasses(@AuthenticationPrincipal CurrentUser user, @PathVariable UUID orgId) {
    return teaching.classes(user, orgId);
  }

  @GetMapping("/api/centres/{orgId}/my/sessions")
  List<Classes.SessionView> mySessions(@AuthenticationPrincipal CurrentUser user, @PathVariable UUID orgId) {
    return teaching.sessions(user, orgId);
  }

  @PostMapping("/api/centres/{orgId}/my/sessions")
  @ResponseStatus(HttpStatus.CREATED)
  Classes.SessionView bookSession(@AuthenticationPrincipal CurrentUser user, @PathVariable UUID orgId, @RequestBody NewSession s) {
    return teaching.bookSession(user, orgId, s.classId(),
        new BookingRequest(orgId, s.roomId(), s.start(), s.end(), s.scope(), s.seatCount(), s.seatIds(), s.payFrom(), s.clientRequestId()));
  }

  @PutMapping("/api/centres/{orgId}/my/sessions/{sessionId}/attendance")
  Classes.SessionView attendance(
      @AuthenticationPrincipal CurrentUser user, @PathVariable UUID orgId, @PathVariable UUID sessionId, @RequestBody Marks body) {
    return teaching.takeAttendance(user, orgId, sessionId, body.entries());
  }

  @GetMapping("/api/centres/{orgId}/my/income")
  List<Teaching.Income> myIncome(@AuthenticationPrincipal CurrentUser user, @PathVariable UUID orgId) {
    return teaching.income(user, orgId);
  }

  @PostMapping("/api/centres/{orgId}/my/income")
  @ResponseStatus(HttpStatus.CREATED)
  Teaching.Income reportIncome(@AuthenticationPrincipal CurrentUser user, @PathVariable UUID orgId, @RequestBody Teaching.NewIncome body) {
    return teaching.reportIncome(user, orgId, body);
  }

  @PostMapping("/api/centres/{orgId}/my/income/{incomeId}/void")
  Teaching.Income voidIncome(@AuthenticationPrincipal CurrentUser user, @PathVariable UUID orgId, @PathVariable UUID incomeId) {
    return teaching.voidIncome(user, orgId, incomeId);
  }

  @GetMapping("/api/centres/{orgId}/my/revenue-share")
  List<Revenue.Row> myRevenueShare(@AuthenticationPrincipal CurrentUser user, @PathVariable UUID orgId) {
    return teaching.revenueShare(user, orgId);
  }

  // --- student ---

  @GetMapping("/api/centres/{orgId}/my/timetable")
  Timetable.View myTimetable(@AuthenticationPrincipal CurrentUser user, @PathVariable UUID orgId) {
    return timetable.of(user, orgId);
  }

  // --- centre admin ---

  @GetMapping("/api/centres/{orgId}/overview")
  CentreOffice.Overview overview(@AuthenticationPrincipal CurrentUser user, @PathVariable UUID orgId) {
    return office.overview(user, orgId);
  }

  @PostMapping("/api/centres/{orgId}/students")
  @ResponseStatus(HttpStatus.CREATED)
  CentreOffice.StudentView addStudent(@AuthenticationPrincipal CurrentUser user, @PathVariable UUID orgId, @RequestBody CentreOffice.StudentForm body) {
    return office.addStudent(user, orgId, body);
  }

  @PatchMapping("/api/centres/{orgId}/students/{id}")
  CentreOffice.StudentView changeStudent(
      @AuthenticationPrincipal CurrentUser user, @PathVariable UUID orgId, @PathVariable UUID id, @RequestBody CentreOffice.StudentForm body) {
    return office.changeStudent(user, orgId, id, body);
  }

  @PostMapping("/api/centres/{orgId}/classes")
  @ResponseStatus(HttpStatus.CREATED)
  Classes.ClassView addClass(@AuthenticationPrincipal CurrentUser user, @PathVariable UUID orgId, @RequestBody CentreOffice.ClassForm body) {
    return office.addClass(user, orgId, body);
  }

  @PatchMapping("/api/centres/{orgId}/classes/{id}")
  Classes.ClassView changeClass(
      @AuthenticationPrincipal CurrentUser user, @PathVariable UUID orgId, @PathVariable UUID id, @RequestBody CentreOffice.ClassForm body) {
    return office.changeClass(user, orgId, id, body);
  }

  @PutMapping("/api/centres/{orgId}/classes/{id}/students")
  Classes.ClassView setStudents(@AuthenticationPrincipal CurrentUser user, @PathVariable UUID orgId, @PathVariable UUID id, @RequestBody StudentIds body) {
    return office.setStudents(user, orgId, id, body.studentIds());
  }

  // --- platform admin (checked in SecurityConfig) ---

  @GetMapping("/api/admin/revenue")
  List<Revenue.Row> revenue() {
    return revenue.rows(null, null);
  }

  @PostMapping("/api/admin/settlements")
  @ResponseStatus(HttpStatus.CREATED)
  Map<String, Integer> settle(@AuthenticationPrincipal CurrentUser admin, @RequestBody Month body) {
    return Map.of("created", revenue.settle(admin.id(), body.month()));
  }

  @PutMapping("/api/admin/settlements/{id}/status")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  void moveSettlement(@AuthenticationPrincipal CurrentUser admin, @PathVariable UUID id, @RequestBody Status body) {
    revenue.moveSettlement(admin.id(), id, body.status());
  }

  @GetMapping("/api/admin/agreements")
  List<Agreements.View> agreements() {
    return agreements.all(null);
  }

  @GetMapping("/api/admin/agreement-targets")
  List<Agreements.Targets> agreementTargets() {
    return agreements.targets();
  }

  @PostMapping("/api/admin/agreements")
  @ResponseStatus(HttpStatus.CREATED)
  Agreements.View addAgreement(@AuthenticationPrincipal CurrentUser admin, @RequestBody Agreements.NewRule body) {
    return agreements.add(admin.id(), body);
  }

  @DeleteMapping("/api/admin/agreements/{id}")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  void removeAgreement(@AuthenticationPrincipal CurrentUser admin, @PathVariable UUID id) {
    agreements.remove(admin.id(), id);
  }
}
