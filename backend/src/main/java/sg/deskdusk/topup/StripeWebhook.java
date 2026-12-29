package sg.deskdusk.topup;

import com.stripe.exception.SignatureVerificationException;
import com.stripe.net.Webhook;
import java.util.HashMap;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import sg.deskdusk.common.ApiException;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** Messages from Stripe. Stripe repeats them until we answer 200, so each one may arrive many times. */
@Service
class StripeWebhook {

  private static final Logger log = LoggerFactory.getLogger(StripeWebhook.class);
  private static final long MAX_AGE_SECONDS = 300;

  private final JdbcClient jdbc;
  private final StripeSettings settings;
  private final Topups topups;
  private final JsonMapper json;

  StripeWebhook(JdbcClient jdbc, StripeSettings settings, Topups topups, JsonMapper json) {
    this.jdbc = jdbc;
    this.settings = settings;
    this.topups = topups;
    this.json = json;
  }

  /** Remembers the message and moves the money in one transaction: if anything fails, Stripe's next try starts afresh. */
  @Transactional
  public void receive(String payload, String signature) {
    JsonNode event = verified(payload, signature);
    String type = event.path("type").asString("");
    if (!type.startsWith("checkout.session.")) return;
    String eventId = event.path("id").asString("");
    if (eventId.isEmpty() || event.path("livemode").asBoolean(true)) throw refused(); // test payments only
    Checkout.Session session = session(event.path("data").path("object"));

    // only what we need: the full message holds the payer's name and email
    Map<String, Object> kept = new HashMap<>();
    kept.put("checkoutSessionId", session.id());
    kept.put("amount", session.amountCents());
    kept.put("currency", session.currency());
    kept.put("topupId", session.metadata().get("topupId"));
    // a second copy arriving at the same moment waits here, then finds the first
    int isNew = jdbc.sql("""
            INSERT INTO stripe_webhook_events (stripe_event_id, event_type, payload) VALUES (:id, :type, CAST(:payload AS jsonb))
            ON CONFLICT DO NOTHING""")
        .param("id", eventId).param("type", type).param("payload", json.writeValueAsString(kept)).update();
    if (isNew == 0) return;

    boolean handled = switch (type) {
      // "completed" can also mean "will be paid later", which settle ignores until it is paid
      case "checkout.session.completed", "checkout.session.async_payment_succeeded" -> {
        Topups.Outcome outcome = topups.settle(session, false);
        if (session.paid()) log.info("Stripe event {}: {}", eventId, outcome);
        yield outcome == Topups.Outcome.CREDITED || outcome == Topups.Outcome.ALREADY_DONE;
      }
      case "checkout.session.async_payment_failed", "checkout.session.expired" -> topups.failed(session);
      default -> false;
    };
    // no processed_at means: received, but nothing was done with it
    if (handled) jdbc.sql("UPDATE stripe_webhook_events SET processed_at = now() WHERE stripe_event_id = :id").param("id", eventId).update();
  }

  private JsonNode verified(String payload, String signature) {
    if (!settings.on() || payload == null || signature == null) throw refused();
    try {
      Webhook.Signature.verifyHeader(payload, signature, settings.webhookSecret, MAX_AGE_SECONDS);
      return json.readTree(payload);
    } catch (SignatureVerificationException | JacksonException e) {
      throw refused();
    }
  }

  private static Checkout.Session session(JsonNode s) {
    Map<String, String> metadata = new HashMap<>();
    s.path("metadata").properties().forEach(e -> metadata.put(e.getKey(), e.getValue().asString("")));
    return new Checkout.Session(s.path("id").asString(""), null, s.path("payment_status").asString("").equals("paid"),
        s.path("amount_total").isIntegralNumber() ? s.path("amount_total").asLong() : null, s.path("currency").asString(""),
        s.path("payment_intent").isString() ? s.path("payment_intent").asString() : null, metadata);
  }

  private static ApiException refused() {
    return new ApiException(HttpStatus.BAD_REQUEST, "bad_signature", "Not a valid message from Stripe.");
  }
}
