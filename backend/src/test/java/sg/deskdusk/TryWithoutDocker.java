package sg.deskdusk;

import java.util.UUID;
import org.springframework.boot.SpringApplication;
import sg.deskdusk.topup.LocalPaymentPage;

/**
 * Runs the server with a temporary database and the demo data, so Docker isn't needed to try it:
 * {@code ./mvnw spring-boot:test-run}. The data is gone when it stops. Card payments use a stand-in page.
 */
public class TryWithoutDocker {

  public static void main(String[] args) {
    // a new secret each time; the database is new each time too
    System.setProperty("deskdusk.jwt-secret", UUID.randomUUID().toString() + UUID.randomUUID());
    System.setProperty("deskdusk.stripe.secret-key", "sk_test_stand_in");
    System.setProperty("deskdusk.stripe.webhook-secret", LocalPaymentPage.WEBHOOK_SECRET);
    SpringApplication.from(DeskDuskApplication::main).with(EmbeddedDatabase.class, LocalPaymentPage.class).withAdditionalProfiles("demo").run(args);
  }
}
