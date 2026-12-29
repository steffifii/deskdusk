package sg.deskdusk.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.stream.IntStream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.crypto.password.PasswordEncoder;
import sg.deskdusk.ApiTest;

/** Logins, password changes and permissions, without the demo profile (as in production). */
class AccountsTest extends ApiTest {

  static final String OLD = "first password", NEW = "second password";

  @Autowired Accounts accounts;
  @Autowired Access access;
  @Autowired Tokens tokens;
  @Autowired PasswordEncoder passwords;

  UUID user, admin;
  String email, adminEmail;

  @BeforeEach
  void twoPeople() {
    email = "user-" + UUID.randomUUID() + "@example.com";
    adminEmail = "admin-" + UUID.randomUUID() + "@example.com";
    user = person(email, passwords.encode(OLD));
    accounts.createPlatformAdmin("An Admin", adminEmail, OLD);
    admin = jdbc.sql("SELECT id FROM users WHERE email = :e").param("e", adminEmail).query(UUID.class).single();
  }

  // --- logging in -------------------------------------------------------

  @Test
  void aRightPasswordLogsInAndNeverShowsTheHash() {
    Reply reply = login(email.toUpperCase(), OLD);
    assertThat(reply.status()).isEqualTo(200);
    assertThat(reply.body().toString()).contains(email).doesNotContain("$2a$").doesNotContain("passwordHash");
    Reply me = get("/api/me", reply.token());
    assertThat(me.status()).isEqualTo(200);
    assertThat(me.body().path("user").path("createdAt").asString()).endsWith("+08:00");
  }

  @Test
  void aWrongPasswordAndAnUnknownEmailLookTheSame() {
    Reply wrong = login(email, "wrong");
    Reply unknown = login("nobody@example.com", "wrong");
    assertThat(wrong.status()).isEqualTo(401);
    assertThat(wrong.code()).isEqualTo("invalid_credentials");
    assertThat(unknown.body()).isEqualTo(wrong.body());
  }

  @Test
  void someoneWhoHasNotSetAPasswordCannotLogIn() {
    String invited = "invited-" + UUID.randomUUID() + "@example.com";
    person(invited, null);
    assertThat(login(invited, "").status()).isEqualTo(401);
    assertThat(login(invited, "null").status()).isEqualTo(401);
  }

  @Test
  void guessingIsSlowedDownEvenWithTheRightPassword() {
    for (int i = 0; i < 5; i++) assertThat(login(email, "wrong").status()).isEqualTo(401);
    Reply sixth = login(email, OLD);
    assertThat(sixth.status()).isEqualTo(429);
    assertThat(sixth.code()).isEqualTo("too_many_attempts");
  }

  // --- tokens -----------------------------------------------------------

  @Test
  void missingExpiredAndForgedTokensAreRefused() {
    String hash = hash(user);
    String good = tokens.forLogin(user, hash);
    assertThat(get("/api/me", good).status()).isEqualTo(200);

    refused(null);
    refused("rubbish");
    // same contents, signed with another key
    refused(new Tokens("another secret that is long enough to use").forLogin(user, hash));
    // contents swapped for another user's, signature kept
    String[] mine = good.split("\\."), theirs = tokens.forLogin(admin, hash(admin)).split("\\.");
    refused(mine[0] + "." + theirs[1] + "." + mine[2]);
    // "alg": "none"
    refused("eyJhbGciOiJub25lIn0." + mine[1] + ".");
    // a password link isn't a login
    refused(tokens.forPasswordLink(user, hash, email, Instant.now().plusSeconds(60)));
    // someone who no longer exists
    refused(tokens.forLogin(UUID.randomUUID(), hash));
  }

  @Test
  void aLoginLastsEightHours() {
    // one minute of difference between clocks is allowed
    refused(signedAgo(Duration.ofHours(8).plusMinutes(2)).forLogin(user, hash(user)));
    assertThat(get("/api/me", signedAgo(Duration.ofHours(8).minusMinutes(2)).forLogin(user, hash(user))).status()).isEqualTo(200);
  }

  // --- a new password ends earlier logins ---------------------------------

  @Test
  void aPasswordResetEndsEveryEarlierLogin() {
    String phone = login(email, OLD).token(), laptop = login(email, OLD).token();
    String other = login(adminEmail, OLD).token();

    assertThat(post("/api/auth/set-password", null, Map.of("token", resetLink(user), "newPassword", NEW)).status()).isEqualTo(204);

    refused(phone);
    refused(laptop);
    assertThat(get("/api/me", other).status()).as("other people stay logged in").isEqualTo(200);
    assertThat(login(email, OLD).status()).isEqualTo(401);
    assertThat(get("/api/me", login(email, NEW).token()).status()).isEqualTo(200);
  }

