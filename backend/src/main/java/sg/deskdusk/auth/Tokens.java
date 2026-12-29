package sg.deskdusk.auth;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.time.Duration;
import java.time.Instant;
import java.time.InstantSource;
import java.util.Base64;
import java.util.UUID;
import javax.crypto.Mac;
import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.BadJwtException;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.security.oauth2.jwt.NimbusJwtEncoder;
import org.springframework.stereotype.Component;

/**
 * Signed tokens for logins and password links.
 *
 * <p>Each one carries a fingerprint of the user's current password hash. Every new password gets a new hash
 * (BCrypt adds a random salt, so even the same password hashes differently). The old fingerprint then no longer
 * matches, which ends every earlier login and uses up the link. No extra table or column is needed.
 */
@Component
class Tokens {

  static final Duration LOGIN_LASTS = Duration.ofHours(8);

  private static final String PURPOSE = "purpose";
  private static final String FINGERPRINT = "fp";
  private static final String LOGIN = "login";
  private static final String PASSWORD_LINK = "password-link";

  private final InstantSource clock;
  private final SecretKey key;
  private final NimbusJwtEncoder encoder;
  private final JwtDecoder decoder;

  @Autowired
  Tokens(@Value("${deskdusk.jwt-secret}") String secret) {
    this(secret, InstantSource.system());
  }

  /** The clock is for signing: tests use one in the past to make expired tokens. */
  Tokens(String secret, InstantSource clock) {
    this.clock = clock;
    byte[] bytes = secret.getBytes(StandardCharsets.UTF_8);
    if (bytes.length < 32) {
      throw new IllegalStateException("JWT_SECRET is missing or too short: it needs at least 32 random characters. See backend/.env.example.");
    }
    key = new SecretKeySpec(bytes, "HmacSHA256");
    encoder = NimbusJwtEncoder.withSecretKey(key).algorithm(MacAlgorithm.HS256).build();
    decoder = NimbusJwtDecoder.withSecretKey(key).macAlgorithm(MacAlgorithm.HS256).build();
  }

  String forLogin(UUID userId, String passwordHash) {
    return sign(userId, LOGIN, loginFingerprint(passwordHash), clock.instant().plus(LOGIN_LASTS));
  }

  /** Tied to the email too, so changing someone's email cancels links sent to the old address. */
  String forPasswordLink(UUID userId, String passwordHash, String email, Instant expiresAt) {
    return sign(userId, PASSWORD_LINK, linkFingerprint(passwordHash, email), expiresAt);
  }

  /** Checks the signature, expiry and purpose. Throws JwtException. */
  Jwt readLogin(String token) {
    return read(token, LOGIN);
  }

  Jwt readPasswordLink(String token) {
    return read(token, PASSWORD_LINK);
  }

  boolean loginMatches(Jwt token, String passwordHash) {
    return passwordHash != null && matches(token, loginFingerprint(passwordHash));
  }

  boolean linkMatches(Jwt token, String passwordHash, String email) {
    return matches(token, linkFingerprint(passwordHash, email));
  }

  private String sign(UUID userId, String purpose, String fingerprint, Instant expiresAt) {
    var claims = JwtClaimsSet.builder()
        .subject(userId.toString())
        .claim(PURPOSE, purpose)
        .claim(FINGERPRINT, fingerprint)
        .issuedAt(clock.instant())
        .expiresAt(expiresAt)
        .build();
    return encoder.encode(JwtEncoderParameters.from(JwsHeader.with(MacAlgorithm.HS256).build(), claims)).getTokenValue();
  }

  private Jwt read(String token, String purpose) {
    Jwt jwt = decoder.decode(token);
    // a link must never work as a login, or the other way round
    if (!purpose.equals(jwt.getClaimAsString(PURPOSE)) || jwt.getExpiresAt() == null) throw new BadJwtException("Wrong kind of token");
    return jwt;
  }

  private String loginFingerprint(String passwordHash) {
    return hmac(LOGIN + "\n" + passwordHash);
  }

  private String linkFingerprint(String passwordHash, String email) {
    return hmac(PASSWORD_LINK + "\n" + (passwordHash == null ? "" : passwordHash) + "\n" + email.toLowerCase());
  }

  private static boolean matches(Jwt token, String expected) {
    String actual = token.getClaimAsString(FINGERPRINT);
    return actual != null
        && MessageDigest.isEqual(actual.getBytes(StandardCharsets.UTF_8), expected.getBytes(StandardCharsets.UTF_8));
  }

  private String hmac(String value) {
    try {
      Mac mac = Mac.getInstance("HmacSHA256");
      mac.init(key);
      return Base64.getUrlEncoder().withoutPadding().encodeToString(mac.doFinal(value.getBytes(StandardCharsets.UTF_8)));
    } catch (GeneralSecurityException e) {
      throw new IllegalStateException(e);
    }
  }
}
