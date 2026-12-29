package sg.deskdusk.tuition;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import sg.deskdusk.common.ApiException;
import sg.deskdusk.common.AuditLog;
import sg.deskdusk.common.SgTime;

/** The revenue share rules themselves: for a centre, one of its teachers, or one class. */
@Service
public class Agreements {

  /** level: centre, teacher or class. */
  record View(
      UUID id, UUID orgId, UUID teacherUserId, UUID classId, int shareBps, LocalDate effectiveFrom, LocalDate effectiveTo,
      String orgName, String level, String teacherName, String className, boolean isCurrent) {}

  record NewRule(UUID orgId, UUID teacherUserId, UUID classId, Integer shareBps, LocalDate effectiveFrom) {}

  record TeacherTarget(UUID userId, String fullName) {}

  record ClassTarget(UUID id, String name, String teacherName, Integer currentShareBps) {}

  /** Who a rule can be for, per centre. */
  record Targets(UUID orgId, String orgName, Integer centreShareBps, List<TeacherTarget> teachers, List<ClassTarget> classes) {}

  private record Rule(UUID id, UUID orgId, UUID teacherUserId, UUID classId, int shareBps, LocalDate effectiveFrom, LocalDate effectiveTo) {}

  private record Centre(UUID id, String name, Integer bps) {}

  /** The share a new centre starts with. The admin can change it. */
  private static final int STARTING_BPS = 2000;

  private static final String SAME_TARGET =
      " org_id = :org AND teacher_user_id IS NOT DISTINCT FROM CAST(:teacher AS uuid) AND class_id IS NOT DISTINCT FROM CAST(:class AS uuid) ";

  private final JdbcClient jdbc;
  private final AuditLog audit;

  Agreements(JdbcClient jdbc, AuditLog audit) {
    this.jdbc = jdbc;
    this.audit = audit;
  }

  /** Null means every centre. */
  List<View> all(UUID orgId) {
    return views("WHERE CAST(:id AS uuid) IS NULL OR a.org_id = :id", orgId);
  }

  List<Targets> targets() {
    LocalDate today = SgTime.today();
    return jdbc.sql("""
            SELECT o.id, o.name, (SELECT a.share_bps FROM revenue_share_agreements a WHERE a.org_id = o.id AND a.teacher_user_id IS NULL
                     AND a.class_id IS NULL AND a.effective_from <= :today AND (a.effective_to IS NULL OR a.effective_to >= :today)) AS bps
              FROM organisations o WHERE o.org_type = 'tuition_centre' AND o.is_active ORDER BY lower(o.name)""")
        .param("today", today).query(Centre.class).list().stream()
        .map(o -> new Targets(o.id, o.name, o.bps,
            jdbc.sql("""
                    SELECT u.id AS user_id, u.full_name FROM org_memberships m JOIN users u ON u.id = m.user_id JOIN roles r ON r.id = m.role_id
                     WHERE m.org_id = :org AND r.code = 'teacher' AND m.is_active ORDER BY lower(u.full_name)""")
                .param("org", o.id).query(TeacherTarget.class).list(),
            jdbc.sql("""
                    SELECT c.id, c.name, u.full_name AS teacher_name, rule.share_bps AS current_share_bps
                      FROM classes c JOIN users u ON u.id = c.teacher_user_id LEFT JOIN LATERAL (%s) rule ON TRUE
                     WHERE c.org_id = :org AND c.is_active ORDER BY lower(c.name)""".formatted(Revenue.RULE.formatted("CAST(:today AS date)")))
                .param("org", o.id).param("today", today).query(ClassTarget.class).list()))
        .toList();
  }

  /** The earlier rule for the same target ends the day before, so income before that day keeps its %. */
  @Transactional
  View add(UUID adminId, NewRule in) {
    // rules for one centre are changed one at a time, and never while a month is being settled
    boolean centre = in.orgId() != null && jdbc.sql("SELECT id FROM organisations WHERE id = :id AND org_type = 'tuition_centre' FOR NO KEY UPDATE")
        .param("id", in.orgId()).query(UUID.class).optional().isPresent();
    if (!centre) throw ApiException.invalid("Pick a tuition centre.");
    UUID teacher = in.classId() == null ? in.teacherUserId() : null;
    if (teacher != null && !exists("""
        SELECT 1 FROM org_memberships m JOIN roles r ON r.id = m.role_id WHERE m.org_id = :org AND m.user_id = :id AND r.code = 'teacher'""", in.orgId(), teacher)) {
      throw ApiException.invalid("That teacher doesn't teach at this centre.");
    }
    if (in.classId() != null && !exists("SELECT 1 FROM classes WHERE org_id = :org AND id = :id", in.orgId(), in.classId())) {
      throw ApiException.invalid("That class is not at this centre.");
    }
    if (in.shareBps() == null || in.shareBps() < 0 || in.shareBps() > 10000) throw ApiException.invalid("The share must be between 0% and 100%.");
    LocalDate from = in.effectiveFrom();
    if (from == null) throw ApiException.invalid("Pick an \"effective from\" date.");

    List<Rule> same = jdbc.sql("SELECT * FROM revenue_share_agreements WHERE" + SAME_TARGET + "ORDER BY effective_from")
        .param("org", in.orgId()).param("teacher", teacher).param("class", in.classId()).query(Rule.class).list();
    if (same.stream().anyMatch(r -> r.effectiveFrom.equals(from))) {
      throw ApiException.conflict("bad_request", "There is already a rule for this starting on that date.");
    }
    Rule before = same.stream().filter(r -> r.effectiveFrom.isBefore(from)).reduce((a, b) -> b).orElse(null);
    LocalDate to = same.stream().filter(r -> r.effectiveFrom.isAfter(from)).findFirst().map(r -> r.effectiveFrom.minusDays(1)).orElse(null);
    if (before != null && (before.effectiveTo == null || !before.effectiveTo.isBefore(from))) end(before.id, from.minusDays(1));
    UUID id = insert(in.orgId(), teacher, in.classId(), in.shareBps(), from, to);
    View added = views("WHERE a.id = :id", id).getFirst();
    audit.record(adminId, "revenue_share_agreement.created", "revenue_share_agreement", id, before, added);
    return added;
  }

