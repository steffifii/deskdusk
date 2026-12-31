package sg.deskdusk.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.HttpResponse.BodyHandlers;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import sg.deskdusk.ApiTest;
import sg.deskdusk.EmbeddedDatabase;

/** Browsers may only read our answers on our own web app and in the Android app. */
@SpringBootTest(webEnvironment = WebEnvironment.RANDOM_PORT, properties = {
    "deskdusk.web-url=https://app.example.com", "deskdusk.jwt-secret=" + ApiTest.SECRET})
@Import(EmbeddedDatabase.class)
class CorsTest {

  @LocalServerPort int port;

  @Test
  void onlyOurOwnApps() throws Exception {
    for (String ours : new String[] {"https://app.example.com", "https://localhost"}) {
      HttpResponse<Void> asked = ask(ours);
      assertThat(asked.statusCode()).isEqualTo(200);
      assertThat(asked.headers().firstValue("Access-Control-Allow-Origin")).contains(ours);
      assertThat(asked.headers().firstValue("Access-Control-Allow-Methods").orElse("")).contains("PATCH");
    }
    HttpResponse<Void> other = ask("https://evil.example.com");
    assertThat(other.statusCode()).isEqualTo(403);
    assertThat(other.headers().firstValue("Access-Control-Allow-Origin")).isEmpty();
  }

  /** What a browser asks before it sends a request with a login token. */
  private HttpResponse<Void> ask(String origin) throws IOException, InterruptedException {
    try (var http = HttpClient.newHttpClient()) {
      return http.send(HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/api/admin/rooms/x"))
          .method("OPTIONS", HttpRequest.BodyPublishers.noBody()).header("Origin", origin)
          .header("Access-Control-Request-Method", "PATCH").header("Access-Control-Request-Headers", "authorization,content-type").build(), BodyHandlers.discarding());
    }
  }
}
