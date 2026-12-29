package sg.deskdusk;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;

@SpringBootTest
@AutoConfigureMockMvc
@Import(EmbeddedDatabase.class)
class HealthTest {

  @Autowired MockMvc mvc;
  @Autowired JdbcClient jdbc;

  @Test
  void serverIsHealthyAndReachesItsDatabase() throws Exception {
    mvc.perform(get("/api/health"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.status").value("ok"))
        .andExpect(jsonPath("$.database").value("ok"));
  }

  @Test
  void startsWithTheFiveRolesAndNoUsers() {
    assertThat(jdbc.sql("SELECT code FROM roles ORDER BY id").query(String.class).list())
        .containsExactly("employee", "manager", "teacher", "student", "centre_admin");
    assertThat(jdbc.sql("SELECT count(*) FROM users").query(Integer.class).single()).isZero();
  }
}
