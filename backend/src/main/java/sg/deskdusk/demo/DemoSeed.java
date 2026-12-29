package sg.deskdusk.demo;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.OffsetDateTime;
import java.time.YearMonth;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import sg.deskdusk.common.SgTime;
import sg.deskdusk.wallet.Ledger;

/**
 * The same demo data as frontend/src/api/mock/seed.ts: change both together. Dates are relative to today, so
 * there is always recent history and something coming up. All money goes through the real ledger.
 */
@Component
@Profile("demo")
class DemoSeed {

  static final String PASSWORD = "demo1234";

  private final JdbcClient jdbc;
  private final Ledger ledger;
  private final PasswordEncoder passwords;

  DemoSeed(JdbcClient jdbc, Ledger ledger, PasswordEncoder passwords) {
    this.jdbc = jdbc;
    this.ledger = ledger;
    this.passwords = passwords;
  }

  @Transactional(propagation = Propagation.MANDATORY)
  public void insert() {
    new Run().all();
  }

  private record Person(UUID id, String name, UUID wallet) {}

  private record Org(UUID id, boolean company, UUID wallet) {}

  /** Prices in cents per hour: by day for companies, by night for tuition. */
  private record Room(UUID id, String name, int dayRoom, int daySeat, int nightRoom, int nightSeat, Map<String, UUID> seats) {}

  private record Item(UUID id, String name, int cents) {}

  private record Line(Item item, int qty) {}

  private record Booked(UUID id, int cents, boolean past) {}

  /** One run of the seed. */
  private class Run {
    final LocalDate today = LocalDate.now(SgTime.ZONE);
    final LocalDate ratesFrom = LocalDate.of(today.getYear() - 1, 1, 1);
    final OffsetDateTime created = at(-60, "09:00");
    final Set<UUID> stripeCustomers = new HashSet<>();
    int bookingsSoFar = 0;
    int studentsSoFar = 0;

