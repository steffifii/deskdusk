package sg.deskdusk;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.function.IntFunction;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.support.TransactionTemplate;
import sg.deskdusk.common.SgTime;
import sg.deskdusk.wallet.Ledger;

/** New people, companies, rooms and wallets for every test. Afterwards every wallet must still match its ledger. */
public abstract class MoneyTest extends ApiTest {

  protected record Person(UUID id, UUID wallet, String token) {}

  private static String hash;

  @Autowired PasswordEncoder passwords;
  @Autowired protected TransactionTemplate tx;
  @Autowired protected Ledger ledger;

  protected final LocalDate day = LocalDate.now(SgTime.ZONE).plusDays(7);
  protected UUID acme, centre, acmeWallet;
  protected Person ali, mei, raj, sam;

  @BeforeEach
  void somePeople() {
    if (hash == null) hash = passwords.encode("a test password");
    acme = org("company");
    centre = org("tuition_centre");
    acmeWallet = jdbc.sql("INSERT INTO wallets (org_id) VALUES (:o) RETURNING id").param("o", acme).query(UUID.class).single();
    ali = person("Ali", acme, "employee");
    mei = person("Mei", acme, "manager");
    raj = person("Raj", centre, "teacher");
    sam = person("Sam", null, null);
    jdbc.sql("UPDATE users SET is_platform_admin = TRUE WHERE id = :id").param("id", sam.id).update();
  }

  @AfterEach
  void everyLedgerAddsUpToItsBalance() {
    assertThat(jdbc.sql("""
            SELECT count(*) FROM wallets w
             WHERE balance_cents <> (SELECT coalesce(sum(amount_cents), 0) FROM wallet_transactions t WHERE t.wallet_id = w.id)""")
        .query(Long.class).single()).as("wallets whose balance isn't the sum of their ledger").isZero();
    assertThat(jdbc.sql("""
            SELECT count(*) FROM (SELECT balance_after_cents,
                     sum(amount_cents) OVER (PARTITION BY wallet_id ORDER BY seq) AS running FROM wallet_transactions) t
             WHERE balance_after_cents <> running""")
        .query(Long.class).single()).as("ledger rows with a wrong balance after them").isZero();
    assertThat(jdbc.sql("""
            SELECT count(*) FROM bookings b
             WHERE price_cents <> coalesce((SELECT -amount_cents FROM wallet_transactions t WHERE t.id = b.wallet_transaction_id
                                               AND t.wallet_id = b.paid_from_wallet_id AND t.reference_id = b.id), 0)""")
        .query(Long.class).single()).as("bookings that weren't paid for exactly").isZero();
  }

  protected UUID org(String type) {
    return jdbc.sql("INSERT INTO organisations (name, org_type) VALUES (:n, CAST(:t AS org_type)) RETURNING id")
        .param("n", type + " " + UUID.randomUUID()).param("t", type).query(UUID.class).single();
  }

  protected Person person(String name, UUID org, String role) {
    String email = name.toLowerCase() + "-" + UUID.randomUUID() + "@example.com";
    UUID id = jdbc.sql("INSERT INTO users (email, full_name, password_hash) VALUES (:e, :n, :h) RETURNING id")
        .param("e", email).param("n", name).param("h", hash).query(UUID.class).single();
    UUID wallet = jdbc.sql("INSERT INTO wallets (user_id) VALUES (:u) RETURNING id").param("u", id).query(UUID.class).single();
    if (org != null) join(id, org, role);
    return new Person(id, wallet, post("/api/auth/login", null, Map.of("email", email, "password", "a test password")).token());
  }

  protected void join(UUID user, UUID org, String role) {
    jdbc.sql("INSERT INTO org_memberships (org_id, user_id, role_id) SELECT :o, :u, id FROM roles WHERE code = :r")
        .param("o", org).param("u", user).param("r", role).update();
  }

  protected void give(UUID wallet, long cents) {
    tx.executeWithoutResult(s -> ledger.post(new Ledger.Entry(wallet, "topup", cents, "wallet_topup", UUID.randomUUID(), null, "Test money", null)));
  }

  protected long balance(UUID wallet) {
    return jdbc.sql("SELECT balance_cents FROM wallets WHERE id = :w").param("w", wallet).query(Long.class).single();
  }

