package sg.deskdusk.tuition;

import java.time.OffsetDateTime;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import sg.deskdusk.auth.Access;
import sg.deskdusk.auth.CurrentUser;
import sg.deskdusk.common.ApiException;
import sg.deskdusk.common.AuditLog;
import sg.deskdusk.common.SgTime;

/** The centre admin's work: an overview, and looking after students and classes. Only ever their own centre. */
@Service
class CentreOffice {

  record Teacher(UUID userId, String fullName, String email, String phone, int classCount, int studentCount, long monthIncomeCents) {}

  record StudentView(
      UUID id, UUID orgId, String fullName, String guardianName, String guardianPhone, String guardianEmail, UUID userId,
      boolean isActive, OffsetDateTime createdAt, List<String> classNames) {}

  record Overview(
      String orgName, List<Teacher> teachers, List<Classes.ClassView> classes, List<StudentView> students, List<Revenue.Row> revenue,
      List<Agreements.View> rules) {}

  /** When changing one, a missing field stays as it is. */
  record StudentForm(String fullName, String guardianName, String guardianPhone, String guardianEmail, Boolean isActive) {}

  record ClassForm(UUID teacherUserId, String name, String subject, String classFormat, String feeModel, Long feeCents, Boolean isActive) {}

  private record ClassRow(
      UUID id, UUID orgId, UUID teacherUserId, String name, String subject, String classFormat, String feeModel, long feeCents, boolean isActive) {}

  private final JdbcClient jdbc;
  private final Access access;
  private final Classes classes;
  private final Revenue revenue;
  private final Agreements agreements;
  private final AuditLog audit;

  CentreOffice(JdbcClient jdbc, Access access, Classes classes, Revenue revenue, Agreements agreements, AuditLog audit) {
    this.jdbc = jdbc;
    this.access = access;
    this.classes = classes;
    this.revenue = revenue;
    this.agreements = agreements;
    this.audit = audit;
  }

  @Transactional(readOnly = true)
  Overview overview(CurrentUser user, UUID orgId) {
    access.requireRole(user, orgId, "centre_admin");
    var month = SgTime.today().withDayOfMonth(1);
    List<Teacher> teachers = jdbc.sql("""
            SELECT u.id AS user_id, u.full_name, u.email, u.phone,
                   (SELECT count(*) FROM classes c WHERE c.org_id = :org AND c.teacher_user_id = u.id AND c.is_active) AS class_count,
                   (SELECT count(DISTINCT e.student_id) FROM class_enrolments e JOIN classes c ON c.id = e.class_id
                     WHERE c.org_id = :org AND c.teacher_user_id = u.id AND c.is_active AND e.status = 'active') AS student_count,
                   (SELECT coalesce(sum(i.amount_cents), 0) FROM class_income i JOIN classes c ON c.id = i.class_id
                     WHERE c.org_id = :org AND c.teacher_user_id = u.id AND i.voided_at IS NULL
                       AND i.received_at >= :from AND i.received_at < :to) AS month_income_cents
              FROM org_memberships m JOIN roles r ON r.id = m.role_id JOIN users u ON u.id = m.user_id
             WHERE m.org_id = :org AND r.code = 'teacher' AND m.is_active ORDER BY lower(u.full_name)""")
        .param("org", orgId).param("from", SgTime.startOf(month)).param("to", SgTime.startOf(month.plusMonths(1))).query(Teacher.class).list();
    String name = jdbc.sql("SELECT name FROM organisations WHERE id = :org").param("org", orgId).query(String.class).single();
    return new Overview(name, teachers, classes.active(orgId, null), students("s.org_id = :id", orgId), revenue.rows(orgId, null), agreements.all(orgId));
  }

  @Transactional
  StudentView addStudent(CurrentUser user, UUID orgId, StudentForm in) {
    access.requireRole(user, orgId, "centre_admin");
    UUID id = jdbc.sql("""
            INSERT INTO students (org_id, full_name, guardian_name, guardian_phone, guardian_email)
            VALUES (:org, :name, :guardian, :phone, :email) RETURNING id""")
        .param("org", orgId).param("name", required(in.fullName(), "Enter the student's name.")).param("guardian", optional(in.guardianName()))
        .param("phone", optional(in.guardianPhone())).param("email", optional(in.guardianEmail())).query(UUID.class).single();
    audit.record(user.id(), "student.created", "student", id, Map.of("orgId", orgId));
    return student(id);
  }

