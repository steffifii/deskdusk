package sg.deskdusk.topup;

import com.stripe.net.Webhook;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse.BodyHandlers;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Consumer;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import tools.jackson.databind.json.JsonMapper;

/**
 * A stand-in for Stripe's payment page, only for "spring-boot:test-run" on your own computer. Its buttons send the
 * server the same signed messages Stripe would, so top-ups can be tried without a Stripe account. It is test code,
 * so it is never part of the real server.
 */
@TestConfiguration(proxyBeanMethods = false)
public class LocalPaymentPage {

  public static final String WEBHOOK_SECRET = "whsec_" + UUID.randomUUID();
  private static final int PORT = 8099;

  @Bean
  @Primary
  Checkout localCheckout(@Value("${deskdusk.web-url}") String webUrl, @Value("${server.port}") int serverPort) throws IOException {
    var page = new Page(webUrl, serverPort);
    HttpServer server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), PORT), 0);
    server.createContext("/pay/", page::handle);
    server.start();
    return page;
  }

  private record Page(String webUrl, int serverPort, Map<String, Order> orders) implements Checkout {

    Page(String webUrl, int serverPort) {
      this(webUrl, serverPort, new ConcurrentHashMap<>());
    }

    @Override
    public Session create(Order order) {
      orders.put(order.topupId().toString(), order);
      return new Session("cs_test_" + order.topupId(), "http://localhost:" + PORT + "/pay/" + order.topupId(), false, order.amountCents(), "sgd", null, Map.of());
    }

    @Override
    public void paidSince(Instant since, Consumer<Session> each) {}

    void handle(HttpExchange exchange) throws IOException {
      try (exchange) {
        String[] path = exchange.getRequestURI().getPath().split("/"); // "", pay, id, action
        Order order = orders.get(path[2]);
        if (order == null) {
          exchange.sendResponseHeaders(404, -1);
        } else if (path.length == 3) {
          byte[] html = html(order).getBytes(StandardCharsets.UTF_8);
          exchange.getResponseHeaders().set("Content-Type", "text/html; charset=utf-8");
          exchange.sendResponseHeaders(200, html.length);
          exchange.getResponseBody().write(html);
        } else {
          boolean paid = path[3].equals("ok");
          tell(order, paid);
          exchange.getResponseHeaders().set("Location", webUrl + "/topup/" + order.topupId());
          exchange.sendResponseHeaders(303, -1);
        }
      }
    }

    private void tell(Order order, boolean paid) throws IOException {
      String event = JsonMapper.shared().writeValueAsString(Map.of("id", "evt_test_" + UUID.randomUUID(), "livemode", false,
          "type", paid ? "checkout.session.completed" : "checkout.session.expired",
          "data", Map.of("object", Map.of("id", "cs_test_" + order.topupId(), "payment_status", paid ? "paid" : "unpaid",
              "amount_total", order.amountCents(), "currency", "sgd", "payment_intent", "pi_test_" + order.topupId(),
              "metadata", Map.of("topupId", order.topupId())))));
      long now = Instant.now().getEpochSecond();
      try {
        var request = HttpRequest.newBuilder(URI.create("http://localhost:" + serverPort + "/api/stripe/webhook"))
            .header("Content-Type", "application/json")
            .header("Stripe-Signature", "t=" + now + ",v1=" + Webhook.Util.computeHmacSha256(WEBHOOK_SECRET, now + "." + event))
            .POST(HttpRequest.BodyPublishers.ofString(event)).build();
        try (var http = HttpClient.newHttpClient()) {
          int status = http.send(request, BodyHandlers.discarding()).statusCode();
          if (status != 200) throw new IOException("The server answered " + status);
        }
      } catch (java.security.GeneralSecurityException | InterruptedException e) {
        throw new IOException(e);
      }
    }

    private String html(Order order) {
      String base = "/pay/" + order.topupId();
      return """
          <!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><title>Stand-in payment page</title>
          <style>body{font:16px system-ui;max-width:26rem;margin:4rem auto;padding:0 1rem;color:#1b2430}
          button,a{display:block;box-sizing:border-box;width:100%%;padding:.9rem;margin:.6rem 0;border-radius:.6rem;font:inherit;text-align:center}
          button{border:0;background:#1b3361;color:#fff}.no{background:#8a2433}a{color:#1b3361}</style>
          <h1>S$%d.%02d</h1><p>DeskDusk top-up</p>
          <p>This page stands in for Stripe on your own computer. There is no card and no real payment.</p>
          <form method="post" action="%s/ok"><button>Pay</button></form>
          <form method="post" action="%s/no"><button class="no">Decline the card</button></form>
          <a href="%s/topup/%s?cancelled=1">Cancel</a></html>"""
          .formatted(order.amountCents() / 100, order.amountCents() % 100, base, base, webUrl, order.topupId());
    }
  }
}
