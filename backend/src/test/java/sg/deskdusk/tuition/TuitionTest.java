package sg.deskdusk.tuition;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.LocalDate;
import java.time.YearMonth;
import java.time.format.DateTimeFormatter;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import sg.deskdusk.MoneyTest;
import sg.deskdusk.common.SgTime;
import tools.jackson.databind.JsonNode;

/** Classes, sessions, income, revenue share and settlements, always kept apart per centre. */
class TuitionTest extends MoneyTest {

  final LocalDate today = SgTime.today();
  final YearMonth thisMonth = YearMonth.from(today), lastMonth = thisMonth.minusMonths(1);
  Person grace;
  UUID maths, tim, tia;

  @BeforeEach
  void aCentreWithAClass() {
    // settling covers every centre, so other tests' income must not be waiting
    jdbc.sql("UPDATE class_income SET voided_at = now(), voided_by_user_id = (SELECT id FROM users LIMIT 1) WHERE voided_at IS NULL").update();
    grace = person("Grace", centre, "centre_admin");
    maths = classFor(centre, raj, "Maths");
    tim = student(centre, "Tim", null);
    tia = student(centre, "Tia", null);
    enrol(maths, tim);
    enrol(maths, tia);
  }

  // --- which rule applies -----------------------------------------------------

  @Test
  void classBeatsTeacherBeatsCentre() {
    rule(centre, null, null, 2000, "2020-01-01");
    LocalDate day = lastMonth.atDay(10);
    income(maths, 10000, day);
    assertThat(share(maths, lastMonth)).isEqualTo("10000 x 2000 = 2000 unsettled");
    rule(centre, raj.id(), null, 1500, "2020-01-01");
    assertThat(share(maths, lastMonth)).isEqualTo("10000 x 1500 = 1500 unsettled");
    rule(centre, null, maths, 500, "2020-01-01");
    assertThat(share(maths, lastMonth)).isEqualTo("10000 x 500 = 500 unsettled");
    // a rule for someone else's class changes nothing here
    Person lina = person("Lina", centre, "teacher");
    UUID english = classFor(centre, lina, "English");
    income(english, 10000, day);
    assertThat(share(english, lastMonth)).isEqualTo("10000 x 2000 = 2000 unsettled");
  }

  @Test
  void aNewPercentageOnlyCountsFromItsDate() {
    rule(centre, null, null, 2000, "2020-01-01");
    LocalDate change = lastMonth.atDay(15);
    rule(centre, null, null, 3000, change.toString());
    income(maths, 10000, change.minusDays(1));
    income(maths, 10000, change);
    assertThat(share(maths, lastMonth)).as("no single % this month").isEqualTo("20000 x null = 5000 unsettled");
    // settled with the average, and unmoved by later changes
    assertThat(settle(lastMonth).status()).isEqualTo(201);
    assertThat(share(maths, lastMonth)).isEqualTo("20000 x 2500 = 5000 pending");
    rule(centre, null, maths, 9000, "2020-01-01");
    assertThat(share(maths, lastMonth)).isEqualTo("20000 x 2500 = 5000 pending");
  }

  @Test
  void eachPaymentsShareIsRoundedToACent() {
    rule(centre, null, null, 1250, "2020-01-01");
    income(maths, 4, lastMonth.atDay(2)); // 0.5 cents
    income(maths, 3, lastMonth.atDay(3)); // 0.375 cents
    assertThat(share(maths, lastMonth)).isEqualTo("7 x 1250 = 1 unsettled");
  }

  @Test
  void singaporeDatesDecideTheMonthAndTheRule() {
    rule(centre, null, null, 2000, "2020-01-01");
    rule(centre, null, null, 3000, thisMonth.atDay(1).toString());
    // half past midnight on the 1st in Singapore is still the previous month in UTC
    insertIncome(maths, 10000, thisMonth.atDay(1) + "T00:30:00+08:00");
    insertIncome(maths, 10000, lastMonth.atEndOfMonth() + "T23:30:00+08:00");
    assertThat(share(maths, thisMonth)).isEqualTo("10000 x 3000 = 3000 open");
    assertThat(share(maths, lastMonth)).isEqualTo("10000 x 2000 = 2000 unsettled");
  }

