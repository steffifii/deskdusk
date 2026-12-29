package sg.deskdusk;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowableOfType;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.List;
import java.util.stream.Stream;
import javax.sql.DataSource;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;

/** The database itself refuses bad data, whatever the application code does. */
class SchemaTest {

  // SQLSTATE codes
  static final String OVERLAP = "23P01";
  static final String DUPLICATE = "23505";
  static final String CHECK = "23514";
  static final String FOREIGN_KEY = "23503";
  static final String APPEND_ONLY = "23001";

  static final String TEN = "[2027-02-01 10:00+08,2027-02-01 11:00+08)";
  static final String ELEVEN = "[2027-02-01 11:00+08,2027-02-01 12:00+08)";

  static final String ALI = id(1), MEI = id(2);
  static final String ACME = id(11), BETA = id(12), BRIGHT = id(13);
  static final String MEI_AT_ACME = id(21), MEI_AT_BETA = id(22);
  static final String WALLET = id(31), ROOM = id(41), SEAT = id(51), TOPUP = id(61), CLASS = id(71);
  static final String B1 = id(81), B2 = id(82), ORDER = id(91);

  static DataSource db;

  @BeforeAll
  static void migrateAndAddSomePeople() throws Exception {
    db = EmbeddedDatabase.connect(EmbeddedDatabase.create());
    Flyway.configure().dataSource(db).load().migrate();
    execute(db, """
        INSERT INTO users (id, full_name, email) VALUES (%s, 'Ali', 'ali@x.test'), (%s, 'Mei', 'mei@x.test');
        INSERT INTO organisations (id, name, org_type)
          VALUES (%s, 'Acme', 'company'), (%s, 'Beta', 'company'), (%s, 'Bright', 'tuition_centre');
        INSERT INTO org_memberships (id, org_id, user_id, role_id) VALUES (%s, %s, %s, 2), (%s, %s, %s, 2);
        """.formatted(ALI, MEI, ACME, BETA, BRIGHT, MEI_AT_ACME, ACME, MEI, MEI_AT_BETA, BETA, MEI) + """
        INSERT INTO wallets (id, user_id, balance_cents) VALUES (%s, %s, 5000);
        INSERT INTO rooms (id, name, capacity) VALUES (%s, 'Room A', 6);
        INSERT INTO seats (id, room_id, label) VALUES (%s, %s, 'A1');
        INSERT INTO wallet_topups (id, wallet_id, paid_by_user_id, amount_cents) VALUES (%s, %s, %s, 2000);
        INSERT INTO classes (id, org_id, teacher_user_id, name, class_format, fee_model, fee_cents)
          VALUES (%s, %s, %s, 'Maths', 'group', 'monthly', 100);
        """.formatted(WALLET, ALI, ROOM, SEAT, ROOM, TOPUP, WALLET, ALI, CLASS, BRIGHT, MEI));
  }

