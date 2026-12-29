package sg.deskdusk;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpRequest.BodyPublishers;
import java.net.http.HttpResponse.BodyHandlers;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import sg.deskdusk.topup.FakeStripe;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** Starts the real server on a free port and talks to it over HTTP, like the app does. */
@SpringBootTest(webEnvironment = WebEnvironment.RANDOM_PORT, properties = {
    "deskdusk.jwt-secret=" + ApiTest.SECRET,
    "deskdusk.stripe.secret-key=sk_test_made_up", "deskdusk.stripe.webhook-secret=" + ApiTest.WEBHOOK_SECRET})
@Import({EmbeddedDatabase.class, FakeStripe.class})
public abstract class ApiTest {

  protected static final String SECRET = "only for tests, never for a real server";
  protected static final String WEBHOOK_SECRET = "whsec_made_up";

  public record Reply(int status, JsonNode body) {
    public String code() {
      return body.path("code").asString();
    }

    public String token() {
      return body.path("token").asString();
    }
  }

  private static final HttpClient http = HttpClient.newHttpClient();

  @LocalServerPort int port;
  @Autowired JsonMapper json;
  @Autowired protected JdbcClient jdbc;

  protected Reply get(String path, String token) {
    return send("GET", path, token, null);
  }

  protected Reply post(String path, String token, Object body) {
    return send("POST", path, token, body);
  }

  protected Reply send(String method, String path, String token, Object body, String... headers) {
    var request = HttpRequest.newBuilder(URI.create("http://localhost:" + port + path)).header("Content-Type", "application/json");
    if (token != null) request.header("Authorization", "Bearer " + token);
    for (int i = 0; i < headers.length; i += 2) request.header(headers[i], headers[i + 1]);
    String text = body == null ? "" : body instanceof String raw ? raw : json.writeValueAsString(body);
    try {
      var response = http.send(request.method(method, BodyPublishers.ofString(text)).build(), BodyHandlers.ofString());
      return new Reply(response.statusCode(), json.readTree(response.body().isEmpty() ? "{}" : response.body()));
    } catch (IOException | InterruptedException e) {
      throw new IllegalStateException(e);
    }
  }
}
