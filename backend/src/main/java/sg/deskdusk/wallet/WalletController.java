package sg.deskdusk.wallet;

import java.util.List;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import sg.deskdusk.auth.CurrentUser;

@RestController
class WalletController {

  private final Wallets wallets;

  WalletController(Wallets wallets) {
    this.wallets = wallets;
  }

  @GetMapping("/api/wallets/me")
  Wallets.Summary mine(@AuthenticationPrincipal CurrentUser user) {
    return wallets.mine(user);
  }

  @GetMapping("/api/wallets/me/transactions")
  List<Wallets.Transaction> transactions(@AuthenticationPrincipal CurrentUser user) {
    return wallets.myTransactions(user);
  }
}
