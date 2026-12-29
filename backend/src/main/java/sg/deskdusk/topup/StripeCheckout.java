package sg.deskdusk.topup;

import com.stripe.exception.StripeException;
import com.stripe.net.RequestOptions;
import com.stripe.param.checkout.SessionCreateParams;
import com.stripe.param.checkout.SessionListParams;
import java.time.Duration;
import java.time.Instant;
import java.util.function.Consumer;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/** Stripe's hosted Checkout page. Card details never touch our server. */
@Component
class StripeCheckout implements Checkout {

  private static final Duration PAGE_LASTS = Duration.ofHours(1);

  private final StripeSettings settings;
  private final String webUrl;

  StripeCheckout(StripeSettings settings, @Value("${deskdusk.web-url}") String webUrl) {
    this.settings = settings;
    this.webUrl = webUrl;
  }

  @Override
  public Session create(Order order) {
    String back = webUrl + "/topup/" + order.topupId();
    var params = SessionCreateParams.builder()
        .setMode(SessionCreateParams.Mode.PAYMENT)
        .setSuccessUrl(back)
        .setCancelUrl(back + "?cancelled=1")
        .setExpiresAt(Instant.now().plus(PAGE_LASTS).getEpochSecond())
        // enough to rebuild the top-up if our database is restored from a backup
        .putMetadata("topupId", order.topupId().toString())
        .putMetadata("walletId", order.walletId().toString())
        .putMetadata("payerId", order.payerId().toString())
        .addLineItem(SessionCreateParams.LineItem.builder()
            .setQuantity(1L)
            .setPriceData(SessionCreateParams.LineItem.PriceData.builder()
                .setCurrency("sgd")
                .setUnitAmount(order.amountCents())
                .setProductData(SessionCreateParams.LineItem.PriceData.ProductData.builder()
                    .setName("DeskDusk top-up: " + order.walletName()).build())
                .build())
            .build())
        .build();
    try {
      return read(com.stripe.model.checkout.Session.create(params, options().setIdempotencyKey(order.topupId().toString()).build()));
    } catch (StripeException e) {
      throw new Unavailable(e);
    }
  }

  @Override
  public void paidSince(Instant since, Consumer<Session> each) {
    var params = SessionListParams.builder()
        .setCreated(SessionListParams.Created.builder().setGte(since.getEpochSecond()).build())
        .setLimit(100L).build();
    try {
      for (var session : com.stripe.model.checkout.Session.list(params, options().build()).autoPagingIterable()) {
        if ("paid".equals(session.getPaymentStatus())) each.accept(read(session));
      }
    } catch (StripeException e) {
      throw new Unavailable(e);
    }
  }

  private RequestOptions.RequestOptionsBuilder options() {
    return RequestOptions.builder().setApiKey(settings.secretKey).setConnectTimeout(10_000).setReadTimeout(20_000);
  }

  private static Session read(com.stripe.model.checkout.Session s) {
    return new Session(s.getId(), s.getUrl(), "paid".equals(s.getPaymentStatus()), s.getAmountTotal(), s.getCurrency(), s.getPaymentIntent(), s.getMetadata());
  }
}
