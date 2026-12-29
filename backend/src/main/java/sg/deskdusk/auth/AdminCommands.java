package sg.deskdusk.auth;

import java.io.Console;
import java.util.List;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.ExitCodeGenerator;
import org.springframework.stereotype.Component;
import sg.deskdusk.common.ApiException;

/**
 * Commands for the owner, run on their own computer: "admin create" and "admin reset-password".
 * They ask for the password in the terminal, so it never appears in settings, logs or command history.
 */
@Component
class AdminCommands implements ApplicationRunner, ExitCodeGenerator {

  private final Accounts accounts;
  private int exitCode;

  AdminCommands(Accounts accounts) {
    this.accounts = accounts;
  }

  @Override
  public void run(ApplicationArguments args) {
    List<String> words = args.getNonOptionArgs();
    if (words.isEmpty() || !words.getFirst().equals("admin")) return;
    exitCode = 1;
    Console console = System.console();
    if (console == null) {
      System.err.println("Run this in a normal terminal window: it has to ask for a password.");
      return;
    }
    try {
      switch (words.size() == 2 ? words.get(1) : "") {
        case "create" -> {
          String name = console.readLine("Full name: ");
          String email = console.readLine("Email: ");
          accounts.createPlatformAdmin(name, email, newPassword(console));
          console.printf("Done. You can now log in as %s.%n", email);
        }
        case "reset-password" -> {
          String email = console.readLine("Email of the platform admin: ");
          accounts.resetPlatformAdminPassword(email, newPassword(console));
          console.printf("Done. Every earlier login of %s has ended.%n", email);
        }
        default -> {
          console.printf("Use \"admin create\" or \"admin reset-password\".%n");
          return;
        }
      }
      exitCode = 0;
    } catch (ApiException e) {
      console.printf("Nothing was changed. %s%n", e.getMessage());
    }
  }

  private static String newPassword(Console console) {
    String first = new String(console.readPassword("New password (at least 10 characters, not shown): "));
    String second = new String(console.readPassword("Type it again: "));
    if (!first.equals(second)) throw new ApiException(org.springframework.http.HttpStatus.UNPROCESSABLE_CONTENT, "invalid", "The two passwords differ.");
    return first;
  }

  @Override
  public int getExitCode() {
    return exitCode;
  }
}
