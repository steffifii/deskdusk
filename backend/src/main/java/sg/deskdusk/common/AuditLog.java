package sg.deskdusk.common;

import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.json.JsonMapper;

/** Records who changed what, in the same transaction as the change. Never pass passwords or link tokens. */
@Component
public class AuditLog {

  private final JdbcClient jdbc;
  private final JsonMapper json;

  AuditLog(JdbcClient jdbc, JsonMapper json) {
    this.jdbc = jdbc;
    this.json = json;
  }

  /** actorId is null for the owner's command-line tool. */
  @Transactional(propagation = Propagation.MANDATORY)
  public void record(UUID actorId, String action, String entityType, UUID entityId, Map<String, ?> newValues) {
    jdbc.sql("""
            INSERT INTO audit_log (actor_user_id, action, entity_type, entity_id, new_values)
            VALUES (:actor, :action, :type, :entity, CAST(:values AS jsonb))""")
        .param("actor", actorId, java.sql.Types.OTHER)
        .param("action", action)
        .param("type", entityType)
        .param("entity", entityId)
        .param("values", json.writeValueAsString(newValues))
        .update();
  }
}
