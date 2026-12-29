package sg.deskdusk.topup;

import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/** Whose wallets a person may top up: their own, their manager's, their team's, or their company's (managers). */
@Service
class TopupTargets {

  /** relation: self, manager, team_member or company. balanceCents is null when it isn't theirs to see. */
  record Target(UUID walletId, String ownerName, String relation, Long balanceCents) {}

  private final JdbcClient jdbc;

  TopupTargets(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  List<Target> in(UUID userId, UUID orgId) {
    return jdbc.sql("""
            WITH me AS (
              SELECT m.id, m.org_id, m.reports_to_membership_id, r.code FROM org_memberships m
                JOIN roles r ON r.id = m.role_id JOIN organisations o ON o.id = m.org_id
               WHERE m.user_id = :user AND m.org_id = :org AND m.is_active AND o.is_active),
            found AS (
              SELECT 1 AS place, w.id, 'My wallet' AS name, 'self' AS relation, w.balance_cents FROM wallets w WHERE w.user_id = :user
              UNION ALL
              SELECT 2, w.id, u.full_name, 'manager', NULL FROM me
                JOIN org_memberships boss ON boss.id = me.reports_to_membership_id AND boss.is_active
                JOIN users u ON u.id = boss.user_id JOIN wallets w ON w.user_id = u.id
               WHERE me.code = 'employee'
              UNION ALL
              SELECT 3, w.id, u.full_name, 'team_member', w.balance_cents FROM me
                JOIN org_memberships report ON report.reports_to_membership_id = me.id AND report.is_active
                JOIN users u ON u.id = report.user_id JOIN wallets w ON w.user_id = u.id
               WHERE me.code = 'manager'
              UNION ALL
              SELECT 4, w.id, o.name || ' company wallet', 'company', w.balance_cents FROM me
                JOIN organisations o ON o.id = me.org_id JOIN wallets w ON w.org_id = o.id
               WHERE me.code = 'manager'),
            once AS (SELECT DISTINCT ON (id) * FROM found ORDER BY id, place)
            SELECT id AS wallet_id, name AS owner_name, relation, balance_cents FROM once ORDER BY place, lower(name)""")
        .param("user", userId).param("org", orgId).query(Target.class).list();
  }

  /** The balance, if this person may see it: their own, someone on their team, or a company they manage. */
  Long visibleBalance(UUID userId, UUID walletId) {
    return jdbc.sql("""
            SELECT w.balance_cents FROM wallets w
             WHERE w.id = :wallet AND (w.user_id = :user OR EXISTS (
               SELECT 1 FROM org_memberships mine JOIN roles r ON r.id = mine.role_id AND r.code = 'manager'
                WHERE mine.user_id = :user AND mine.is_active
                  AND (mine.org_id = w.org_id OR EXISTS (
                    SELECT 1 FROM org_memberships report
                     WHERE report.reports_to_membership_id = mine.id AND report.is_active AND report.user_id = w.user_id))))""")
        .param("user", userId).param("wallet", walletId).query(Long.class).optional().orElse(null);
  }
}