  /** Every new centre starts with one rule for all its classes. */
  public void addStartingRule(UUID adminId, UUID orgId) {
    UUID id = insert(orgId, null, null, STARTING_BPS, SgTime.today().withDayOfMonth(1), null);
    audit.record(adminId, "revenue_share_agreement.created", "revenue_share_agreement", id, Map.of("orgId", orgId, "shareBps", STARTING_BPS));
  }

  /** Only a rule that hasn't started. The one before it carries on instead. */
  @Transactional
  void remove(UUID adminId, UUID id) {
    ApiException gone = ApiException.notFound("Rule not found.");
    UUID org = jdbc.sql("SELECT org_id FROM revenue_share_agreements WHERE id = :id").param("id", id).query(UUID.class).optional().orElseThrow(() -> gone);
    jdbc.sql("SELECT id FROM organisations WHERE id = :id FOR NO KEY UPDATE").param("id", org).query(UUID.class).single();
    Rule rule = jdbc.sql("SELECT * FROM revenue_share_agreements WHERE id = :id").param("id", id).query(Rule.class).optional().orElseThrow(() -> gone);
    if (!rule.effectiveFrom.isAfter(SgTime.today())) {
      throw ApiException.conflict("bad_request", "This rule has already started. Add a new rule with a later date instead.");
    }
    jdbc.sql("DELETE FROM revenue_share_agreements WHERE id = :id").param("id", id).update();
    jdbc.sql("SELECT id FROM revenue_share_agreements WHERE" + SAME_TARGET + "AND effective_to = :end")
        .param("org", org).param("teacher", rule.teacherUserId).param("class", rule.classId).param("end", rule.effectiveFrom.minusDays(1))
        .query(UUID.class).optional().ifPresent(previous -> end(previous, rule.effectiveTo));
    audit.record(adminId, "revenue_share_agreement.removed", "revenue_share_agreement", id, rule, null);
  }

  private void end(UUID id, LocalDate day) {
    jdbc.sql("UPDATE revenue_share_agreements SET effective_to = :day WHERE id = :id").param("day", day).param("id", id).update();
  }

  private UUID insert(UUID org, UUID teacher, UUID classId, int bps, LocalDate from, LocalDate to) {
    return jdbc.sql("""
            INSERT INTO revenue_share_agreements (org_id, teacher_user_id, class_id, share_bps, effective_from, effective_to)
            VALUES (:org, :teacher, :class, :bps, :from, :to) RETURNING id""")
        .param("org", org).param("teacher", teacher).param("class", classId).param("bps", bps).param("from", from).param("to", to)
        .query(UUID.class).single();
  }

  private boolean exists(String query, UUID org, UUID id) {
    return jdbc.sql("SELECT EXISTS (" + query + ")").param("org", org).param("id", id).query(Boolean.class).single();
  }

  private List<View> views(String filter, UUID id) {
    return jdbc.sql("""
            SELECT a.*, o.name AS org_name, u.full_name AS teacher_name, c.name AS class_name,
                   CASE WHEN a.class_id IS NOT NULL THEN 'class' WHEN a.teacher_user_id IS NOT NULL THEN 'teacher' ELSE 'centre' END AS level,
                   a.effective_from <= :today AND (a.effective_to IS NULL OR a.effective_to >= :today) AS is_current
              FROM revenue_share_agreements a JOIN organisations o ON o.id = a.org_id
              LEFT JOIN users u ON u.id = a.teacher_user_id LEFT JOIN classes c ON c.id = a.class_id
            """ + filter + " ORDER BY lower(o.name), a.class_id IS NOT NULL, a.teacher_user_id IS NOT NULL, a.effective_from DESC")
        .param("today", SgTime.today()).param("id", id, java.sql.Types.OTHER).query(View.class).list();
  }
}
