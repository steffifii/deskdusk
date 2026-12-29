package sg.deskdusk.topup;

import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import sg.deskdusk.auth.CurrentUser;

@RestController
class TopupController {

  record NewTopup(UUID orgId, UUID walletId, Long amountCents) {}

  private final Topups topups;
  private final StripeWebhook webhook;

  TopupController(Topups topups, StripeWebhook webhook) {
    this.topups = topups;
    this.webhook = webhook;
  }

  @GetMapping("/api/orgs/{orgId}/topup-targets")
  List<TopupTargets.Target> targets(@AuthenticationPrincipal CurrentUser user, @PathVariable UUID orgId) {
    return topups.targets(user, orgId);
  }

  @PostMapping("/api/topups")
  @ResponseStatus(HttpStatus.CREATED)
  Topups.Started start(@AuthenticationPrincipal CurrentUser user, @RequestBody NewTopup body) {
    return topups.start(user, body.orgId(), body.walletId(), body.amountCents());
  }

  @GetMapping("/api/topups/{id}")
  Topups.Result result(@AuthenticationPrincipal CurrentUser user, @PathVariable UUID id) {
    return topups.result(user, id);
  }

  /** For the platform admin (checked in SecurityConfig). */
  @GetMapping("/api/admin/topups")
  List<Topups.AdminView> all() {
    return topups.all();
  }

  /** Called by Stripe, not by the app. The signature covers the exact text, so it is read as text. */
  @PostMapping("/api/stripe/webhook")
  void webhook(@RequestBody String payload, @RequestHeader(name = "Stripe-Signature", required = false) String signature) {
    webhook.receive(payload, signature);
  }
}
