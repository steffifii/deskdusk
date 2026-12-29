package sg.deskdusk.auth;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import sg.deskdusk.common.ApiException;
import sg.deskdusk.common.SgTime;

@Service
class MeService {

  private static final Me.Place ADMIN_CONSOLE =
      new Me.Place("platform_admin", null, "platform_admin", "Platform admin", null, "DeskDusk", null, "/admin/home");

  private final JdbcClient jdbc;

  MeService(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  @Transactional(readOnly = true)
  Me get(UUID userId) {
    Me.User user = jdbc.sql("SELECT * FROM users WHERE id = :id").param("id", userId)
        .query((rs, n) -> new Me.User(
            rs.getObject("id", UUID.class), rs.getString("full_name"), rs.getString("email"), rs.getString("phone"),
            rs.getBoolean("is_platform_admin"), SgTime.read(rs, "created_at"), SgTime.read(rs, "updated_at"),
            rs.getObject("last_active_membership_id", UUID.class)))
        .single();
    List<Me.Place> places = new ArrayList<>();
    if (user.isPlatformAdmin()) places.add(ADMIN_CONSOLE);
    places.addAll(jdbc.sql("""
            SELECT m.id::text AS key, m.id AS membership_id, r.code AS role_code, r.name AS role_name,
                   o.id AS org_id, o.name AS org_name, o.org_type::text AS org_type, r.dashboard_route
              FROM org_memberships m
              JOIN organisations o ON o.id = m.org_id
              JOIN roles r ON r.id = m.role_id
             WHERE m.user_id = :id AND m.is_active AND o.is_active
             ORDER BY lower(o.name), r.id""")
        .param("id", userId).query(Me.Place.class).list());
    return new Me(user, places, activeKey(user, places));
  }

  /** Remembers the place for next time. */
  @Transactional
  Me switchTo(UUID userId, String key) {
    Me.Place place = get(userId).contexts().stream().filter(p -> p.key().equals(key)).findFirst()
        .orElseThrow(() -> ApiException.forbidden("You don't have access to that."));
    jdbc.sql("UPDATE users SET last_active_membership_id = :membership, updated_at = now() WHERE id = :id")
        .param("membership", place.membershipId()).param("id", userId).update();
    return get(userId);
  }

  /** Null means: several places, none picked yet. A platform admin without a pick starts in the admin console. */
  private static String activeKey(Me.User user, List<Me.Place> places) {
    UUID last = user.lastActiveMembershipId();
    if (last != null && places.stream().anyMatch(p -> last.equals(p.membershipId()))) return last.toString();
    if (user.isPlatformAdmin()) return ADMIN_CONSOLE.key();
    return places.size() == 1 ? places.getFirst().key() : null;
  }
}
