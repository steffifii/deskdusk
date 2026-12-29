package sg.deskdusk.pantry;

import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import sg.deskdusk.auth.CurrentUser;

@RestController
class PantryController {

  private final Pantry pantry;

  PantryController(Pantry pantry) {
    this.pantry = pantry;
  }

  @GetMapping("/api/pantry/items")
  List<Pantry.Item> items() {
    return pantry.items();
  }

  @PostMapping("/api/pantry/orders")
  @ResponseStatus(HttpStatus.CREATED)
  Pantry.Placed order(@AuthenticationPrincipal CurrentUser user, @RequestBody Pantry.OrderRequest body) {
    return pantry.order(user, body);
  }
}
