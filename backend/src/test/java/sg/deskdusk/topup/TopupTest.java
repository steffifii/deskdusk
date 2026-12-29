package sg.deskdusk.topup;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.stripe.net.Webhook;
import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.DefaultApplicationArguments;
import sg.deskdusk.MoneyTest;
import tools.jackson.databind.json.JsonMapper;

/** Stripe itself is never called: messages are signed here with a made-up secret, exactly as Stripe signs them. */
class TopupTest extends MoneyTest {

  @Autowired FakeStripe.Fake stripe;
  @Autowired TopupCommands commands;

  @AfterEach
  void stripeIsBack() {
    stripe.down = false;
    stripe.paid.clear();
  }

  // --- who may top up what ----------------------------------------------------

  @Test
  void peopleTopUpThemselvesTheirManagerTheirTeamOrTheirCompany() {
    reportsToMei();
    assertThat(targets(ali)).isEqualTo("self:My wallet:0, manager:Mei:hidden");
    assertThat(targets(mei)).isEqualTo("self:My wallet:0, team_member:Ali:0, company:" + orgName() + " company wallet:0");
    assertThat(get("/api/orgs/" + centre + "/topup-targets", ali.token()).status()).isEqualTo(403);
    assertThat(start(ali, mei.wallet(), 1000).status()).isEqualTo(201);
    assertThat(start(mei, acmeWallet, 1000).status()).isEqualTo(201);
    for (UUID notAllowed : List.of(acmeWallet, raj.wallet(), UUID.randomUUID())) {
      refused(start(ali, notAllowed, 1000), 403, "forbidden", "You can't top up that wallet.");
    }
  }

  @Test
  void theAmountHasLimits() {
    for (Object amount : new Object[] {499, 100_001, 0, -1000}) {
      refused(start(ali, ali.wallet(), amount), 422, "bad_request", "Top-ups must be between S$5 and S$1,000.");
    }
    assertThat(start(ali, ali.wallet(), 1000.5).status()).isEqualTo(400);
    assertThat(start(ali, ali.wallet(), 500).status()).isEqualTo(201);
    assertThat(start(ali, ali.wallet(), 100_000).status()).isEqualTo(201);
  }

  // --- paying -------------------------------------------------------------------

  @Test
  void onlyStripesMessageAddsTheMoney() {
    Reply started = start(ali, ali.wallet(), 2000);
    UUID id = topup(started);
    assertThat(started.body().path("checkoutUrl").asString()).startsWith("https://checkout.stripe.test/");
    assertThat(result(ali, id).path("topup").path("status").asString()).isEqualTo("pending");
    assertThat(balance(ali.wallet())).isZero();

    assertThat(send(paid(id, 2000)).status()).isEqualTo(200);
    var done = result(ali, id);
    assertThat(done.path("topup").path("status").asString()).isEqualTo("succeeded");
    assertThat(done.path("newBalanceCents").asLong()).isEqualTo(2000);
    var row = get("/api/wallets/me/transactions", ali.token()).body().get(0);
    assertThat(row.path("amountCents").asLong()).isEqualTo(2000);
    assertThat(row.path("description").asString()).isEqualTo("Wallet top-up");
    assertThat(get("/api/topups/" + id, mei.token()).status()).as("only the payer can look").isEqualTo(404);
  }

  @Test
  void toppingUpAManagerDoesNotShowTheirBalance() {
    reportsToMei();
    give(mei.wallet(), 123456);
    UUID id = topup(start(ali, mei.wallet(), 1000));
    send(paid(id, 1000));
    assertThat(balance(mei.wallet())).isEqualTo(124456);
    assertThat(result(ali, id).path("newBalanceCents").isNull()).isTrue();
    assertThat(result(ali, id).path("walletName").asString()).isEqualTo("Mei");
    assertThat(get("/api/wallets/me/transactions", mei.token()).body().get(0).path("description").asString()).isEqualTo("Top-up from Ali");
    UUID back = topup(start(mei, ali.wallet(), 1000));
    send(paid(back, 1000));
    assertThat(result(mei, back).path("newBalanceCents").asLong()).as("managers see their team's").isEqualTo(1000);
  }

  @Test
  void theSameMessageTwentyTimesAtOnceCreditsOnce() {
    UUID id = topup(start(ali, ali.wallet(), 2000));
    String event = paid(id, 2000);
    assertThat(count(together(20, i -> send(event)), 200)).isEqualTo(20);
    assertThat(balance(ali.wallet())).isEqualTo(2000);
  }

