package sg.deskdusk.admin;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import sg.deskdusk.MoneyTest;
import sg.deskdusk.common.SgTime;
import tools.jackson.databind.JsonNode;

/** Managers' team pages, and everything the platform admin can change. */
class AdminTest extends MoneyTest {

  // --- manager ---------------------------------------------------------------------

  @Test
  void aManagerSeesTheirOwnTeamsSpending() {
    reportsTo(ali, mei);
    Person other = person("Other", acme, "employee"); // same company, reports to nobody
    give(ali.wallet(), 50000);
    give(mei.wallet(), 50000);
    give(other.wallet(), 50000);
    give(acmeWallet, 50000);
    UUID room = room("both", 20), kopi = item("Kopi", 200, 50);
    UUID booking = id(book(ali, wholeRoom(acme, room, "09:00", "10:00")));             // 4000 own
    id(book(ali, freeSeats(acme, room, "10:00", "11:00", 1)));                         // 800 own
    order(ali, kopi, 2, "own");                                                        // 400 own
    id(book(mei, with(wholeRoom(acme, room, "11:00", "12:00"), "payFrom", "company"))); // 4000 company
    order(mei, kopi, 1, "company");                                                    // 200 company
    id(book(other, wholeRoom(acme, room, "12:00", "13:00")));
    // a booking for another company isn't Acme's spending
    UUID beta = org("company");
    join(ali.id(), beta, "employee");
    id(book(ali, wholeRoom(beta, room, "13:00", "14:00")));
    UUID refund = UUID.fromString(post("/api/bookings/" + booking + "/refund-requests", ali.token(), Map.of("reason", "x")).body().path("id").asString());
    post("/api/admin/refund-requests/" + refund + "/decision", sam.token(), Map.of("action", "approve_partial", "amountCents", 1000));

    JsonNode s = get("/api/orgs/" + acme + "/team/spending", mei.token()).body();
    assertThat(line(s)).isEqualTo("bookings 8800 pantry 600 refunds 1000 total 8400 company 4200");
    assertThat(s.path("byMember").size()).isEqualTo(2);
    assertThat(s.path("byMember").get(0).path("fullName").asString()).isEqualTo("Mei (you)");
    assertThat(line(s.path("byMember").get(1))).isEqualTo("bookings 4800 pantry 400 refunds 1000 total 4200 company 0");
    assertThat(line(get("/api/orgs/" + acme + "/team/spending?month=2020-01", mei.token()).body())).isEqualTo("bookings 0 pantry 0 refunds 0 total 0 company 0");

    JsonNode team = get("/api/orgs/" + acme + "/team", mei.token()).body();
    assertThat(team.size()).isEqualTo(1);
    assertThat(team.get(0).path("monthSpendCents").asLong()).isEqualTo(4200);
    assertThat(team.get(0).path("balanceCents").asLong()).isEqualTo(balance(ali.wallet()));
    assertThat(get("/api/orgs/" + acme + "/team/bookings", mei.token()).body().size()).isEqualTo(3);
    JsonNode wallet = get("/api/orgs/" + acme + "/wallet", mei.token()).body();
    assertThat(wallet.path("balanceCents").asLong()).isEqualTo(45800);
    assertThat(wallet.path("transactions").size()).isEqualTo(3);
    assertThat(wallet.path("transactions").get(0).path("byName").asString()).isEqualTo("Mei");
    for (String page : List.of("team", "team/spending", "team/bookings", "wallet")) {
      for (Person who : List.of(ali, other, raj)) assertThat(get("/api/orgs/" + acme + "/" + page, who.token()).status()).as(page).isEqualTo(403);
      assertThat(get("/api/orgs/" + beta + "/" + page, mei.token()).status()).as("not a manager there").isEqualTo(403);
    }
  }

  @Test
  void aManagerWithNobodyYet() {
    assertThat(get("/api/orgs/" + acme + "/team", mei.token()).body().size()).isZero();
    assertThat(get("/api/orgs/" + acme + "/team/spending", mei.token()).body().path("byMember").size()).isEqualTo(1);
  }

  // --- rooms, prices and stock --------------------------------------------------------

