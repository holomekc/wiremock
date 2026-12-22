/*
 * Copyright (C) 2026 Thomas Akehurst
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 * http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
package com.github.tomakehurst.wiremock.gui.auth;

import com.github.tomakehurst.wiremock.common.Notifier;
import com.github.tomakehurst.wiremock.http.Cookie;
import com.github.tomakehurst.wiremock.http.Request;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Duration;
import java.util.Collection;
import java.util.Collections;
import java.util.List;
import java.util.Optional;

/**
 * The running session login: users, sessions, setup token, rate limits and audit log. Shared by the
 * admin API extension and the HTTP server (WebSocket handshake).
 */
public class AdminSessionAuth {

  public static final String COOKIE_NAME = "wiremock_session";
  public static final String CSRF_HEADER = "X-WireMock-Csrf";
  public static final String SETUP_PATH = "/__admin/webapp/setup";

  static final Duration IDLE_TIMEOUT = Duration.ofHours(12);
  static final Duration SETUP_TOKEN_LIFETIME = Duration.ofMinutes(15);
  static final Duration PENDING_LOGIN_LIFETIME = Duration.ofMinutes(5);
  static final int PENDING_LOGIN_ATTEMPTS = 5;

  private final AdminAuthSettings settings;
  private final Notifier notifier;
  private final AuthStore store;
  private final SessionStore sessions;
  private final SetupToken setupToken;
  private final RateLimiter loginLimiter;
  private final RateLimiter setupLimiter;
  private final RateLimiter mfaLimiter;
  private final RateLimiter mfaUserLimiter;
  private final PendingLogins pendingLogins;
  private final TotpService totp;
  private final PasskeyService passkeys;
  private final AdminAccessPolicy policy = new AdminAccessPolicy();
  private final List<LoginMethod> loginMethods;

  public AdminSessionAuth(
      AdminAuthSettings settings,
      Path authDir,
      Notifier notifier,
      Clock clock,
      PasswordHasher hasher) {
    this.settings = settings;
    this.notifier = notifier;
    this.store = new AuthStore(authDir, hasher, clock);
    this.sessions = new SessionStore(IDLE_TIMEOUT, clock);
    this.setupToken = new SetupToken(SETUP_TOKEN_LIFETIME, clock);
    this.loginLimiter = new RateLimiter(10, 60, Duration.ofMinutes(1), clock);
    this.setupLimiter = new RateLimiter(10, 60, Duration.ofMinutes(1), clock);
    this.mfaLimiter = new RateLimiter(10, 60, Duration.ofMinutes(1), clock);
    this.mfaUserLimiter = new RateLimiter(10, 1000, Duration.ofMinutes(5), clock);
    this.pendingLogins = new PendingLogins(PENDING_LOGIN_LIFETIME, PENDING_LOGIN_ATTEMPTS, clock);
    this.totp =
        new TotpService(
            store, new SecretBox(authDir.resolve(SecretBox.KEY_FILE)), hasher, clock, notifier);
    this.passkeys = new PasskeyService(store, clock);
    this.loginMethods = List.of(new PasswordLoginMethod(store));
  }

  /**
   * Issues and logs a setup link when there are no users yet.
   *
   * @param baseUrl e.g. {@code http://localhost:8080}, or empty when unknown
   */
  public void announceSetupIfNeeded(String baseUrl) {
    if (store.hasUsers()) {
      return;
    }
    String token = setupToken.issue();
    // Logged as error so that it is shown without --verbose, too.
    notifier.error(
        "[admin-auth] No admin user exists yet. Create the first one within "
            + SETUP_TOKEN_LIFETIME.toMinutes()
            + " minutes (restart WireMock for a new link): "
            + baseUrl
            + SETUP_PATH
            + "#token="
            + token);
  }

  /** Authenticates a request by {@code Authorization: Bearer} token or session cookie. */
  public Optional<Principal> authenticate(Request request) {
    Cookie cookie = request.getCookies().get(COOKIE_NAME);
    Collection<String> cookieValues =
        cookie == null || cookie.isAbsent() ? Collections.emptyList() : cookie.getValues();
    return authenticate(request.getHeader("Authorization"), cookieValues);
  }

