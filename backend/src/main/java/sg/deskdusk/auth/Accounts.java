package sg.deskdusk.auth;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.temporal.ChronoUnit;
import java.util.Map;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import sg.deskdusk.common.ApiException;
import sg.deskdusk.common.AuditLog;
import sg.deskdusk.common.SgTime;

/** Logging in, and everything that sets a password. */
@Service
public class Accounts {

  /** The app keeps the token and sends it as "Authorization: Bearer ...". Logging out means forgetting it. */
  public record LoggedIn(String token, Me me) {}

  public record PasswordLink(String link, OffsetDateTime expiresAt) {}

  private record Account(UUID id, String email, String passwordHash) {}

  private static final Duration INVITATION_LASTS = Duration.ofHours(72);
  private static final Duration RESET_LASTS = Duration.ofHours(1);

  private final JdbcClient jdbc;
  private final PasswordEncoder passwords;
  private final Tokens tokens;
  private final LoginThrottle throttle;
  private final MeService me;
  private final AuditLog audit;
  private final String webUrl;
  private final String unknownUserHash;

  Accounts(JdbcClient jdbc, PasswordEncoder passwords, Tokens tokens, LoginThrottle throttle, MeService me, AuditLog audit,
      @Value("${deskdusk.web-url}") String webUrl) {
    this.jdbc = jdbc;
    this.passwords = passwords;
    this.tokens = tokens;
    this.throttle = throttle;
    this.me = me;
    this.audit = audit;
    this.webUrl = webUrl;
    this.unknownUserHash = passwords.encode(UUID.randomUUID().toString());
  }

  public LoggedIn login(String email, String password) {
    ApiException wrong = new ApiException(HttpStatus.UNAUTHORIZED, "invalid_credentials", "Wrong email or password.");
    if (email == null || email.isBlank() || password == null || password.isEmpty()) throw wrong;
    String key = email.strip().toLowerCase();
    throttle.beforeTry(key);
    Account account = jdbc.sql("SELECT id, email, password_hash FROM users WHERE lower(email) = :email")
        .param("email", key).query(Account.class).optional().orElse(null);
    // always check a hash, so the time taken doesn't show which emails have accounts
    boolean hasPassword = account != null && account.passwordHash() != null;
    boolean right = passwords.matches(password, hasPassword ? account.passwordHash() : unknownUserHash);
    if (!hasPassword || !right) throw wrong;
    throttle.succeeded(key);
    return loggedIn(account);
  }

  /** Only for the demo profile's one-tap buttons. */
  public LoggedIn loginWithoutPassword(String email) {
    return loggedIn(jdbc.sql("SELECT id, email, password_hash FROM users WHERE lower(email) = lower(:email)")
        .param("email", email).query(Account.class).optional()
        .orElseThrow(() -> ApiException.notFound("Demo account not found. Try \"Reset demo data\".")));
  }

  /** Ends every other login. Returns a new one, so the person stays logged in here. */
  @Transactional
  public LoggedIn changePassword(UUID userId, String current, String next) {
    Account account = lock(userId);
    String key = "change:" + userId;
    throttle.beforeTry(key);
    if (current == null || !passwords.matches(current, account.passwordHash())) {
      throw new ApiException(HttpStatus.UNPROCESSABLE_CONTENT, "wrong_password", "Your current password isn't right.");
    }
    throttle.succeeded(key);
    String hash = save(account, next);
    audit.record(userId, "password.changed", "user", userId, Map.of());
    return loggedIn(new Account(account.id(), account.email(), hash));
  }

  /** For the platform admin to pass on: an invitation if the person has no password yet, otherwise a reset. */
  @Transactional
  public PasswordLink createPasswordLink(UUID adminId, UUID userId) {
    Account account = lock(userId);
    boolean invitation = account.passwordHash() == null;
    Instant expires = Instant.now().plus(invitation ? INVITATION_LASTS : RESET_LASTS).truncatedTo(ChronoUnit.SECONDS);
    OffsetDateTime shown = expires.atZone(SgTime.ZONE).toOffsetDateTime();
    audit.record(adminId, "password_link.created", "user", userId,
        Map.of("kind", invitation ? "invitation" : "reset", "expiresAt", shown.toString()));
    // after "#" the browser keeps it to itself, so it never lands in server logs
    return new PasswordLink(webUrl + "/set-password#" + tokens.forPasswordLink(userId, account.passwordHash(), account.email(), expires), shown);
  }

