package sg.deskdusk.topup;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.function.Consumer;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;

/** Stands in for Stripe in tests: remembers the orders and never uses the network. */
@TestConfiguration(proxyBeanMethods = false)
public class FakeStripe {

  @Bean
  @Primary
  Fake fakeCheckout() {
    return new Fake();
  }

  static class Fake implements Checkout {
    final List<Order> orders = new CopyOnWriteArrayList<>();
    final List<Session> paid = new CopyOnWriteArrayList<>();
    volatile boolean down;

    @Override
    public Session create(Order o) {
      if (down) throw new Unavailable(new IllegalStateException("Stripe is down"));
      orders.add(o);
      return new Session("cs_test_" + o.topupId(), "https://checkout.stripe.test/" + o.topupId(), false, o.amountCents(), "sgd", null, metadata(o));
    }

    @Override
    public void paidSince(Instant since, Consumer<Session> each) {
      paid.forEach(each);
    }

    static Map<String, String> metadata(Order o) {
      return Map.of("topupId", o.topupId().toString(), "walletId", o.walletId().toString(), "payerId", o.payerId().toString());
    }
  }
}