  @Test
  void twentyDifferentMessagesAboutOnePaymentCreditOnce() {
    UUID id = topup(start(ali, ali.wallet(), 2000));
    List<Reply> replies = together(20, i -> send(event(i % 2 == 0 ? "completed" : "async_payment_succeeded", id, 2000, Map.of())));
    assertThat(count(replies, 200)).isEqualTo(20);
    assertThat(balance(ali.wallet())).isEqualTo(2000);
  }

  @Test
  void manyTopUpsAndPaymentsOnOneWalletAtOnceAllCount() {
    give(ali.wallet(), 40000);
    List<UUID> ids = java.util.stream.IntStream.range(0, 10).mapToObj(i -> topup(start(ali, ali.wallet(), 1000))).toList();
    List<UUID> rooms = java.util.stream.IntStream.range(0, 10).mapToObj(i -> room("free", 5)).toList();
    List<Reply> replies = together(20, i -> i < 10 ? send(paid(ids.get(i), 1000)) : book(ali, wholeRoom(acme, rooms.get(i - 10), "10:00", "11:00")));
    assertThat(count(replies, 200) + count(replies, 201)).isEqualTo(20);
    assertThat(balance(ali.wallet())).isEqualTo(10000);
  }

  // --- messages that must not add money --------------------------------------------

  @Test
  void forgedChangedOrOldMessagesAreRefused() throws Exception {
    UUID id = topup(start(ali, ali.wallet(), 2000));
    String event = paid(id, 2000);
    long now = Instant.now().getEpochSecond();
    assertThat(sendSigned(event, null).status()).isEqualTo(400);
    assertThat(sendSigned(event, "t=1,v1=nonsense").status()).isEqualTo(400);
    assertThat(sendSigned(event, sign(event, now, "whsec_someone_else")).code()).isEqualTo("bad_signature");
    assertThat(sendSigned(event.replace("2000", "9000"), sign(event, now, WEBHOOK_SECRET)).status()).isEqualTo(400);
    assertThat(sendSigned(event, sign(event, now - 600, WEBHOOK_SECRET)).status()).as("ten minutes old").isEqualTo(400);
    assertThat(send(event.replace("\"livemode\":false", "\"livemode\":true")).status()).as("real money").isEqualTo(400);
    assertThat(balance(ali.wallet())).isZero();
    assertThat(send(event).status()).isEqualTo(200);
    assertThat(balance(ali.wallet())).isEqualTo(2000);
  }

  @Test
  void aWrongAmountCurrencyOrSessionIsNotCredited() {
    UUID id = topup(start(ali, ali.wallet(), 2000));
    send(event("completed", id, 1999, Map.of()));
    send(event("completed", id, 2000, Map.of("currency", "usd")));
    send(event("completed", id, 2000, Map.of("id", "cs_test_another")));
    send(event("completed", id, 2000, Map.of("payment_status", "unpaid")));
    send(event("completed", UUID.randomUUID(), 2000, Map.of()));
    assertThat(balance(ali.wallet())).isZero();
    assertThat(result(ali, id).path("topup").path("status").asString()).isEqualTo("pending");
    assertThat(jdbc.sql("SELECT count(*) FROM stripe_webhook_events WHERE payload->>'topupId' = :id AND processed_at IS NULL")
        .param("id", id.toString()).query(Long.class).single()).as("kept, marked as not handled").isEqualTo(4);
  }

  @Test
  void declinedAndExpiredPaymentsFailAndStayFailed() {
    UUID declined = topup(start(ali, ali.wallet(), 2000)), expired = topup(start(ali, ali.wallet(), 2000)), paid = topup(start(ali, ali.wallet(), 2000));
    send(event("async_payment_failed", declined, 2000, Map.of("payment_status", "unpaid")));
    send(event("expired", expired, 2000, Map.of("payment_status", "unpaid")));
    assertThat(result(ali, declined).path("topup").path("status").asString()).isEqualTo("failed");
    assertThat(result(ali, expired).path("topup").path("status").asString()).isEqualTo("failed");
    assertThat(balance(ali.wallet())).isZero();
    // a late "expired" can't undo a payment
    send(paid(paid, 2000));
    send(event("expired", paid, 2000, Map.of("payment_status", "unpaid")));
    assertThat(result(ali, paid).path("topup").path("status").asString()).isEqualTo("succeeded");
    assertThat(balance(ali.wallet())).isEqualTo(2000);
  }

  @Test
  void whenStripeIsDownNothingIsLeftWaiting() {
    stripe.down = true;
    refused(start(ali, ali.wallet(), 2000), 502, "payments_unavailable", "We couldn't reach the card payment page. Nothing was charged. Please try again.");
    assertThat(jdbc.sql("SELECT status::text FROM wallet_topups WHERE paid_by_user_id = :u").param("u", ali.id()).query(String.class).single()).isEqualTo("failed");
  }