  @Test
  void roomsSeatsAndPrices() {
    String name = "Studio " + UUID.randomUUID();
    var form = Map.of("name", name, "capacity", 2, "seatingMode", "both", "dayRoomCents", 5000, "daySeatCents", 900, "nightRoomCents", 4000, "nightSeatCents", 600);
    Reply made = post("/api/admin/rooms", sam.token(), form);
    assertThat(made.status()).as(made.body().toString()).isEqualTo(201);
    UUID room = UUID.fromString(made.body().path("id").asString());
    assertThat(made.body().path("seats").valueStream().map(s -> s.path("label").asString()).toList()).containsExactly("S1", "S2");
    assertThat(made.body().path("rates").size()).isEqualTo(4);
    refused(post("/api/admin/rooms", sam.token(), with(new HashMap<>(form), "name", name.toUpperCase())), 409, "bad_request", "A room with that name already exists.");
    refused(post("/api/admin/rooms", sam.token(), with(new HashMap<>(form), "name", "Big", "capacity", 201)), 422, "bad_request", "Capacity must be 1–200.");

    give(ali.wallet(), 50000);
    UUID s1 = seats(room).get(0);
    id(book(ali, chosenSeats(acme, room, "10:00", "11:00", s1)));
    refused(send("PATCH", "/api/admin/seats/" + s1, sam.token(), Map.of("isActive", false)), 409, "bad_request", "Seat S1 has upcoming bookings, so it can't be removed yet.");
    refused(change(room, Map.of("capacity", 1)), 422, "bad_request", "This room has 2 seats. Remove seats before lowering capacity.");
    refused(post("/api/admin/rooms/" + room + "/seats", sam.token(), null), 422, "bad_request", "All seats are in use — raise the capacity first.");
    assertThat(change(room, Map.of("capacity", 3)).body().path("capacity").asInt()).isEqualTo(3);
    assertThat(post("/api/admin/rooms/" + room + "/seats", sam.token(), null).body().path("label").asString()).isEqualTo("S3");
    UUID s2 = seats(room).get(1);
    assertThat(send("PATCH", "/api/admin/seats/" + s2, sam.token(), Map.of("isActive", false)).status()).isEqualTo(200);
    assertThat(post("/api/admin/rooms/" + room + "/seats", sam.token(), null).body().path("label").asString()).as("the removed one comes back").isEqualTo("S2");

    String rate = made.body().path("rates").valueStream().filter(r -> r.path("audience").asString().equals("company") && r.path("priceBasis").asString().equals("room_per_hour"))
        .findFirst().orElseThrow().path("id").asString();
    Reply priced = send("PUT", "/api/admin/room-rates/" + rate, sam.token(), Map.of("priceCents", 7000, "startTime", "09:00", "endTime", "17:00"));
    assertThat(priced.body().path("priceCents").asLong()).isEqualTo(7000);
    refused(send("PUT", "/api/admin/room-rates/" + rate, sam.token(), Map.of("priceCents", 1, "startTime", "9am", "endTime", "17:00")), 422, "bad_request", "Enter times as HH:MM.");
    refused(send("PUT", "/api/admin/room-rates/" + rate, sam.token(), Map.of("priceCents", 1, "startTime", "17:00", "endTime", "09:00")), 422, "bad_request", "End time must be after start time.");
    assertThat(post("/api/bookings/quote", ali.token(), wholeRoom(acme, room, "14:00", "15:00")).body().path("priceCents").asLong()).isEqualTo(7000);
    assertThat(get("/api/bookings/mine?orgId=" + acme, ali.token()).body().get(0).path("priceCents").asLong()).as("made before the change").isEqualTo(900);
    var audit = jdbc.sql("SELECT old_values->>'priceCents' || ' to ' || (new_values->>'priceCents') FROM audit_log WHERE action = 'room_rate.updated' AND entity_id = CAST(:id AS uuid)")
        .param("id", rate).query(String.class).single();
    assertThat(audit).isEqualTo("5000 to 7000");
    // the calendar
    assertThat(get("/api/admin/bookings?date=" + day, sam.token()).body().toString()).contains(name);
    assertThat(get("/api/admin/bookings?date=" + day.plusDays(1), sam.token()).body().toString()).doesNotContain(name);
  }

  @Test
  void removingASeatWhilePeopleBookItNeverLeavesABookingOnARemovedSeat() {
    UUID room = room("assigned", 4), seat = seats(room).get(0);
    give(ali.wallet(), 50000);
    List<Reply> replies = together(12, i -> i % 3 == 0 ? send("PATCH", "/api/admin/seats/" + seat, sam.token(), Map.of("isActive", false))
        : book(ali, chosenSeats(acme, room, "10:00", "11:00", seat)));
    boolean active = jdbc.sql("SELECT is_active FROM seats WHERE id = :s").param("s", seat).query(Boolean.class).single();
    assertThat(count(replies, 201)).isEqualTo(active ? 1 : 0);
  }