  @Test
  void addingAndRemovingRules() {
    UUID first = ruleId(rule(centre, null, null, 2000, "2020-01-01"));
    refused(rule(centre, null, null, 1000, "2020-01-01"), 409, "bad_request", "There is already a rule for this starting on that date.");
    refused(rule(centre, null, null, 10001, "2021-01-01"), 422, "bad_request", "The share must be between 0% and 100%.");
    refused(rule(acme, null, null, 1000, "2021-01-01"), 422, "bad_request", "Pick a tuition centre.");
    refused(rule(centre, ali.id(), null, 1000, "2021-01-01"), 422, "bad_request", "That teacher doesn't teach at this centre.");
    refused(rule(centre, null, classFor(org("tuition_centre"), raj, "Elsewhere"), 1000, "2021-01-01"), 422, "bad_request", "That class is not at this centre.");
    UUID later = ruleId(rule(centre, null, null, 3000, today.plusDays(10).toString()));
    // one in between
    rule(centre, null, null, 2500, today.plusDays(5).toString());
    assertThat(periods()).isEqualTo("2000 2020-01-01..%s, 2500 %s..%s, 3000 %s..null".formatted(
        today.plusDays(4), today.plusDays(5), today.plusDays(9), today.plusDays(10)));
    assertThat(send("DELETE", "/api/admin/agreements/" + later, sam.token(), null).status()).isEqualTo(204);
    assertThat(periods()).as("the one before carries on").isEqualTo("2000 2020-01-01..%s, 2500 %s..null".formatted(today.plusDays(4), today.plusDays(5)));
    refused(send("DELETE", "/api/admin/agreements/" + first, sam.token(), null), 409, "bad_request", "This rule has already started. Add a new rule with a later date instead.");
    for (Person who : List.of(raj, grace, ali)) {
      assertThat(post("/api/admin/agreements", who.token(), Map.of("orgId", centre, "shareBps", 0, "effectiveFrom", "2022-01-01")).status()).isEqualTo(403);
    }
    assertThat(audited("revenue_share_agreement.created", ruleId(rule(centre, raj.id(), null, 100, "2020-01-01")))).isEqualTo(1);
  }

  // --- income -------------------------------------------------------------------

  @Test
  void aTeacherReportsIncomeForTheirOwnClassOnly() {
    Reply reported = report(raj, centre, Map.of("classId", maths, "amountCents", 4000, "receivedOn", today, "studentId", tim));
    assertThat(reported.status()).isEqualTo(201);
    assertThat(reported.body().path("studentName").asString()).isEqualTo("Tim");
    refused(report(raj, centre, Map.of("classId", maths, "amountCents", 0, "receivedOn", today)), 422, "bad_request", "Enter an amount above S$0.");
    refused(report(raj, centre, Map.of("classId", maths, "amountCents", 1)), 422, "bad_request", "Pick the date you were paid.");
    refused(report(raj, centre, Map.of("classId", maths, "amountCents", 1, "receivedOn", today.plusDays(1))), 422, "bad_request", "The date can't be in the future.");
    refused(report(raj, centre, Map.of("classId", maths, "amountCents", 1, "receivedOn", today, "studentId", student(centre, "Other", null))), 422,
        "bad_request", "That student is not in this class.");
    refused(report(raj, centre, Map.of("classId", maths, "amountCents", 1, "receivedOn", today, "sessionId", UUID.randomUUID())), 422,
        "bad_request", "That session is not part of this class.");
    Person lina = person("Lina", centre, "teacher");
    refused(report(lina, centre, Map.of("classId", maths, "amountCents", 1, "receivedOn", today)), 403, "forbidden", "That class is not yours at this centre.");
    assertThat(report(grace, centre, Map.of("classId", maths, "amountCents", 1, "receivedOn", today)).status()).isEqualTo(403);
    assertThat(get("/api/centres/" + centre + "/my/income", raj.token()).body().size()).isEqualTo(1);
    assertThat(get("/api/centres/" + centre + "/my/income", lina.token()).body().size()).isZero();
  }

