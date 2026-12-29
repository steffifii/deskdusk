package sg.deskdusk;

import java.util.Set;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.autoconfigure.SpringBootApplication;

@SpringBootApplication
public class DeskDuskApplication {

  private static final Set<String> COMMANDS = Set.of("admin", "topups");

  /** Normally starts the server. With a command it runs that and stops (see AdminCommands and TopupCommands). */
  public static void main(String[] args) {
    var app = new SpringApplication(DeskDuskApplication.class);
    boolean command = args.length > 0 && COMMANDS.contains(args[0]);
    if (command) app.setWebApplicationType(WebApplicationType.NONE);
    var context = app.run(args);
    if (command) System.exit(SpringApplication.exit(context));
  }
}
