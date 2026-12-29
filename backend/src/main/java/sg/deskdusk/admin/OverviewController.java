package sg.deskdusk.admin;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import sg.deskdusk.common.SgTime;
import sg.deskdusk.tuition.Revenue;

/** The numbers on the platform admin's home page. */
@RestController
class OverviewController {

  record Overview(long pendingRefunds, long bookingsToday, long topupsThisMonthCents, long unsettledShareCents, long lowStockItems) {}

  private record Counts(long pendingRefunds, long bookingsToday, long topupsThisMonthCents, long lowStockItems) {}

  private final JdbcClient jdbc;
  private final Revenue revenue;

  OverviewController(JdbcClient jdbc, Revenue revenue) {
    this.jdbc = jdbc;
    this.revenue = revenue;
  }

  @GetMapping("/api/admin/overview")
  Overview overview() {
    var today = SgTime.today();
    var month = today.withDayOfMonth(1);
    Counts c = jdbc.sql("""
            SELECT (SELECT count(*) FROM refund_requests WHERE status = 'pending') AS pending_refunds,
                   (SELECT count(*) FROM bookings WHERE status <> 'cancelled' AND period && tstzrange(:today, :tomorrow)) AS bookings_today,
                   (SELECT coalesce(sum(amount_cents), 0) FROM wallet_topups
                     WHERE status = 'succeeded' AND created_at >= :month AND created_at < :next) AS topups_this_month_cents,
                   (SELECT count(*) FROM pantry_items WHERE is_active AND stock_qty <= 5) AS low_stock_items""")
        .param("today", SgTime.startOf(today)).param("tomorrow", SgTime.startOf(today.plusDays(1)))
        .param("month", SgTime.startOf(month)).param("next", SgTime.startOf(month.plusMonths(1))).query(Counts.class).single();
    return new Overview(c.pendingRefunds, c.bookingsToday, c.topupsThisMonthCents, revenue.unpaidCents(), c.lowStockItems);
  }
}
