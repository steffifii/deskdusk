package sg.deskdusk.demo;

import com.zaxxer.hikari.HikariDataSource;
import org.flywaydb.core.Flyway;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.SmartInitializingSingleton;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;
import sg.deskdusk.common.ApiException;

/** Fills an empty database with the demo data, and starts it afresh on "Reset demo data". */
@Component
@Profile("demo")
class DemoData implements SmartInitializingSingleton {

  private static final Logger log = LoggerFactory.getLogger(DemoData.class);

  private final JdbcClient jdbc;
  private final TransactionTemplate transaction;
  private final Flyway flyway;
  private final HikariDataSource pool;
  private final DemoSeed seed;

  DemoData(JdbcClient jdbc, TransactionTemplate transaction, Flyway flyway, HikariDataSource pool, DemoSeed seed) {
    this.jdbc = jdbc;
    this.transaction = transaction;
    this.flyway = flyway;
    this.pool = pool;
    this.seed = seed;
  }

  /** Runs before the server accepts its first request. */
  @Override
  public void afterSingletonsInstantiated() {
    seedIfEmpty();
  }

  private void seedIfEmpty() {
    transaction.executeWithoutResult(t -> {
      // if two servers start together, the second waits here and then finds the data
      jdbc.sql("SELECT pg_advisory_xact_lock(20261230)").query((rs, n) -> 0).single();
      if (exists("SELECT 1 FROM users") || exists("SELECT 1 FROM organisations") || exists("SELECT 1 FROM rooms")) return;
      seed.insert();
      log.info("Demo data added");
    });
  }

  /** The database refuses to delete ledger rows, so this rebuilds the tables instead. */
  synchronized void reset() {
    if (exists("SELECT 1 FROM users WHERE email NOT LIKE '%.test'")) {
      throw new ApiException(HttpStatus.CONFLICT, "real_users_exist", "This database has real users, so the demo data can't be reset.");
    }
    Flyway rebuild = Flyway.configure().configuration(flyway.getConfiguration()).cleanDisabled(false).load();
    rebuild.clean();
    rebuild.migrate();
    // open connections still remember the old tables
    pool.getHikariPoolMXBean().softEvictConnections();
    seedIfEmpty();
  }

  private boolean exists(String query) {
    return jdbc.sql("SELECT EXISTS (" + query + ")").query(Boolean.class).single();
  }
}
