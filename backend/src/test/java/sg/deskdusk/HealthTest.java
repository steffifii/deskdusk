package sg.deskdusk;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class HealthTest extends ApiTest {

  @Test
  void serverIsHealthyAndReachesItsDatabase() {
    Reply reply = get("/api/health", null);
    assertThat(reply.status()).isEqualTo(200);
    assertThat(reply.body().path("status").asString()).isEqualTo("ok");
    assertThat(reply.body().path("database").asString()).isEqualTo("ok");
  }

  @Test
  void withoutTheDemoProfileThereAreFiveRolesAndNoDemoPeople() {
    assertThat(jdbc.sql("SELECT code FROM roles ORDER BY id").query(String.class).list())
        .containsExactly("employee", "manager", "teacher", "student", "centre_admin");
    assertThat(jdbc.sql("SELECT count(*) FROM users WHERE email LIKE '%.test'").query(Integer.class).single()).isZero();
  }
}
