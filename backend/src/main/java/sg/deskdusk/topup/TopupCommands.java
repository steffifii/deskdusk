package sg.deskdusk.topup;

import java.time.Instant;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.ExitCodeGenerator;
import org.springframework.stereotype.Component;
import sg.deskdusk.common.SgTime;

/**
 * "topups reconcile 2026-12-29": asks Stripe for every payment since that day and credits the ones we missed.
 * For use after restoring a backup, or if webhooks were down. Safe to run again.
 */
@Component
class TopupCommands implements ApplicationRunner, ExitCodeGenerator {

  private final Topups topups;
  private final Checkout checkout;
  private final StripeSettings settings;
  private int exitCode;

  TopupCommands(Topups topups, Checkout checkout, StripeSettings settings) {
    this.topups = topups;
    this.checkout = checkout;
    this.settings = settings;
  }

  @Override
  public void run(ApplicationArguments args) {
    List<String> words = args.getNonOptionArgs();
    if (words.isEmpty() || !words.getFirst().equals("topups")) return;
    exitCode = 1;
    if (words.size() != 3 || !words.get(1).equals("reconcile")) {
      System.out.println("Use \"topups reconcile 2026-12-29\" (the first day to check).");
      return;
    }
    if (!settings.on()) {
      System.out.println("Fill in STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET first.");
      return;
    }
    try {
      Map<Topups.Outcome, Integer> counts = reconcile(LocalDate.parse(words.get(2)).atStartOfDay(SgTime.ZONE).toInstant());
      System.out.printf("Credited now: %d. Already credited: %d. Need checking by hand: %d. Not ours: %d.%n",
          counts.get(Topups.Outcome.CREDITED), counts.get(Topups.Outcome.ALREADY_DONE),
          counts.get(Topups.Outcome.DOES_NOT_MATCH), counts.get(Topups.Outcome.NOT_OURS));
      exitCode = counts.get(Topups.Outcome.DOES_NOT_MATCH) == 0 ? 0 : 2;
    } catch (DateTimeParseException e) {
      System.out.println("Write the day like 2026-12-29.");
    } catch (Checkout.Unavailable e) {
      System.out.println("Stripe didn't answer or refused the key. Payments credited before that are kept; run it again.");
    }
  }

  Map<Topups.Outcome, Integer> reconcile(Instant since) {
    Map<Topups.Outcome, Integer> counts = new EnumMap<>(Topups.Outcome.class);
    for (var outcome : Topups.Outcome.values()) counts.put(outcome, 0);
    checkout.paidSince(since, session -> counts.merge(topups.settle(session, true), 1, Integer::sum));
    return counts;
  }

  @Override
  public int getExitCode() {
    return exitCode;
  }
}