  @Test
  void aSettledMonthIsFinal() {
    rule(centre, null, null, 2000, "2020-01-01");
    UUID entry = income(maths, 10000, lastMonth.atDay(5));
    settle(lastMonth);
    String month = lastMonth.format(DateTimeFormatter.ofPattern("MMM yyyy", Locale.ENGLISH));
    refused(report(raj, centre, Map.of("classId", maths, "amountCents", 1, "receivedOn", lastMonth.atDay(20))), 409, "month_settled",
        month + " is already settled for this class. Please report this payment in the current month, using today's date.");
    refused(voidIncome(raj, entry), 409, "month_settled", month + " is already settled for this class. This entry can't be removed any more.");
    assertThat(report(raj, centre, Map.of("classId", maths, "amountCents", 1, "receivedOn", today)).status()).isEqualTo(201);
    // another class wasn't settled, so it can still report
    assertThat(report(raj, centre, Map.of("classId", classFor(centre, raj, "New"), "amountCents", 1, "receivedOn", lastMonth.atDay(20))).status()).isEqualTo(201);
  }

  @Test
  void aWrongEntryIsVoidedAndStopsCounting() {
    rule(centre, null, null, 2000, "2020-01-01");
    UUID wrong = income(maths, 90000, today);
    income(maths, 1000, today);
    Person lina = person("Lina", centre, "teacher");
    assertThat(voidIncome(lina, wrong).status()).isEqualTo(403);
    assertThat(voidIncome(raj, wrong).body().path("voidedAt").isNull()).isFalse();
    refused(voidIncome(raj, wrong), 409, "bad_request", "This entry was already removed.");
    assertThat(share(maths, thisMonth)).isEqualTo("1000 x 2000 = 200 open");
    assertThat(get("/api/centres/" + centre + "/my/income", raj.token()).body().size()).as("still in the history").isEqualTo(2);
    assertThat(audited("class_income.voided", wrong)).isEqualTo(1);
  }

  @Test
  void switchingAClassOffKeepsItsIncomeVisible() {
    rule(centre, null, null, 2000, "2020-01-01");
    UUID entry = income(maths, 10000, today);
    assertThat(changeClass(maths, Map.of("isActive", false)).status()).isEqualTo(200);
    assertThat(get("/api/centres/" + centre + "/my/classes", raj.token()).body().size()).isZero();
    assertThat(get("/api/centres/" + centre + "/my/income", raj.token()).body().size()).isEqualTo(1);
    assertThat(share(maths, thisMonth)).isEqualTo("10000 x 2000 = 2000 open");
    assertThat(overview().path("revenue").size()).isEqualTo(1);
    assertThat(voidIncome(raj, entry).status()).isEqualTo(200);
  }

  // --- settlements -----------------------------------------------------------------

  @Test
  void settlingAMonth() {
    rule(centre, null, null, 2000, "2020-01-01");
    income(maths, 10000, lastMonth.atDay(5));
    refused(settle(thisMonth), 422, "bad_request", "You can only settle months that have ended.");
    refused(post("/api/admin/settlements", sam.token(), Map.of("month", "soon")), 422, "bad_request", "Pick a month like 2026-12.");
    assertThat(post("/api/admin/settlements", grace.token(), Map.of("month", lastMonth.toString())).status()).isEqualTo(403);
    assertThat(settle(lastMonth).body().path("created").asInt()).isEqualTo(1);
    refused(settle(lastMonth), 409, "bad_request", "Nothing left to settle for that month.");
    UUID id = jdbc.sql("SELECT id FROM revenue_share_settlements WHERE class_id = :c").param("c", maths).query(UUID.class).single();
    assertThat(move(id, "invoiced").status()).isEqualTo(204);
    refused(move(id, "invoiced"), 409, "bad_request", "This settlement is already invoiced.");
    assertThat(move(id, "paid").status()).isEqualTo(204);
    refused(move(id, "invoiced"), 409, "bad_request", "This settlement is already paid.");
    refused(move(id, "pending"), 422, "bad_request", "Choose invoiced or paid.");
    assertThat(audited("settlement.created", id) + audited("settlement.invoiced", id) + audited("settlement.paid", id)).isEqualTo(3);
  }