  /** Authenticates by the raw {@code Authorization} header and session cookie values. */
  public Optional<Principal> authenticate(
      String authorizationHeader, Collection<String> sessionCookieValues) {
    if (authorizationHeader != null
        && authorizationHeader.regionMatches(true, 0, "Bearer ", 0, 7)) {
      return store.findToken(authorizationHeader.substring(7).trim()).map(Principal::ofToken);
    }
    for (String id : sessionCookieValues) {
      Optional<Principal> principal =
          sessions
              .find(id)
              .flatMap(s -> store.user(s.username()).map(u -> Principal.ofSession(u, s)));
      if (principal.isPresent()) {
        return principal;
      }
    }
    return Optional.empty();
  }

  public boolean isSecure(Request request) {
    return "https".equalsIgnoreCase(request.getScheme())
        || (settings.isTrustProxy()
            && "https".equalsIgnoreCase(trimToEmpty(request.getHeader("X-Forwarded-Proto"))));
  }

  /** The client address; with a trusted proxy the last {@code X-Forwarded-For} entry. */
  public String clientIp(Request request) {
    String forwarded = request.getHeader("X-Forwarded-For");
    if (settings.isTrustProxy() && forwarded != null && !forwarded.isBlank()) {
      String[] hops = forwarded.split(",");
      return hops[hops.length - 1].trim();
    }
    return request.getClientIp();
  }

  /**
   * The site as the browser sees it, for passkeys; with a trusted proxy the last {@code
   * X-Forwarded-Host} entry. Empty for IP addresses, which can't have passkeys.
   */
  Optional<RelyingParty> relyingParty(Request request) {
    String host = request.getHeader("Host");
    if (host == null) {
      // HTTP/2
      host = request.getHost() + ":" + request.getPort();
    }
    String forwarded = request.getHeader("X-Forwarded-Host");
    if (settings.isTrustProxy() && forwarded != null && !forwarded.isBlank()) {
      String[] hops = forwarded.split(",");
      host = hops[hops.length - 1];
    }
    return RelyingParty.of(host, settings.getCorsOrigins());
  }

  public String sessionCookie(Session session, boolean secure) {
    return COOKIE_NAME
        + "="
        + session.id()
        + "; Path=/__admin; HttpOnly; SameSite=Strict"
        + (secure ? "; Secure" : "");
  }

  public String clearedSessionCookie(boolean secure) {
    return COOKIE_NAME
        + "=; Path=/__admin; Max-Age=0; HttpOnly; SameSite=Strict"
        + (secure ? "; Secure" : "");
  }

  public void audit(String event, String user, String ip) {
    notifier.info(auditLine(event, user, ip));
  }

  public void auditFailure(String event, String user, String ip) {
    notifier.error(auditLine(event, user, ip));
  }

  /**
   * @param reason a fixed text, never input of the caller
   */
  void auditFailure(String event, String user, String ip, String reason) {
    notifier.error(auditLine(event, user, ip) + " reason=\"" + reason + "\"");
  }

  private static String auditLine(String event, String user, String ip) {
    return "[admin-auth] " + event + " user=" + sanitize(user) + " ip=" + sanitize(ip);
  }

  /** Keeps attacker-controlled values from forging log lines. */
  static String sanitize(String value) {
    if (value == null) {
      return "-";
    }
    String cleaned = value.replaceAll("[^A-Za-z0-9._@:\\-]", "?");
    return cleaned.length() > 64 ? cleaned.substring(0, 64) + "..." : cleaned;
  }

  private static String trimToEmpty(String value) {
    return value == null ? "" : value.trim();
  }

  public AuthStore store() {
    return store;
  }

  public SessionStore sessions() {
    return sessions;
  }

  public SetupToken setupToken() {
    return setupToken;
  }

  public RateLimiter loginLimiter() {
    return loginLimiter;
  }

  public RateLimiter setupLimiter() {
    return setupLimiter;
  }

  /** Second login step and TOTP confirmation, per client address. */
  public RateLimiter mfaLimiter() {
    return mfaLimiter;
  }

  /** Second login step per user, against guessing codes from many addresses. */
  public RateLimiter mfaUserLimiter() {
    return mfaUserLimiter;
  }

  public PendingLogins pendingLogins() {
    return pendingLogins;
  }

  public TotpService totp() {
    return totp;
  }

  PasskeyService passkeys() {
    return passkeys;
  }

  public AdminAccessPolicy policy() {
    return policy;
  }

  public List<LoginMethod> loginMethods() {
    return loginMethods;
  }

  public AdminAuthSettings settings() {
    return settings;
  }
}
