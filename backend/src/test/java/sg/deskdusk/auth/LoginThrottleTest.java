package sg.deskdusk.auth;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Duration;
import java.time.Instant;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Test;

class LoginThrottleTest {

  final AtomicReference<Instant> now = new AtomicReference<>(Instant.parse("2027-01-01T00:00:00Z"));
  final LoginThrottle throttle = new LoginThrottle(now::get);

  void allowed() {
    assertThatCode(() -> throttle.beforeTry("ali")).doesNotThrowAnyException();
  }

  void refused(String wait) {
    assertThatThrownBy(() -> throttle.beforeTry("ali")).hasMessage("Too many wrong passwords. Try again in " + wait + ".");
  }

  void later(int seconds) {
    now.updateAndGet(t -> t.plus(Duration.ofSeconds(seconds)));
  }

  @Test
  void waitsGetLongerAfterFiveWrongPasswords() {
    for (int i = 0; i < 5; i++) allowed();
    refused("31 seconds");
    assertThatCode(() -> throttle.beforeTry("mei")).doesNotThrowAnyException(); // only this account waits
    later(30);
    allowed();
    refused("61 seconds");
    later(60);
    allowed();
    refused("3 minutes");
  }

  @Test
  void aCorrectPasswordOrALongPauseStartsAgain() {
    for (int i = 0; i < 5; i++) allowed();
    throttle.succeeded("ali");
    for (int i = 0; i < 5; i++) allowed();
    refused("31 seconds");
    later(31 * 60);
    for (int i = 0; i < 5; i++) allowed();
  }
}