  @Test
  void resettingToTheSamePasswordStillEndsEarlierLogins() {
    String before = login(email, OLD).token();
    post("/api/auth/set-password", null, Map.of("token", resetLink(user), "newPassword", OLD));
    refused(before);
    assertThat(login(email, OLD).status()).isEqualTo(200);
  }

  @Test
  void changingYourPasswordEndsOtherLoginsButKeepsThisOne() {
    String here = login(email, OLD).token(), elsewhere = login(email, OLD).token();
    Reply wrong = post("/api/me/password", here, Map.of("currentPassword", "nope", "newPassword", NEW));
    assertThat(wrong.status()).isEqualTo(422);
    assertThat(get("/api/me", elsewhere).status()).as("a failed change ends nothing").isEqualTo(200);

    Reply changed = post("/api/me/password", here, Map.of("currentPassword", OLD, "newPassword", NEW));
    assertThat(changed.status()).isEqualTo(200);
    refused(here);
    refused(elsewhere);
    assertThat(get("/api/me", changed.token()).status()).isEqualTo(200);
  }

  @Test
  void theOwnersCommandResetsOnlyPlatformAdminsAndEndsTheirLogins() {
    String before = login(adminEmail, OLD).token();
    accounts.resetPlatformAdminPassword(adminEmail, NEW);
    refused(before);
    assertThat(login(adminEmail, NEW).status()).isEqualTo(200);
    assertThatThrownBy(() -> accounts.resetPlatformAdminPassword(email, NEW)).hasMessage("No platform admin has that email.");
  }

  // --- password links -------------------------------------------------------

  @Test
  void aLinkWorksOnce() {
    String link = resetLink(user);
    var tries = IntStream.range(0, 4).mapToObj(i -> CompletableFuture.supplyAsync(
        () -> post("/api/auth/set-password", null, Map.of("token", link, "newPassword", NEW + i)).status())).toList();
    assertThat(tries.stream().map(CompletableFuture::join).toList()).as("opened four times at once").containsExactlyInAnyOrder(204, 410, 410, 410);
  }

  @Test
  void expiredAlteredAndOutdatedLinksAreRefused() {
    String good = resetLink(user);
    deadLink(good.substring(0, good.length() - 6) + "AAAAAA");
    deadLink("");
    deadLink(signedAgo(Duration.ofHours(2)).forPasswordLink(user, hash(user), email, Instant.now().minusSeconds(120)));
    deadLink(tokens.forLogin(user, hash(user)));
    jdbc.sql("UPDATE users SET email = :new WHERE id = :id").param("new", "moved-" + email).param("id", user).update();
    deadLink(good);
    assertThat(passwords.matches(OLD, hash(user))).isTrue();
  }

  @Test
  void aTooShortOrTooLongPasswordDoesNotUseUpTheLink() {
    String link = resetLink(user);
    for (String bad : List.of("short", "é".repeat(40))) {
      assertThat(post("/api/auth/set-password", null, Map.of("token", link, "newPassword", bad)).status()).isEqualTo(422);
    }
    assertThat(post("/api/auth/set-password", null, Map.of("token", link, "newPassword", NEW)).status()).isEqualTo(204);
  }

  @Test
  void aNewPersonIsInvitedForThreeDaysAndTheLinkIsAudited() {
    String invited = "new-" + UUID.randomUUID() + "@example.com";
    UUID id = person(invited, null);
    Reply reply = post("/api/admin/users/" + id + "/password-link", login(adminEmail, OLD).token(), null);
    String link = reply.body().path("link").asString();
    assertThat(java.time.OffsetDateTime.parse(reply.body().path("expiresAt").asString()).toInstant())
        .isBetween(Instant.now().plusSeconds(71 * 3600), Instant.now().plusSeconds(73 * 3600));
    String audit = jdbc.sql("SELECT action || ' ' || new_values FROM audit_log WHERE entity_id = :id AND actor_user_id = :admin")
        .param("id", id).param("admin", admin).query(String.class).single();
    assertThat(audit).contains("password_link.created", "invitation").doesNotContain(link.substring(link.indexOf('#') + 1));

    post("/api/auth/set-password", null, Map.of("token", link.substring(link.indexOf('#') + 1), "newPassword", NEW));
    assertThat(login(invited, NEW).status()).isEqualTo(200);
  }

  // --- permissions ------------------------------------------------------------

  @Test
  void onlyAPlatformAdminCanMakeLinks() {
    String path = "/api/admin/users/" + admin + "/password-link";
    assertThat(post(path, null, null).status()).isEqualTo(401);
    Reply asUser = post(path, login(email, OLD).token(), null);
    assertThat(asUser.status()).isEqualTo(403);
    assertThat(asUser.code()).isEqualTo("forbidden");
    // losing the admin right works at once, without a new login
    String token = login(adminEmail, OLD).token();
    assertThat(post(path, token, null).status()).isEqualTo(200);
    jdbc.sql("UPDATE users SET is_platform_admin = FALSE WHERE id = :id").param("id", admin).update();
    assertThat(post(path, token, null).status()).isEqualTo(403);
  }