    void all() {
      Org acme = org("Acme", "company", "201912345A", "finance@acme.test");
      Org beta = org("Beta Co", "company", "202054321B", "accounts@betaco.test");
      Org bright = org("Bright Tuition", "tuition_centre", "201811111C", "admin@brighttuition.test");
      Org star = org("Star Academy", "tuition_centre", "201722222D", "hello@staracademy.test");

      Person ali = person("Ali Rahman", "ali@acme.test", "+65 9123 4501", false);
      Person mei = person("Mei Tan", "mei@acme.test", "+65 9123 4502", false);
      Person siti = person("Siti Nurhaliza", "siti@acme.test", "+65 9123 4503", false);
      Person ben = person("Ben Lim", "ben@betaco.test", "+65 9123 4504", false);
      Person raj = person("Raj Kumar", "raj@tutors.test", "+65 9123 4505", false);
      Person lina = person("Lina Ong", "lina@brighttuition.test", "+65 9123 4506", false);
      Person grace = person("Grace Ho", "grace@brighttuition.test", "+65 9123 4507", false);
      Person zoe = person("Zoe Chen", "zoe@students.test", null, false);
      person("Sam Lee", "admin@deskdusk.test", "+65 6000 0000", true);

      UUID meiAtAcme = member(mei, acme, "manager", null);
      UUID meiAtBeta = member(mei, beta, "manager", null);
      member(ali, acme, "employee", meiAtAcme);
      member(siti, acme, "employee", meiAtAcme);
      member(ben, beta, "employee", meiAtBeta);
      member(raj, bright, "teacher", null);
      member(raj, star, "teacher", null);
      member(lina, bright, "teacher", null);
      member(grace, bright, "centre_admin", null);
      member(zoe, bright, "student", null);

      Room meetingA = room("Meeting Room A", 6, "assigned", "A", 4000, 800, 3500, 700);
      Room hotDesk = room("Hot Desk Zone", 20, "free", null, 8000, 500, 6000, 400);
      Room classroom1 = room("Classroom 1", 12, "both", "C", 6000, 700, 4500, 500);

      Item kopi = item("Kopi", "BEV-KOPI", 180, 80);
      item("Teh", "BEV-TEH", 180, 80);
      item("Kopi-O Kosong", "BEV-KOPIO", 150, 60);
      Item sandwich = item("Chicken Sandwich", "FOOD-SAND-CHK", 450, 12);
      item("Egg Mayo Sandwich", "FOOD-SAND-EGG", 420, 0);
      item("Kaya Toast", "FOOD-KAYA", 280, 15);
      item("Potato Chips", "SNK-CHIPS", 150, 30);
      item("Kaya Biscuits", "SNK-BISC", 200, 25);

      // ===== Companies, by day: each wallet's history in time order =====
      topup(ali.wallet, ali, 10000, at(-14, "09:12"), "Wallet top-up");
      topup(ali.wallet, mei, 2000, at(-12, "17:40"), "Top-up from Mei Tan");
      book(ali, acme, hotDesk, -5, "09:00", "13:00", 1, List.of(), -8, ali.wallet);
      book(ali, acme, meetingA, -2, "10:00", "11:00", 0, List.of(), -6, ali.wallet);
      pantry(ali, at(-3, "12:15"), new Line(kopi, 2), new Line(sandwich, 1));
      topup(ali.wallet, ali, 10000, at(-2, "18:05"), "Wallet top-up");
      failedTopup(ali, 2000, at(-2, "18:20"));
      book(ali, acme, classroom1, 2, "14:00", "16:00", 2, List.of("C3", "C4"), -1, ali.wallet);
      Booked meeting = book(ali, acme, meetingA, 3, "15:00", "16:00", 0, List.of(), -1, ali.wallet);
      insert("refund_requests", row("booking_id", meeting.id, "requested_by_user_id", ali.id,
          "reason", "Client meeting moved to their office.", "requested_cents", meeting.cents, "created_at", at(0, "08:10")));

      topup(siti.wallet, siti, 5000, at(-9, "10:00"), "Wallet top-up");
      pantry(siti, at(-1, "15:30"), new Line(kopi, 1));

      topup(mei.wallet, mei, 20000, at(-13, "08:45"), "Wallet top-up");
      topup(acme.wallet, mei, 50000, at(-13, "08:50"), "Top-up from Mei Tan (company wallet)");
      topup(beta.wallet, mei, 100000, at(-13, "08:55"), "Top-up from Mei Tan (company wallet)");
      book(mei, beta, classroom1, -1, "13:00", "14:00", 0, List.of(), -4, mei.wallet);
      book(mei, acme, meetingA, 1, "10:00", "12:00", 0, List.of(), -3, mei.wallet);
      book(mei, beta, hotDesk, 1, "09:00", "17:00", 15, List.of(), -2, beta.wallet);

      topup(ben.wallet, ben, 5000, at(-11, "11:00"), "Wallet top-up");
      book(ben, beta, classroom1, 1, "09:00", "12:00", 2, List.of("C1", "C2"), -2, ben.wallet);

      // ===== Tuition centres, by night =====
      UUID zoeStudent = student(bright, "Zoe Chen", "Linda Chen", zoe.id);
      UUID ethan = student(bright, "Ethan Goh", "David Goh", null);
      UUID priya = student(bright, "Priya Nair", "Anita Nair", null);
      UUID marcus = student(bright, "Marcus Teo", "Jason Teo", null);
      UUID aisha = student(star, "Aisha Rahim", "Farah Rahim", null);
      student(star, "Wei Jie Koh", "Alan Koh", null);

      UUID maths = classOf(bright, raj, "Sec 3 E-Maths (Group)", "Mathematics", "group", "per_session", 4000, zoeStudent, ethan, priya);
      UUID physics = classOf(star, raj, "JC1 Physics 1-to-1", "Physics", "one_to_one", "per_session", 9000, aisha);
      UUID english = classOf(bright, lina, "P6 English Composition", "English", "group", "monthly", 22000, zoeStudent, marcus);

      topup(raj.wallet, raj, 50000, at(-20, "20:00"), "Wallet top-up");
      topup(lina.wallet, lina, 20000, at(-15, "21:00"), "Wallet top-up");

      UUID m1 = session(maths, book(raj, bright, classroom1, -7, "19:00", "21:00", 0, List.of(), -19, raj.wallet));
      attendance(m1, zoeStudent, true);
      attendance(m1, ethan, true);
      attendance(m1, priya, false);
      income(maths, 4000, at(-7, "21:05"), m1, zoeStudent, raj);
      income(maths, 4000, at(-7, "21:05"), m1, ethan, raj);
      session(maths, book(raj, bright, classroom1, 0, "19:00", "21:00", 0, List.of(), -19, raj.wallet));
      session(maths, book(raj, bright, classroom1, 7, "19:00", "21:00", 0, List.of(), -19, raj.wallet));

      UUID p1 = session(physics, book(raj, star, meetingA, -5, "19:00", "20:30", 0, List.of(), -18, raj.wallet));
      attendance(p1, aisha, true);
      income(physics, 9000, at(-5, "20:35"), p1, aisha, raj);
      session(physics, book(raj, star, meetingA, 2, "19:00", "20:30", 0, List.of(), -18, raj.wallet));

      UUID e1 = session(english, book(lina, bright, meetingA, -6, "18:00", "19:30", 0, List.of(), -14, lina.wallet));
      attendance(e1, zoeStudent, true);
      attendance(e1, marcus, true);
      income(english, 22000, at(-6, "19:40"), e1, zoeStudent, lina);
      income(english, 22000, at(-6, "19:40"), e1, marcus, lina);
      session(english, book(lina, bright, meetingA, 1, "18:00", "19:30", 0, List.of(), -14, lina.wallet));

      // ===== Revenue share: 20% per centre, and one settled month =====
      UUID brightRule = shareRule(bright);
      UUID starRule = shareRule(star);
      settle(maths, brightRule, 48000, "paid", raj);
      settle(physics, starRule, 36000, "invoiced", raj);
      settle(english, brightRule, 44000, "pending", lina);

      insert("user_devices", row("user_id", ali.id, "platform", "web", "last_seen_at", at(-1, "09:00")));
    }

