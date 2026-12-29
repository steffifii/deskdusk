package sg.deskdusk.topup;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/** The Stripe keys. The server refuses to start with anything but TEST keys. */
@Component
class StripeSettings {

  final String secretKey;
  final String webhookSecret;

  StripeSettings(@Value("${deskdusk.stripe.secret-key:}") String secretKey, @Value("${deskdusk.stripe.webhook-secret:}") String webhookSecret) {
    this.secretKey = secretKey.strip();
    this.webhookSecret = webhookSecret.strip();
    if (this.secretKey.isEmpty()) return;
    // never print the key itself
    if (!this.secretKey.startsWith("sk_test_") && !this.secretKey.startsWith("rk_test_")) {
      throw new IllegalStateException("STRIPE_SECRET_KEY must be a Stripe TEST key (it starts with sk_test_). Live keys are not allowed.");
    }
    if (this.webhookSecret.isEmpty()) {
      throw new IllegalStateException("STRIPE_WEBHOOK_SECRET is missing. Without it a paid top-up could never reach the wallet.");
    }
  }

  boolean on() {
    return !secretKey.isEmpty();
  }
}
