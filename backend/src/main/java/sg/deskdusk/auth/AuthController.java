package sg.deskdusk.auth;

import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
class AuthController {

  record Login(String email, String password) {}

  record ActiveContext(String key) {}

  record ChangePassword(String currentPassword, String newPassword) {}

  record SetPassword(String token, String newPassword) {}

  private final Accounts accounts;
  private final MeService me;

  AuthController(Accounts accounts, MeService me) {
    this.accounts = accounts;
    this.me = me;
  }

  @PostMapping("/api/auth/login")
  Accounts.LoggedIn login(@RequestBody Login body) {
    return accounts.login(body.email(), body.password());
  }

  /** Opened from a password link, so nobody is logged in yet. */
  @PostMapping("/api/auth/set-password")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  void setPassword(@RequestBody SetPassword body) {
    accounts.setPasswordWithLink(body.token(), body.newPassword());
  }

  @GetMapping("/api/me")
  Me me(@AuthenticationPrincipal CurrentUser user) {
    return me.get(user.id());
  }

  @PutMapping("/api/me/active-context")
  Me switchTo(@AuthenticationPrincipal CurrentUser user, @RequestBody ActiveContext body) {
    return me.switchTo(user.id(), body.key());
  }

  @PostMapping("/api/me/password")
  Accounts.LoggedIn changePassword(@AuthenticationPrincipal CurrentUser user, @RequestBody ChangePassword body) {
    return accounts.changePassword(user.id(), body.currentPassword(), body.newPassword());
  }

  @PostMapping("/api/admin/users/{userId}/password-link")
  Accounts.PasswordLink passwordLink(@AuthenticationPrincipal CurrentUser admin, @PathVariable UUID userId) {
    return accounts.createPasswordLink(admin.id(), userId);
  }
}
