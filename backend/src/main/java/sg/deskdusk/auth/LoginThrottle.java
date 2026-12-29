package sg.deskdusk.auth;

import java.time.Duration;
import java.time.Instant;
import java.time.InstantSource;
import java.util.HashMap;
import java.util.Map;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import sg.deskdusk.common.ApiException;

/**
 * Slows down password guessing. After 5 wrong passwords in a row for one account, each further try must wait:
 * 30 seconds, then 1 minute, 2 minutes, up to 15 minutes. Kept in memory, so a restart clears it.
 */
@Component
class LoginThrottle {

  private static final int FREE_TRIES = 5;
  private static final Duration FIRST_WAIT = Duration.ofSeconds(30);
  private static final Duration LONGEST_WAIT = Duration.ofMinutes(15);
  private static final int MOST_ACCOUNTS = 10_000;

  private record Tries(int count, Instant last) {
    Instant allowedAgain() {
      if (count < FREE_TRIES) return last;
      Duration wait = FIRST_WAIT.multipliedBy(1L << Math.min(count - FREE_TRIES, 5));
      return last.plus(wait.compareTo(LONGEST_WAIT) > 0 ? LONGEST_WAIT : wait);
    }
  }

  private final InstantSource clock;
  private final Map<String, Tries> tries = new HashMap<>();

  @Autowired
  LoginThrottle() {
    this(InstantSource.system());
  }

  LoginThrottle(InstantSource clock) {
    this.clock = clock;
  }

  /** Call before checking a password. The try counts as wrong until {@link #succeeded}, so parallel guesses count too. */
  synchronized void beforeTry(String account) {
    Instant now = clock.instant();
    Tries before = tries.get(account);
    if (before != null && before.count() >= FREE_TRIES && now.isBefore(before.allowedAgain())) {
      long seconds = Duration.between(now, before.allowedAgain()).toSeconds() + 1;
      String wait = seconds <= 90 ? seconds + " seconds" : (seconds + 59) / 60 + " minutes";
      throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "too_many_attempts", "Too many wrong passwords. Try again in " + wait + ".");
    }
    boolean old = before != null && before.last().isBefore(now.minus(LONGEST_WAIT.multipliedBy(2)));
    if (before == null && tries.size() >= MOST_ACCOUNTS) {
      tries.values().removeIf(t -> t.last().isBefore(now.minus(LONGEST_WAIT.multipliedBy(2))));
      if (tries.size() >= MOST_ACCOUNTS) tries.clear();
    }
    tries.put(account, new Tries(before == null || old ? 1 : before.count() + 1, now));
  }

  synchronized void succeeded(String account) {
    tries.remove(account);
  }
}