  @Test
  void pantryPricesAndStock() {
    Reply made = post("/api/admin/pantry-items", sam.token(), Map.of("name", " Mochi ", "priceCents", 300, "stockQty", 4));
    assertThat(made.status()).isEqualTo(201);
    UUID mochi = UUID.fromString(made.body().path("id").asString());
    assertThat(made.body().path("name").asString()).isEqualTo("Mochi");
    refused(patchItem(mochi, Map.of("stockQty", -1)), 422, "bad_request", "Stock can't go below 0.");
    refused(patchItem(mochi, Map.of("priceCents", -1)), 422, "bad_request", "Enter a valid price.");
    refused(patchItem(mochi, Map.of("name", " ")), 422, "bad_request", "Give the item a name.");
    assertThat(patchItem(mochi, Map.of("priceCents", 1.5)).status()).isEqualTo(400);
    assertThat(patchItem(mochi, Map.of("stockQty", 9)).body().path("stockQty").asInt()).isEqualTo(9);
    assertThat(patchItem(mochi, Map.of("isActive", false)).body().path("priceCents").asLong()).as("the rest stays").isEqualTo(300);
    assertThat(jdbc.sql("SELECT count(*) FROM audit_log WHERE entity_id = :i").param("i", mochi).query(Long.class).single()).isEqualTo(3);
  }

  @Test
  void theOverviewCountsThings() {
    JsonNode before = get("/api/admin/overview", sam.token()).body();
    item("Nearly gone", 100, 1);
    give(ali.wallet(), 10000);
    UUID booking = id(book(ali, wholeRoom(acme, room("both", 6), "10:00", "11:00")));
    post("/api/bookings/" + booking + "/refund-requests", ali.token(), Map.of("reason", "x"));
    JsonNode after = get("/api/admin/overview", sam.token()).body();
    assertThat(after.path("lowStockItems").asLong() - before.path("lowStockItems").asLong()).isEqualTo(1);
    assertThat(after.path("pendingRefunds").asLong() - before.path("pendingRefunds").asLong()).isEqualTo(1);
    assertThat(get("/api/admin/topups", sam.token()).status()).isEqualTo(200);
  }

  @Test
  void nobodyElseCanUseTheAdminAddresses() {
    for (String page : List.of("overview", "refund-requests", "rooms", "pantry-items", "topups", "revenue", "agreements", "agreement-targets", "people",
        "organisations", "students-without-login", "bookings?date=" + day)) {
      assertThat(get("/api/admin/" + page, null).status()).as(page).isEqualTo(401);
      for (Person who : List.of(ali, mei, raj)) assertThat(get("/api/admin/" + page, who.token()).status()).as(page).isEqualTo(403);
      assertThat(get("/api/admin/" + page, sam.token()).status()).as(page).isEqualTo(200);
    }
  }

  // --- organisations and people ----------------------------------------------------------