    // --- people ---------------------------------------------------------

    Org org(String name, String type, String uen, String billingEmail) {
      UUID id = insert("organisations", row("name", name, "org_type", type, "uen", uen, "billing_email", billingEmail, "created_at", created));
      return new Org(id, type.equals("company"), insert("wallets", row("org_id", id, "created_at", created)));
    }

    Person person(String name, String email, String phone, boolean platformAdmin) {
      UUID id = insert("users", row("full_name", name, "email", email, "phone", phone, "password_hash", passwords.encode(PASSWORD),
          "is_platform_admin", platformAdmin, "created_at", created, "updated_at", created));
      return new Person(id, name, insert("wallets", row("user_id", id, "created_at", created)));
    }

    UUID member(Person p, Org o, String role, UUID managerMembership) {
      int roleId = jdbc.sql("SELECT id FROM roles WHERE code = :code").param("code", role).query(Integer.class).single();
      return insert("org_memberships", row("org_id", o.id, "user_id", p.id, "role_id", roleId,
          "reports_to_membership_id", managerMembership, "joined_at", created));
    }

    // --- rooms and bookings ----------------------------------------------

    Room room(String name, int capacity, String seating, String seatPrefix, int dayRoom, int daySeat, int nightRoom, int nightSeat) {
      UUID id = insert("rooms", row("name", name, "capacity", capacity, "seating_mode", seating));
      Map<String, UUID> seats = new HashMap<>();
      for (int i = 1; seatPrefix != null && i <= capacity; i++) {
        seats.put(seatPrefix + i, insert("seats", row("room_id", id, "label", seatPrefix + i)));
      }
      rate(id, "company", "08:00", "18:00", "room_per_hour", dayRoom);
      rate(id, "company", "08:00", "18:00", "seat_per_hour", daySeat);
      rate(id, "tuition_centre", "18:00", "22:00", "room_per_hour", nightRoom);
      rate(id, "tuition_centre", "18:00", "22:00", "seat_per_hour", nightSeat);
      return new Room(id, name, dayRoom, daySeat, nightRoom, nightSeat, seats);
    }

    void rate(UUID roomId, String audience, String from, String to, String basis, int cents) {
      insert("room_rates", row("room_id", roomId, "audience", audience, "start_time", LocalTime.parse(from), "end_time", LocalTime.parse(to),
          "price_basis", basis, "price_cents", cents, "effective_from", ratesFrom));
    }

