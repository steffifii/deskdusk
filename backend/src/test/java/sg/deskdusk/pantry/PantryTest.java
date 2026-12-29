package sg.deskdusk.pantry;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;
import sg.deskdusk.MoneyTest;

class PantryTest extends MoneyTest {

  @Test
  void anOrderTakesMoneyAndStockAndKeepsThePrice() {
    give(ali.wallet(), 5000);
    UUID kopi = item("Kopi", 180, 10), toast = item("Kaya Toast", 280, 5);
    Reply placed = order(ali, line(toast, 1), line(kopi, 2));
    assertThat(placed.status()).isEqualTo(201);
    assertThat(placed.body().path("order").path("totalCents").asLong()).isEqualTo(640);
    assertThat(placed.body().path("balanceCents").asLong()).isEqualTo(4360);
    assertThat(stock(kopi)).isEqualTo(8);
    assertThat(stock(toast)).isEqualTo(4);
    assertThat(get("/api/wallets/me/transactions", ali.token()).body().get(0).path("description").asString()).isEqualTo("Pantry: 1× Kaya Toast, 2× Kopi");
    jdbc.sql("UPDATE pantry_items SET price_cents = 999 WHERE id = :i").param("i", kopi).update();
    assertThat(jdbc.sql("SELECT unit_price_cents FROM pantry_order_items WHERE item_id = :i").param("i", kopi).query(Long.class).single()).isEqualTo(180);
  }

  @Test
  void badOrdersChangeNothing() {
    give(ali.wallet(), 500);
    UUID kopi = item("Kopi", 180, 5), gone = item("Old Cake", 100, 5), out = item("Egg Mayo", 420, 0);
    jdbc.sql("UPDATE pantry_items SET is_active = FALSE WHERE id = :i").param("i", gone).update();
    refused(order(ali), 422, "bad_request", "Your cart is empty.");
    refused(order(ali, line(kopi, 0)), 422, "bad_request", "Your cart is empty.");
    refused(order(ali, line(kopi, -1)), 422, "bad_request", "Invalid quantity.");
    refused(order(ali, line(kopi, 1), line(kopi, Integer.MAX_VALUE)), 422, "bad_request", "Invalid quantity.");
    assertThat(order(ali, Map.of("itemId", kopi, "qty", 1.5)).status()).isEqualTo(400);
    refused(order(ali, line(gone, 1)), 409, "bad_request", "An item in your cart is no longer available.");
    refused(order(ali, line(UUID.randomUUID(), 1)), 409, "bad_request", "An item in your cart is no longer available.");
    refused(order(ali, line(out, 1)), 409, "out_of_stock", "Egg Mayo just sold out.");
    refused(order(ali, line(kopi, 6)), 409, "out_of_stock", "Only 5 × Kopi left.");
    refused(order(ali, line(kopi, 3), line(kopi, 3)), 409, "out_of_stock", "Only 5 × Kopi left.");
    refused(order(ali, line(kopi, 3)), 402, "insufficient_funds", "Not enough money in your wallet. Top up and try again.");
    assertThat(post("/api/pantry/orders", null, Map.of("lines", List.of(line(kopi, 1)))).status()).isEqualTo(401);
    assertThat(stock(kopi)).isEqualTo(5);
    assertThat(balance(ali.wallet())).isEqualTo(500);
    String shelf = get("/api/pantry/items", ali.token()).body().toString();
    assertThat(shelf).contains(kopi.toString()).doesNotContain(gone.toString());
  }

  @Test
  void onlyManagersBuyWithTheCompanyWallet() {
    give(acmeWallet, 1000);
    UUID kopi = item("Kopi", 180, 5);
    var body = Map.of("lines", List.of(line(kopi, 1)), "orgId", acme, "payFrom", "company");
    assertThat(post("/api/pantry/orders", ali.token(), body).status()).isEqualTo(403);
    refused(post("/api/pantry/orders", mei.token(), Map.of("lines", List.of(line(kopi, 1)), "payFrom", "company")), 422, "bad_request", "Pick the company to pay for.");
    assertThat(post("/api/pantry/orders", mei.token(), body).body().path("balanceCents").asLong()).isEqualTo(820);
    assertThat(balance(mei.wallet())).isZero();
  }