  /** The whole road for a real company, with no demo data: company, manager, employee, password, booking. */
  @Test
  void settingUpACompanyFromNothing() {
    String name = "New Co " + UUID.randomUUID();
    Reply company = post("/api/admin/organisations", sam.token(), Map.of("name", name, "orgType", "company", "billingEmail", "pay@example.com"));
    assertThat(company.status()).as(company.body().toString()).isEqualTo(201);
    UUID org = UUID.fromString(company.body().path("id").asString());
    refused(post("/api/admin/organisations", sam.token(), Map.of("name", name.toLowerCase(), "orgType", "company")), 409, "bad_request", "There is already a company or centre with that name.");
    JsonNode boss = add("Boss", email("boss"), org, "manager", null).body();
    String bossMembership = boss.path("memberships").get(0).path("id").asString();
    assertThat(boss.path("hasPassword").asBoolean()).isFalse();
    String email = email("worker");
    JsonNode worker = add("Worker", email, org, "employee", bossMembership).body();
    assertThat(worker.path("memberships").get(0).path("managerName").asString()).isEqualTo("Boss");

    String link = post("/api/admin/users/" + worker.path("id").asString() + "/password-link", sam.token(), null).body().path("link").asString();
    assertThat(post("/api/auth/set-password", null, Map.of("token", link.substring(link.indexOf('#') + 1), "newPassword", "my own password")).status()).isEqualTo(204);
    Reply login = post("/api/auth/login", null, Map.of("email", email, "password", "my own password"));
    assertThat(login.body().path("me").path("contexts").get(0).path("orgName").asString()).isEqualTo(name);
    give(jdbc.sql("SELECT id FROM wallets WHERE user_id = CAST(:u AS uuid)").param("u", worker.path("id").asString()).query(UUID.class).single(), 5000);
    assertThat(post("/api/bookings", login.token(), wholeRoom(org, room("both", 6), "10:00", "11:00")).status()).isEqualTo(201);

    // switched off: nobody can open it; on again: as before
    send("PATCH", "/api/admin/organisations/" + org, sam.token(), Map.of("isActive", false));
    assertThat(get("/api/bookings/mine?orgId=" + org, login.token()).status()).isEqualTo(403);
    assertThat(get("/api/me", login.token()).body().path("contexts").size()).isZero();
    send("PATCH", "/api/admin/organisations/" + org, sam.token(), Map.of("isActive", true));
    assertThat(get("/api/bookings/mine?orgId=" + org, login.token()).body().size()).isEqualTo(1);
    // removed from the company
    String membership = worker.path("memberships").get(0).path("id").asString();
    send("PATCH", "/api/admin/memberships/" + membership, sam.token(), Map.of("isActive", false));
    assertThat(get("/api/bookings/mine?orgId=" + org, login.token()).status()).isEqualTo(403);
  }

  @Test
  void aNewCentreStartsAtTwentyPercent() {
    UUID org = UUID.fromString(post("/api/admin/organisations", sam.token(), Map.of("name", "Centre " + UUID.randomUUID(), "orgType", "tuition_centre")).body().path("id").asString());
    JsonNode target = get("/api/admin/agreement-targets", sam.token()).body().valueStream().filter(t -> t.path("orgId").asString().equals(org.toString())).findFirst().orElseThrow();
    assertThat(target.path("centreShareBps").asInt()).isEqualTo(2000);
    assertThat(jdbc.sql("SELECT effective_from FROM revenue_share_agreements WHERE org_id = :o").param("o", org).query(java.time.LocalDate.class).single())
        .isEqualTo(SgTime.today().withDayOfMonth(1));
  }

  @Test
  void oneLoginCanCoverSeveralPlaces() {
    String email = email("two-places");
    UUID star = org("tuition_centre");
    add("Teacher", email, centre, "teacher", null);
    JsonNode both = add("Ignored name", email.toUpperCase(), star, "teacher", null).body();
    assertThat(both.path("fullName").asString()).isEqualTo("Teacher");
    assertThat(both.path("memberships").size()).isEqualTo(2);
    refused(add("Teacher", email, star, "teacher", null), 409, "already_member", "This person already has that role there.");
    assertThat(jdbc.sql("SELECT count(*) FROM wallets w JOIN users u ON u.id = w.user_id WHERE u.email = :e").param("e", email).query(Long.class).single()).isEqualTo(1);
  }

  @Test
  void rolesAndManagersMustFit() {
    refused(add("X", email("x"), acme, "teacher", null), 422, "bad_request", "A company has employees and managers.");
    refused(add("X", email("x"), centre, "manager", null), 422, "bad_request", "A tuition centre has teachers, students and centre admins.");
    refused(add("X", email("x"), acme, "king", null), 422, "bad_request", "Pick a role.");
    refused(add("X", "not an email", acme, "employee", null), 422, "bad_request", "Enter a valid email address.");
    String notTheBoss = membership(ali), elsewhere = membership(person("Boss", org("company"), "manager"));
    refused(add("X", email("x"), acme, "employee", notTheBoss), 422, "bad_request", "Pick a manager in the same company.");
    refused(add("X", email("x"), acme, "employee", elsewhere), 422, "bad_request", "Pick a manager in the same company.");
    assertThat(jdbc.sql("SELECT count(*) FROM users WHERE full_name = 'X'").query(Long.class).single()).as("nothing half made").isZero();
  }