    /** seats = 0 books the whole room. Named seats are chosen seats; none = free sitting. */
    Booked book(Person who, Org org, Room room, int day, String from, String to, int seats, List<String> labels, int bookedOn, UUID payFrom) {
      OffsetDateTime start = at(day, from);
      OffsetDateTime end = at(day, to);
      int hourly = seats == 0 ? (org.company ? room.dayRoom : room.nightRoom) : (org.company ? room.daySeat : room.nightSeat);
      int minutes = (int) java.time.Duration.between(start, end).toMinutes();
      int cents = Math.toIntExact(Math.round(hourly * minutes / 60.0)) * Math.max(seats, 1);
      UUID id = UUID.randomUUID();
      // distinct times keep the history in order
      OffsetDateTime madeAt = at(bookedOn, "08:30").plusMinutes(bookingsSoFar++);
      UUID txn = ledger.post(new Ledger.Entry(payFrom, "room_booking", -cents, "booking", id, who.id, room.name + " booking", madeAt));
      boolean past = end.toInstant().isBefore(Instant.now());
      String period = "[" + start + "," + end + ")";
      insert("bookings", row("id", id, "room_id", room.id, "booked_by_user_id", who.id, "org_id", org.id,
          "scope", seats == 0 ? "whole_room" : "seats", "seat_count", seats == 0 ? null : seats, "period", period,
          "status", past ? "completed" : "confirmed", "price_cents", cents, "paid_from_wallet_id", payFrom,
          "wallet_transaction_id", txn, "created_at", madeAt));
      for (String label : labels) insertRow("booking_seats", row("booking_id", id, "seat_id", room.seats.get(label), "period", period));
      return new Booked(id, cents, past);
    }

    // --- money ------------------------------------------------------------

    void topup(UUID wallet, Person payer, int cents, OffsetDateTime when, String description) {
      UUID id = UUID.randomUUID();
      UUID txn = ledger.post(new Ledger.Entry(wallet, "topup", cents, "wallet_topup", id, payer.id, description, when));
      saveTopup(id, wallet, payer, cents, when, "succeeded", txn);
    }

    void failedTopup(Person payer, int cents, OffsetDateTime when) {
      saveTopup(UUID.randomUUID(), payer.wallet, payer, cents, when, "failed", null);
    }

    void saveTopup(UUID id, UUID wallet, Person payer, int cents, OffsetDateTime when, String status, UUID txn) {
      if (stripeCustomers.add(payer.id)) {
        insertRow("stripe_customers", row("user_id", payer.id, "stripe_customer_id", "cus_test_" + payer.id.toString().substring(0, 8)));
      }
      String shortId = id.toString().substring(0, 12);
      insert("wallet_topups", row("id", id, "wallet_id", wallet, "paid_by_user_id", payer.id, "amount_cents", cents,
          "stripe_payment_intent_id", "pi_test_" + shortId, "stripe_checkout_session_id", "cs_test_" + shortId,
          "status", status, "wallet_transaction_id", txn, "created_at", when, "completed_at", when));
    }

    Item item(String name, String sku, int cents, int stock) {
      return new Item(insert("pantry_items", row("name", name, "sku", sku, "price_cents", cents, "stock_qty", stock)), name, cents);
    }

    void pantry(Person who, OffsetDateTime when, Line... lines) {
      UUID id = UUID.randomUUID();
      int total = Arrays.stream(lines).mapToInt(l -> l.item.cents * l.qty).sum();
      String what = Arrays.stream(lines).map(l -> l.qty + "× " + l.item.name).collect(Collectors.joining(", "));
      UUID txn = ledger.post(new Ledger.Entry(who.wallet, "pantry_purchase", -total, "pantry_order", id, who.id, "Pantry: " + what, when));
      insert("pantry_orders", row("id", id, "user_id", who.id, "paid_from_wallet_id", who.wallet, "total_cents", total,
          "wallet_transaction_id", txn, "created_at", when));
      for (Line l : lines) {
        insertRow("pantry_order_items", row("order_id", id, "item_id", l.item.id, "qty", l.qty, "unit_price_cents", l.item.cents));
      }
    }

    // --- tuition ------------------------------------------------------------