  /** Leaving (isActive false) takes them out of their classes and ends their login here. Their history stays. */
  @Transactional
  StudentView changeStudent(CurrentUser user, UUID orgId, UUID id, StudentForm in) {
    access.requireRole(user, orgId, "centre_admin");
    jdbc.sql("SELECT id FROM students WHERE id = :id AND org_id = :org FOR UPDATE").param("id", id).param("org", orgId).query(UUID.class).optional()
        .orElseThrow(() -> ApiException.notFound("Student not found."));
    StudentView old = student(id);
    boolean active = in.isActive() == null ? old.isActive : in.isActive();
    jdbc.sql("""
            UPDATE students SET full_name = :name, guardian_name = :guardian, guardian_phone = :phone, guardian_email = :email, is_active = :active WHERE id = :id""")
        .param("name", in.fullName() == null ? old.fullName : required(in.fullName(), "Enter the student's name."))
        .param("guardian", in.guardianName() == null ? old.guardianName : optional(in.guardianName()))
        .param("phone", in.guardianPhone() == null ? old.guardianPhone : optional(in.guardianPhone()))
        .param("email", in.guardianEmail() == null ? old.guardianEmail : optional(in.guardianEmail()))
        .param("active", active).param("id", id).update();
    if (active != old.isActive) {
      if (!active) jdbc.sql("UPDATE class_enrolments SET status = 'withdrawn' WHERE student_id = :id").param("id", id).update();
      jdbc.sql("""
              UPDATE org_memberships SET is_active = :active WHERE org_id = :org AND user_id = :user AND role_id = (SELECT id FROM roles WHERE code = 'student')""")
          .param("active", active).param("org", orgId).param("user", old.userId, java.sql.Types.OTHER).update();
    }
    // names and phone numbers stay out of the audit history
    audit.record(user.id(), "student.updated", "student", id, Map.of("isActive", old.isActive), Map.of("isActive", active));
    return student(id);
  }

  @Transactional
  Classes.ClassView addClass(CurrentUser user, UUID orgId, ClassForm in) {
    access.requireRole(user, orgId, "centre_admin");
    checkTeacher(orgId, in.teacherUserId());
    ClassRow row = checked(new ClassRow(UUID.randomUUID(), orgId, in.teacherUserId(), in.name(), in.subject(), in.classFormat(), in.feeModel(),
        in.feeCents() == null ? -1 : in.feeCents(), true));
    jdbc.sql("""
            INSERT INTO classes (id, org_id, teacher_user_id, name, subject, class_format, fee_model, fee_cents)
            VALUES (:id, :org, :teacher, :name, :subject, :format, :model, :fee)""")
        .param("id", row.id).param("org", orgId).param("teacher", row.teacherUserId).param("name", row.name).param("subject", row.subject)
        .param("format", row.classFormat).param("model", row.feeModel).param("fee", row.feeCents).update();
    audit.record(user.id(), "class.created", "class", row.id, null, row);
    return classes.get(row.id);
  }

  /** Past sessions and income belong to the teacher who gave them, so the teacher can only change before there are any. */
  @Transactional
  Classes.ClassView changeClass(CurrentUser user, UUID orgId, UUID id, ClassForm in) {
    ClassRow old = lockClass(user, orgId, id);
    ClassRow next = checked(new ClassRow(id, orgId, in.teacherUserId() == null ? old.teacherUserId : in.teacherUserId(),
        in.name() == null ? old.name : in.name(), in.subject() == null ? old.subject : in.subject(),
        in.classFormat() == null ? old.classFormat : in.classFormat(), in.feeModel() == null ? old.feeModel : in.feeModel(),
        in.feeCents() == null ? old.feeCents : in.feeCents(), in.isActive() == null ? old.isActive : in.isActive()));
    if (!next.teacherUserId.equals(old.teacherUserId)) {
      checkTeacher(orgId, next.teacherUserId);
      boolean used = jdbc.sql("""
              SELECT EXISTS (SELECT 1 FROM class_sessions WHERE class_id = :id) OR EXISTS (SELECT 1 FROM class_income WHERE class_id = :id)
                  OR EXISTS (SELECT 1 FROM revenue_share_agreements WHERE class_id = :id)""").param("id", id).query(Boolean.class).single();
      if (used) throw ApiException.conflict("bad_request", "This class already has sessions or income, so its teacher can't change. Create a new class instead.");
    }
    if (next.classFormat.equals("one_to_one") && enrolled(id).size() > 1) throw oneStudentOnly();
    jdbc.sql("""
            UPDATE classes SET teacher_user_id = :teacher, name = :name, subject = :subject, class_format = :format, fee_model = :model,
                   fee_cents = :fee, is_active = :active WHERE id = :id""")
        .param("teacher", next.teacherUserId).param("name", next.name).param("subject", next.subject).param("format", next.classFormat)
        .param("model", next.feeModel).param("fee", next.feeCents).param("active", next.isActive).param("id", id).update();
    audit.record(user.id(), "class.updated", "class", id, old, next);
    return classes.get(id);
  }