  static Stream<Arguments> badData() {
    return Stream.of(
        // double bookings
        bad("two whole-room bookings overlap", OVERLAP, room(B1, TEN), room(B2, TEN)),
        bad("the same seat is booked twice", OVERLAP, seats(B1, TEN, 1), seats(B2, TEN, 1), seat(B1, TEN), seat(B2, TEN)),
        bad("a whole room and seats overlap", OVERLAP, room(B1, TEN), seats(B2, TEN, 2)),
        bad("seats and then the whole room overlap", OVERLAP, seats(B1, TEN, 2), room(B2, TEN)),
        bad("a booking with an empty time", CHECK, room(B1, "empty")),
        bad("a booking with no end", CHECK, room(B1, "[2027-02-01 10:00+08,)")),
        bad("a booking that ends at infinity", CHECK, room(B1, "[2027-02-01 10:00+08,infinity)")),
        bad("the same booking request sent twice", DUPLICATE,
            room(B1, TEN), room(B2, ELEVEN), "UPDATE bookings SET client_request_id = " + id(99)),
        // money
        bad("a balance below zero", CHECK, "UPDATE wallets SET balance_cents = -1"),
        bad("one top-up credited twice", DUPLICATE, txn("topup", 2000, "wallet_topup", TOPUP), txn("topup", 2000, "wallet_topup", TOPUP)),
        bad("one booking refunded twice", DUPLICATE, txn("refund", 4000, "booking", B1), txn("refund", 4000, "booking", B1)),
        bad("one order paid twice", DUPLICATE, txn("pantry_purchase", -500, "pantry_order", ORDER), txn("pantry_purchase", -500, "pantry_order", ORDER)),
        bad("a purchase that adds money", CHECK, txn("pantry_purchase", 500, "pantry_order", ORDER)),
        bad("a top-up that takes money", CHECK, txn("topup", -2000, "wallet_topup", TOPUP)),
        bad("a refund that doesn't say what for", CHECK,
            "INSERT INTO wallet_transactions (wallet_id, txn_type, amount_cents, balance_after_cents) VALUES (%s, 'refund', 100, 100)".formatted(WALLET)),
        bad("a top-up marked paid without a ledger row", CHECK, "UPDATE wallet_topups SET status = 'succeeded'"),
        bad("the same pantry request sent twice", DUPLICATE, order(id(99)), order(id(99))),
        // history can't be rewritten
        bad("editing the ledger", APPEND_ONLY, txn("topup", 2000, "wallet_topup", TOPUP), "UPDATE wallet_transactions SET amount_cents = 1"),
        bad("deleting from the ledger", APPEND_ONLY, txn("topup", 2000, "wallet_topup", TOPUP), "DELETE FROM wallet_transactions"),
        bad("emptying the ledger", APPEND_ONLY, "TRUNCATE wallet_transactions CASCADE"),
        bad("deleting audit history", APPEND_ONLY, "INSERT INTO audit_log (action, entity_type) VALUES ('a', 'b')", "DELETE FROM audit_log"),
        // refunds
        bad("two open refund requests", DUPLICATE, room(B1, TEN), refund("pending", null), refund("pending", null)),
        bad("a request after one was approved", DUPLICATE, room(B1, TEN), refund("approved", 4000), refund("pending", null)),
        bad("a refund above what was requested", CHECK, room(B1, TEN), refund("approved", 9000)),
        // revenue share
        bad("two centre rules at once", OVERLAP, rule("2027-01-01", null, "NULL", "NULL"), rule("2027-01-01", null, "NULL", "NULL")),
        bad("a class rule inside another", OVERLAP, rule("2027-01-01", null, "NULL", CLASS), rule("2027-03-01", "2027-04-01", "NULL", CLASS)),
        bad("a rule for a teacher and a class", CHECK, rule("2027-01-01", null, MEI, CLASS)),
        bad("a rule that ends before it starts", null, rule("2027-02-01", "2027-01-01", "NULL", "NULL")),
        bad("income voided by nobody", CHECK, income(), "UPDATE class_income SET voided_at = now()"),
        // people
        bad("an employee with a manager at another company", FOREIGN_KEY, employee(ACME, MEI_AT_BETA)),
        bad("someone who is their own manager", CHECK,
            "UPDATE org_memberships SET reports_to_membership_id = id WHERE id = " + MEI_AT_ACME),
        bad("two student records for one login", DUPLICATE, student(ALI), student(ALI)));
  }

  @ParameterizedTest(name = "{0}")
  @MethodSource("badData")
  void refuses(String name, String sqlState, List<String> statements) {
    String last = statements.getLast();
    SQLException e = catchThrowableOfType(SQLException.class, () -> inRolledBackTransaction(statements, last));
    assertThat((Throwable) e).as(name).isNotNull();
    if (sqlState != null) assertThat(e.getSQLState()).isEqualTo(sqlState);
  }

