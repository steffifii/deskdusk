package sg.deskdusk.tuition;

import java.time.LocalDate;
import java.time.LocalTime;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import sg.deskdusk.auth.Access;
import sg.deskdusk.auth.CurrentUser;
import sg.deskdusk.booking.BookingRequest;
import sg.deskdusk.booking.BookingView;
import sg.deskdusk.booking.Bookings;
import sg.deskdusk.common.ApiException;
import sg.deskdusk.common.AuditLog;
import sg.deskdusk.common.SgTime;

/** What a teacher does at one centre. Everything is checked against their own classes there. */
@Service
class Teaching {

  record Mark(UUID studentId, Boolean present) {}

  record NewIncome(UUID classId, Long amountCents, LocalDate receivedOn, UUID studentId, UUID sessionId) {}

  record Income(
      UUID id, UUID classId, UUID sessionId, UUID studentId, long amountCents, String source, UUID reportedByUserId,
      OffsetDateTime receivedAt, OffsetDateTime voidedAt, UUID voidedByUserId, String className, String studentName) {}

  private record MyClass(UUID id, String name) {}

  private record SessionRow(UUID classId, UUID bookingId, String status) {}

  private record Existing(UUID id, UUID classId) {}

  private final JdbcClient jdbc;
  private final Access access;
  private final Classes classes;
  private final Bookings bookings;
  private final Revenue revenue;
  private final AuditLog audit;

  Teaching(JdbcClient jdbc, Access access, Classes classes, Bookings bookings, Revenue revenue, AuditLog audit) {
    this.jdbc = jdbc;
    this.access = access;
    this.classes = classes;
    this.bookings = bookings;
    this.revenue = revenue;
    this.audit = audit;
  }

  List<Classes.ClassView> classes(CurrentUser user, UUID orgId) {
    access.requireRole(user, orgId, "teacher");
    return classes.active(orgId, user.id());
  }

  List<Classes.SessionView> sessions(CurrentUser user, UUID orgId) {
    return classes.sessions(classes(user, orgId));
  }

  /** Books and pays for the room (night rates) and adds the session, together. */
  @Transactional
  Classes.SessionView bookSession(CurrentUser user, UUID orgId, UUID classId, BookingRequest request) {
    MyClass mine = myClass(user, orgId, classId, true, false);
    BookingView booking = bookings.book(user, request, "Room for " + mine.name);
    // the same request sent again returns the session it made the first time
    Existing existing = jdbc.sql("SELECT id, class_id FROM class_sessions WHERE booking_id = :b").param("b", booking.id()).query(Existing.class).optional().orElse(null);
    if (existing != null && !existing.classId.equals(classId)) {
      throw ApiException.conflict("duplicate_request", "That request was already used for another booking.");
    }
    UUID session = existing != null ? existing.id
        : jdbc.sql("INSERT INTO class_sessions (class_id, booking_id) VALUES (:c, :b) RETURNING id").param("c", classId).param("b", booking.id()).query(UUID.class).single();
    return classes.session(session, classId);
  }

  @Transactional
  Classes.SessionView takeAttendance(CurrentUser user, UUID orgId, UUID sessionId, List<Mark> marks) {
    SessionRow session = jdbc.sql("SELECT class_id, booking_id, status FROM class_sessions WHERE id = :id FOR UPDATE")
        .param("id", sessionId).query(SessionRow.class).optional().orElseThrow(() -> ApiException.notFound("Session not found."));
    myClass(user, orgId, session.classId, true, false);
    BookingView booking = bookings.byId(List.of(session.bookingId)).get(session.bookingId);
    if (session.status.equals("cancelled") || booking.status().equals("cancelled")) throw ApiException.conflict("bad_request", "This session was cancelled.");
    if (booking.period().start().isAfter(OffsetDateTime.now())) {
      throw ApiException.conflict("bad_request", "You can take attendance once the class has started.");
    }
    List<UUID> enrolled = jdbc.sql("SELECT student_id FROM class_enrolments WHERE class_id = :c AND status = 'active'").param("c", session.classId).query(UUID.class).list();
    for (Mark mark : marks == null ? List.<Mark>of() : marks) {
      if (mark == null || mark.present() == null || !enrolled.contains(mark.studentId())) throw ApiException.invalid("A student is not in this class.");
      jdbc.sql("""
              INSERT INTO session_attendance (session_id, student_id, present) VALUES (:s, :student, :present)
              ON CONFLICT (session_id, student_id) DO UPDATE SET present = excluded.present""")
          .param("s", sessionId).param("student", mark.studentId()).param("present", mark.present()).update();
    }
    jdbc.sql("UPDATE class_sessions SET status = 'held' WHERE id = :id").param("id", sessionId).update();
    return classes.session(sessionId, session.classId);
  }

