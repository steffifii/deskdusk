package sg.deskdusk.common;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.YearMonth;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;

/** Everything is shown in Singapore time (+08:00). */
public final class SgTime {

  public static final ZoneId ZONE = ZoneId.of("Asia/Singapore");

  private SgTime() {}

  public static LocalDate today() {
    return LocalDate.now(ZONE);
  }

  /** The start of a day in Singapore. */
  public static OffsetDateTime startOf(LocalDate day) {
    return day.atStartOfDay(ZONE).toOffsetDateTime();
  }

  /** "2026-12", as the app writes months. */
  public static YearMonth month(String text) {
    try {
      return YearMonth.parse(text);
    } catch (DateTimeParseException | NullPointerException e) {
      throw ApiException.invalid("Pick a month like 2026-12.");
    }
  }

  public static OffsetDateTime of(OffsetDateTime value) {
    return value.atZoneSameInstant(ZONE).toOffsetDateTime();
  }

  public static OffsetDateTime read(ResultSet rs, String column) throws SQLException {
    OffsetDateTime value = rs.getObject(column, OffsetDateTime.class);
    return value == null ? null : of(value);
  }
}
