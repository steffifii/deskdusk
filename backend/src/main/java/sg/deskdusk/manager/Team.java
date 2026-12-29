package sg.deskdusk.manager;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.function.ToLongFunction;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import sg.deskdusk.auth.Access;
import sg.deskdusk.auth.CurrentUser;
import sg.deskdusk.booking.BookingView;
import sg.deskdusk.booking.Bookings;
import sg.deskdusk.common.ApiException;
import sg.deskdusk.common.SgTime;
import sg.deskdusk.wallet.Wallets;

/** What a manager sees: the people who report to them in this company, and the company wallet. */
@RestController
class Team {

  record Member(
      UUID membershipId, UUID userId, String fullName, String email, String roleName, UUID walletId, long balanceCents, long monthSpendCents) {}

  record Line(
      UUID userId, String fullName, long bookingsCents, long pantryCents, long refundsCents, long totalCents, long companyWalletCents) {}

  record Spending(
      String month, long bookingsCents, long pantryCents, long refundsCents, long totalCents, long companyWalletCents, List<Line> byMember) {}

  record CompanyWallet(UUID walletId, String orgName, long balanceCents, List<Wallets.Transaction> transactions) {}

  private record Report(UUID membershipId, UUID userId, String fullName, String email, String roleName, UUID walletId, long balanceCents) {}

  private record CompanyRow(UUID walletId, String orgName, long balanceCents) {}

  private final JdbcClient jdbc;
  private final Access access;
  private final Bookings bookings;
  private final Wallets wallets;

  Team(JdbcClient jdbc, Access access, Bookings bookings, Wallets wallets) {
    this.jdbc = jdbc;
    this.access = access;
    this.bookings = bookings;
    this.wallets = wallets;
  }

  @GetMapping("/api/orgs/{orgId}/team")
  List<Member> members(@AuthenticationPrincipal CurrentUser user, @PathVariable UUID orgId) {
    List<Report> reports = reports(user, orgId);
    if (reports.isEmpty()) return List.of();
    var spent = spending(reports.stream().map(Report::userId).toList(), orgId, SgTime.today().toString().substring(0, 7));
    return reports.stream().map(r -> new Member(r.membershipId, r.userId, r.fullName, r.email, r.roleName, r.walletId, r.balanceCents,
        spent.stream().filter(l -> l.userId.equals(r.userId)).mapToLong(Line::totalCents).sum())).toList();
  }

  @GetMapping("/api/orgs/{orgId}/team/spending")
  Spending spending(@AuthenticationPrincipal CurrentUser user, @PathVariable UUID orgId, @RequestParam(required = false) String month) {
    String shown = SgTime.month(month == null ? SgTime.today().toString().substring(0, 7) : month).toString();
    List<UUID> people = people(user, orgId);
    // the manager first, then the team by name
    List<Line> lines = spending(people, orgId, shown).stream()
        .sorted((a, b) -> Boolean.compare(b.userId.equals(user.id()), a.userId.equals(user.id())))
        .map(l -> !l.userId.equals(user.id()) ? l
            : new Line(l.userId, l.fullName + " (you)", l.bookingsCents, l.pantryCents, l.refundsCents, l.totalCents, l.companyWalletCents))
        .toList();
    return new Spending(shown, sum(lines, Line::bookingsCents), sum(lines, Line::pantryCents), sum(lines, Line::refundsCents),
        sum(lines, Line::totalCents), sum(lines, Line::companyWalletCents), lines);
  }

  @GetMapping("/api/orgs/{orgId}/team/bookings")
  List<BookingView> bookings(@AuthenticationPrincipal CurrentUser user, @PathVariable UUID orgId) {
    return bookings.madeBy(people(user, orgId), orgId);
  }

  @GetMapping("/api/orgs/{orgId}/wallet")
  CompanyWallet wallet(@AuthenticationPrincipal CurrentUser user, @PathVariable UUID orgId) {
    access.requireRole(user, orgId, "manager");
    CompanyRow row = jdbc.sql("SELECT w.id AS wallet_id, o.name AS org_name, w.balance_cents FROM wallets w JOIN organisations o ON o.id = w.org_id WHERE o.id = :org")
        .param("org", orgId).query(CompanyRow.class).optional().orElseThrow(() -> ApiException.notFound("This company has no wallet yet."));
    return new CompanyWallet(row.walletId, row.orgName, row.balanceCents, wallets.companyTransactions(user, orgId));
  }

  private List<Report> reports(CurrentUser user, UUID orgId) {
    UUID me = access.requireRole(user, orgId, "manager");
    return jdbc.sql("""
            SELECT m.id AS membership_id, u.id AS user_id, u.full_name, u.email, r.name AS role_name, w.id AS wallet_id, w.balance_cents
              FROM org_memberships m JOIN users u ON u.id = m.user_id JOIN roles r ON r.id = m.role_id JOIN wallets w ON w.user_id = u.id
             WHERE m.reports_to_membership_id = :me AND m.is_active ORDER BY lower(u.full_name)""")
        .param("me", me).query(Report.class).list();
  }

  private List<UUID> people(CurrentUser user, UUID orgId) {
    List<UUID> people = new ArrayList<>(List.of(user.id()));
    reports(user, orgId).forEach(r -> people.add(r.userId));
    return people;
  }

  /**
   * What each person spent in a month: from their own wallet (bookings for this company, and the pantry) and from the
   * company wallet (only what they themselves bought).
   */
  private List<Line> spending(List<UUID> people, UUID orgId, String month) {
    var from = SgTime.month(month).atDay(1);
    return jdbc.sql("""
            WITH spent AS (
              SELECT coalesce(w.user_id, b.booked_by_user_id, o.user_id) AS person, w.org_id IS NOT NULL AS company, t.txn_type::text AS type, -t.amount_cents AS cents
                FROM wallet_transactions t
                JOIN wallets w ON w.id = t.wallet_id
                LEFT JOIN bookings b ON t.reference_type = 'booking' AND b.id = t.reference_id
                LEFT JOIN pantry_orders o ON t.reference_type = 'pantry_order' AND o.id = t.reference_id
               WHERE t.created_at >= :from AND t.created_at < :to
                 AND (w.user_id IN (:people) OR w.org_id = :org)
                 AND (t.txn_type = 'pantry_purchase' OR (t.txn_type IN ('room_booking', 'refund') AND b.org_id = :org)))
            SELECT u.id AS user_id, u.full_name,
                   coalesce(sum(s.cents) FILTER (WHERE type = 'room_booking'), 0) AS bookings_cents,
                   coalesce(sum(s.cents) FILTER (WHERE type = 'pantry_purchase'), 0) AS pantry_cents,
                   coalesce(-sum(s.cents) FILTER (WHERE type = 'refund'), 0) AS refunds_cents,
                   coalesce(sum(s.cents), 0) AS total_cents,
                   coalesce(sum(s.cents) FILTER (WHERE company), 0) AS company_wallet_cents
              FROM users u LEFT JOIN spent s ON s.person = u.id
             WHERE u.id IN (:people) GROUP BY u.id ORDER BY lower(u.full_name)""")
        .param("people", people).param("org", orgId)
        .param("from", SgTime.startOf(from)).param("to", SgTime.startOf(from.plusMonths(1)))
        .query(Line.class).list();
  }

  private static long sum(List<Line> lines, ToLongFunction<Line> part) {
    return lines.stream().mapToLong(part).sum();
  }
}