    UUID student(Org o, String name, String guardian, UUID userId) {
      return insert("students", row("org_id", o.id, "full_name", name, "guardian_name", guardian,
          "guardian_phone", "+65 8000 " + (1000 + studentsSoFar++),
          "guardian_email", guardian.split(" ")[0].toLowerCase() + "@family.test", "user_id", userId, "created_at", created));
    }

    UUID classOf(Org o, Person teacher, String name, String subject, String format, String feeModel, int feeCents, UUID... students) {
      UUID id = insert("classes", row("org_id", o.id, "teacher_user_id", teacher.id, "name", name, "subject", subject,
          "class_format", format, "fee_model", feeModel, "fee_cents", feeCents));
      for (UUID s : students) insertRow("class_enrolments", row("class_id", id, "student_id", s, "enrolled_at", created));
      return id;
    }

    UUID session(UUID classId, Booked b) {
      return insert("class_sessions", row("class_id", classId, "booking_id", b.id, "status", b.past ? "held" : "scheduled"));
    }

    void attendance(UUID session, UUID student, boolean present) {
      insertRow("session_attendance", row("session_id", session, "student_id", student, "present", present));
    }

    void income(UUID classId, int cents, OffsetDateTime when, UUID session, UUID student, Person by) {
      insert("class_income", row("class_id", classId, "session_id", session, "student_id", student, "amount_cents", cents,
          "reported_by_user_id", by.id, "received_at", when));
    }

    UUID shareRule(Org o) {
      return insert("revenue_share_agreements", row("org_id", o.id, "share_bps", 2000, "effective_from", ratesFrom));
    }

    /** The month before the oldest income above, so no income sits in a month that is already settled. */
    void settle(UUID classId, UUID rule, int gross, String status, Person teacher) {
      YearMonth open = YearMonth.from(today.minusDays(7));
      YearMonth settled = open.minusMonths(1);
      income(classId, gross, on(settled.atDay(15), "21:00"), null, null, teacher);
      insert("revenue_share_settlements", row("class_id", classId, "agreement_id", rule, "period_start", settled.atDay(1),
          "period_end", settled.atEndOfMonth(), "gross_income_cents", gross, "share_bps", 2000,
          "share_amount_cents", gross / 5, "status", status, "created_at", on(open.atDay(1), "09:00")));
    }

    // --- helpers --------------------------------------------------------------

    OffsetDateTime at(int dayOffset, String time) {
      return on(today.plusDays(dayOffset), time);
    }

    OffsetDateTime on(LocalDate day, String time) {
      return day.atTime(LocalTime.parse(time)).atZone(SgTime.ZONE).toOffsetDateTime();
    }
  }

  private static Map<String, Object> row(Object... namesAndValues) {
    Map<String, Object> row = new LinkedHashMap<>();
    for (int i = 0; i < namesAndValues.length; i += 2) row.put((String) namesAndValues[i], namesAndValues[i + 1]);
    return row;
  }

  /** Inserts a row, making an id if it has none, and returns the id. */
  private UUID insert(String table, Map<String, Object> row) {
    UUID id = (UUID) row.computeIfAbsent("id", k -> UUID.randomUUID());
    insertRow(table, row);
    return id;
  }

  private void insertRow(String table, Map<String, Object> row) {
    row.values().removeIf(java.util.Objects::isNull); // left out = the column's default
    // enums and time ranges are written as text, so PostgreSQL has to be told their type
    String values = row.entrySet().stream()
        .map(e -> e.getValue() instanceof String ? "CAST(:" + e.getKey() + " AS " + type(table, e.getKey()) + ")" : ":" + e.getKey())
        .collect(Collectors.joining(", "));
    jdbc.sql("INSERT INTO " + table + " (" + String.join(", ", row.keySet()) + ") VALUES (" + values + ")").params(row).update();
  }

  private static String type(String table, String column) {
    return switch (column) {
      case "org_type", "seating_mode" -> column;
      case "audience" -> "org_type";
      case "scope" -> "booking_scope";
      case "period" -> "tstzrange";
      case "status" -> table.equals("bookings") ? "booking_status" : table.equals("wallet_topups") ? "topup_status" : "text";
      default -> "text";
    };
  }
}
