package sg.deskdusk;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.autoconfigure.SpringBootApplication;

@SpringBootApplication
public class DeskDuskApplication {

  /** Normally starts the server. With "admin ..." it runs that one command and stops (see AdminCommands). */
  public static void main(String[] args) {
    var app = new SpringApplication(DeskDuskApplication.class);
    boolean command = args.length > 0 && args[0].equals("admin");
    if (command) app.setWebApplicationType(WebApplicationType.NONE);
    var context = app.run(args);
    if (command) System.exit(SpringApplication.exit(context));
  }
}
