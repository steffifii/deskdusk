package sg.deskdusk.demo;

import static org.assertj.core.api.Assertions.assertThat;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.test.context.ActiveProfiles;
import sg.deskdusk.ApiTest;

@ActiveProfiles("demo")
class DemoTest extends ApiTest {

  /** Email, home page after login (empty = pick a place first), number of places, balance in cents. */
  @ParameterizedTest
  @CsvSource({
      "ali@acme.test,            /employee/home, 1, 8390",
      "siti@acme.test,           /employee/home, 1, 4820",
      "ben@betaco.test,          /employee/home, 1, 800",
      "mei@acme.test,            '',             2, 6000",
      "raj@tutors.test,          '',             2, 12500",
      "lina@brighttuition.test,  /teacher/home,  1, 9500",
      "zoe@students.test,        /student/home,  1, 0",
      "grace@brighttuition.test, /centre/home,   1, 0",
      "admin@deskdusk.test,      /admin/home,    1, 0",
  })
  void everyDemoAccountLogsInWithThePasswordAndWithOneTap(String email, String home, int places, long balance) {
    Reply typed = post("/api/auth/login", null, Map.of("email", email, "password", "demo1234"));
    Reply tapped = post("/api/demo/login", null, Map.of("email", email));
    for (Reply reply : List.of(typed, tapped)) {
      assertThat(reply.status()).isEqualTo(200);
      var me = get("/api/me", reply.token()).body();
      assertThat(me.path("user").path("email").asString()).isEqualTo(email);
      assertThat(me.path("contexts").size()).isEqualTo(places);
      String active = me.path("activeContextKey").asString("");
      String opens = me.path("contexts").valueStream().filter(c -> c.path("key").asString().equals(active))
          .map(c -> c.path("dashboardRoute").asString()).findFirst().orElse("");
      assertThat(opens).isEqualTo(home);
    }
    assertThat(post("/api/auth/login", null, Map.of("email", email, "password", "demo12345")).status()).isEqualTo(401);
    assertThat(jdbc.sql("SELECT balance_cents FROM wallets w JOIN users u ON u.id = w.user_id WHERE u.email = :e")
        .param("e", email).query(Long.class).single()).as("same balance as in the mock").isEqualTo(balance);
  }

  @Test
  void theButtonsMatchTheAppAndEveryoneInTheDatabase() throws Exception {
    String app = Files.readString(Path.of("..", "frontend", "src", "api", "auth.ts"));
    String list = app.substring(app.indexOf("DEMO_ACCOUNTS"), app.indexOf("\n]"));
    List<String> inApp = Pattern.compile("email: '([^']+)', fullName: '([^']+)', label: '([^']+)', description: '([^']+)'").matcher(list)
        .results().map(m -> m.group(1) + "|" + m.group(2) + "|" + m.group(3) + "|" + m.group(4)).toList();
    assertThat(inApp).hasSize(9).isEqualTo(DemoController.ACCOUNTS.stream()
        .map(a -> a.email() + "|" + a.fullName() + "|" + a.label() + "|" + a.description()).toList());
    assertThat(get("/api/demo/accounts", null).body().size()).isEqualTo(9);
    assertThat(jdbc.sql("SELECT email FROM users").query(String.class).list())
        .containsExactlyInAnyOrderElementsOf(DemoController.ACCOUNTS.stream().map(DemoController.DemoAccount::email).toList());
  }

  @Test
  void passwordsAreHashedEachWithItsOwnSalt() {
    List<String> hashes = jdbc.sql("SELECT password_hash FROM users").query(String.class).list();
    assertThat(hashes).hasSize(9).doesNotHaveDuplicates().allMatch(h -> h.startsWith("$2a$10$"));
  }

  @Test
  void oneTapLoginOnlyWorksForTheDemoAccounts() {
    assertThat(post("/api/demo/login", null, Map.of("email", "someone@example.com")).status()).isEqualTo(403);
    assertThat(post("/api/demo/login", null, "{}").status()).isEqualTo(403);
  }