  @Test
  void withoutARuleNothingIsSettled() {
    income(maths, 10000, lastMonth.atDay(5));
    refused(settle(lastMonth), 409, "bad_request", "Maths has no revenue share rule for " + lastMonth + ".");
    assertThat(jdbc.sql("SELECT count(*) FROM revenue_share_settlements WHERE class_id = :c").param("c", maths).query(Long.class).single()).isZero();
  }

  /** Whatever the order, every accepted payment must be in the settlement, and none may slip in after it. */
  @Test
  void reportingWhileTheMonthIsBeingSettledLosesNothing() {
    rule(centre, null, null, 2000, "2020-01-01");
    income(maths, 1000, lastMonth.atDay(1));
    List<Reply> replies = together(24, i -> i % 6 == 5 ? settle(lastMonth)
        : report(raj, centre, Map.of("classId", maths, "amountCents", 1000, "receivedOn", lastMonth.atDay(20))));
    assertThat(replies).allMatch(r -> r.status() == 201 || r.status() == 409);
    long saved = jdbc.sql("SELECT sum(amount_cents) FROM class_income WHERE class_id = :c").param("c", maths).query(Long.class).single();
    assertThat(jdbc.sql("SELECT gross_income_cents FROM revenue_share_settlements WHERE class_id = :c").param("c", maths).query(Long.class).single()).isEqualTo(saved);
  }

  // --- sessions -----------------------------------------------------------------------

  @Test
  void bookingARoomForAClass() {
    give(raj.wallet(), 20000);
    UUID room = room("both", 6);
    var body = with(wholeRoom(centre, room, "19:00", "20:00"), "classId", maths, "clientRequestId", UUID.randomUUID());
    Reply booked = post("/api/centres/" + centre + "/my/sessions", raj.token(), body);
    assertThat(booked.status()).as(booked.body().toString()).isEqualTo(201);
    assertThat(booked.body().path("booking").path("priceCents").asLong()).isEqualTo(3500);
    assertThat(booked.body().path("students").size()).isEqualTo(2);
    assertThat(get("/api/wallets/me/transactions", raj.token()).body().get(0).path("description").asString()).isEqualTo("Room for Maths");
    // sent again: same session, paid once
    assertThat(post("/api/centres/" + centre + "/my/sessions", raj.token(), body).body().path("session")).isEqualTo(booked.body().path("session"));
    assertThat(balance(raj.wallet())).isEqualTo(16500);
    assertThat(post("/api/centres/" + centre + "/my/sessions", raj.token(), with(body, "classId", classFor(centre, raj, "Two"))).code()).isEqualTo("duplicate_request");
    var mine = get("/api/centres/" + centre + "/my/classes", raj.token()).body().valueStream().filter(c -> c.path("name").asString().equals("Maths")).findFirst().orElseThrow();
    assertThat(mine.path("upcomingSessionCount").asInt()).isEqualTo(1);
    assertThat(mine.path("nextSession").path("roomName").asString()).isEqualTo(roomName(room));
    // not someone else's class, and no session is left behind when the money runs out
    Person lina = person("Lina", centre, "teacher");
    assertThat(post("/api/centres/" + centre + "/my/sessions", lina.token(), body).status()).isEqualTo(403);
    UUID english = classFor(centre, lina, "English");
    assertThat(post("/api/centres/" + centre + "/my/sessions", lina.token(), with(wholeRoom(centre, room, "20:00", "21:00"), "classId", english)).status()).isEqualTo(402);
    assertThat(get("/api/centres/" + centre + "/my/sessions", lina.token()).body().size()).isZero();
  }

