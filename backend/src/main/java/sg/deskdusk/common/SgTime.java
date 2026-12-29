package sg.deskdusk.common;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.OffsetDateTime;
import java.time.ZoneId;

/** Everything is shown in Singapore time (+08:00). */
public final class SgTime {

  public static final ZoneId ZONE = ZoneId.of("Asia/Singapore");

  private SgTime() {}

  public static OffsetDateTime of(OffsetDateTime value) {
    return value.atZoneSameInstant(ZONE).toOffsetDateTime();
  }

  public static OffsetDateTime read(ResultSet rs, String column) throws SQLException {
    OffsetDateTime value = rs.getObject(column, OffsetDateTime.class);
    return value == null ? null : of(value);
  }
}
