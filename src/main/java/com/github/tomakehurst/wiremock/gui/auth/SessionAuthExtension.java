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

import static com.github.tomakehurst.wiremock.client.ResponseDefinitionBuilder.responseDefinition;
import static com.github.tomakehurst.wiremock.core.WireMockApp.ADMIN_CONTEXT_ROOT;
import static com.github.tomakehurst.wiremock.gui.auth.PasswordLoginMethod.text;
import static com.github.tomakehurst.wiremock.http.RequestMethod.DELETE;
import static com.github.tomakehurst.wiremock.http.RequestMethod.GET;
import static com.github.tomakehurst.wiremock.http.RequestMethod.POST;
import static com.github.tomakehurst.wiremock.http.RequestMethod.PUT;

import com.fasterxml.jackson.databind.JsonNode;
import com.github.tomakehurst.wiremock.admin.Router;
import com.github.tomakehurst.wiremock.client.ResponseDefinitionBuilder;
import com.github.tomakehurst.wiremock.common.Errors;
import com.github.tomakehurst.wiremock.common.Json;
import com.github.tomakehurst.wiremock.common.Urls;
import com.github.tomakehurst.wiremock.extension.AdminApiExtension;
import com.github.tomakehurst.wiremock.extension.requestfilter.AdminRequestFilterV2;
import com.github.tomakehurst.wiremock.extension.requestfilter.RequestFilterAction;
import com.github.tomakehurst.wiremock.http.ContentTypeHeader;
import com.github.tomakehurst.wiremock.http.Request;
import com.github.tomakehurst.wiremock.http.ResponseDefinition;
import com.github.tomakehurst.wiremock.stubbing.ServeEvent;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * The session login as admin extension: {@code /__admin/auth/*} routes plus a request filter that
 * protects every other admin route (session cookie with CSRF header, or {@code Authorization:
 * Bearer} API token; role check via {@link AdminAccessPolicy}). Registered automatically with
 * {@code --admin-auth=session}.
 */
public class SessionAuthExtension implements AdminApiExtension, AdminRequestFilterV2 {

  public static final String NAME = "wiremock-admin-session-auth";

  private final AdminSessionAuth auth;
  private final String baseUrl;

  public SessionAuthExtension(AdminSessionAuth auth, String baseUrl) {
    this.auth = auth;
    this.baseUrl = baseUrl;
  }

  @Override
  public String getName() {
    return NAME;
  }

  @Override
  public void start() {
    auth.announceSetupIfNeeded(baseUrl);
  }

  // ---------------------------------------------------------------- filter

  @Override
  public RequestFilterAction filter(Request request, ServeEvent serveEvent) {
    String path = adminPath(request);
    AdminAccessPolicy policy = auth.policy();
    if (policy.isPublic(request.getMethod(), path)) {
      return RequestFilterAction.continueWith(request);
    }
    Optional<Principal> principal = auth.authenticate(request);
    if (principal.isEmpty()) {
      return RequestFilterAction.stopWith(error(401, "Authentication required"));
    }
    Principal p = principal.get();
    if (p.hasSession()
        && policy.requiresCsrf(request.getMethod())
        && !p.session().csrfMatches(request.getHeader(AdminSessionAuth.CSRF_HEADER))) {
      return RequestFilterAction.stopWith(error(403, "CSRF token missing or invalid"));
    }
    if (p.role() != Role.ADMIN && !policy.isAllowedForReadOnly(request.getMethod(), path)) {
      return RequestFilterAction.stopWith(error(403, "Not permitted for role " + p.role()));
    }
    return RequestFilterAction.continueWith(request);
  }

  /** The path as the admin router sees it: without {@code /__admin} and query. */
  static String adminPath(Request request) {
    return Urls.getPath(request.getUrl().replace(ADMIN_CONTEXT_ROOT, ""));
  }

  // ---------------------------------------------------------------- routes

  @Override
  public void contributeAdminApiRoutes(Router router) {
    router.add(GET, "/auth/me", (admin, serveEvent, pathParams) -> me(serveEvent.getRequest()));
    router.add(
        POST, "/auth/login", (admin, serveEvent, pathParams) -> login(serveEvent.getRequest()));
    router.add(
        POST,
        "/auth/login/totp",
        (admin, serveEvent, pathParams) -> loginTotp(serveEvent.getRequest()));
    router.add(
        POST, "/auth/setup", (admin, serveEvent, pathParams) -> setup(serveEvent.getRequest()));
    router.add(
        POST, "/auth/logout", (admin, serveEvent, pathParams) -> logout(serveEvent.getRequest()));
    router.add(
        POST,
        "/auth/password",
        (admin, serveEvent, pathParams) -> changePassword(serveEvent.getRequest()));
    router.add(
        GET,
        "/auth/users",
        (admin, serveEvent, pathParams) -> json(200, Map.of("users", auth.store().users())));
    router.add(
        POST,
        "/auth/users",
        (admin, serveEvent, pathParams) -> createUser(serveEvent.getRequest()));
    router.add(
        PUT,
        "/auth/users/{username}",
        (admin, serveEvent, pathParams) ->
            updateUser(serveEvent.getRequest(), Urls.decodePath(pathParams.get("username"))));
    router.add(
        DELETE,
        "/auth/users/{username}",
        (admin, serveEvent, pathParams) ->
            deleteUser(serveEvent.getRequest(), Urls.decodePath(pathParams.get("username"))));
    router.add(
        DELETE,
        "/auth/users/{username}/totp",
        (admin, serveEvent, pathParams) ->
            resetTotp(serveEvent.getRequest(), Urls.decodePath(pathParams.get("username"))));
    router.add(
        POST,
        "/auth/totp/setup",
        (admin, serveEvent, pathParams) -> totpSetup(serveEvent.getRequest()));
    router.add(
        POST,
        "/auth/totp/enable",
        (admin, serveEvent, pathParams) -> totpEnable(serveEvent.getRequest()));
    router.add(
        POST,
        "/auth/totp/disable",
        (admin, serveEvent, pathParams) -> totpDisable(serveEvent.getRequest()));
    router.add(
        POST,
        "/auth/totp/recovery-codes",
        (admin, serveEvent, pathParams) -> totpRecoveryCodes(serveEvent.getRequest()));
    router.add(
        GET,
        "/auth/tokens",
        (admin, serveEvent, pathParams) -> json(200, Map.of("tokens", auth.store().tokens())));
    router.add(
        POST,
        "/auth/tokens",
        (admin, serveEvent, pathParams) -> createToken(serveEvent.getRequest()));
    router.add(
        DELETE,
        "/auth/tokens/{id}",
        (admin, serveEvent, pathParams) ->
            revokeToken(serveEvent.getRequest(), pathParams.get("id")));
  }

  private ResponseDefinition me(Request request) {
    return json(200, meBody(auth.authenticate(request).orElse(null)));
  }

  private Map<String, Object> meBody(Principal principal) {
    Map<String, Object> body = new LinkedHashMap<>();
    body.put("mode", AdminAuthSettings.MODE_SESSION);
    body.put("authenticated", principal != null);
    body.put("setupRequired", !auth.store().hasUsers());
    body.put("user", principal == null ? null : principal.name());
    body.put("role", principal == null ? null : principal.role());
    body.put(
        "csrfToken",
        principal == null || !principal.hasSession() ? null : principal.session().csrfToken());
    body.put("authMethod", principal == null ? null : principal.hasSession() ? "session" : "token");
    Optional<User> user =
        principal == null || !principal.hasSession()
            ? Optional.empty()
            : auth.store().user(principal.name());
    body.put("totpEnabled", user.map(User::totpEnabled).orElse(null));
    body.put(
        "recoveryCodesLeft",
        user.filter(User::totpEnabled).map(u -> u.recoveryCodes().size()).orElse(null));
    return body;
  }

  private ResponseDefinition login(Request request) {
    String ip = auth.clientIp(request);
    return guarded(
        () -> {
          requireJson(request);
          if (!auth.loginLimiter().tryAcquire(ip)) {
            auth.auditFailure("login_rate_limited", null, ip);
            return error(429, "Too many login attempts, try again later");
          }
          JsonNode body = body(request);
          String methodId = Optional.ofNullable(text(body, "method")).orElse("password");
          LoginMethod method =
              auth.loginMethods().stream()
                  .filter(m -> m.id().equals(methodId))
                  .findFirst()
                  .orElseThrow(() -> AuthException.badRequest("Unknown login method"));
          Optional<User> user = method.authenticate(body);
          if (user.isEmpty()) {
            auth.auditFailure("login_failed", text(body, "username"), ip);
            return error(401, "Invalid user name or password");
          }
          if (user.get().totpEnabled()) {
            String pendingToken =
                auth.pendingLogins().create(user.get().username(), user.get().passwordHash());
            auth.audit("login_mfa_required", user.get().username(), ip);
            Map<String, Object> response = new LinkedHashMap<>();
            response.put("mode", AdminAuthSettings.MODE_SESSION);
            response.put("authenticated", false);
            response.put("setupRequired", false);
            response.put("mfaRequired", true);
            response.put("pendingToken", pendingToken);
            return json(200, response);
          }
          auth.audit("login", user.get().username(), ip);
          return startSession(request, user.get());
        });
  }

  /** Second login step: TOTP code or recovery code for a login whose password was right. */
  private ResponseDefinition loginTotp(Request request) {
    String ip = auth.clientIp(request);
    return guarded(
        () -> {
          requireJson(request);
          if (!auth.mfaLimiter().tryAcquire(ip)) {
            auth.auditFailure("login_mfa_rate_limited", null, ip);
            return error(429, "Too many attempts, try again later");
          }
          JsonNode body = body(request);
          String pendingToken = text(body, "pendingToken");
          Optional<PendingLogins.Pending> pending = auth.pendingLogins().attempt(pendingToken);
          Optional<User> user =
              pending.flatMap(
                  p ->
                      auth.store()
                          .user(p.username())
                          .filter(User::totpEnabled)
                          .filter(u -> u.passwordHash().equals(p.passwordHash())));
          if (user.isEmpty()) {
            auth.pendingLogins().complete(pendingToken);
            auth.auditFailure("login_mfa_expired", pending.map(p -> p.username()).orElse(null), ip);
            return error(401, "Login expired, please log in again");
          }
          String username = user.get().username();
          if (!auth.mfaUserLimiter().tryAcquire(username)) {
            auth.auditFailure("login_mfa_rate_limited", username, ip);
            return error(429, "Too many attempts, try again later");
          }
          String code = text(body, "code");
          String recoveryCode = text(body, "recoveryCode");
          boolean valid =
              code != null
                  ? auth.totp().verifyCode(user.get(), code)
                  : auth.totp().verifyRecoveryCode(user.get(), recoveryCode);
          if (!valid) {
            auth.auditFailure("login_mfa_failed", username, ip);
            return error(401, "Invalid code");
          }
          auth.pendingLogins().complete(pendingToken);
          auth.audit(code != null ? "login" : "login_with_recovery_code", username, ip);
          return startSession(request, auth.store().user(username).orElseThrow());
        });
  }

  private ResponseDefinition setup(Request request) {
    String ip = auth.clientIp(request);
    return guarded(
        () -> {
          requireJson(request);
          if (!auth.setupLimiter().tryAcquire(ip)) {
            auth.auditFailure("setup_rate_limited", null, ip);
            return error(429, "Too many attempts, try again later");
          }
          if (auth.store().hasUsers()) {
            return error(409, "Setup is already done");
          }
          JsonNode body = body(request);
          String token = text(body, "token");
          String username = text(body, "username");
          String password = text(body, "password");
          if (!auth.setupToken().isValid(token)) {
            auth.auditFailure("setup_failed", username, ip);
            return error(403, "Setup link invalid or expired, restart WireMock for a new one");
          }
          AuthStore.validatePassword(password);
          if (!auth.setupToken().consume(token)) {
            return error(403, "Setup link invalid or expired, restart WireMock for a new one");
          }
          auth.store().createUser(username, password, Role.ADMIN);
          auth.audit("setup_admin_created", username, ip);
          return startSession(request, auth.store().user(username).orElseThrow());
        });
  }

  private ResponseDefinition startSession(Request request, User user) {
    auth.authenticate(request)
        .filter(Principal::hasSession)
        .ifPresent(old -> auth.sessions().invalidate(old.session().id()));
    Session session = auth.sessions().create(user.username());
    return jsonBuilder(200, meBody(Principal.ofSession(user, session)))
        .withHeader("Set-Cookie", auth.sessionCookie(session, auth.isSecure(request)))
        .build();
  }

  private ResponseDefinition logout(Request request) {
    Optional<Principal> principal = auth.authenticate(request);
    principal
        .filter(Principal::hasSession)
        .ifPresent(
            p -> {
              auth.sessions().invalidate(p.session().id());
              auth.audit("logout", p.name(), auth.clientIp(request));
            });
    return responseDefinition()
        .withStatus(204)
        .withHeader("Cache-Control", "no-store")
        .withHeader("Set-Cookie", auth.clearedSessionCookie(auth.isSecure(request)))
        .build();
  }

  private ResponseDefinition changePassword(Request request) {
    String ip = auth.clientIp(request);
    return guarded(
        () -> {
          requireJson(request);
          Principal p = principal(request);
          if (!p.hasSession()) {
            return error(400, "API tokens have no password");
          }
          if (!auth.loginLimiter().tryAcquire(ip)) {
            return error(429, "Too many attempts, try again later");
          }
          JsonNode body = body(request);
          if (auth.store().verifyPassword(p.name(), text(body, "currentPassword")).isEmpty()) {
            auth.auditFailure("password_change_failed", p.name(), ip);
            return error(403, "Current password is wrong");
          }
          auth.store().updateUser(p.name(), text(body, "newPassword"), null);
          auth.sessions().invalidateUser(p.name(), p.session().id());
          auth.audit("password_changed", p.name(), ip);
          return noContent();
        });
  }

  private ResponseDefinition totpSetup(Request request) {
    return guarded(
        () -> {
          Principal p = sessionPrincipal(request);
          TotpService.Enrollment enrollment = auth.totp().begin(p.name());
          auth.audit("totp_setup_started", p.name(), auth.clientIp(request));
          Map<String, Object> response = new LinkedHashMap<>();
          response.put("secret", enrollment.secret());
          response.put("otpauthUri", enrollment.otpauthUri());
          response.put("issuer", TotpService.ISSUER);
          response.put("account", p.name());
          return json(200, response);
        });
  }

  private ResponseDefinition totpEnable(Request request) {
    String ip = auth.clientIp(request);
    return guarded(
        () -> {
          requireJson(request);
          Principal p = sessionPrincipal(request);
          List<String> recoveryCodes = auth.totp().enable(p.name(), text(body(request), "code"));
          auth.sessions().invalidateUser(p.name(), p.session().id());
          auth.audit("totp_enabled", p.name(), ip);
          return json(200, Map.of("recoveryCodes", recoveryCodes));
        });
  }

  private ResponseDefinition totpDisable(Request request) {
    String ip = auth.clientIp(request);
    return guarded(
        () -> {
          Principal p = confirmedByPassword(request, ip, "totp_disable_failed");
          if (!auth.totp().disable(p.name())) {
            throw TotpService.notEnabled();
          }
          auth.audit("totp_disabled", p.name(), ip);
          return noContent();
        });
  }

  private ResponseDefinition totpRecoveryCodes(Request request) {
    String ip = auth.clientIp(request);
    return guarded(
        () -> {
          Principal p = confirmedByPassword(request, ip, "totp_recovery_codes_failed");
          List<String> recoveryCodes = auth.totp().renewRecoveryCodes(p.name());
          auth.audit("totp_recovery_codes_renewed", p.name(), ip);
          return json(200, Map.of("recoveryCodes", recoveryCodes));
        });
  }

  /** The logged-in user, after checking the password in the body once more. */
  private Principal confirmedByPassword(Request request, String ip, String failureEvent) {
    requireJson(request);
    Principal p = sessionPrincipal(request);
    if (!auth.loginLimiter().tryAcquire(ip)) {
      throw new AuthException(429, "Too many attempts, try again later");
    }
    if (auth.store().verifyPassword(p.name(), text(body(request), "password")).isEmpty()) {
      auth.auditFailure(failureEvent, p.name(), ip);
      throw new AuthException(403, "Password is wrong");
    }
    return p;
  }

  private ResponseDefinition resetTotp(Request request, String username) {
    return guarded(
        () -> {
          Principal p = principal(request);
          auth.totp().disable(username);
          auth.audit("totp_reset", username + "/by:" + p.name(), auth.clientIp(request));
          return noContent();
        });
  }

  private ResponseDefinition createUser(Request request) {
    return guarded(
        () -> {
          JsonNode body = body(request);
          String username = text(body, "username");
          auth.store().createUser(username, text(body, "password"), role(body));
          auth.audit("user_created", username + "/by:" + principal(request).name(), null);
          return json(201, auth.store().user(username).orElseThrow().view());
        });
  }

  private ResponseDefinition updateUser(Request request, String username) {
    return guarded(
        () -> {
          JsonNode body = body(request);
          String password = text(body, "password");
          Role role = body.hasNonNull("role") ? role(body) : null;
          Principal p = principal(request);
          auth.store().updateUser(username, password, role);
          if (password != null) {
            String keep = username.equals(p.name()) && p.hasSession() ? p.session().id() : null;
            auth.sessions().invalidateUser(username, keep);
          }
          auth.audit("user_updated", username + "/by:" + p.name(), null);
          return json(200, auth.store().user(username).orElseThrow().view());
        });
  }

  private ResponseDefinition deleteUser(Request request, String username) {
    return guarded(
        () -> {
          Principal p = principal(request);
          if (username.equals(p.name())) {
            return error(409, "You can't delete yourself");
          }
          auth.store().deleteUser(username);
          auth.sessions().invalidateUser(username, null);
          auth.audit("user_deleted", username + "/by:" + p.name(), null);
          return noContent();
        });
  }

  private ResponseDefinition createToken(Request request) {
    return guarded(
        () -> {
          JsonNode body = body(request);
          Principal p = principal(request);
          AuthStore.CreatedToken created =
              auth.store().createToken(text(body, "name"), role(body), p.name());
          auth.audit("token_created", created.info().id() + "/by:" + p.name(), null);
          Map<String, Object> response = new LinkedHashMap<>();
          response.put("id", created.info().id());
          response.put("name", created.info().name());
          response.put("role", created.info().role());
          response.put("createdBy", created.info().createdBy());
          response.put("createdAt", created.info().createdAt());
          response.put("token", created.token());
          return json(201, response);
        });
  }

  private ResponseDefinition revokeToken(Request request, String id) {
    return guarded(
        () -> {
          auth.store().revokeToken(id);
          auth.audit("token_revoked", id + "/by:" + principal(request).name(), null);
          return noContent();
        });
  }

  // ---------------------------------------------------------------- helpers

  private Principal principal(Request request) {
    return auth.authenticate(request)
        .orElseThrow(() -> new AuthException(401, "Authentication required"));
  }

  /** Only logged-in users have a password and TOTP, API tokens don't. */
  private Principal sessionPrincipal(Request request) {
    Principal p = principal(request);
    if (!p.hasSession()) {
      throw AuthException.badRequest("API tokens can't use two-factor login");
    }
    return p;
  }

  private static Role role(JsonNode body) {
    String role = text(body, "role");
    try {
      return role == null ? null : Role.valueOf(role);
    } catch (IllegalArgumentException e) {
      throw AuthException.badRequest("Role must be one of ADMIN, READ_ONLY");
    }
  }

  private static void requireJson(Request request) {
    ContentTypeHeader contentType = request.contentTypeHeader();
    String mime = contentType == null ? null : contentType.mimeTypePart();
    if (mime == null || !mime.equalsIgnoreCase("application/json")) {
      throw new AuthException(415, "Content-Type must be application/json");
    }
  }

  private static JsonNode body(Request request) {
    String body = request.getBodyAsString();
    if (body == null || body.isBlank()) {
      throw AuthException.badRequest("JSON body required");
    }
    try {
      JsonNode node = Json.node(body);
      if (node == null || !node.isObject()) {
        throw AuthException.badRequest("JSON object required");
      }
      return node;
    } catch (RuntimeException e) {
      if (e instanceof AuthException) {
        throw e;
      }
      throw AuthException.badRequest("Malformed JSON body");
    }
  }

  private interface Action {
    ResponseDefinition run();
  }

  private static ResponseDefinition guarded(Action action) {
    try {
      return action.run();
    } catch (AuthException e) {
      return error(e.status(), e.getMessage());
    }
  }

  static ResponseDefinition error(int status, String title) {
    return json(status, Errors.single(status, title));
  }

  private static ResponseDefinition noContent() {
    return responseDefinition().withStatus(204).withHeader("Cache-Control", "no-store").build();
  }

  private static ResponseDefinition json(int status, Object body) {
    return jsonBuilder(status, body).build();
  }

  private static ResponseDefinitionBuilder jsonBuilder(int status, Object body) {
    return responseDefinition()
        .withStatus(status)
        .withHeader("Content-Type", "application/json")
        .withHeader("Cache-Control", "no-store")
        .withBody(Json.write(body));
  }
}
