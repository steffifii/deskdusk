package sg.deskdusk.tuition;

import java.time.LocalDate;
import java.time.YearMonth;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import sg.deskdusk.common.ApiException;
import sg.deskdusk.common.AuditLog;
import sg.deskdusk.common.SgTime;

/**
 * DeskDusk's share of class income. The date of each payment picks its rule: class before teacher before centre.
 * A settled month keeps the % and amount it was settled with, whatever happens to the rules later.
 */
@Service
public class Revenue {

  /** One class in one month. shareBps is null when the % changed during the month. status: open, unsettled, pending, invoiced, paid. */
  record Row(
      String month, UUID classId, String className, String teacherName, UUID orgId, String orgName, long grossIncomeCents,
      Integer shareBps, long shareAmountCents, String status, UUID settlementId) {}

  private record Computed(UUID classId, String className, long gross, long share, Integer bps, UUID agreementId) {}

  /** The rule for class "c" on the day given by %s. */
  static final String RULE = """
      SELECT a.id, a.share_bps FROM revenue_share_agreements a
       WHERE a.org_id = c.org_id AND a.effective_from <= %1$s AND (a.effective_to IS NULL OR a.effective_to >= %1$s)
         AND (a.class_id = c.id OR (a.class_id IS NULL AND (a.teacher_user_id = c.teacher_user_id OR a.teacher_user_id IS NULL)))
       ORDER BY a.class_id IS NOT NULL DESC, a.teacher_user_id IS NOT NULL DESC, a.effective_from DESC LIMIT 1""";

  /** Every payment that counts, with its rule. Each payment's share is rounded to the nearest cent. */
  private static final String INCOME = """
      income AS (
        SELECT i.class_id, to_char(i.received_at AT TIME ZONE 'Asia/Singapore', 'YYYY-MM') AS month, i.amount_cents, i.received_at,
               coalesce(rule.share_bps, 0) AS bps, (i.amount_cents * coalesce(rule.share_bps, 0) + 5000) / 10000 AS share, rule.id AS rule_id
          FROM class_income i JOIN classes c ON c.id = i.class_id
          LEFT JOIN LATERAL (%s) rule ON TRUE
         WHERE i.voided_at IS NULL)
      """.formatted(RULE.formatted("(i.received_at AT TIME ZONE 'Asia/Singapore')::date"));

  private final JdbcClient jdbc;
  private final AuditLog audit;

  Revenue(JdbcClient jdbc, AuditLog audit) {
    this.jdbc = jdbc;
    this.audit = audit;
  }

  /** Newest month first. Null means everyone. Classes that were switched off are included: their income still counts. */
  List<Row> rows(UUID orgId, UUID teacherId) {
    return jdbc.sql("WITH " + INCOME + """
            , live AS (
              SELECT class_id, month, sum(amount_cents) AS gross, sum(share) AS share,
                     CASE WHEN min(bps) = max(bps) THEN min(bps) END AS bps
                FROM income GROUP BY class_id, month),
            settled AS (SELECT *, to_char(period_start, 'YYYY-MM') AS month FROM revenue_share_settlements)
            SELECT coalesce(s.month, l.month) AS month, c.id AS class_id, c.name AS class_name, u.full_name AS teacher_name,
                   o.id AS org_id, o.name AS org_name,
                   coalesce(s.gross_income_cents, l.gross) AS gross_income_cents,
                   CASE WHEN s.id IS NULL THEN l.bps ELSE s.share_bps END AS share_bps,
                   coalesce(s.share_amount_cents, l.share) AS share_amount_cents,
                   coalesce(s.status, CASE WHEN l.month >= :now THEN 'open' ELSE 'unsettled' END) AS status, s.id AS settlement_id
              FROM live l FULL JOIN settled s ON s.class_id = l.class_id AND s.month = l.month
              JOIN classes c ON c.id = coalesce(s.class_id, l.class_id)
              JOIN users u ON u.id = c.teacher_user_id JOIN organisations o ON o.id = c.org_id
             WHERE (CAST(:org AS uuid) IS NULL OR c.org_id = :org) AND (CAST(:teacher AS uuid) IS NULL OR c.teacher_user_id = :teacher)
             ORDER BY 1 DESC, lower(c.name), c.id""")
        .param("now", YearMonth.from(SgTime.today()).toString())
        .param("org", orgId, java.sql.Types.OTHER).param("teacher", teacherId, java.sql.Types.OTHER)
        .query(Row.class).list();
  }

  /** Everything not paid to DeskDusk yet. */
  public long unpaidCents() {
    return rows(null, null).stream().filter(r -> !r.status().equals("paid")).mapToLong(Row::shareAmountCents).sum();
  }

