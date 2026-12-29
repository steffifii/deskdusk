package sg.deskdusk.auth;

import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.time.Duration;
import java.util.List;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.server.resource.InvalidBearerTokenException;
import org.springframework.security.web.AuthenticationEntryPoint;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.access.AccessDeniedHandler;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;
import sg.deskdusk.common.ErrorBody;
import tools.jackson.databind.json.JsonMapper;

/** Everything needs a login except the addresses listed here. */
@Configuration
@ConditionalOnWebApplication
class SecurityConfig {

  private record LoginRow(UUID id, String passwordHash, boolean isPlatformAdmin) {}

  @Bean
  JwtDecoder loginTokenDecoder(Tokens tokens) {
    return tokens::readLogin;
  }

  /** Only our own web app, and the Android app (which runs as https://localhost), may call from a browser. Spring finds this by its name. */
  @Bean
  CorsConfigurationSource corsConfigurationSource(@Value("${deskdusk.web-url}") String webUrl) {
    var allowed = new CorsConfiguration();
    allowed.setAllowedOrigins(List.of(webUrl, "https://localhost"));
    allowed.setAllowedMethods(List.of("GET", "POST", "PUT", "PATCH", "DELETE"));
    allowed.setAllowedHeaders(List.of("Authorization", "Content-Type"));
    allowed.setMaxAge(Duration.ofHours(1));
    var source = new UrlBasedCorsConfigurationSource();
    source.registerCorsConfiguration("/api/**", allowed);
    return source;
  }

  @Bean
  SecurityFilterChain security(HttpSecurity http, Tokens tokens, JdbcClient jdbc, JsonMapper json) throws Exception {
    AuthenticationEntryPoint notLoggedIn = (request, response, e) ->
        write(json, response, HttpStatus.UNAUTHORIZED, "unauthenticated", "Please log in again.");
    AccessDeniedHandler notAllowed = (request, response, e) ->
        write(json, response, HttpStatus.FORBIDDEN, "forbidden", "Only DeskDusk staff can do that.");

    return http
        .cors(cors -> {})
        .csrf(csrf -> csrf.disable()) // no cookies: the token is sent in a header, so there is nothing to forge
        .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
        .logout(logout -> logout.disable())
        .requestCache(cache -> cache.disable())
        .authorizeHttpRequests(requests -> requests
            // /api/demo exists only in the demo profile
            .requestMatchers("/api/health", "/api/auth/login", "/api/auth/set-password", "/api/demo/**",
                "/api/stripe/webhook").permitAll() // the webhook checks Stripe's signature
            .requestMatchers("/api/admin/**").hasRole("PLATFORM_ADMIN")
            .anyRequest().authenticated())
        .exceptionHandling(errors -> errors.authenticationEntryPoint(notLoggedIn).accessDeniedHandler(notAllowed))
        .oauth2ResourceServer(server -> server
            .authenticationEntryPoint(notLoggedIn)
            .accessDeniedHandler(notAllowed)
            .jwt(jwt -> jwt.jwtAuthenticationConverter(token -> {
              LoginRow user = jdbc.sql("SELECT id, password_hash, is_platform_admin FROM users WHERE id = :id")
                  .param("id", UUID.fromString(token.getSubject()))
                  .query(LoginRow.class).optional().orElse(null);
              // a changed or reset password ends every earlier login here
              if (user == null || !tokens.loginMatches(token, user.passwordHash())) {
                throw new InvalidBearerTokenException("This login has ended");
              }
              var roles = user.isPlatformAdmin() ? List.of(new SimpleGrantedAuthority("ROLE_PLATFORM_ADMIN")) : List.<SimpleGrantedAuthority>of();
              return new UsernamePasswordAuthenticationToken(new CurrentUser(user.id(), user.isPlatformAdmin()), null, roles);
            })))
        .build();
  }

  private static void write(JsonMapper json, HttpServletResponse response, HttpStatus status, String code, String message) throws IOException {
    response.setStatus(status.value());
    response.setContentType(MediaType.APPLICATION_JSON_VALUE);
    response.setCharacterEncoding("UTF-8");
    response.getWriter().write(json.writeValueAsString(new ErrorBody(message, code, status.value())));
  }
}