  @Test
  void twentyPeopleWantTheLastOne() {
    UUID last = item("Last Sandwich", 450, 1);
    List<Person> people = new ArrayList<>();
    for (int i = 0; i < 20; i++) {
      people.add(person("Hungry" + i, acme, "employee"));
      give(people.get(i).wallet(), 1000);
    }
    List<Reply> replies = together(20, i -> order(people.get(i), line(last, 1)));
    assertThat(count(replies, 201)).isEqualTo(1);
    assertThat(replies.stream().filter(r -> r.code().equals("out_of_stock"))).hasSize(19);
    assertThat(stock(last)).isZero();
    assertThat(people.stream().mapToLong(p -> balance(p.wallet())).sum()).as("only one person paid").isEqualTo(20 * 1000 - 450);
  }

  @Test
  void cartsWithTheSameItemsInADifferentOrderNeverGetStuck() {
    give(ali.wallet(), 100000);
    give(mei.wallet(), 100000);
    List<UUID> items = IntStream.range(0, 4).mapToObj(i -> item("Snack " + i, 100, 1000)).toList();
    List<Reply> replies = together(30, i -> i % 2 == 0
        ? order(ali, line(items.get(0), 1), line(items.get(1), 1), line(items.get(2), 1), line(items.get(3), 1))
        : order(mei, line(items.get(3), 1), line(items.get(2), 1), line(items.get(1), 1), line(items.get(0), 1)));
    assertThat(count(replies, 201)).isEqualTo(30);
    assertThat(items).allMatch(i -> stock(i) == 970);
    assertThat(balance(ali.wallet())).isEqualTo(100000 - 15 * 400);
  }

  @Test
  void snacksAndRoomsPaidAtOnceNeverOverspendTheWallet() {
    give(ali.wallet(), 9000);
    UUID kopi = item("Kopi", 1000, 100);
    List<UUID> rooms = IntStream.range(0, 10).mapToObj(i -> room("free", 5)).toList();
    List<Reply> replies = together(20, i -> i % 2 == 0 ? order(ali, line(kopi, 1)) : book(ali, wholeRoom(acme, rooms.get(i / 2), "10:00", "11:00")));
    assertThat(count(replies, 201) + count(replies, 402)).isEqualTo(20);
    long snacks = 100 - stock(kopi);
    long booked = jdbc.sql("SELECT count(*) FROM bookings WHERE booked_by_user_id = :u").param("u", ali.id()).query(Long.class).single();
    assertThat(balance(ali.wallet())).isEqualTo(9000 - snacks * 1000 - booked * 4000).isLessThan(1000);
  }

  @Test
  void theSameOrderTwentyTimesAtOnceIsPaidOnce() {
    give(ali.wallet(), 5000);
    UUID kopi = item("Kopi", 180, 10);
    UUID request = UUID.randomUUID();
    var body = Map.of("lines", List.of(line(kopi, 2)), "clientRequestId", request);
    List<Reply> replies = together(20, i -> post("/api/pantry/orders", ali.token(), body));
    assertThat(count(replies, 201)).isEqualTo(20);
    assertThat(replies.stream().map(r -> r.body().path("order").path("id").asString()).distinct()).hasSize(1);
    assertThat(stock(kopi)).isEqualTo(8);
    assertThat(balance(ali.wallet())).isEqualTo(4640);
    refused(post("/api/pantry/orders", ali.token(), Map.of("lines", List.of(line(kopi, 1)), "clientRequestId", request)), 409, "duplicate_request",
        "That request was already used for another order.");
  }

  private static Map<String, Object> line(UUID item, int qty) {
    return Map.of("itemId", item, "qty", qty);
  }

  @SafeVarargs
  private Reply order(Person who, Map<String, Object>... lines) {
    return post("/api/pantry/orders", who.token(), Map.of("lines", List.of(lines)));
  }

  private UUID item(String name, long cents, int stock) {
    return jdbc.sql("INSERT INTO pantry_items (name, price_cents, stock_qty) VALUES (:n, :p, :s) RETURNING id")
        .param("n", name).param("p", cents).param("s", stock).query(UUID.class).single();
  }

  private int stock(UUID item) {
    return jdbc.sql("SELECT stock_qty FROM pantry_items WHERE id = :i").param("i", item).query(Integer.class).single();
  }
}