  @Test
  void attendance() {
    give(raj.wallet(), 20000);
    Reply booked = post("/api/centres/" + centre + "/my/sessions", raj.token(), with(wholeRoom(centre, room("both", 6), "19:00", "20:00"), "classId", maths));
    String path = "/api/centres/" + centre + "/my/sessions/" + booked.body().path("session").path("id").asString() + "/attendance";
    var marks = Map.of("entries", List.of(Map.of("studentId", tim, "present", true), Map.of("studentId", tia, "present", false)));
    refused(send("PUT", path, raj.token(), marks), 409, "bad_request", "You can take attendance once the class has started.");
    jdbc.sql("UPDATE bookings SET period = tstzrange(now() - interval '1 hour', now() + interval '1 hour') WHERE id = CAST(:b AS uuid)")
        .param("b", booked.body().path("booking").path("id").asString()).update();
    Reply taken = send("PUT", path, raj.token(), marks);
    assertThat(taken.body().path("session").path("status").asString()).isEqualTo("held");
    assertThat(taken.body().path("attendance").size()).isEqualTo(2);
    // corrected
    assertThat(send("PUT", path, raj.token(), Map.of("entries", List.of(Map.of("studentId", tia, "present", true)))).body().path("attendance").valueStream()
        .allMatch(a -> a.path("present").asBoolean())).isTrue();
    refused(send("PUT", path, raj.token(), Map.of("entries", List.of(Map.of("studentId", student(centre, "New", null), "present", true)))), 422, "bad_request",
        "A student is not in this class.");
    assertThat(send("PUT", path, person("Lina", centre, "teacher").token(), marks).status()).isEqualTo(403);
  }

  @Test
  void aStudentSeesOnlyTheirOwnTimetable() {
    Person zoe = person("Zoe", centre, "student");
    UUID record = student(centre, "Zoe", zoe.id());
    UUID other = classFor(centre, raj, "Not hers");
    enrol(maths, record);
    enrol(other, tim);
    give(raj.wallet(), 20000);
    UUID room = room("both", 6);
    post("/api/centres/" + centre + "/my/sessions", raj.token(), with(wholeRoom(centre, room, "19:00", "20:00"), "classId", maths));
    post("/api/centres/" + centre + "/my/sessions", raj.token(), with(wholeRoom(centre, room, "20:00", "21:00"), "classId", other));
    var mine = get("/api/centres/" + centre + "/my/timetable", zoe.token()).body();
    assertThat(mine.path("classes").size()).isEqualTo(1);
    assertThat(mine.path("classes").get(0).path("classmates").asInt()).isEqualTo(2);
    assertThat(mine.path("classes").get(0).path("nextSession").path("roomName").asString()).isEqualTo(roomName(room));
    assertThat(mine.path("sessions").size()).isEqualTo(1);
    assertThat(mine.toString()).doesNotContain("Tim").doesNotContain("Cents");
    assertThat(get("/api/centres/" + centre + "/overview", zoe.token()).status()).isEqualTo(403);
    assertThat(get("/api/centres/" + centre + "/my/timetable", raj.token()).status()).isEqualTo(403);
  }

  // --- centres are kept apart -----------------------------------------------------------

  @Test
  void aTeacherAtTwoCentresSeesOneAtATime() {
    UUID star = org("tuition_centre");
    join(raj.id(), star, "teacher");
    UUID physics = classFor(star, raj, "Physics");
    rule(centre, null, null, 2000, "2020-01-01");
    rule(star, null, null, 1000, "2020-01-01");
    income(maths, 10000, today);
    insertIncome(physics, 50000, today + "T00:01:00+08:00");
    for (String page : List.of("classes", "income", "revenue-share")) {
      var here = get("/api/centres/" + centre + "/my/" + page, raj.token()).body();
      assertThat(here.size()).as(page).isEqualTo(1);
      assertThat(here.toString()).contains("Maths").doesNotContain("Physics");
    }
    assertThat(get("/api/centres/" + star + "/my/revenue-share", raj.token()).body().get(0).path("shareAmountCents").asLong()).isEqualTo(5000);
    refused(report(raj, star, Map.of("classId", maths, "amountCents", 1, "receivedOn", today)), 403, "forbidden", "That class is not yours at this centre.");
    // Grace runs one centre and can't see or touch the other
    assertThat(get("/api/centres/" + star + "/overview", grace.token()).status()).isEqualTo(403);
    assertThat(overview().toString()).contains("Maths").doesNotContain("Physics");
    assertThat(send("PATCH", "/api/centres/" + centre + "/classes/" + physics, grace.token(), Map.of("name", "Mine now")).status()).isEqualTo(404);
    assertThat(send("PATCH", "/api/centres/" + centre + "/students/" + student(star, "Star student", null), grace.token(), Map.of("fullName", "x")).status()).isEqualTo(404);
  }