  // --- after restoring a backup ---------------------------------------------------------

  @Test
  void reconcilingCreditsWhatWasMissedAndIsSafeToRepeat() {
    UUID missed = topup(start(ali, ali.wallet(), 2000)), known = topup(start(ali, ali.wallet(), 1000)), lost = topup(start(ali, mine(mei), 3000));
    send(paid(known, 1000));
    // this one was made after the backup, so its row is gone
    jdbc.sql("DELETE FROM wallet_topups WHERE id = :id").param("id", lost).update();
    stripe.paid.add(session(missed, 2000));
    stripe.paid.add(session(known, 1000));
    stripe.paid.add(session(lost, 3000));
    stripe.paid.add(new Checkout.Session("cs_test_other_app", null, true, 700L, "sgd", null, Map.of()));

    var first = commands.reconcile(Instant.EPOCH);
    assertThat(first).isEqualTo(Map.of(Topups.Outcome.CREDITED, 2, Topups.Outcome.ALREADY_DONE, 1, Topups.Outcome.NOT_OURS, 1, Topups.Outcome.DOES_NOT_MATCH, 0));
    assertThat(balance(ali.wallet())).isEqualTo(3000);
    assertThat(balance(mei.wallet())).isEqualTo(3000);
    var second = commands.reconcile(Instant.EPOCH);
    assertThat(second.get(Topups.Outcome.CREDITED)).isZero();
    assertThat(second.get(Topups.Outcome.ALREADY_DONE)).isEqualTo(3);
    // and Stripe's own message arriving late
    send(paid(missed, 2000));
    assertThat(balance(ali.wallet())).isEqualTo(3000);
  }

  @Test
  void theCommandExplainsItself() {
    commands.run(new DefaultApplicationArguments("topups"));
    assertThat(commands.getExitCode()).isEqualTo(1);
    commands.run(new DefaultApplicationArguments("topups", "reconcile", "yesterday"));
    assertThat(commands.getExitCode()).isEqualTo(1);
    commands.run(new DefaultApplicationArguments("topups", "reconcile", "2026-12-29"));
    assertThat(commands.getExitCode()).isZero();
  }

  // --- keys and the real library ------------------------------------------------------------

  @Test
  void onlyTestKeysAreAccepted() {
    assertThat(new StripeSettings("", "").on()).isFalse();
    assertThat(new StripeSettings("sk_test_x", "whsec_x").on()).isTrue();
    for (String key : List.of("sk_" + "live_secret", "rk_" + "live_secret", "pk_test_x", "rubbish")) {
      assertThatThrownBy(() -> new StripeSettings(key, "whsec_x")).hasMessageContaining("TEST key").hasMessageNotContaining(key);
    }
    assertThatThrownBy(() -> new StripeSettings("sk_test_x", "")).hasMessageContaining("STRIPE_WEBHOOK_SECRET");
  }

