package sg.deskdusk;

import java.util.UUID;
import org.springframework.boot.SpringApplication;

/**
 * Runs the server with a temporary database and the demo data, so Docker isn't needed to try it:
 * {@code ./mvnw spring-boot:test-run}. The data is gone when it stops.
 */
public class TryWithoutDocker {

  public static void main(String[] args) {
    // a new secret each time; the database is new each time too
    System.setProperty("deskdusk.jwt-secret", UUID.randomUUID().toString() + UUID.randomUUID());
    SpringApplication.from(DeskDuskApplication::main).with(EmbeddedDatabase.class).withAdditionalProfiles("demo").run(args);
  }
}
