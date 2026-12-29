package sg.deskdusk;

import io.zonky.test.db.postgres.embedded.EmbeddedPostgres;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.sql.SQLException;
import java.time.Duration;
import java.util.concurrent.atomic.AtomicInteger;
import javax.sql.DataSource;
import org.springframework.boot.jdbc.autoconfigure.JdbcConnectionDetails;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;

/**
 * Points the app at a real, temporary PostgreSQL. All tests share one server, because starting it is slow,
 * but each gets its own empty database that Flyway fills. The server stops when Java exits.
 */
@TestConfiguration(proxyBeanMethods = false)
public class EmbeddedDatabase {

  private static final AtomicInteger databases = new AtomicInteger();

  private static class Server {
    static final EmbeddedPostgres INSTANCE = start();

    private static EmbeddedPostgres start() {
      try {
        return EmbeddedPostgres.builder()
            .setLocaleConfig("encoding", "UTF8")
            .setLocaleConfig("locale", "C")
            .setPGStartupWait(Duration.ofSeconds(60))
            .start();
      } catch (IOException e) {
        throw new UncheckedIOException(e);
      }
    }
  }

  /** Creates an empty database and returns its name. */
  static String create() throws SQLException {
    String name = "test_" + databases.incrementAndGet();
    try (var c = Server.INSTANCE.getPostgresDatabase().getConnection(); var st = c.createStatement()) {
      st.execute("CREATE DATABASE " + name);
    }
    return name;
  }

  static DataSource connect(String database) {
    return connect(database, "postgres");
  }

  static DataSource connect(String database, String user) {
    return Server.INSTANCE.getDatabase(user, database);
  }

  @Bean
  JdbcConnectionDetails temporaryDatabase() throws SQLException {
    String url = Server.INSTANCE.getJdbcUrl("postgres", create());
    return new JdbcConnectionDetails() {
      @Override
      public String getJdbcUrl() {
        return url;
      }

      @Override
      public String getUsername() {
        return "postgres";
      }

      @Override
      public String getPassword() {
        return "";
      }
    };
  }
}