  static Stream<Arguments> goodData() {
    return Stream.of(
        good("back-to-back bookings", room(B1, TEN), room(B2, ELEVEN)),
        good("two seat bookings share a room", seats(B1, TEN, 2), seats(B2, TEN, 2)),
        good("booking again after a cancellation", room(B1, TEN), "UPDATE bookings SET status = 'cancelled'", seats(B2, TEN, 2)),
        good("bookings without a request id", room(B1, TEN), room(B2, ELEVEN)),
        good("pay for a booking, then refund it once", txn("room_booking", -4000, "booking", B1), txn("refund", 4000, "booking", B1)),
        good("corrections both ways", adjustment(500), adjustment(-500)),
        good("asking again after a rejection", room(B1, TEN), refund("rejected", 0), refund("pending", null)),
        good("a new % closes the old rule",
            rule("2026-01-01", null, "NULL", "NULL"),
            "UPDATE revenue_share_agreements SET effective_to = '2027-01-31'",
            rule("2027-02-01", null, "NULL", "NULL")),
        good("centre, teacher and class rules together",
            rule("2027-01-01", null, "NULL", "NULL"), rule("2027-01-01", null, MEI, "NULL"), rule("2027-01-01", null, "NULL", CLASS)),
        good("voiding a wrong income entry", income(), "UPDATE class_income SET voided_at = now(), voided_by_user_id = " + MEI),
        good("an employee with a manager in the same company", employee(ACME, MEI_AT_ACME)),
        good("students without a login", student("NULL"), student("NULL")));
  }

  @ParameterizedTest(name = "{0}")
  @MethodSource("goodData")
  void accepts(String name, List<String> statements) throws SQLException {
    inRolledBackTransaction(statements, null);
  }

  /** Neon and a normal local setup don't give the app a super-user account. */
  @Test
  void migrationsRunAsAnOrdinaryDatabaseOwner() throws Exception {
    String name = EmbeddedDatabase.create();
    execute(db, "CREATE ROLE ordinary_owner LOGIN");
    execute(db, "ALTER DATABASE " + name + " OWNER TO ordinary_owner");
    DataSource asOwner = EmbeddedDatabase.connect(name, "ordinary_owner");
    assertThat(Flyway.configure().dataSource(asOwner).load().migrate().migrationsExecuted).isEqualTo(2);
  }

  /** deskdusk_schema.sql is the readable copy; the migrations are what runs. They must build the same database. */
  @Test
  void schemaFileMatchesTheMigrations() throws Exception {
    DataSource reference = EmbeddedDatabase.connect(EmbeddedDatabase.create());
    execute(reference, Files.readString(Path.of("..", "deskdusk_schema.sql")));
    assertThat(describe(db)).hasSizeGreaterThan(200).containsExactlyElementsOf(describe(reference));
  }

  private static List<String> describe(DataSource source) throws SQLException {
    String sql = """
        SELECT 'column ' || table_name || '.' || column_name || ' ' || udt_name || ' ' || is_nullable
               || ' ' || coalesce(column_default, '') || ' ' || is_identity AS line
          FROM information_schema.columns WHERE table_schema = 'public'
        UNION ALL
        SELECT 'constraint ' || conrelid::regclass || ' ' || conname || ' ' || pg_get_constraintdef(oid)
          FROM pg_constraint WHERE connamespace = 'public'::regnamespace
        UNION ALL
        SELECT 'index ' || tablename || ' ' || indexdef FROM pg_indexes WHERE schemaname = 'public'
        UNION ALL
        SELECT 'trigger ' || pg_get_triggerdef(oid) FROM pg_trigger WHERE NOT tgisinternal
        UNION ALL
        SELECT 'enum ' || enumtypid::regtype || ' ' || enumsortorder || ' ' || enumlabel FROM pg_enum
        ORDER BY 1""";
    List<String> lines = new ArrayList<>();
    try (var c = source.getConnection(); var rs = c.createStatement().executeQuery(sql)) {
      while (rs.next()) if (!rs.getString(1).contains("flyway_schema_history")) lines.add(rs.getString(1));
    }
    return lines;
  }

  // --- helpers --------------------------------------------------------