  /** Runs the real Stripe library against a small local server, to check what would be sent. */
  @Test
  void whatWeAskStripeFor() throws Exception {
    AtomicReference<String> sent = new AtomicReference<>(), idempotency = new AtomicReference<>();
    HttpServer server = HttpServer.create(new InetSocketAddress("localhost", 0), 0);
    server.createContext("/v1/checkout/sessions", exchange -> {
      boolean creating = exchange.getRequestMethod().equals("POST");
      if (creating) {
        sent.set(URLDecoder.decode(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8), StandardCharsets.UTF_8));
        idempotency.set(exchange.getRequestHeaders().getFirst("Idempotency-Key"));
      }
      String session = "{\"id\":\"cs_test_1\",\"object\":\"checkout.session\",\"url\":\"https://checkout.stripe.test/1\",\"payment_status\":\"%s\",\"amount_total\":2000,\"currency\":\"sgd\",\"metadata\":{\"topupId\":\"t\"}}";
      String reply = creating ? session.formatted("unpaid")
          : "{\"object\":\"list\",\"url\":\"/v1/checkout/sessions\",\"has_more\":false,\"data\":[" + session.formatted("paid") + "," + session.formatted("unpaid") + "]}";
      byte[] bytes = reply.getBytes(StandardCharsets.UTF_8);
      exchange.sendResponseHeaders(200, bytes.length);
      exchange.getResponseBody().write(bytes);
      exchange.close();
    });
    server.start();
    String real = com.stripe.Stripe.getApiBase();
    com.stripe.Stripe.overrideApiBase("http://localhost:" + server.getAddress().getPort());
    try {
      var library = new StripeCheckout(new StripeSettings("sk_test_x", "whsec_x"), "https://app.example.com");
      UUID id = UUID.randomUUID();
      var session = library.create(new Checkout.Order(id, ali.wallet(), ali.id(), 2000, "My wallet"));
      assertThat(session.url()).isEqualTo("https://checkout.stripe.test/1");
      assertThat(sent.get()).contains("mode=payment", "[currency]=sgd", "[unit_amount]=2000", "[quantity]=1",
          "metadata[topupId]=" + id, "metadata[walletId]=" + ali.wallet(), "metadata[payerId]=" + ali.id(),
          "success_url=https://app.example.com/topup/" + id, "cancel_url=https://app.example.com/topup/" + id + "?cancelled=1");
      assertThat(idempotency.get()).isEqualTo(id.toString());
      Map<String, Boolean> listed = new HashMap<>();
      library.paidSince(Instant.EPOCH, s -> listed.put(s.id(), s.paid()));
      assertThat(listed).isEqualTo(Map.of("cs_test_1", true));
    } finally {
      com.stripe.Stripe.overrideApiBase(real);
      server.stop(0);
    }
  }

  // --- helpers ----------------------------------------------------------------------------------

  private void reportsToMei() {
    jdbc.sql("UPDATE org_memberships SET reports_to_membership_id = (SELECT id FROM org_memberships WHERE user_id = :m) WHERE user_id = :a")
        .param("m", mei.id()).param("a", ali.id()).update();
  }

  /** Mei's wallet, after making her Ali's manager so Ali may top it up. */
  private UUID mine(Person manager) {
    reportsToMei();
    return manager.wallet();
  }

  private String orgName() {
    return jdbc.sql("SELECT name FROM organisations WHERE id = :o").param("o", acme).query(String.class).single();
  }

  private String targets(Person who) {
    return String.join(", ", get("/api/orgs/" + acme + "/topup-targets", who.token()).body().valueStream()
        .map(t -> t.path("relation").asString() + ":" + t.path("ownerName").asString() + ":" + (t.path("balanceCents").isNull() ? "hidden" : t.path("balanceCents").asLong())).toList());
  }

  private Reply start(Person who, UUID wallet, Object amount) {
    return post("/api/topups", who.token(), Map.of("orgId", acme, "walletId", wallet, "amountCents", amount));
  }

  private static UUID topup(Reply started) {
    assertThat(started.status()).as(started.body().toString()).isEqualTo(201);
    return UUID.fromString(started.body().path("topup").path("id").asString());
  }

  private tools.jackson.databind.JsonNode result(Person who, UUID id) {
    return get("/api/topups/" + id, who.token()).body();
  }

  private static Checkout.Session session(UUID id, long cents, Map<String, String> metadata) {
    return new Checkout.Session("cs_test_" + id, null, true, cents, "sgd", "pi_test_" + id, metadata);
  }

  private Checkout.Session session(UUID id, long cents) {
    var order = stripe.orders.stream().filter(o -> o.topupId().equals(id)).findFirst().orElseThrow();
    return session(id, cents, FakeStripe.Fake.metadata(order));
  }

  private static String paid(UUID id, long cents) {
    return event("completed", id, cents, Map.of());
  }

  private static String event(String type, UUID id, long cents, Map<String, Object> changes) {
    Map<String, Object> object = new HashMap<>(Map.of("id", "cs_test_" + id, "object", "checkout.session", "payment_status", "paid",
        "amount_total", cents, "currency", "sgd", "payment_intent", "pi_test_" + id, "metadata", Map.of("topupId", id)));
    object.putAll(changes);
    return JsonMapper.shared().writeValueAsString(Map.of("id", "evt_test_" + UUID.randomUUID(), "type", "checkout.session." + type,
        "livemode", false, "data", Map.of("object", object)));
  }

  private Reply send(String event) {
    try {
      return sendSigned(event, sign(event, Instant.now().getEpochSecond(), WEBHOOK_SECRET));
    } catch (Exception e) {
      throw new IllegalStateException(e);
    }
  }

  private Reply sendSigned(String event, String signature) {
    return signature == null ? send("POST", "/api/stripe/webhook", null, event)
        : send("POST", "/api/stripe/webhook", null, event, "Stripe-Signature", signature);
  }

  private static String sign(String payload, long at, String secret) throws Exception {
    return "t=" + at + ",v1=" + Webhook.Util.computeHmacSha256(secret, at + "." + payload);
  }
}
