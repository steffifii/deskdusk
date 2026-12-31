package sg.deskdusk;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import java.io.IOException;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.SQLException;
import java.util.Map;
import java.util.TreeMap;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.jdbc.autoconfigure.JdbcConnectionDetails;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.ActiveProfiles;

/**
 * Backs up the demo database with the real scripts, restores it into another database and compares everything.
 * Skipped when PostgreSQL 17's own tools aren't on this computer.
 */
@SpringBootTest(properties = "deskdusk.jwt-secret=" + ApiTest.SECRET)
@ActiveProfiles("demo")
@Import(EmbeddedDatabase.class)
class BackupTest {

  private static final Path WINDOWS_TOOLS = Path.of("C:/Program Files/PostgreSQL/17/bin/pg_dump.exe");
  private static final Path WINDOWS_BASH = Path.of("C:/Program Files/Git/bin/bash.exe");

  @Autowired JdbcClient jdbc;
  @Autowired JdbcConnectionDetails database;
  @TempDir Path folder;

  private record Run(int exit, String output) {}

  @Test
  void aBackupCanBeRestoredAndAddsUp() throws Exception {
    assumeTrue(toolsInstalled(), "needs pg_dump 17 and bash");
    String original = url(database.getJdbcUrl());

    Run backup = script(Map.of("BACKUP_DATABASE_URL", original, "BACKUP_DIR", folder.toString()), "db-backup.sh");
    assertThat(backup.exit).as(backup.output).isZero();
    Path file;
    try (Stream<Path> files = Files.list(folder)) {
      file = files.filter(f -> f.toString().endsWith(".dump")).findFirst().orElseThrow();
    }

    String copyName = EmbeddedDatabase.create();
    String copyUrl = original.replaceAll("/[^/]*$", "/" + copyName);
    Run restore = script(Map.of("RESTORE_DATABASE_URL", copyUrl), "db-restore.sh", file.toString());
    assertThat(restore.exit).as(restore.output).isZero();
    assertThat(restore.output).contains("Everything adds up.");

    var copy = JdbcClient.create(EmbeddedDatabase.connect(copyName));
    Map<String, String> before = contents(jdbc);
    assertThat(before).hasSizeGreaterThan(25);
    assertThat(contents(copy)).isEqualTo(before);

    // never over a database that is in use
    Run again = script(Map.of("RESTORE_DATABASE_URL", copyUrl), "db-restore.sh", file.toString());
    assertThat(again.exit).isEqualTo(1);
    assertThat(again.output).contains("Restore into a new, empty one");

    // and the check notices money that doesn't add up
    copy.sql("UPDATE wallets SET balance_cents = balance_cents + 1 WHERE id = (SELECT id FROM wallets ORDER BY id LIMIT 1)").update();
    Run wrong = script(Map.of("DATABASE_URL_TO_CHECK", copyUrl), "db-verify.sh");
    assertThat(wrong.exit).isEqualTo(1);
    assertThat(wrong.output).contains("PROBLEMS FOUND").contains("its ledger says");
  }

  @Test
  void aFailedBackupSaysSoAndLeavesNoFile() throws Exception {
    assumeTrue(toolsInstalled(), "needs pg_dump 17 and bash");
    String missing = url(database.getJdbcUrl()).replaceAll("/[^/]*$", "/no_such_database");
    assertThat(script(Map.of("BACKUP_DATABASE_URL", missing, "BACKUP_DIR", folder.toString()), "db-backup.sh").exit).isNotZero();
    assertThat(script(Map.of("BACKUP_DATABASE_URL", "postgresql://x@ep-a-pooler.example.com/db"), "db-backup.sh").output).contains("direct address");
    try (Stream<Path> files = Files.list(folder)) {
      assertThat(files).isEmpty();
    }
  }

  /** Every table with a fingerprint of all its rows. */
  private static Map<String, String> contents(JdbcClient db) {
    Map<String, String> all = new TreeMap<>();
    for (String table : db.sql("SELECT tablename FROM pg_tables WHERE schemaname = 'public'").query(String.class).list()) {
      all.put(table, db.sql("SELECT count(*) || ' ' || coalesce(md5(string_agg(t::text, '|' ORDER BY t::text)), '') FROM " + table + " t").query(String.class).single());
    }
    return all;
  }

  private static String url(String jdbcUrl) {
    URI address = URI.create(jdbcUrl.substring("jdbc:".length()));
    return "postgresql://postgres@" + address.getHost() + ":" + address.getPort() + address.getPath();
  }

  private static boolean toolsInstalled() throws IOException, InterruptedException, SQLException {
    if (Files.exists(WINDOWS_BASH)) return Files.exists(WINDOWS_TOOLS);
    return new ProcessBuilder("bash", "-c", "pg_dump --version | grep -q ' 17'").start().waitFor() == 0;
  }

  private static Run script(Map<String, String> settings, String name, String... args) throws IOException, InterruptedException {
    String bash = Files.exists(WINDOWS_BASH) ? WINDOWS_BASH.toString() : "bash";
    var command = new ProcessBuilder(Stream.concat(Stream.of(bash, "../deploy/scripts/" + name), Stream.of(args)).toList()).redirectErrorStream(true);
    command.environment().putAll(settings);
    Process process = command.start();
    String output = new String(process.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
    return new Run(process.waitFor(), output);
  }
}