  /** A room open 8 am to 6 pm for companies and 6 pm to 10 pm for tuition. */
  protected UUID room(String mode, int capacity) {
    UUID room = jdbc.sql("INSERT INTO rooms (name, capacity, seating_mode) VALUES (:n, :c, CAST(:m AS seating_mode)) RETURNING id")
        .param("n", "Room " + UUID.randomUUID()).param("c", capacity).param("m", mode).query(UUID.class).single();
    rate(room, "company", "08:00", "18:00", "room_per_hour", 4000);
    rate(room, "company", "08:00", "18:00", "seat_per_hour", 800);
    rate(room, "tuition_centre", "18:00", "22:00", "room_per_hour", 3500);
    rate(room, "tuition_centre", "18:00", "22:00", "seat_per_hour", 700);
    if (!mode.equals("free")) {
      for (int i = 1; i <= capacity; i++) {
        jdbc.sql("INSERT INTO seats (room_id, label) VALUES (:r, :l)").param("r", room).param("l", "A" + i).update();
      }
    }
    return room;
  }

  protected void rate(UUID room, String audience, String from, String to, String basis, long cents) {
    jdbc.sql("""
            INSERT INTO room_rates (room_id, audience, start_time, end_time, price_basis, price_cents, effective_from)
            VALUES (:r, CAST(:a AS org_type), CAST(:f AS time), CAST(:t AS time), :b, :c, '2020-01-01')""")
        .param("r", room).param("a", audience).param("f", from).param("t", to).param("b", basis).param("c", cents).update();
  }

  protected String roomName(UUID room) {
    return jdbc.sql("SELECT name FROM rooms WHERE id = :r").param("r", room).query(String.class).single();
  }

  /** Seat ids in order: A1, A2, ... */
  protected List<UUID> seats(UUID room) {
    return jdbc.sql("SELECT id FROM seats WHERE room_id = :r ORDER BY length(label), label").param("r", room).query(UUID.class).list();
  }

  protected Map<String, Object> wholeRoom(UUID org, UUID room, String from, String to) {
    return new HashMap<>(Map.of("orgId", org, "roomId", room, "start", at(from), "end", at(to), "scope", "whole_room"));
  }

  protected Map<String, Object> freeSeats(UUID org, UUID room, String from, String to, int count) {
    return with(wholeRoom(org, room, from, to), "scope", "seats", "seatCount", count);
  }

  protected Map<String, Object> chosenSeats(UUID org, UUID room, String from, String to, UUID... seats) {
    return with(wholeRoom(org, room, from, to), "scope", "seats", "seatIds", List.of(seats));
  }

  protected static Map<String, Object> with(Map<String, Object> body, Object... keysAndValues) {
    Map<String, Object> copy = new HashMap<>(body);
    for (int i = 0; i < keysAndValues.length; i += 2) copy.put((String) keysAndValues[i], keysAndValues[i + 1]);
    return copy;
  }

  protected String at(String time) {
    return day + "T" + time + ":00+08:00";
  }

  protected Reply book(Person who, Map<String, Object> body) {
    return post("/api/bookings", who.token, body);
  }

  protected static UUID id(Reply reply) {
    assertThat(reply.status()).as(reply.body().toString()).isEqualTo(201);
    return UUID.fromString(reply.body().path("id").asString());
  }

  protected static void refused(Reply reply, int status, String code, String message) {
    assertThat(List.of(reply.status(), reply.code(), reply.body().path("message").asString())).isEqualTo(List.of(status, code, message));
  }

  /** Sends all the requests at the same moment and returns every reply. */
  protected static List<Reply> together(int count, IntFunction<Reply> request) {
    try (var threads = Executors.newVirtualThreadPerTaskExecutor()) {
      CountDownLatch go = new CountDownLatch(1);
      List<Future<Reply>> replies = new ArrayList<>();
      for (int i = 0; i < count; i++) {
        int n = i;
        replies.add(threads.submit(() -> {
          go.await();
          return request.apply(n);
        }));
      }
      go.countDown();
      List<Reply> all = new ArrayList<>();
      for (var reply : replies) all.add(reply.get());
      return all;
    } catch (Exception e) {
      throw new IllegalStateException(e);
    }
  }

  protected static long count(List<Reply> replies, int status) {
    return replies.stream().filter(r -> r.status() == status).count();
  }
}