  @Test
  void rolesCountOnlyInTheirOwnActiveOrganisation() {
    UUID mine = org("Mine"), other = org("Other");
    UUID membership = member(mine, user, 2);
    var me = new CurrentUser(user, false);
    assertThat(access.requireRole(me, mine, "manager")).isEqualTo(membership);
    noAccess(me, mine, "employee");
    noAccess(me, other, "manager");
    jdbc.sql("UPDATE organisations SET is_active = FALSE WHERE id = :id").param("id", mine).update();
    noAccess(me, mine, "manager");
    jdbc.sql("UPDATE organisations SET is_active = TRUE WHERE id = :id").param("id", mine).update();
    jdbc.sql("UPDATE org_memberships SET is_active = FALSE WHERE id = :id").param("id", membership).update();
    noAccess(me, mine, "manager");
  }

  @Test
  void youCanOnlySwitchToYourOwnPlaces() {
    UUID org = org("Theirs");
    UUID theirs = member(org, admin, 2);
    String token = login(email, OLD).token();
    assertThat(send("PUT", "/api/me/active-context", token, Map.of("key", theirs)).status()).isEqualTo(403);
    assertThat(send("PUT", "/api/me/active-context", token, Map.of("key", "platform_admin")).status()).isEqualTo(403);
  }

  @Test
  void demoAddressesDoNotExistInProduction() {
    assertThat(get("/api/demo/accounts", null).status()).isEqualTo(404);
    assertThat(post("/api/demo/login", null, Map.of("email", email)).status()).isEqualTo(404);
    assertThat(post("/api/demo/reset", null, null).status()).isEqualTo(404);
  }

  @Test
  void badRequestsGetACleanAnswer() {
    assertThat(post("/api/auth/login", null, "{not json").status()).isEqualTo(400);
    assertThat(post("/api/auth/login", null, "{}").status()).isEqualTo(401);
    assertThat(post("/api/admin/users/not-an-id/password-link", login(adminEmail, OLD).token(), null).status()).isEqualTo(400);
    assertThat(get("/api/nothing", login(email, OLD).token()).status()).isEqualTo(404);
  }

  @Test
  void theServerNeedsALongSecret() {
    assertThatThrownBy(() -> new Tokens("")).hasMessageContaining("JWT_SECRET");
    assertThatThrownBy(() -> new Tokens("too short")).hasMessageContaining("JWT_SECRET");
  }

  // --- helpers --------------------------------------------------------------------

  static Tokens signedAgo(Duration ago) {
    return new Tokens(SECRET, () -> Instant.now().minus(ago));
  }

  Reply login(String email, String password) {
    return post("/api/auth/login", null, Map.of("email", email, "password", password));
  }

  void refused(String token) {
    Reply reply = get("/api/me", token);
    assertThat(reply.status()).isEqualTo(401);
    assertThat(reply.code()).isEqualTo("unauthenticated");
  }

  void deadLink(String token) {
    Reply reply = post("/api/auth/set-password", null, Map.of("token", token, "newPassword", NEW));
    assertThat(reply.status()).isEqualTo(410);
    assertThat(reply.code()).isEqualTo("link_expired");
  }

  void noAccess(CurrentUser who, UUID org, String role) {
    assertThatThrownBy(() -> access.requireRole(who, org, role)).hasMessage("You don't have access to that organisation.");
  }

  /** The part after "#" of a link made by the admin. */
  String resetLink(UUID userId) {
    Reply reply = post("/api/admin/users/" + userId + "/password-link", login(adminEmail, OLD).token(), null);
    String link = reply.body().path("link").asString();
    assertThat(link).startsWith("http://localhost:5173/set-password#");
    return link.substring(link.indexOf('#') + 1);
  }

  String hash(UUID id) {
    return jdbc.sql("SELECT password_hash FROM users WHERE id = :id").param("id", id).query(String.class).single();
  }

  UUID person(String email, String hash) {
    return jdbc.sql("INSERT INTO users (full_name, email, password_hash) VALUES ('Some One', :email, :hash) RETURNING id")
        .param("email", email).param("hash", hash).query(UUID.class).single();
  }

  UUID org(String name) {
    return jdbc.sql("INSERT INTO organisations (name, org_type) VALUES (:name, 'company') RETURNING id").param("name", name).query(UUID.class).single();
  }

  UUID member(UUID org, UUID user, int role) {
    return jdbc.sql("INSERT INTO org_memberships (org_id, user_id, role_id) VALUES (:org, :user, :role) RETURNING id")
        .param("org", org).param("user", user).param("role", role).query(UUID.class).single();
  }
}