  /** Freezes a finished month for every class that isn't settled yet. */
  @Transactional
  int settle(UUID adminId, String monthText) {
    YearMonth month = SgTime.month(monthText);
    if (!month.isBefore(YearMonth.from(SgTime.today()))) throw ApiException.invalid("You can only settle months that have ended.");
    // nobody can add a rule, or report or void income, until this is done (they lock the same rows)
    jdbc.sql("SELECT id FROM organisations WHERE org_type = 'tuition_centre' ORDER BY id FOR NO KEY UPDATE").query(UUID.class).list();
    jdbc.sql("SELECT id FROM classes ORDER BY id FOR UPDATE").query(UUID.class).list();
    List<Computed> due = jdbc.sql("WITH " + INCOME + """
            SELECT c.id AS class_id, c.name AS class_name, sum(i.amount_cents) AS gross, sum(i.share) AS share,
                   CASE WHEN min(i.bps) = max(i.bps) THEN min(i.bps) END AS bps,
                   coalesce((SELECT id FROM (%s) last_day), (array_agg(i.rule_id ORDER BY i.received_at DESC) FILTER (WHERE i.rule_id IS NOT NULL))[1]) AS agreement_id
              FROM income i JOIN classes c ON c.id = i.class_id
             WHERE i.month = :month AND NOT EXISTS (SELECT 1 FROM revenue_share_settlements s WHERE s.class_id = c.id AND s.period_start = :start)
             GROUP BY c.id ORDER BY lower(c.name)""".formatted(RULE.formatted("CAST(:end AS date)")))
        .param("month", month.toString()).param("start", month.atDay(1)).param("end", month.atEndOfMonth()).query(Computed.class).list();
    if (due.isEmpty()) throw ApiException.conflict("bad_request", "Nothing left to settle for that month.");
    for (Computed c : due) {
      if (c.agreementId == null) throw ApiException.conflict("bad_request", c.className + " has no revenue share rule for " + month + ".");
      // if the % changed during the month, keep the average
      long bps = c.bps != null ? c.bps : (c.share * 10000 + c.gross / 2) / c.gross;
      UUID id = jdbc.sql("""
              INSERT INTO revenue_share_settlements (class_id, agreement_id, period_start, period_end, gross_income_cents, share_bps, share_amount_cents)
              VALUES (:class, :rule, :start, :end, :gross, :bps, :share) RETURNING id""")
          .param("class", c.classId).param("rule", c.agreementId).param("start", month.atDay(1)).param("end", month.atEndOfMonth())
          .param("gross", c.gross).param("bps", bps).param("share", c.share).query(UUID.class).single();
      audit.record(adminId, "settlement.created", "revenue_share_settlement", id,
          Map.of("classId", c.classId, "month", month.toString(), "grossIncomeCents", c.gross, "shareBps", bps, "shareAmountCents", c.share));
    }
    return due.size();
  }

  /** pending, then invoiced, then paid. Never back. */
  @Transactional
  void moveSettlement(UUID adminId, UUID id, String status) {
    List<String> order = List.of("pending", "invoiced", "paid");
    if (!"invoiced".equals(status) && !"paid".equals(status)) throw ApiException.invalid("Choose invoiced or paid.");
    String old = jdbc.sql("SELECT status FROM revenue_share_settlements WHERE id = :id FOR UPDATE").param("id", id).query(String.class).optional()
        .orElseThrow(() -> ApiException.notFound("Settlement not found."));
    if (order.indexOf(status) <= order.indexOf(old)) throw ApiException.conflict("bad_request", "This settlement is already " + old + ".");
    jdbc.sql("UPDATE revenue_share_settlements SET status = :status WHERE id = :id").param("status", status).param("id", id).update();
    audit.record(adminId, "settlement." + status, "revenue_share_settlement", id, Map.of("status", old), Map.of("status", status));
  }

  /** The caller must hold the class row's lock, so a settlement can't be made at the same moment. */
  void refuseIfSettled(UUID classId, LocalDate day, String otherwise) {
    YearMonth month = YearMonth.from(day);
    boolean settled = jdbc.sql("SELECT EXISTS (SELECT 1 FROM revenue_share_settlements WHERE class_id = :c AND period_start = :s)")
        .param("c", classId).param("s", month.atDay(1)).query(Boolean.class).single();
    if (settled) {
      throw ApiException.conflict("month_settled",
          month.format(DateTimeFormatter.ofPattern("MMM yyyy", Locale.ENGLISH)) + " is already settled for this class. " + otherwise);
    }
  }
}