  @Test
  void aStudentLoginIsLinkedToTheCentresOwnRecord() {
    UUID record = jdbc.sql("INSERT INTO students (org_id, full_name) VALUES (:o, 'Kit') RETURNING id").param("o", centre).query(UUID.class).single();
    assertThat(get("/api/admin/students-without-login", sam.token()).body().toString()).contains(record.toString());
    var form = new HashMap<String, Object>(Map.of("fullName", "Kit", "email", email("kit"), "orgId", centre, "roleCode", "student", "studentId", record));
    assertThat(post("/api/admin/people", sam.token(), form).status()).isEqualTo(201);
    assertThat(jdbc.sql("SELECT user_id IS NOT NULL FROM students WHERE id = :s").param("s", record).query(Boolean.class).single()).isTrue();
    refused(post("/api/admin/people", sam.token(), with(form, "email", email("other"))), 422, "bad_request", "That student isn't at this centre, or already has a login.");
    // without a record one is made
    String email = email("new");
    add("New Student", email, centre, "student", null);
    assertThat(jdbc.sql("SELECT s.full_name FROM students s JOIN users u ON u.id = s.user_id WHERE u.email = :e").param("e", email).query(String.class).single()).isEqualTo("New Student");
  }

  @Test
  void changingAnEmailCancelsLinksSentToTheOldOne() {
    String id = add("Typo", email("typo"), acme, "employee", null).body().path("id").asString();
    String link = post("/api/admin/users/" + id + "/password-link", sam.token(), null).body().path("link").asString();
    String right = email("right");
    assertThat(send("PATCH", "/api/admin/people/" + id, sam.token(), Map.of("email", right)).body().path("email").asString()).isEqualTo(right);
    assertThat(post("/api/auth/set-password", null, Map.of("token", link.substring(link.indexOf('#') + 1), "newPassword", "my own password")).status()).isEqualTo(410);
    refused(send("PATCH", "/api/admin/people/" + id, sam.token(), Map.of("email", emailOf(ali))), 409, "email_taken", "Someone already uses that email.");
  }

  @Test
  void addingTheSamePersonTenTimesAtOnceMakesOne() {
    String email = email("eager");
    List<Reply> replies = together(10, i -> add("Eager", email, acme, "employee", null));
    assertThat(count(replies, 201)).isEqualTo(1);
    assertThat(count(replies, 409)).isEqualTo(9);
    assertThat(jdbc.sql("SELECT count(*) FROM wallets w JOIN users u ON u.id = w.user_id WHERE u.email = :e").param("e", email).query(Long.class).single()).isEqualTo(1);
  }

  // --- helpers ----------------------------------------------------------------------------

  private Reply add(String name, String email, UUID org, String role, String manager) {
    Map<String, Object> body = new HashMap<>(Map.of("fullName", name, "email", email, "orgId", org, "roleCode", role));
    if (manager != null) body.put("managerMembershipId", manager);
    return post("/api/admin/people", sam.token(), body);
  }

  private static String email(String name) {
    return name + "-" + UUID.randomUUID() + "@example.com";
  }

  private String emailOf(Person p) {
    return jdbc.sql("SELECT email FROM users WHERE id = :id").param("id", p.id()).query(String.class).single();
  }

  private String membership(Person p) {
    return jdbc.sql("SELECT id::text FROM org_memberships WHERE user_id = :u LIMIT 1").param("u", p.id()).query(String.class).single();
  }

  private void reportsTo(Person who, Person manager) {
    jdbc.sql("UPDATE org_memberships SET reports_to_membership_id = CAST(:m AS uuid) WHERE user_id = :u").param("m", membership(manager)).param("u", who.id()).update();
  }

  private Reply change(UUID room, Map<String, ?> body) {
    return send("PATCH", "/api/admin/rooms/" + room, sam.token(), body);
  }

  private Reply patchItem(UUID item, Map<String, ?> body) {
    return send("PATCH", "/api/admin/pantry-items/" + item, sam.token(), body);
  }

  private UUID item(String name, long cents, int stock) {
    return jdbc.sql("INSERT INTO pantry_items (name, price_cents, stock_qty) VALUES (:n, :p, :s) RETURNING id").param("n", name).param("p", cents).param("s", stock).query(UUID.class).single();
  }

  private void order(Person who, UUID item, int qty, String payFrom) {
    assertThat(post("/api/pantry/orders", who.token(), Map.of("lines", List.of(Map.of("itemId", item, "qty", qty)), "orgId", acme, "payFrom", payFrom)).status()).isEqualTo(201);
  }

  private static String line(JsonNode s) {
    return "bookings %d pantry %d refunds %d total %d company %d".formatted(s.path("bookingsCents").asLong(), s.path("pantryCents").asLong(),
        s.path("refundsCents").asLong(), s.path("totalCents").asLong(), s.path("companyWalletCents").asLong());
  }
}