  // --- the centre admin's work --------------------------------------------------------------

  @Test
  void addingStudentsAndClasses() {
    Reply added = post("/api/centres/" + centre + "/students", grace.token(), Map.of("fullName", " Noor ", "guardianPhone", "+65 9000 0000"));
    assertThat(added.status()).isEqualTo(201);
    assertThat(added.body().path("fullName").asString()).isEqualTo("Noor");
    UUID noor = UUID.fromString(added.body().path("id").asString());
    refused(post("/api/centres/" + centre + "/students", grace.token(), Map.of("fullName", " ")), 422, "bad_request", "Enter the student's name.");
    var form = Map.of("teacherUserId", raj.id(), "name", "Chemistry", "classFormat", "one_to_one", "feeModel", "monthly", "feeCents", 30000);
    Reply made = post("/api/centres/" + centre + "/classes", grace.token(), form);
    assertThat(made.status()).as(made.body().toString()).isEqualTo(201);
    UUID chemistry = UUID.fromString(made.body().path("id").asString());
    assertThat(students(chemistry, noor).body().path("students").get(0).path("fullName").asString()).isEqualTo("Noor");
    refused(students(chemistry, noor, tim), 422, "bad_request", "A 1-to-1 class can only have one student.");
    refused(students(maths, student(org("tuition_centre"), "Elsewhere", null)), 422, "bad_request", "That student isn't at this centre.");
    refused(post("/api/centres/" + centre + "/classes", grace.token(), with(new HashMap<>(form), "teacherUserId", ali.id())), 422, "bad_request", "That teacher doesn't teach at this centre.");
    refused(post("/api/centres/" + centre + "/classes", grace.token(), with(new HashMap<>(form), "feeCents", -5)), 422, "bad_request", "Enter a valid fee.");
    assertThat(post("/api/centres/" + centre + "/classes", raj.token(), form).status()).as("teachers can't").isEqualTo(403);
    assertThat(audited("class.created", chemistry) + audited("class.students_changed", chemistry) + audited("student.created", noor)).isEqualTo(3);
  }

  @Test
  void aClassKeepsItsTeacherOnceItHasIncomeOrSessions() {
    Person lina = person("Lina", centre, "teacher");
    UUID fresh = classFor(centre, raj, "Fresh");
    assertThat(changeClass(fresh, Map.of("teacherUserId", lina.id())).body().path("teacherName").asString()).isEqualTo("Lina");
    income(maths, 1000, today);
    refused(changeClass(maths, Map.of("teacherUserId", lina.id())), 409, "bad_request",
        "This class already has sessions or income, so its teacher can't change. Create a new class instead.");
    assertThat(changeClass(maths, Map.of("name", "Maths 2", "feeCents", 5000)).body().path("name").asString()).isEqualTo("Maths 2");
  }

  @Test
  void aStudentWhoLeavesIsTakenOutOfClassesAndCannotOpenTheCentre() {
    Person zoe = person("Zoe", centre, "student");
    UUID record = student(centre, "Zoe", zoe.id());
    enrol(maths, record);
    Reply left = send("PATCH", "/api/centres/" + centre + "/students/" + record, grace.token(), Map.of("isActive", false));
    assertThat(left.body().path("isActive").asBoolean()).isFalse();
    assertThat(left.body().path("classNames").size()).isZero();
    assertThat(get("/api/centres/" + centre + "/my/timetable", zoe.token()).status()).isEqualTo(403);
    refused(students(maths, tim, record), 422, "bad_request", "That student isn't at this centre.");
    send("PATCH", "/api/centres/" + centre + "/students/" + record, grace.token(), Map.of("isActive", true));
    assertThat(get("/api/centres/" + centre + "/my/timetable", zoe.token()).status()).isEqualTo(200);
  }

  // --- helpers --------------------------------------------------------------------------------