  /** The full list of who is in the class. Anyone left out is withdrawn; their attendance and income stay. */
  @Transactional
  Classes.ClassView setStudents(CurrentUser user, UUID orgId, UUID id, List<UUID> studentIds) {
    ClassRow row = lockClass(user, orgId, id);
    Set<UUID> wanted = new HashSet<>(studentIds == null ? List.of() : studentIds);
    if (row.classFormat.equals("one_to_one") && wanted.size() > 1) throw oneStudentOnly();
    for (UUID student : wanted) {
      boolean here = jdbc.sql("SELECT EXISTS (SELECT 1 FROM students WHERE id = :id AND org_id = :org AND is_active)")
          .param("id", student, java.sql.Types.OTHER).param("org", orgId).query(Boolean.class).single();
      if (!here) throw ApiException.invalid("That student isn't at this centre.");
    }
    List<UUID> before = enrolled(id);
    for (UUID student : before) {
      if (!wanted.contains(student)) {
        jdbc.sql("UPDATE class_enrolments SET status = 'withdrawn' WHERE class_id = :c AND student_id = :s").param("c", id).param("s", student).update();
      }
    }
    for (UUID student : wanted) {
      jdbc.sql("""
              INSERT INTO class_enrolments (class_id, student_id) VALUES (:c, :s)
              ON CONFLICT (class_id, student_id) DO UPDATE SET status = 'active'""").param("c", id).param("s", student).update();
    }
    audit.record(user.id(), "class.students_changed", "class", id, Map.of("studentIds", before), Map.of("studentIds", wanted));
    return classes.get(id);
  }

  private ClassRow lockClass(CurrentUser user, UUID orgId, UUID id) {
    access.requireRole(user, orgId, "centre_admin");
    return jdbc.sql("SELECT * FROM classes WHERE id = :id AND org_id = :org FOR UPDATE").param("id", id).param("org", orgId)
        .query(ClassRow.class).optional().orElseThrow(() -> ApiException.notFound("Class not found."));
  }

  private List<UUID> enrolled(UUID classId) {
    return jdbc.sql("SELECT student_id FROM class_enrolments WHERE class_id = :c AND status = 'active'").param("c", classId).query(UUID.class).list();
  }

  private void checkTeacher(UUID orgId, UUID teacherId) {
    boolean teaches = teacherId != null && jdbc.sql("""
            SELECT EXISTS (SELECT 1 FROM org_memberships m JOIN roles r ON r.id = m.role_id
                            WHERE m.org_id = :org AND m.user_id = :user AND r.code = 'teacher' AND m.is_active)""")
        .param("org", orgId).param("user", teacherId).query(Boolean.class).single();
    if (!teaches) throw ApiException.invalid("That teacher doesn't teach at this centre.");
  }

  private static ClassRow checked(ClassRow c) {
    if (!List.of("one_to_one", "group").contains(String.valueOf(c.classFormat))) throw ApiException.invalid("Choose 1-to-1 or group.");
    if (!List.of("per_session", "monthly", "per_term").contains(String.valueOf(c.feeModel))) throw ApiException.invalid("Choose how the fee is charged.");
    if (c.feeCents < 0) throw ApiException.invalid("Enter a valid fee.");
    return new ClassRow(c.id, c.orgId, c.teacherUserId, required(c.name, "Give the class a name."), optional(c.subject), c.classFormat, c.feeModel, c.feeCents, c.isActive);
  }

  private static ApiException oneStudentOnly() {
    return ApiException.invalid("A 1-to-1 class can only have one student.");
  }

  private StudentView student(UUID id) {
    return students("s.id = :id", id).getFirst();
  }

  private List<StudentView> students(String filter, UUID id) {
    return jdbc.sql("""
            SELECT s.*, ARRAY(SELECT c.name FROM class_enrolments e JOIN classes c ON c.id = e.class_id
                               WHERE e.student_id = s.id AND e.status = 'active' AND c.is_active ORDER BY lower(c.name)) AS class_names
              FROM students s WHERE """ + " " + filter + " ORDER BY lower(s.full_name), s.id")
        .param("id", id).query((rs, n) -> {
          Classes.Student s = Classes.student(rs, n);
          return new StudentView(s.id(), s.orgId(), s.fullName(), s.guardianName(), s.guardianPhone(), s.guardianEmail(), s.userId(), s.isActive(),
              s.createdAt(), List.of((String[]) rs.getArray("class_names").getArray()));
        }).list();
  }

  private static String required(String text, String message) {
    if (text == null || text.isBlank()) throw ApiException.invalid(message);
    return text.strip();
  }

  private static String optional(String text) {
    return text == null || text.isBlank() ? null : text.strip();
  }
}
