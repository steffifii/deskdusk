package sg.deskdusk.pantry;

import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import sg.deskdusk.auth.CurrentUser;
import sg.deskdusk.common.ApiException;
import sg.deskdusk.common.AuditLog;

/** The platform admin's pantry prices and stock (checked in SecurityConfig). Every change is audited. */
@RestController
class PantryAdmin {

  /** When changing an item, a missing field stays as it is. */
  record ItemForm(String name, Long priceCents, Integer stockQty, Boolean isActive) {}

  private final JdbcClient jdbc;
  private final AuditLog audit;

  PantryAdmin(JdbcClient jdbc, AuditLog audit) {
    this.jdbc = jdbc;
    this.audit = audit;
  }

  @GetMapping("/api/admin/pantry-items")
  List<Pantry.Item> all() {
    return jdbc.sql(Pantry.ITEM + "ORDER BY is_active DESC, lower(name)").query(Pantry.Item.class).list();
  }

  @PostMapping("/api/admin/pantry-items")
  @ResponseStatus(HttpStatus.CREATED)
  @Transactional
  public Pantry.Item create(@AuthenticationPrincipal CurrentUser admin, @RequestBody ItemForm in) {
    if (in.stockQty() == null || in.stockQty() < 0) throw ApiException.invalid("Enter a valid stock count.");
    var item = checked(new Pantry.Item(UUID.randomUUID(), in.name(), null, in.priceCents() == null ? -1 : in.priceCents(), in.stockQty(), true));
    jdbc.sql("INSERT INTO pantry_items (id, name, price_cents, stock_qty) VALUES (:id, :name, :price, :stock)")
        .param("id", item.id()).param("name", item.name()).param("price", item.priceCents()).param("stock", item.stockQty()).update();
    audit.record(admin.id(), "pantry_item.created", "pantry_item", item.id(), null, item);
    return item;
  }

  @PatchMapping("/api/admin/pantry-items/{id}")
  @Transactional
  public Pantry.Item change(@AuthenticationPrincipal CurrentUser admin, @PathVariable UUID id, @RequestBody ItemForm in) {
    Pantry.Item old = jdbc.sql(Pantry.ITEM + "WHERE id = :id FOR UPDATE").param("id", id).query(Pantry.Item.class).optional()
        .orElseThrow(() -> ApiException.notFound("Item not found."));
    var next = checked(new Pantry.Item(id, in.name() == null ? old.name() : in.name(), old.sku(), in.priceCents() == null ? old.priceCents() : in.priceCents(),
        in.stockQty() == null ? old.stockQty() : in.stockQty(), in.isActive() == null ? old.isActive() : in.isActive()));
    jdbc.sql("UPDATE pantry_items SET name = :name, price_cents = :price, stock_qty = :stock, is_active = :active WHERE id = :id")
        .param("name", next.name()).param("price", next.priceCents()).param("stock", next.stockQty()).param("active", next.isActive()).param("id", id).update();
    audit.record(admin.id(), "pantry_item.updated", "pantry_item", id, old, next);
    return next;
  }

  private static Pantry.Item checked(Pantry.Item i) {
    if (i.name() == null || i.name().isBlank()) throw ApiException.invalid("Give the item a name.");
    if (i.priceCents() < 0) throw ApiException.invalid("Enter a valid price.");
    if (i.stockQty() < 0) throw ApiException.invalid("Stock can't go below 0.");
    return new Pantry.Item(i.id(), i.name().strip(), i.sku(), i.priceCents(), i.stockQty(), i.isActive());
  }
}
