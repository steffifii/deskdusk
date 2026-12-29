package sg.deskdusk.tuition;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import sg.deskdusk.booking.BookingView;
import sg.deskdusk.booking.Bookings;
import sg.deskdusk.common.SgTime;

/** Reading classes, their students and their sessions. Same shapes as ClassView and SessionView in the frontend's types/api.ts. */
@Service
class Classes {

  record Student(
      UUID id, UUID orgId, String fullName, String guardianName, String guardianPhone, String guardianEmail, UUID userId,
      boolean isActive, OffsetDateTime createdAt) {}

  record NextSession(BookingView.Period period, String roomName) {}

  record ClassView(
      UUID id, UUID orgId, UUID teacherUserId, String name, String subject, String classFormat, String feeModel, long feeCents,
      boolean isActive, String teacherName, String orgName, List<Student> students, int upcomingSessionCount, NextSession nextSession,
      Integer currentShareBps) {}

  record Session(UUID id, UUID classId, UUID bookingId, String status) {}

  record Attendance(UUID sessionId, UUID studentId, boolean present) {}

  record SessionView(
      Session session, UUID classId, String className, String classFormat, BookingView booking, List<Student> students, List<Attendance> attendance) {}

  private record SessionRow(UUID id, UUID classId, UUID bookingId, String status, String className, String classFormat) {}

  private final JdbcClient jdbc;
  private final Bookings bookings;

  Classes(JdbcClient jdbc, Bookings bookings) {
    this.jdbc = jdbc;
    this.bookings = bookings;
  }

  /** teacherId: null for every teacher at the centre. */
  List<ClassView> active(UUID orgId, UUID teacherId) {
    return classes("c.org_id = :org AND c.is_active AND (CAST(:teacher AS uuid) IS NULL OR c.teacher_user_id = :teacher)", orgId, teacherId, null);
  }

  ClassView get(UUID classId) {
    return classes("c.id = :id", null, null, classId).getFirst();
  }

  private List<ClassView> classes(String filter, UUID orgId, UUID teacherId, UUID id) {
    // :org, :teacher and :id are all named, so unused ones don't matter
    Map<UUID, List<Student>> students = new HashMap<>();
    jdbc.sql("""
            SELECT e.class_id, s.* FROM class_enrolments e JOIN classes c ON c.id = e.class_id JOIN students s ON s.id = e.student_id
             WHERE e.status = 'active' AND (""" + filter + ") ORDER BY lower(s.full_name)")
        .param("org", orgId, java.sql.Types.OTHER).param("teacher", teacherId, java.sql.Types.OTHER).param("id", id, java.sql.Types.OTHER)
        .query((rs, n) -> students.computeIfAbsent(rs.getObject("class_id", UUID.class), k -> new ArrayList<>()).add(student(rs, n))).list();
    return jdbc.sql("""
            SELECT c.*, u.full_name AS teacher_name, o.name AS org_name, rule.share_bps, coming.how_many, coming.starts, coming.ends, coming.room
              FROM classes c JOIN users u ON u.id = c.teacher_user_id JOIN organisations o ON o.id = c.org_id
              LEFT JOIN LATERAL (%s) rule ON TRUE
              LEFT JOIN LATERAL (
                SELECT count(*) OVER () AS how_many, lower(b.period) AS starts, upper(b.period) AS ends, r.name AS room
                  FROM class_sessions s JOIN bookings b ON b.id = s.booking_id JOIN rooms r ON r.id = b.room_id
                 WHERE s.class_id = c.id AND s.status <> 'cancelled' AND b.status IN ('pending_payment', 'confirmed') AND upper(b.period) > now()
                 ORDER BY lower(b.period) LIMIT 1) coming ON TRUE
             WHERE """.formatted(Revenue.RULE.formatted("CAST(:today AS date)")) + " (" + filter + ") ORDER BY lower(c.name), c.id")
        .param("today", SgTime.today())
        .param("org", orgId, java.sql.Types.OTHER).param("teacher", teacherId, java.sql.Types.OTHER).param("id", id, java.sql.Types.OTHER)
        .query((rs, n) -> {
          UUID classId = rs.getObject("id", UUID.class);
          OffsetDateTime starts = SgTime.read(rs, "starts");
          return new ClassView(classId, rs.getObject("org_id", UUID.class), rs.getObject("teacher_user_id", UUID.class), rs.getString("name"),
              rs.getString("subject"), rs.getString("class_format"), rs.getString("fee_model"), rs.getLong("fee_cents"), rs.getBoolean("is_active"),
              rs.getString("teacher_name"), rs.getString("org_name"), students.getOrDefault(classId, List.of()), rs.getInt("how_many"),
              starts == null ? null : new NextSession(new BookingView.Period(starts, SgTime.read(rs, "ends")), rs.getString("room")),
              rs.getObject("share_bps", Integer.class));
        }).list();
  }

  /** Sessions that aren't cancelled, in time order. */
  List<SessionView> sessions(List<ClassView> classes) {
    if (classes.isEmpty()) return List.of();
    return sessions("""
        s.class_id IN (:ids) AND s.status <> 'cancelled' AND b.status <> 'cancelled'""", classes.stream().map(ClassView::id).toList(), classes);
  }

  SessionView session(UUID sessionId, UUID classId) {
    return sessions("s.id IN (:ids)", List.of(sessionId), List.of(get(classId))).getFirst();
  }

  private List<SessionView> sessions(String filter, List<UUID> ids, List<ClassView> classes) {
    List<SessionRow> rows = jdbc.sql("""
            SELECT s.*, c.name AS class_name, c.class_format FROM class_sessions s JOIN classes c ON c.id = s.class_id JOIN bookings b ON b.id = s.booking_id
             WHERE """ + " " + filter + " ORDER BY lower(b.period), s.id")
        .param("ids", ids).query(SessionRow.class).list();
    if (rows.isEmpty()) return List.of();
    var booked = bookings.byId(rows.stream().map(SessionRow::bookingId).toList());
    List<Attendance> attendance = jdbc.sql("SELECT * FROM session_attendance WHERE session_id IN (:ids)")
        .param("ids", rows.stream().map(SessionRow::id).toList()).query(Attendance.class).list();
    return rows.stream().map(s -> new SessionView(new Session(s.id, s.classId, s.bookingId, s.status), s.classId, s.className, s.classFormat,
        booked.get(s.bookingId), classes.stream().filter(c -> c.id().equals(s.classId)).findFirst().map(ClassView::students).orElse(List.of()),
        attendance.stream().filter(a -> a.sessionId.equals(s.id)).toList())).toList();
  }

  static Student student(ResultSet rs, int n) throws SQLException {
    return new Student(rs.getObject("id", UUID.class), rs.getObject("org_id", UUID.class), rs.getString("full_name"), rs.getString("guardian_name"),
        rs.getString("guardian_phone"), rs.getString("guardian_email"), rs.getObject("user_id", UUID.class), rs.getBoolean("is_active"), SgTime.read(rs, "created_at"));
  }
}