  @Test
  void theSwitcherRemembersThePlaceUntilNextTime() {
    String token = tap("mei@acme.test").token();
    var beta = get("/api/me", token).body().path("contexts").valueStream()
        .filter(c -> c.path("orgName").asString().equals("Beta Co")).findFirst().orElseThrow();
    Reply switched = send("PUT", "/api/me/active-context", token, Map.of("key", beta.path("key").asString()));
    assertThat(switched.body().path("activeContextKey")).isEqualTo(beta.path("key"));
    assertThat(tap("mei@acme.test").body().path("me").path("activeContextKey")).isEqualTo(beta.path("key"));
    jdbc.sql("UPDATE users SET last_active_membership_id = NULL WHERE email = 'mei@acme.test'").update();
  }

  /** Row counts are the mock's, so the two sets of demo data stay the same. */
  @Test
  void theDemoMoneyAddsUp() {
    assertThat(jdbc.sql("""
        SELECT count(*) FROM wallets w WHERE balance_cents <>
          (SELECT coalesce(sum(amount_cents), 0) FROM wallet_transactions t WHERE t.wallet_id = w.id)""").query(Integer.class).single()).isZero();
    assertThat(jdbc.sql("""
        SELECT count(*) FROM revenue_share_settlements s WHERE gross_income_cents <>
          (SELECT coalesce(sum(amount_cents), 0) FROM class_income i WHERE i.class_id = s.class_id
            AND (i.received_at AT TIME ZONE 'Asia/Singapore')::date BETWEEN s.period_start AND s.period_end)""").query(Integer.class).single()).isZero();
    Map<String, Integer> rows = Map.ofEntries(
        Map.entry("roles", 5),
        Map.entry("users", 9),
        Map.entry("organisations", 4),
        Map.entry("org_memberships", 10),
        Map.entry("user_devices", 1),
        Map.entry("wallets", 13),
        Map.entry("wallet_transactions", 27),
        Map.entry("stripe_customers", 6),
        Map.entry("wallet_topups", 11),
        Map.entry("stripe_webhook_events", 0),
        Map.entry("rooms", 3),
        Map.entry("seats", 18),
        Map.entry("room_rates", 12),
        Map.entry("bookings", 15),
        Map.entry("booking_seats", 4),
        Map.entry("refund_requests", 1),
        Map.entry("pantry_items", 8),
        Map.entry("pantry_orders", 2),
        Map.entry("pantry_order_items", 3),
        Map.entry("students", 6),
        Map.entry("classes", 3),
        Map.entry("class_enrolments", 6),
        Map.entry("class_sessions", 7),
        Map.entry("session_attendance", 6),
        Map.entry("class_income", 8),
        Map.entry("revenue_share_agreements", 2),
        Map.entry("revenue_share_settlements", 3));
    rows.forEach((table, n) -> assertThat(jdbc.sql("SELECT count(*) FROM " + table).query(Integer.class).single()).as(table).isEqualTo(n));
  }

  @Test
  void resetBringsTheDemoBackAndEndsLogins() {
    String before = tap("ali@acme.test").token();
    jdbc.sql("UPDATE users SET full_name = 'Changed', password_hash = NULL WHERE email = 'siti@acme.test'").update();
    assertThat(post("/api/demo/reset", null, null).status()).isEqualTo(204);
    assertThat(get("/api/me", before).status()).isEqualTo(401);
    for (int i = 0; i < 8; i++) { // through every pooled connection
      Reply siti = post("/api/auth/login", null, Map.of("email", "siti@acme.test", "password", "demo1234"));
      assertThat(siti.status()).isEqualTo(200);
      assertThat(siti.body().path("me").path("user").path("fullName").asString()).isEqualTo("Siti Nurhaliza");
    }
  }

  @Test
  void resetRefusesWhenThereAreRealUsers() {
    jdbc.sql("INSERT INTO users (full_name, email) VALUES ('Real', 'real@example.com')").update();
    try {
      Reply reply = post("/api/demo/reset", null, null);
      assertThat(reply.status()).isEqualTo(409);
      assertThat(reply.code()).isEqualTo("real_users_exist");
      assertThat(jdbc.sql("SELECT count(*) FROM users").query(Integer.class).single()).isEqualTo(10);
    } finally {
      jdbc.sql("DELETE FROM users WHERE email = 'real@example.com'").update();
    }
  }

  private Reply tap(String email) {
    return post("/api/demo/login", null, Map.of("email", email));
  }
}
