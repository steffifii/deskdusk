package sg.deskdusk.topup;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import java.util.function.Consumer;

/** What we need from Stripe. Tests use a stand-in, so they never call Stripe. */
public interface Checkout {

  /** A Checkout session as Stripe describes it. metadata: what we attached when creating it. */
  record Session(String id, String url, boolean paid, Long amountCents, String currency, String paymentIntentId, Map<String, String> metadata) {}

  record Order(UUID topupId, UUID walletId, UUID payerId, long amountCents, String walletName) {}

  class Unavailable extends RuntimeException {
    public Unavailable(Throwable cause) {
      super(cause);
    }
  }

  /** Creates the payment page. The top-up's id makes a repeated call return the same page. */
  Session create(Order order);

  /** Every paid session created since then. */
  void paidSince(Instant since, Consumer<Session> each);
}
