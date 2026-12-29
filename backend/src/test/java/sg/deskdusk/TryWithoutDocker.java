package sg.deskdusk;

import org.springframework.boot.SpringApplication;

/**
 * Runs the server with a temporary database, so Docker isn't needed to try it:
 * {@code ./mvnw spring-boot:test-run}. The data is gone when it stops.
 */
public class TryWithoutDocker {

  public static void main(String[] args) {
    SpringApplication.from(DeskDuskApplication::main).with(EmbeddedDatabase.class).run(args);
  }
}
