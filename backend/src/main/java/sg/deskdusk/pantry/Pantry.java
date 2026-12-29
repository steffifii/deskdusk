package sg.deskdusk.pantry;

import java.time.OffsetDateTime;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import sg.deskdusk.auth.CurrentUser;
import sg.deskdusk.common.ApiException;
import sg.deskdusk.common.SgTime;
import sg.deskdusk.wallet.Ledger;
import sg.deskdusk.wallet.Wallets;

/** The shelf and the till. Locks are always taken in the same order: items (by id), then wallet. */
@Service
class Pantry {

  record Item(UUID id, String name, String sku, long priceCents, int stockQty, boolean isActive) {}

  record Line(UUID itemId, int qty) {}

  /** orgId is only needed when paying from the company wallet. clientRequestId works as for bookings. */
  record OrderRequest(List<Line> lines, UUID orgId, String payFrom, UUID clientRequestId) {}

  record Order(
      UUID id, UUID userId, UUID paidFromWalletId, long totalCents, String status, UUID walletTransactionId,
      OffsetDateTime createdAt, UUID clientRequestId) {}

  /** balanceCents: what is left in the wallet that paid. */
  record Placed(Order order, long balanceCents) {}

  private static final String ITEM = "SELECT id, name, sku, price_cents, stock_qty, is_active FROM pantry_items ";

  private final JdbcClient jdbc;
  private final Wallets wallets;
  private final Ledger ledger;

  Pantry(JdbcClient jdbc, Wallets wallets, Ledger ledger) {
    this.jdbc = jdbc;
    this.wallets = wallets;
    this.ledger = ledger;
  }

  List<Item> items() {
    return jdbc.sql(ITEM + "WHERE is_active ORDER BY lower(name)").query(Item.class).list();
  }

  /** Checks stock, pays, takes the items off the shelf and keeps the prices paid: all of it, or nothing. */
  @Transactional
  Placed order(CurrentUser user, OrderRequest request) {
    Map<UUID, Integer> cart = cart(request.lines());
    UUID wallet = wallets.paying(user, request.orgId(), request.payFrom());
    // the lock makes people buying the same item take turns
    List<Item> items = jdbc.sql(ITEM + "WHERE id IN (:ids) ORDER BY id FOR UPDATE").param("ids", cart.keySet()).query(Item.class).list();
    if (request.clientRequestId() != null) {
      var earlier = orders("WHERE user_id = :user AND client_request_id = :request", Map.of("user", user.id(), "request", request.clientRequestId()));
      if (!earlier.isEmpty()) return again(earlier.getFirst(), cart);
    }
    if (items.size() != cart.size() || items.stream().anyMatch(i -> !i.isActive())) {
      throw ApiException.conflict("bad_request", "An item in your cart is no longer available.");
    }
    long total = 0;
    for (Item item : items) {
      int qty = cart.get(item.id());
      if (qty > item.stockQty()) {
        throw ApiException.conflict("out_of_stock",
            item.stockQty() == 0 ? item.name() + " just sold out." : "Only " + item.stockQty() + " × " + item.name() + " left.");
      }
      total = Math.addExact(total, Math.multiplyExact(item.priceCents(), qty));
    }

    UUID id = UUID.randomUUID();
    Map<UUID, String> names = items.stream().collect(Collectors.toMap(Item::id, Item::name));
    String what = cart.entrySet().stream().map(e -> e.getValue() + "× " + names.get(e.getKey())).collect(Collectors.joining(", "));
    UUID txn = total == 0 ? null
        : ledger.post(new Ledger.Entry(wallet, "pantry_purchase", -total, "pantry_order", id, user.id(), "Pantry: " + what, null));
    jdbc.sql("""
            INSERT INTO pantry_orders (id, user_id, paid_from_wallet_id, total_cents, wallet_transaction_id, client_request_id)
            VALUES (:id, :user, :wallet, :total, :txn, :request)""")
        .param("id", id).param("user", user.id()).param("wallet", wallet).param("total", total).param("txn", txn)
        .param("request", request.clientRequestId()).update();
    for (Item item : items) {
      int qty = cart.get(item.id());
      jdbc.sql("UPDATE pantry_items SET stock_qty = stock_qty - :qty WHERE id = :id").param("qty", qty).param("id", item.id()).update();
      jdbc.sql("INSERT INTO pantry_order_items (order_id, item_id, qty, unit_price_cents) VALUES (:order, :item, :qty, :price)")
          .param("order", id).param("item", item.id()).param("qty", qty).param("price", item.priceCents()).update();
    }
    return new Placed(orders("WHERE id = :id", Map.of("id", id)).getFirst(), wallets.balance(wallet));
  }

  /** Adds up repeated items, so asking for one item twice can't get past the stock check. */
  private static Map<UUID, Integer> cart(List<Line> lines) {
    Map<UUID, Integer> cart = new LinkedHashMap<>();
    for (Line line : lines == null ? List.<Line>of() : lines) {
      if (line == null || line.itemId() == null || line.qty() < 0 || line.qty() > 1000) throw ApiException.invalid("Invalid quantity.");
      if (line.qty() > 0) cart.merge(line.itemId(), line.qty(), Math::addExact);
    }
    if (cart.isEmpty()) throw ApiException.invalid("Your cart is empty.");
    return cart;
  }

  /** The same request sent again gets the first order back. A different one with the same id is a mistake. */
  private Placed again(Order earlier, Map<UUID, Integer> cart) {
    Map<UUID, Integer> bought = new HashMap<>();
    jdbc.sql("SELECT item_id, qty FROM pantry_order_items WHERE order_id = :id").param("id", earlier.id())
        .query((rs, n) -> bought.put(rs.getObject("item_id", UUID.class), rs.getInt("qty"))).list();
    if (!bought.equals(cart)) throw ApiException.conflict("duplicate_request", "That request was already used for another order.");
    return new Placed(earlier, wallets.balance(earlier.paidFromWalletId()));
  }

  private List<Order> orders(String filter, Map<String, ?> params) {
    return jdbc.sql("SELECT * FROM pantry_orders " + filter).params(params).query((rs, n) -> new Order(
        rs.getObject("id", UUID.class), rs.getObject("user_id", UUID.class), rs.getObject("paid_from_wallet_id", UUID.class),
        rs.getLong("total_cents"), rs.getString("status"), rs.getObject("wallet_transaction_id", UUID.class),
        SgTime.read(rs, "created_at"), rs.getObject("client_request_id", UUID.class))).list();
  }
}
