package sg.deskdusk.demo;

import java.util.List;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import sg.deskdusk.auth.Accounts;
import sg.deskdusk.common.ApiException;

/** One-tap login and reset. Without the demo profile these addresses don't exist. */
@RestController
@Profile("demo")
class DemoController {

  record DemoAccount(String email, String fullName, String label, String description) {}

  record DemoLogin(String email) {}

  /** The buttons on the login screen. Same list as DEMO_ACCOUNTS in frontend/src/api/auth.ts (a test compares them). */
  static final List<DemoAccount> ACCOUNTS = List.of(
      new DemoAccount("ali@acme.test", "Ali Rahman", "Employee", "Acme · reports to Mei"),
      new DemoAccount("siti@acme.test", "Siti Nurhaliza", "Employee", "Acme · reports to Mei"),
      new DemoAccount("ben@betaco.test", "Ben Lim", "Employee", "Beta Co · reports to Mei"),
      new DemoAccount("mei@acme.test", "Mei Tan", "Manager", "Acme and Beta Co"),
      new DemoAccount("raj@tutors.test", "Raj Kumar", "Teacher", "Bright Tuition and Star Academy"),
      new DemoAccount("lina@brighttuition.test", "Lina Ong", "Teacher", "Bright Tuition"),
      new DemoAccount("zoe@students.test", "Zoe Chen", "Student", "Bright Tuition"),
      new DemoAccount("grace@brighttuition.test", "Grace Ho", "Centre admin", "Bright Tuition"),
      new DemoAccount("admin@deskdusk.test", "Sam Lee", "Platform admin", "DeskDusk staff"));

  private final Accounts accounts;
  private final DemoData data;

  DemoController(Accounts accounts, DemoData data) {
    this.accounts = accounts;
    this.data = data;
  }

  @GetMapping("/api/demo/accounts")
  List<DemoAccount> accounts() {
    return ACCOUNTS;
  }

  @PostMapping("/api/demo/login")
  Accounts.LoggedIn login(@RequestBody DemoLogin body) {
    if (ACCOUNTS.stream().noneMatch(a -> a.email().equals(body.email()))) throw ApiException.forbidden("That is not a demo account.");
    return accounts.loginWithoutPassword(body.email());
  }

  @PostMapping("/api/demo/reset")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  void reset() {
    data.reset();
  }
}