  /** Runs everything, then undoes it. When mustFail is given, only that last statement may fail. */
  private static void inRolledBackTransaction(List<String> statements, String mustFail) throws SQLException {
    try (Connection c = db.getConnection(); var st = c.createStatement()) {
      c.setAutoCommit(false);
      try {
        for (int i = 0; i < statements.size(); i++) {
          boolean last = i == statements.size() - 1;
          try {
            st.execute(statements.get(i));
          } catch (SQLException e) {
            if (mustFail == null || last) throw e;
            throw new AssertionError("Setup failed before the interesting part: " + statements.get(i), e);
          }
        }
      } finally {
        c.rollback();
      }
    }
  }

  private static void execute(DataSource source, String sql) throws SQLException {
    try (var c = source.getConnection(); var st = c.createStatement()) {
      st.execute(sql);
    }
  }

  private static Arguments bad(String name, String sqlState, String... statements) {
    return Arguments.of(name, sqlState, List.of(statements));
  }

  private static Arguments good(String name, String... statements) {
    return Arguments.of(name, List.of(statements));
  }

  private static String id(int n) {
    return "'00000000-0000-0000-0000-%012d'".formatted(n);
  }

  private static String room(String id, String period) {
    return booking(id, "whole_room", period, "NULL");
  }

  private static String seats(String id, String period, int count) {
    return booking(id, "seats", period, String.valueOf(count));
  }

  private static String booking(String id, String scope, String period, String seatCount) {
    return """
        INSERT INTO bookings (id, room_id, booked_by_user_id, org_id, scope, seat_count, period, status, price_cents)
        VALUES (%s, %s, %s, %s, '%s', %s, '%s', 'confirmed', 4000)""".formatted(id, ROOM, ALI, ACME, scope, seatCount, period);
  }

  private static String seat(String bookingId, String period) {
    return "INSERT INTO booking_seats (booking_id, seat_id, period) VALUES (%s, %s, '%s')".formatted(bookingId, SEAT, period);
  }

  private static String txn(String type, int cents, String referenceType, String referenceId) {
    return """
        INSERT INTO wallet_transactions (wallet_id, txn_type, amount_cents, balance_after_cents, reference_type, reference_id)
        VALUES (%s, '%s', %d, 5000, '%s', %s)""".formatted(WALLET, type, cents, referenceType, referenceId);
  }

  private static String adjustment(int cents) {
    return "INSERT INTO wallet_transactions (wallet_id, txn_type, amount_cents, balance_after_cents) VALUES (%s, 'adjustment', %d, 5000)"
        .formatted(WALLET, cents);
  }

  private static String order(String requestId) {
    return "INSERT INTO pantry_orders (user_id, paid_from_wallet_id, total_cents, client_request_id) VALUES (%s, %s, 180, %s)"
        .formatted(ALI, WALLET, requestId);
  }

  private static String refund(String status, Integer approvedCents) {
    return """
        INSERT INTO refund_requests (booking_id, requested_by_user_id, requested_cents, approved_cents, status)
        VALUES (%s, %s, 4000, %s, '%s')""".formatted(B1, ALI, approvedCents, status);
  }

  private static String rule(String from, String to, String teacher, String classId) {
    return """
        INSERT INTO revenue_share_agreements (org_id, teacher_user_id, class_id, share_bps, effective_from, effective_to)
        VALUES (%s, %s, %s, 2000, '%s', %s)""".formatted(BRIGHT, teacher, classId, from, to == null ? "NULL" : "'" + to + "'");
  }

  private static String income() {
    return "INSERT INTO class_income (class_id, amount_cents, reported_by_user_id) VALUES (%s, 8000, %s)".formatted(CLASS, MEI);
  }

  private static String employee(String orgId, String managerMembershipId) {
    return "INSERT INTO org_memberships (org_id, user_id, role_id, reports_to_membership_id) VALUES (%s, %s, 1, %s)"
        .formatted(orgId, ALI, managerMembershipId);
  }

  private static String student(String userId) {
    return "INSERT INTO students (org_id, full_name, user_id) VALUES (%s, 'Zoe', %s)".formatted(BRIGHT, userId);
  }
}
