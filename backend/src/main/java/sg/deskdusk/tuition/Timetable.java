package sg.deskdusk.tuition;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import sg.deskdusk.auth.Access;
import sg.deskdusk.auth.CurrentUser;
import sg.deskdusk.booking.BookingView;
import sg.deskdusk.common.ApiException;
import sg.deskdusk.common.SgTime;

/** A student's own classes. Nothing about money, and nothing about the other students except how many there are. */
@Service
class Timetable {

  record SessionView(
      UUID sessionId, UUID classId, String className, String subject, String teacherName, String roomName, BookingView.Period period,
      String status, Boolean present) {}

  record ClassView(
      UUID classId, String className, String subject, String classFormat, String teacherName, int classmates, SessionView nextSession) {}

  record View(Classes.Student student, List<ClassView> classes, List<SessionView> sessions) {}

  private record ClassRow(UUID id, String name, String subject, String classFormat, String teacherName, int classmates) {}

  private final JdbcClient jdbc;
  private final Access access;

  Timetable(JdbcClient jdbc, Access access) {
    this.jdbc = jdbc;
    this.access = access;
  }

  View of(CurrentUser user, UUID orgId) {
    access.requireRole(user, orgId, "student");
    Classes.Student student = jdbc.sql("SELECT * FROM students WHERE org_id = :org AND user_id = :user").param("org", orgId).param("user", user.id())
        .query(Classes::student).optional().orElseThrow(() -> ApiException.notFound("No student record at this centre."));
    List<SessionView> sessions = jdbc.sql("""
            SELECT s.id, c.id AS class_id, c.name, c.subject, u.full_name AS teacher, r.name AS room, lower(b.period) AS starts, upper(b.period) AS ends,
                   s.status, a.present
              FROM class_enrolments e JOIN classes c ON c.id = e.class_id AND c.is_active JOIN users u ON u.id = c.teacher_user_id
              JOIN class_sessions s ON s.class_id = c.id AND s.status <> 'cancelled'
              JOIN bookings b ON b.id = s.booking_id AND b.status <> 'cancelled' JOIN rooms r ON r.id = b.room_id
              LEFT JOIN session_attendance a ON a.session_id = s.id AND a.student_id = e.student_id
             WHERE e.student_id = :student AND e.status = 'active' AND upper(b.period) >= :from
             ORDER BY lower(b.period), s.id""")
        .param("student", student.id()).param("from", SgTime.startOf(SgTime.today().minusDays(14)))
        .query((rs, n) -> new SessionView(rs.getObject("id", UUID.class), rs.getObject("class_id", UUID.class), rs.getString("name"), rs.getString("subject"),
            rs.getString("teacher"), rs.getString("room"), new BookingView.Period(SgTime.read(rs, "starts"), SgTime.read(rs, "ends")),
            rs.getString("status"), rs.getObject("present", Boolean.class))).list();
    OffsetDateTime now = OffsetDateTime.now();
    List<ClassView> classes = jdbc.sql("""
            SELECT c.id, c.name, c.subject, c.class_format, u.full_name AS teacher_name,
                   (SELECT count(*) - 1 FROM class_enrolments x WHERE x.class_id = c.id AND x.status = 'active') AS classmates
              FROM class_enrolments e JOIN classes c ON c.id = e.class_id AND c.is_active JOIN users u ON u.id = c.teacher_user_id
             WHERE e.student_id = :student AND e.status = 'active' ORDER BY lower(c.name)""")
        .param("student", student.id()).query(ClassRow.class).list().stream()
        .map(c -> new ClassView(c.id, c.name, c.subject, c.classFormat, c.teacherName, c.classmates,
            sessions.stream().filter(s -> s.classId.equals(c.id) && s.period.end().isAfter(now)).findFirst().orElse(null))).toList();
    return new View(student, classes, sessions);
  }
}
