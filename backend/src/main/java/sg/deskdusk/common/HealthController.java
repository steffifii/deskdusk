package sg.deskdusk.common;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataAccessException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/** Tells the host whether the server is up and can reach its database. */
@RestController
class HealthController {

  private static final Logger log = LoggerFactory.getLogger(HealthController.class);

  record Health(String status, String database) {}

  private final JdbcClient jdbc;

  HealthController(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  @GetMapping("/api/health")
  ResponseEntity<Health> health() {
    try {
      jdbc.sql("SELECT 1").query(Integer.class).single();
      return ResponseEntity.ok(new Health("ok", "ok"));
    } catch (DataAccessException e) {
      log.error("Health check can't reach the database", e);
      return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(new Health("down", "unreachable"));
    }
  }
}