  @Transactional
  Income reportIncome(CurrentUser user, UUID orgId, NewIncome in) {
    // the lock keeps this month from being settled while we save
    myClass(user, orgId, in.classId(), true, true);
    if (in.amountCents() == null || in.amountCents() <= 0) throw ApiException.invalid("Enter an amount above S$0.");
    if (in.receivedOn() == null) throw ApiException.invalid("Pick the date you were paid.");
    if (in.receivedOn().isAfter(SgTime.today())) throw ApiException.invalid("The date can't be in the future.");
    revenue.refuseIfSettled(in.classId(), in.receivedOn(), "Please report this payment in the current month, using today's date.");
    if (in.studentId() != null && !exists("SELECT 1 FROM class_enrolments WHERE class_id = :c AND student_id = :id", in.classId(), in.studentId())) {
      throw ApiException.invalid("That student is not in this class.");
    }
    if (in.sessionId() != null && !exists("SELECT 1 FROM class_sessions WHERE class_id = :c AND id = :id", in.classId(), in.sessionId())) {
      throw ApiException.invalid("That session is not part of this class.");
    }
    OffsetDateTime at = in.receivedOn().equals(SgTime.today()) ? OffsetDateTime.now()
        : in.receivedOn().atTime(LocalTime.NOON).atZone(SgTime.ZONE).toOffsetDateTime();
    UUID id = jdbc.sql("""
            INSERT INTO class_income (class_id, session_id, student_id, amount_cents, reported_by_user_id, received_at)
            VALUES (:c, :session, :student, :amount, :user, :at) RETURNING id""")
        .param("c", in.classId()).param("session", in.sessionId()).param("student", in.studentId()).param("amount", in.amountCents())
        .param("user", user.id()).param("at", at).query(UUID.class).single();
    return income("i.id = :id", id, null).getFirst();
  }

  /** A wrong entry is crossed out, never changed or deleted. It then no longer counts. */
  @Transactional
  Income voidIncome(CurrentUser user, UUID orgId, UUID incomeId) {
    Income entry = income("i.id = :id", incomeId, null).stream().findFirst().orElseThrow(() -> ApiException.notFound("Income entry not found."));
    myClass(user, orgId, entry.classId, false, true);
    revenue.refuseIfSettled(entry.classId, entry.receivedAt.toLocalDate(), "This entry can't be removed any more.");
    int changed = jdbc.sql("UPDATE class_income SET voided_at = now(), voided_by_user_id = :user WHERE id = :id AND voided_at IS NULL")
        .param("user", user.id()).param("id", incomeId).update();
    if (changed == 0) throw ApiException.conflict("bad_request", "This entry was already removed.");
    audit.record(user.id(), "class_income.voided", "class_income", incomeId, Map.of("classId", entry.classId, "amountCents", entry.amountCents));
    return income("i.id = :id", incomeId, null).getFirst();
  }

  /** Newest first, including classes that were switched off since. */
  List<Income> income(CurrentUser user, UUID orgId) {
    access.requireRole(user, orgId, "teacher");
    return income("c.org_id = :org AND c.teacher_user_id = :id", user.id(), orgId);
  }

  List<Revenue.Row> revenueShare(CurrentUser user, UUID orgId) {
    access.requireRole(user, orgId, "teacher");
    return revenue.rows(orgId, user.id());
  }

  private MyClass myClass(CurrentUser user, UUID orgId, UUID classId, boolean mustBeActive, boolean lock) {
    access.requireRole(user, orgId, "teacher");
    return jdbc.sql("""
            SELECT id, name FROM classes WHERE id = :id AND org_id = :org AND teacher_user_id = :user AND (is_active OR NOT :active)""" + (lock ? " FOR UPDATE" : ""))
        .param("id", classId, java.sql.Types.OTHER).param("org", orgId).param("user", user.id()).param("active", mustBeActive)
        .query(MyClass.class).optional().orElseThrow(() -> ApiException.forbidden("That class is not yours at this centre."));
  }

  private boolean exists(String query, UUID classId, UUID id) {
    return jdbc.sql("SELECT EXISTS (" + query + ")").param("c", classId).param("id", id).query(Boolean.class).single();
  }

  private List<Income> income(String filter, UUID id, UUID orgId) {
    return jdbc.sql("""
            SELECT i.*, c.name AS class_name, s.full_name AS student_name
              FROM class_income i JOIN classes c ON c.id = i.class_id LEFT JOIN students s ON s.id = i.student_id
             WHERE """ + " " + filter + " ORDER BY i.received_at DESC, i.id")
        .param("id", id).param("org", orgId, java.sql.Types.OTHER)
        .query((rs, n) -> new Income(rs.getObject("id", UUID.class), rs.getObject("class_id", UUID.class), rs.getObject("session_id", UUID.class),
            rs.getObject("student_id", UUID.class), rs.getLong("amount_cents"), rs.getString("source"), rs.getObject("reported_by_user_id", UUID.class),
            SgTime.read(rs, "received_at"), SgTime.read(rs, "voided_at"), rs.getObject("voided_by_user_id", UUID.class),
            rs.getString("class_name"), rs.getString("student_name"))).list();
  }
}