  /** Uses up the link and ends every login. The person then logs in with the new password. */
  @Transactional
  public void setPasswordWithLink(String linkToken, String next) {
    ApiException dead = new ApiException(HttpStatus.GONE, "link_expired", "This link has expired or was already used. Ask DeskDusk for a new one.");
    if (linkToken == null || linkToken.isBlank()) throw dead;
    Jwt token;
    try {
      token = tokens.readPasswordLink(linkToken);
    } catch (JwtException e) {
      throw dead;
    }
    // locked, so two people opening the same link at once can't both use it
    Account account = find(UUID.fromString(token.getSubject()));
    if (account == null || !tokens.linkMatches(token, account.passwordHash(), account.email())) throw dead;
    save(account, next);
    audit.record(account.id(), "password.set_with_link", "user", account.id(), Map.of());
  }

  /** For the owner's command-line tool. */
  @Transactional
  public void createPlatformAdmin(String fullName, String email, String password) {
    checkNew(password);
    if (fullName == null || fullName.isBlank()) throw invalid("Enter a name.");
    if (email == null || !email.strip().matches("[^@\\s]+@[^@\\s]+\\.[^@\\s]+")) throw invalid("Enter a valid email address.");
    UUID id = UUID.randomUUID();
    try {
      jdbc.sql("INSERT INTO users (id, full_name, email, password_hash, is_platform_admin) VALUES (:id, :name, :email, :hash, TRUE)")
          .param("id", id).param("name", fullName.strip()).param("email", email.strip()).param("hash", passwords.encode(password)).update();
    } catch (DuplicateKeyException e) {
      throw new ApiException(HttpStatus.CONFLICT, "email_taken", "Someone already uses that email.");
    }
    jdbc.sql("INSERT INTO wallets (user_id) VALUES (:id)").param("id", id).update();
    audit.record(null, "platform_admin.created", "user", id, Map.of("email", email.strip()));
  }

  /** For the owner's command-line tool: only for platform admins. Everyone else gets a password link. */
  @Transactional
  public void resetPlatformAdminPassword(String email, String password) {
    UUID id = jdbc.sql("SELECT id FROM users WHERE lower(email) = lower(:email) AND is_platform_admin")
        .param("email", email.strip()).query(UUID.class).optional()
        .orElseThrow(() -> ApiException.notFound("No platform admin has that email."));
    save(lock(id), password);
    audit.record(null, "password.reset_by_owner", "user", id, Map.of());
  }

  private LoggedIn loggedIn(Account account) {
    return new LoggedIn(tokens.forLogin(account.id(), account.passwordHash()), me.get(account.id()));
  }

  private Account lock(UUID userId) {
    Account account = find(userId);
    if (account == null) throw ApiException.notFound("User not found.");
    return account;
  }

  private Account find(UUID userId) {
    return jdbc.sql("SELECT id, email, password_hash FROM users WHERE id = :id FOR UPDATE")
        .param("id", userId).query(Account.class).optional().orElse(null);
  }

  private String save(Account account, String password) {
    checkNew(password);
    String hash = passwords.encode(password);
    jdbc.sql("UPDATE users SET password_hash = :hash, updated_at = now() WHERE id = :id")
        .param("hash", hash).param("id", account.id()).update();
    throttle.succeeded(account.email().toLowerCase());
    return hash;
  }

  private static void checkNew(String password) {
    if (password == null || password.length() < 10) throw invalid("Use at least 10 characters for the password.");
    // BCrypt can't use more than 72 bytes
    if (password.getBytes(StandardCharsets.UTF_8).length > 72) throw invalid("That password is too long. Use at most 72 characters.");
  }

  private static ApiException invalid(String message) {
    return new ApiException(HttpStatus.UNPROCESSABLE_CONTENT, "invalid", message);
  }
}
