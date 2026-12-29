package sg.deskdusk.auth;

import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import sg.deskdusk.common.ApiException;

/** Permission checks for one organisation. Every endpoint that takes an organisation id must call this. */
@Component
public class Access {

  private final JdbcClient jdbc;

  Access(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  /** The user must be an active member of this organisation, in any role. */
  public void requireMember(CurrentUser user, UUID orgId) {
    requireRole(user, orgId, "employee", "manager", "teacher", "student", "centre_admin");
  }

  /** The user must be an active member of this organisation, in one of these roles. Returns the membership's id. */
  public UUID requireRole(CurrentUser user, UUID orgId, String... roleCodes) {
    return jdbc.sql("""
            SELECT m.id FROM org_memberships m
              JOIN roles r ON r.id = m.role_id
              JOIN organisations o ON o.id = m.org_id
             WHERE m.user_id = :user AND m.org_id = :org AND m.is_active AND o.is_active AND r.code IN (:roles)
             ORDER BY r.id LIMIT 1""")
        .param("user", user.id())
        .param("org", orgId)
        .param("roles", List.of(roleCodes))
        .query(UUID.class).optional()
        .orElseThrow(() -> ApiException.forbidden("You don't have access to that organisation."));
  }
}