  private UUID classFor(UUID org, Person teacher, String name) {
    return jdbc.sql("""
            INSERT INTO classes (org_id, teacher_user_id, name, class_format, fee_model, fee_cents) VALUES (:o, :t, :n, 'group', 'per_session', 4000) RETURNING id""")
        .param("o", org).param("t", teacher.id()).param("n", name).query(UUID.class).single();
  }

  private UUID student(UUID org, String name, UUID user) {
    return jdbc.sql("INSERT INTO students (org_id, full_name, user_id) VALUES (:o, :n, :u) RETURNING id")
        .param("o", org).param("n", name).param("u", user, java.sql.Types.OTHER).query(UUID.class).single();
  }

  private void enrol(UUID classId, UUID student) {
    jdbc.sql("INSERT INTO class_enrolments (class_id, student_id) VALUES (:c, :s)").param("c", classId).param("s", student).update();
  }

  private void insertIncome(UUID classId, long cents, String at) {
    jdbc.sql("INSERT INTO class_income (class_id, amount_cents, received_at) VALUES (:c, :a, CAST(:at AS timestamptz))").param("c", classId).param("a", cents).param("at", at).update();
  }

  private UUID income(UUID classId, long cents, LocalDate day) {
    insertIncome(classId, cents, day + "T00:00:01+08:00");
    return jdbc.sql("SELECT id FROM class_income WHERE class_id = :c AND amount_cents = :a ORDER BY received_at DESC LIMIT 1").param("c", classId).param("a", cents).query(UUID.class).single();
  }

  private Reply rule(UUID org, UUID teacher, UUID classId, int bps, String from) {
    Map<String, Object> body = new HashMap<>(Map.of("orgId", org, "shareBps", bps, "effectiveFrom", from));
    if (teacher != null) body.put("teacherUserId", teacher);
    if (classId != null) body.put("classId", classId);
    return post("/api/admin/agreements", sam.token(), body);
  }

  private static UUID ruleId(Reply reply) {
    return id(reply);
  }

  private String periods() {
    return String.join(", ", jdbc.sql("""
            SELECT share_bps || ' ' || effective_from || '..' || coalesce(effective_to::text, 'null') FROM revenue_share_agreements
             WHERE org_id = :o AND teacher_user_id IS NULL AND class_id IS NULL ORDER BY effective_from""").param("o", centre).query(String.class).list());
  }

  /** The admin's row for a class and month, as "gross x % = share status". */
  private String share(UUID classId, YearMonth month) {
    JsonNode r = get("/api/admin/revenue", sam.token()).body().valueStream()
        .filter(x -> x.path("classId").asString().equals(classId.toString()) && x.path("month").asString().equals(month.toString())).findFirst().orElseThrow();
    return r.path("grossIncomeCents").asLong() + " x " + (r.path("shareBps").isNull() ? "null" : r.path("shareBps").asInt()) + " = " + r.path("shareAmountCents").asLong() + " " + r.path("status").asString();
  }

  private Reply report(Person who, UUID org, Map<String, ?> body) {
    return post("/api/centres/" + org + "/my/income", who.token(), body);
  }

  private Reply voidIncome(Person who, UUID entry) {
    return post("/api/centres/" + centre + "/my/income/" + entry + "/void", who.token(), null);
  }

  private Reply settle(YearMonth month) {
    return post("/api/admin/settlements", sam.token(), Map.of("month", month.toString()));
  }

  private Reply move(UUID settlement, String status) {
    return send("PUT", "/api/admin/settlements/" + settlement + "/status", sam.token(), Map.of("status", status));
  }

  private Reply changeClass(UUID id, Map<String, ?> body) {
    return send("PATCH", "/api/centres/" + centre + "/classes/" + id, grace.token(), body);
  }

  private Reply students(UUID classId, UUID... ids) {
    return send("PUT", "/api/centres/" + centre + "/classes/" + classId + "/students", grace.token(), Map.of("studentIds", List.of(ids)));
  }

  private JsonNode overview() {
    return get("/api/centres/" + centre + "/overview", grace.token()).body();
  }

  private long audited(String action, UUID id) {
    return jdbc.sql("SELECT count(*) FROM audit_log WHERE action = :a AND entity_id = :id").param("a", action).param("id", id).query(Long.class).single();
  }
}
