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

import static com.github.tomakehurst.wiremock.core.WireMockConfiguration.wireMockConfig;
import static org.hamcrest.MatcherAssert.assertThat;
import static org.hamcrest.Matchers.*;
import static org.junit.jupiter.api.Assertions.assertThrows;

import com.fasterxml.jackson.databind.JsonNode;
import com.github.tomakehurst.wiremock.WireMockServer;
import com.github.tomakehurst.wiremock.common.Json;
import com.github.tomakehurst.wiremock.common.Notifier;
import com.github.tomakehurst.wiremock.core.WireMockConfiguration;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Path;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class AdminSessionAuthAcceptanceTest {

  static final String STUB = "{\"request\":{\"url\":\"/x\"},\"response\":{\"status\":200}}";
  static final String ADMIN_PW = "admin password 1";

  @TempDir Path root;

  final CapturingNotifier notifier = new CapturingNotifier();
  final HttpClient http = HttpClient.newHttpClient();
  WireMockServer server;

  @AfterEach
  void stop() {
    if (server != null) {
      server.stop();
    }
  }

  // ---------------------------------------------------------------- disabled

  @Test
  void withoutTheOptionTheAdminApiIsOpenAndHasNoAuthRoutes() throws Exception {
    start(wireMockConfig().dynamicPort().usingFilesUnderDirectory(root.toString()));

    assertThat(send("GET", "/__admin/mappings", null, null, null).statusCode(), is(200));
    assertThat(send("GET", "/__admin/auth/me", null, null, null).statusCode(), is(404));
    assertThat(send("POST", "/__admin/auth/login/totp", "{}", null, null).statusCode(), is(404));
    assertThat(send("POST", "/__admin/auth/totp/setup", "{}", null, null).statusCode(), is(404));
    assertThat(send("POST", "/__admin/auth/totp/enable", "{}", null, null).statusCode(), is(404));
    assertThat(send("POST", "/__admin/auth/totp/disable", "{}", null, null).statusCode(), is(404));
    assertThat(
        send("POST", "/__admin/auth/totp/recovery-codes", "{}", null, null).statusCode(), is(404));
    assertThat(
        send("DELETE", "/__admin/auth/users/admin/totp", null, null, null).statusCode(), is(404));
    assertThat(notifier.joined(), not(containsString("[admin-auth]")));
  }

  @Test
  void cannotBeCombinedWithBasicAuth() {
    WireMockConfiguration config =
        sessionConfig().basicAdminAuthenticator("user", "a long password!");

    IllegalArgumentException e =
        assertThrows(IllegalArgumentException.class, () -> new WireMockServer(config));
    assertThat(e.getMessage(), containsString("--admin-api-basic-auth"));
  }

  // ---------------------------------------------------------------- setup

  @Test
  void logsASetupLinkAndCreatesTheFirstAdminThroughIt() throws Exception {
    start(sessionConfig());

    JsonNode me = json(send("GET", "/__admin/auth/me", null, null, null));
    assertThat(me.get("mode").asText(), is("session"));
    assertThat(me.get("authenticated").asBoolean(), is(false));
    assertThat(me.get("setupRequired").asBoolean(), is(true));

    String token = setupToken();
    HttpResponse<String> setup =
        postJson("/__admin/auth/setup", setupBody(token, "admin", ADMIN_PW), null, null);

    assertThat(setup.statusCode(), is(200));
    String setCookie = setup.headers().firstValue("Set-Cookie").orElseThrow();
    assertThat(setCookie, startsWith("wiremock_session="));
    assertThat(setCookie, containsString("HttpOnly"));
    assertThat(setCookie, containsString("SameSite=Strict"));
    assertThat(setCookie, containsString("Path=/__admin"));
    assertThat(setCookie, not(containsString("Secure")));
    JsonNode body = json(setup);
    assertThat(body.get("user").asText(), is("admin"));
    assertThat(body.get("role").asText(), is("ADMIN"));
    assertThat(body.get("csrfToken").asText().length(), greaterThan(30));

    String cookie = cookie(setup);
    JsonNode meAfter = json(send("GET", "/__admin/auth/me", null, cookie, null));
    assertThat(meAfter.get("authenticated").asBoolean(), is(true));
    assertThat(meAfter.get("setupRequired").asBoolean(), is(false));
    assertThat(notifier.joined(), not(containsString(ADMIN_PW)));
  }

  @Test
  void setupTokenIsSingleUseAndSetupOnlyWorksWithoutUsers() throws Exception {
    start(sessionConfig());
    String token = setupToken();

    assertThat(
        postJson("/__admin/auth/setup", setupBody(token + "x", "admin", ADMIN_PW), null, null)
            .statusCode(),
        is(403));
    assertThat(
        postJson("/__admin/auth/setup", setupBody(token, "admin", "short"), null, null)
            .statusCode(),
        is(400));
    assertThat(
        postJson("/__admin/auth/setup", setupBody(token, "admin", ADMIN_PW), null, null)
            .statusCode(),
        is(200));
    assertThat(
        postJson("/__admin/auth/setup", setupBody(token, "other", ADMIN_PW), null, null)
            .statusCode(),
        is(409));
  }

  @Test
  void usersSurviveARestartAndNoSetupLinkIsLoggedThen() throws Exception {
    start(sessionConfig());
    postJson("/__admin/auth/setup", setupBody(setupToken(), "admin", ADMIN_PW), null, null);
    server.stop();
    notifier.messages.clear();

    start(sessionConfig());

    assertThat(notifier.joined(), not(containsString("#token=")));
    assertThat(login("admin", ADMIN_PW).statusCode(), is(200));
  }

  // ---------------------------------------------------------------- protection

  @Test
  void protectsTheAdminApiButKeepsHealthPublic() throws Exception {
    start(sessionConfig());

    HttpResponse<String> response = send("GET", "/__admin/mappings", null, null, null);
    assertThat(response.statusCode(), is(401));
    assertThat(response.body(), containsString("Authentication required"));
    assertThat(send("POST", "/__admin/mappings", STUB, null, null).statusCode(), is(401));
    assertThat(send("GET", "/__admin/health", null, null, null).statusCode(), is(200));
  }

  @Test
  void loginCreatesANewSessionAndLogoutEndsIt() throws Exception {
    String first = setUpAdmin();

    HttpResponse<String> wrong = login("admin", "wrong password!!");
    assertThat(wrong.statusCode(), is(401));

    HttpResponse<String> ok =
        send("POST", "/__admin/auth/login", loginBody("admin", ADMIN_PW), first, null);
    assertThat(ok.statusCode(), is(200));
    String second = cookie(ok);
    assertThat(second, not(first));
    assertThat(send("GET", "/__admin/mappings", null, first, null).statusCode(), is(401));
    assertThat(send("GET", "/__admin/mappings", null, second, null).statusCode(), is(200));

    String csrf = json(ok).get("csrfToken").asText();
    HttpResponse<String> logout = send("POST", "/__admin/auth/logout", null, second, csrf);
    assertThat(logout.statusCode(), is(204));
    assertThat(
        logout.headers().firstValue("Set-Cookie").orElseThrow(), containsString("Max-Age=0"));
    assertThat(send("GET", "/__admin/mappings", null, second, null).statusCode(), is(401));
  }

  @Test
  void loginNeedsAJsonContentType() throws Exception {
    setUpAdmin();

    HttpRequest request =
        HttpRequest.newBuilder(uri("/__admin/auth/login"))
            .header("Content-Type", "text/plain")
            .POST(HttpRequest.BodyPublishers.ofString(loginBody("admin", ADMIN_PW)))
            .build();

    assertThat(http.send(request, HttpResponse.BodyHandlers.ofString()).statusCode(), is(415));
  }

  @Test
  void mutatingRequestsWithASessionNeedTheCsrfHeader() throws Exception {
    setUpAdmin();
    HttpResponse<String> login = login("admin", ADMIN_PW);
    String cookie = cookie(login);
    String csrf = json(login).get("csrfToken").asText();

    assertThat(send("POST", "/__admin/mappings", STUB, cookie, null).statusCode(), is(403));
    assertThat(send("POST", "/__admin/mappings", STUB, cookie, "wrong").statusCode(), is(403));
    assertThat(send("POST", "/__admin/mappings", STUB, cookie, csrf).statusCode(), is(201));
  }

  @Test
  void loginIsRateLimitedPerIp() throws Exception {
    setUpAdmin();

    for (int i = 0; i < 10; i++) {
      assertThat(login("admin", "wrong password!!").statusCode(), is(401));
    }

    assertThat(login("admin", ADMIN_PW).statusCode(), is(429));
    assertThat(notifier.joined(), containsString("login_rate_limited"));
    assertThat(notifier.joined(), containsString("login_failed user=admin"));
  }

  // ---------------------------------------------------------------- roles

  @Test
  void readOnlyUsersMayOnlyRead() throws Exception {
    Admin admin = adminSession();
    assertThat(
        admin
            .post(
                "/__admin/auth/users",
                "{\"username\":\"viewer\",\"password\":\"viewer password\",\"role\":\"READ_ONLY\"}")
            .statusCode(),
        is(201));
    HttpResponse<String> login = login("viewer", "viewer password");
    String cookie = cookie(login);
    String csrf = json(login).get("csrfToken").asText();

    assertThat(send("GET", "/__admin/mappings", null, cookie, null).statusCode(), is(200));
    assertThat(
        send("POST", "/__admin/requests/find", "{\"method\":\"GET\"}", cookie, csrf).statusCode(),
        is(200));
    assertThat(send("POST", "/__admin/mappings", STUB, cookie, csrf).statusCode(), is(403));
    assertThat(send("POST", "/__admin/reset", null, cookie, csrf).statusCode(), is(403));
    assertThat(send("GET", "/__admin/auth/users", null, cookie, null).statusCode(), is(403));
    assertThat(
        json(send("GET", "/__admin/auth/me", null, cookie, null)).get("role").asText(),
        is("READ_ONLY"));
  }

  @Test
  void adminsManageUsersAndRoleChangesApplyImmediately() throws Exception {
    Admin admin = adminSession();
    admin.post(
        "/__admin/auth/users",
        "{\"username\":\"bob\",\"password\":\"bob password 12\",\"role\":\"READ_ONLY\"}");
    String bob = cookie(login("bob", "bob password 12"));
    String bobCsrf =
        json(send("GET", "/__admin/auth/me", null, bob, null)).get("csrfToken").asText();

    assertThat(send("POST", "/__admin/mappings", STUB, bob, bobCsrf).statusCode(), is(403));
    assertThat(
        admin.send("PUT", "/__admin/auth/users/bob", "{\"role\":\"ADMIN\"}").statusCode(), is(200));
    assertThat(send("POST", "/__admin/mappings", STUB, bob, bobCsrf).statusCode(), is(201));

    JsonNode users = json(admin.send("GET", "/__admin/auth/users", null));
    assertThat(users.toString(), not(containsString("argon2")));
    assertThat(users.get("users").size(), is(2));

    assertThat(admin.send("DELETE", "/__admin/auth/users/admin", null).statusCode(), is(409));
    assertThat(admin.send("DELETE", "/__admin/auth/users/bob", null).statusCode(), is(204));
    assertThat(send("GET", "/__admin/mappings", null, bob, null).statusCode(), is(401));
  }

  @Test
  void userNamesInPathsAreDecoded() throws Exception {
    Admin admin = adminSession();
    admin.post(
        "/__admin/auth/users",
        "{\"username\":\"bob@home\",\"password\":\"bob password 12\",\"role\":\"READ_ONLY\"}");

    assertThat(
        admin.send("PUT", "/__admin/auth/users/bob%40home", "{\"role\":\"ADMIN\"}").statusCode(),
        is(200));
    assertThat(
        admin.send("DELETE", "/__admin/auth/users/bob%40home/totp", null).statusCode(), is(204));
    assertThat(admin.send("DELETE", "/__admin/auth/users/bob%40home", null).statusCode(), is(204));
    assertThat(admin.send("DELETE", "/__admin/auth/users/%61dmin", null).statusCode(), is(409));
  }

  @Test
  void encodedPathsDoNotGetAroundTheAccessRules() throws Exception {
    Admin admin = adminSession();
    admin.post(
        "/__admin/auth/users",
        "{\"username\":\"viewer\",\"password\":\"viewer password\",\"role\":\"READ_ONLY\"}");
    HttpResponse<String> login = login("viewer", "viewer password");
    Admin viewer = new Admin(cookie(login), json(login).get("csrfToken").asText());

    for (String path :
        List.of(
            "/__admin/auth/%6de",
            "/__admin/auth/me%2F..%2Fusers",
            "/__admin/auth/me/%2e%2e/users",
            "/__admin/health%2F..%2Fmappings",
            "/__admin/webapp/%2e%2e/mappings",
            "/__admin/files/..%2Fauth%2Fusers.json")) {
      HttpResponse<String> response = send("GET", path, null, null, null);
      assertThat(path, response.statusCode(), is(401));
    }
    for (String path :
        List.of(
            "/__admin/%61uth/users",
            "/__admin/auth%2Fusers",
            "/__admin/files/%2e%2e/auth/users",
            "/__admin/files/..%2Fauth%2Fusers.json",
            "/__admin/files/%2e%2e%5Cauth%5Cusers.json",
            "/__admin/files/..%2Fauth%2Fsecret.key")) {
      HttpResponse<String> response = viewer.send("GET", path, null);
      assertThat(path, response.statusCode(), oneOf(403, 404));
      assertThat(path, response.body(), not(containsString("argon2")));
    }
    assertThat(viewer.send("PUT", "/__admin/files/%61.json", "x").statusCode(), is(403));
    assertThat(viewer.send("DELETE", "/__admin/auth/users/%61dmin", null).statusCode(), is(403));
    assertThat(viewer.send("PUT", "/__admin/scenarios/%61/state", null).statusCode(), is(403));
  }

  @Test
  void usersCanChangeTheirOwnPassword() throws Exception {
    Admin admin = adminSession();

    assertThat(
        admin
            .post(
                "/__admin/auth/password",
                "{\"currentPassword\":\"wrong password!!\",\"newPassword\":\"new admin password\"}")
            .statusCode(),
        is(403));
    assertThat(
        admin
            .post(
                "/__admin/auth/password",
                "{\"currentPassword\":\"" + ADMIN_PW + "\",\"newPassword\":\"new admin password\"}")
            .statusCode(),
        is(204));
    assertThat(login("admin", ADMIN_PW).statusCode(), is(401));
    assertThat(login("admin", "new admin password").statusCode(), is(200));
  }

  // ---------------------------------------------------------------- tokens

  @Test
  void apiTokensAuthenticateWithTheirRoleAndWithoutCsrf() throws Exception {
    Admin admin = adminSession();
    JsonNode readOnly =
        json(admin.post("/__admin/auth/tokens", "{\"name\":\"ci-read\",\"role\":\"READ_ONLY\"}"));
    JsonNode full =
        json(admin.post("/__admin/auth/tokens", "{\"name\":\"ci\",\"role\":\"ADMIN\"}"));

    assertThat(readOnly.get("token").asText(), startsWith("wmt_"));
    assertThat(
        bearer("GET", "/__admin/mappings", null, readOnly.get("token").asText()).statusCode(),
        is(200));
    assertThat(
        bearer("POST", "/__admin/mappings", STUB, readOnly.get("token").asText()).statusCode(),
        is(403));
    assertThat(
        bearer("POST", "/__admin/mappings", STUB, full.get("token").asText()).statusCode(),
        is(201));
    assertThat(bearer("GET", "/__admin/mappings", null, "wmt_invalid").statusCode(), is(401));

    JsonNode tokens = json(admin.send("GET", "/__admin/auth/tokens", null));
    assertThat(tokens.get("tokens").size(), is(2));
    assertThat(
        java.time.Instant.parse(tokens.get("tokens").get(1).get("lastUsedAt").asText()),
        lessThanOrEqualTo(java.time.Instant.now()));
    assertThat(tokens.toString(), not(containsString(full.get("token").asText())));

    assertThat(
        admin.send("DELETE", "/__admin/auth/tokens/" + full.get("id").asText(), null).statusCode(),
        is(204));
    assertThat(
        bearer("GET", "/__admin/mappings", null, full.get("token").asText()).statusCode(), is(401));
  }

  // ---------------------------------------------------------------- TOTP

  @Test
  void usersWithoutTotpLogInWithThePasswordOnly() throws Exception {
    Admin admin = adminSession();

    JsonNode me = json(admin.send("GET", "/__admin/auth/me", null));
    assertThat(me.get("totpEnabled").asBoolean(), is(false));
    HttpResponse<String> login = login("admin", ADMIN_PW);
    assertThat(login.statusCode(), is(200));
    assertThat(json(login).has("mfaRequired"), is(false));
    assertThat(login.headers().firstValue("Set-Cookie").isPresent(), is(true));
  }

  @Test
  void usersSetUpTotpAndThenNeedACodeAfterThePassword() throws Exception {
    Admin admin = adminSession();

    JsonNode setup = json(admin.post("/__admin/auth/totp/setup", "{}"));
    String secret = setup.get("secret").asText();
    assertThat(
        setup.get("otpauthUri").asText(),
        is(
            "otpauth://totp/WireMock:admin?secret="
                + secret
                + "&issuer=WireMock"
                + "&algorithm=SHA1&digits=6&period=30"));
    assertThat(admin.post("/__admin/auth/totp/enable", code("wrong!")).statusCode(), is(400));
    HttpResponse<String> enabled = admin.post("/__admin/auth/totp/enable", code(totp(secret, 0)));
    assertThat(enabled.statusCode(), is(200));
    assertThat(json(enabled).get("recoveryCodes").size(), is(10));
    JsonNode me = json(admin.send("GET", "/__admin/auth/me", null));
    assertThat(me.get("totpEnabled").asBoolean(), is(true));
    assertThat(me.get("recoveryCodesLeft").asInt(), is(10));

    HttpResponse<String> first = login("admin", ADMIN_PW);
    assertThat(first.statusCode(), is(200));
    assertThat(first.headers().firstValue("Set-Cookie").isPresent(), is(false));
    JsonNode pending = json(first);
    assertThat(pending.get("mfaRequired").asBoolean(), is(true));
    assertThat(pending.get("authenticated").asBoolean(), is(false));
    String pendingToken = pending.get("pendingToken").asText();
    assertThat(
        send("GET", "/__admin/mappings", null, "wiremock_session=" + pendingToken, null)
            .statusCode(),
        is(401));

    String next = totp(secret, 1);
    HttpResponse<String> second = loginTotp(pendingToken, "code", next);
    assertThat(second.statusCode(), is(200));
    JsonNode session = json(second);
    assertThat(session.get("authenticated").asBoolean(), is(true));
    assertThat(session.get("user").asText(), is("admin"));
    assertThat(send("GET", "/__admin/mappings", null, cookie(second), null).statusCode(), is(200));

    assertThat(loginTotp(pendingToken, "code", next).statusCode(), is(401));
    String recoveryCode = json(enabled).get("recoveryCodes").get(0).asText();
    assertThat(loginTotp(pendingToken, "recoveryCode", recoveryCode).statusCode(), is(401));
    String again = json(login("admin", ADMIN_PW)).get("pendingToken").asText();
    assertThat(loginTotp(again, "code", next).statusCode(), is(401));
    assertThat(notifier.joined(), containsString("login_mfa_failed user=admin"));
  }

  @Test
  void wrongPasswordsOfTotpUsersLookLikeAnyOtherWrongPassword() throws Exception {
    Admin admin = adminSession();
    enableTotp(admin);

    HttpResponse<String> wrong = login("admin", "wrong password!!");
    HttpResponse<String> unknown = login("nobody", "wrong password!!");

    assertThat(wrong.statusCode(), is(401));
    assertThat(wrong.body(), is(unknown.body()));
    assertThat(wrong.body(), not(containsString("pendingToken")));
  }

  @Test
  void recoveryCodesLogInOnceEach() throws Exception {
    Admin admin = adminSession();
    List<String> codes = enableTotp(admin).recoveryCodes;

    String token = json(login("admin", ADMIN_PW)).get("pendingToken").asText();
    HttpResponse<String> ok = loginTotp(token, "recoveryCode", codes.get(0).toUpperCase());
    assertThat(ok.statusCode(), is(200));
    assertThat(
        json(send("GET", "/__admin/auth/me", null, cookie(ok), null))
            .get("recoveryCodesLeft")
            .asInt(),
        is(9));

    String again = json(login("admin", ADMIN_PW)).get("pendingToken").asText();
    assertThat(loginTotp(again, "recoveryCode", codes.get(0)).statusCode(), is(401));
    assertThat(loginTotp(again, "recoveryCode", codes.get(1)).statusCode(), is(200));
  }

  @Test
  void aPendingLoginAllowsAtMostFiveAttempts() throws Exception {
    Admin admin = adminSession();
    String secret = enableTotp(admin).secret;
    String token = json(login("admin", ADMIN_PW)).get("pendingToken").asText();

    for (int i = 0; i < 5; i++) {
      assertThat(loginTotp(token, "code", "000000x").statusCode(), is(401));
    }

    assertThat(loginTotp(token, "code", totp(secret, 1)).statusCode(), is(401));
  }

  @Test
  void theSecondStepIsRateLimitedPerIp() throws Exception {
    Admin admin = adminSession();
    enableTotp(admin);

    for (int i = 0; i < 2; i++) {
      String token = json(login("admin", ADMIN_PW)).get("pendingToken").asText();
      for (int j = 0; j < 5; j++) {
        assertThat(loginTotp(token, "code", "000000x").statusCode(), is(401));
      }
    }

    String token = "anything";
    assertThat(loginTotp(token, "code", "123456").statusCode(), is(429));
    assertThat(notifier.joined(), containsString("login_mfa_rate_limited"));
  }

  @Test
  void theSecondStepIsRateLimitedPerUserAcrossAddresses() throws Exception {
    start(
        wireMockConfig()
            .dynamicPort()
            .usingFilesUnderDirectory(root.toString())
            .notifier(notifier)
            .adminAuthSettings(
                AdminAuthSettings.builder().sessionEnabled(true).trustProxy(true).build()));
    HttpResponse<String> setup =
        postJson("/__admin/auth/setup", setupBody(setupToken(), "admin", ADMIN_PW), null, null);
    enableTotp(new Admin(cookie(setup), json(setup).get("csrfToken").asText()));

    int ip = 1;
    for (int i = 0; i < 2; i++) {
      String token =
          json(fromIp(ip++, "/__admin/auth/login", loginBody("admin", ADMIN_PW)))
              .get("pendingToken")
              .asText();
      for (int j = 0; j < 5; j++) {
        assertThat(fromIp(ip++, "/__admin/auth/login/totp", totpBody(token)).statusCode(), is(401));
      }
    }
    String token =
        json(fromIp(ip++, "/__admin/auth/login", loginBody("admin", ADMIN_PW)))
            .get("pendingToken")
            .asText();

    assertThat(fromIp(ip, "/__admin/auth/login/totp", totpBody(token)).statusCode(), is(429));
    assertThat(notifier.joined(), containsString("login_mfa_rate_limited user=admin"));
  }

  @Test
  void aPasswordChangeEndsPendingLogins() throws Exception {
    Admin admin = adminSession();
    String secret = enableTotp(admin).secret;
    String token = json(login("admin", ADMIN_PW)).get("pendingToken").asText();

    admin.post(
        "/__admin/auth/password",
        "{\"currentPassword\":\"" + ADMIN_PW + "\",\"newPassword\":\"new admin password\"}");

    assertThat(loginTotp(token, "code", totp(secret, 1)).statusCode(), is(401));
  }

  @Test
  void theSecondStepNeedsAJsonContentType() throws Exception {
    setUpAdmin();

    HttpRequest request =
        HttpRequest.newBuilder(uri("/__admin/auth/login/totp"))
            .header("Content-Type", "text/plain")
            .POST(HttpRequest.BodyPublishers.ofString("{\"pendingToken\":\"x\",\"code\":\"1\"}"))
            .build();

    assertThat(http.send(request, HttpResponse.BodyHandlers.ofString()).statusCode(), is(415));
  }

  @Test
  void disablingTotpNeedsTheCurrentPassword() throws Exception {
    Admin admin = adminSession();
    enableTotp(admin);

    assertThat(
        admin
            .post("/__admin/auth/totp/disable", "{\"password\":\"wrong password!!\"}")
            .statusCode(),
        is(403));
    assertThat(
        admin
            .post("/__admin/auth/totp/disable", "{\"password\":\"" + ADMIN_PW + "\"}")
            .statusCode(),
        is(204));

    assertThat(json(login("admin", ADMIN_PW)).has("mfaRequired"), is(false));
    assertThat(
        admin
            .post("/__admin/auth/totp/disable", "{\"password\":\"" + ADMIN_PW + "\"}")
            .statusCode(),
        is(409));
  }

  @Test
  void newRecoveryCodesReplaceTheOldOnesAndKeepTotpOn() throws Exception {
    Admin admin = adminSession();
    Enabled enabled = enableTotp(admin);

    HttpResponse<String> renewed =
        admin.post("/__admin/auth/totp/recovery-codes", password(ADMIN_PW));

    assertThat(renewed.statusCode(), is(200));
    assertThat(renewed.headers().firstValue("Cache-Control").orElseThrow(), is("no-store"));
    List<String> codes = new java.util.ArrayList<>();
    json(renewed).get("recoveryCodes").forEach(c -> codes.add(c.asText()));
    assertThat(codes, hasSize(10));
    assertThat(codes, not(hasItem(in(enabled.recoveryCodes))));
    JsonNode me = json(admin.send("GET", "/__admin/auth/me", null));
    assertThat(me.get("totpEnabled").asBoolean(), is(true));
    assertThat(me.get("recoveryCodesLeft").asInt(), is(10));

    String pending = json(login("admin", ADMIN_PW)).get("pendingToken").asText();
    assertThat(
        loginTotp(pending, "recoveryCode", enabled.recoveryCodes.get(0)).statusCode(), is(401));
    assertThat(loginTotp(pending, "recoveryCode", codes.get(0)).statusCode(), is(200));
    pending = json(login("admin", ADMIN_PW)).get("pendingToken").asText();
    assertThat(loginTotp(pending, "code", totp(enabled.secret, 1)).statusCode(), is(200));

    assertThat(notifier.joined(), containsString("totp_recovery_codes_renewed user=admin"));
    assertThat(notifier.joined(), not(containsString(codes.get(1))));
  }

  @Test
  void newRecoveryCodesNeedThePasswordCsrfJsonASessionAndTotp() throws Exception {
    String path = "/__admin/auth/totp/recovery-codes";
    Admin admin = adminSession();
    assertThat(admin.post(path, password(ADMIN_PW)).statusCode(), is(409));
    enableTotp(admin);

    assertThat(admin.post(path, password("wrong password!!")).statusCode(), is(403));
    assertThat(admin.post(path, "{}").statusCode(), is(403));
    assertThat(notifier.joined(), containsString("totp_recovery_codes_failed user=admin"));
    assertThat(send("POST", path, password(ADMIN_PW), admin.cookie, null).statusCode(), is(403));
    assertThat(send("POST", path, password(ADMIN_PW), null, null).statusCode(), is(401));
    HttpRequest text =
        HttpRequest.newBuilder(uri(path))
            .header("Content-Type", "text/plain")
            .header("Cookie", admin.cookie)
            .header("X-WireMock-Csrf", admin.csrf)
            .POST(HttpRequest.BodyPublishers.ofString(password(ADMIN_PW)))
            .build();
    assertThat(http.send(text, HttpResponse.BodyHandlers.ofString()).statusCode(), is(415));
    String token =
        json(admin.post("/__admin/auth/tokens", "{\"name\":\"ci\",\"role\":\"ADMIN\"}"))
            .get("token")
            .asText();
    HttpRequest withToken =
        HttpRequest.newBuilder(uri(path))
            .header("Content-Type", "application/json")
            .header("Authorization", "Bearer " + token)
            .POST(HttpRequest.BodyPublishers.ofString(password(ADMIN_PW)))
            .build();
    assertThat(http.send(withToken, HttpResponse.BodyHandlers.ofString()).statusCode(), is(400));

    assertThat(
        json(admin.send("GET", "/__admin/auth/me", null)).get("recoveryCodesLeft").asInt(), is(10));
  }

  @Test
  void newRecoveryCodesShareTheRateLimitOfPasswordChecks() throws Exception {
    Admin admin = adminSession();
    enableTotp(admin);

    // adminSession() used one of the ten attempts
    for (int i = 0; i < 9; i++) {
      assertThat(
          admin
              .post("/__admin/auth/totp/recovery-codes", password("wrong password!!"))
              .statusCode(),
          is(403));
    }

    assertThat(
        admin.post("/__admin/auth/totp/recovery-codes", password(ADMIN_PW)).statusCode(), is(429));
    assertThat(admin.post("/__admin/auth/totp/disable", password(ADMIN_PW)).statusCode(), is(429));
  }

  static String password(String password) {
    return "{\"password\":\"" + password + "\"}";
  }

  @Test
  void setupIsRefusedWhileTotpIsEnabledAndNeedsCsrf() throws Exception {
    Admin admin = adminSession();

    assertThat(
        send("POST", "/__admin/auth/totp/setup", "{}", admin.cookie, null).statusCode(), is(403));
    enableTotp(admin);
    assertThat(admin.post("/__admin/auth/totp/setup", "{}").statusCode(), is(409));
  }

  @Test
  void readOnlyUsersManageTheirOwnTotpAndAdminsResetIt() throws Exception {
    Admin admin = adminSession();
    admin.post(
        "/__admin/auth/users",
        "{\"username\":\"viewer\",\"password\":\"viewer password\",\"role\":\"READ_ONLY\"}");
    HttpResponse<String> login = login("viewer", "viewer password");
    Admin viewer = new Admin(cookie(login), json(login).get("csrfToken").asText());

    Enabled enabled = enableTotp(viewer);
    assertThat(enabled.recoveryCodes, hasSize(10));
    assertThat(
        viewer.post("/__admin/auth/totp/recovery-codes", password("viewer password")).statusCode(),
        is(200));
    JsonNode users = json(admin.send("GET", "/__admin/auth/users", null));
    assertThat(users.toString(), containsString("\"totpEnabled\":true"));
    assertThat(users.toString(), not(containsString(enabled.secret)));
    assertThat(users.toString(), not(containsString("recoveryCodes")));
    assertThat(
        viewer.send("DELETE", "/__admin/auth/users/viewer/totp", null).statusCode(), is(403));

    assertThat(admin.send("DELETE", "/__admin/auth/users/viewer/totp", null).statusCode(), is(204));
    assertThat(admin.send("DELETE", "/__admin/auth/users/nobody/totp", null).statusCode(), is(404));
    assertThat(json(login("viewer", "viewer password")).has("mfaRequired"), is(false));
    assertThat(notifier.joined(), containsString("totp_reset user=viewer?by:admin"));
  }

  @Test
  void enablingTotpEndsTheOtherSessionsOfTheUser() throws Exception {
    Admin admin = adminSession();
    String other = cookie(login("admin", ADMIN_PW));

    enableTotp(admin);

    assertThat(send("GET", "/__admin/mappings", null, other, null).statusCode(), is(401));
    assertThat(admin.send("GET", "/__admin/mappings", null).statusCode(), is(200));
  }

  @Test
  void apiTokensCantSetUpTotp() throws Exception {
    Admin admin = adminSession();
    String token =
        json(admin.post("/__admin/auth/tokens", "{\"name\":\"ci\",\"role\":\"ADMIN\"}"))
            .get("token")
            .asText();

    assertThat(bearer("POST", "/__admin/auth/totp/setup", "{}", token).statusCode(), is(400));
  }

  @Test
  void secretsCodesAndTokensOfTheTotpFlowAreNeverLogged() throws Exception {
    Admin admin = adminSession();
    Enabled enabled = enableTotp(admin);
    String token = json(login("admin", ADMIN_PW)).get("pendingToken").asText();
    String code = totp(enabled.secret, 1);
    loginTotp(token, "code", code);

    String log = notifier.joined();
    assertThat(log, not(containsString(enabled.secret)));
    assertThat(log, not(containsString(token)));
    assertThat(log, not(containsString("\"" + code + "\"")));
    for (String recoveryCode : enabled.recoveryCodes) {
      assertThat(log, not(containsString(recoveryCode)));
    }
  }

  @Test
  void totpSecretsAreStoredEncrypted() throws Exception {
    Admin admin = adminSession();
    String secret = enableTotp(admin).secret;

    String users = java.nio.file.Files.readString(root.resolve("auth").resolve("users.json"));
    assertThat(users, matchesPattern("(?s).*\"totpSecret\" ?: ?\"v1:.*"));
    assertThat(users, not(containsString(secret)));
    assertThat(java.nio.file.Files.exists(root.resolve("auth").resolve("secret.key")), is(true));
  }

  static class Enabled {
    final String secret;
    final List<String> recoveryCodes;

    Enabled(String secret, List<String> recoveryCodes) {
      this.secret = secret;
      this.recoveryCodes = recoveryCodes;
    }
  }

  Enabled enableTotp(Admin user) throws Exception {
    String secret = json(user.post("/__admin/auth/totp/setup", "{}")).get("secret").asText();
    HttpResponse<String> enabled = user.post("/__admin/auth/totp/enable", code(totp(secret, 0)));
    assertThat(enabled.body(), enabled.statusCode(), is(200));
    List<String> codes = new java.util.ArrayList<>();
    json(enabled).get("recoveryCodes").forEach(c -> codes.add(c.asText()));
    return new Enabled(secret, codes);
  }

  static String totp(String secret, int stepOffset) {
    long step = Totp.step(java.time.Instant.now()) + stepOffset;
    return Totp.code(Totp.fromBase32(secret), step, 6, "HmacSHA1");
  }

  HttpResponse<String> fromIp(int ip, String path, String body) throws Exception {
    HttpRequest request =
        HttpRequest.newBuilder(uri(path))
            .header("Content-Type", "application/json")
            .header("X-Forwarded-For", "10.0.0." + ip)
            .POST(HttpRequest.BodyPublishers.ofString(body))
            .build();
    return http.send(request, HttpResponse.BodyHandlers.ofString());
  }

  static String totpBody(String pendingToken) {
    return "{\"pendingToken\":\"" + pendingToken + "\",\"code\":\"000000x\"}";
  }

  static String code(String code) {
    return "{\"code\":\"" + code + "\"}";
  }

  HttpResponse<String> loginTotp(String pendingToken, String field, String value) throws Exception {
    return postJson(
        "/__admin/auth/login/totp",
        "{\"pendingToken\":\"" + pendingToken + "\",\"" + field + "\":\"" + value + "\"}",
        null,
        null);
  }

  // ---------------------------------------------------------------- proxy

  @Test
  void marksTheCookieSecureBehindATrustedHttpsProxyOnly() throws Exception {
    start(
        wireMockConfig()
            .dynamicPort()
            .usingFilesUnderDirectory(root.toString())
            .notifier(notifier)
            .adminAuthSettings(
                AdminAuthSettings.builder().sessionEnabled(true).trustProxy(true).build()));
    postJson("/__admin/auth/setup", setupBody(setupToken(), "admin", ADMIN_PW), null, null);

    HttpResponse<String> viaProxy =
        postJson("/__admin/auth/login", loginBody("admin", ADMIN_PW), null, "https");
    assertThat(
        viaProxy.headers().firstValue("Set-Cookie").orElseThrow(), containsString("; Secure"));

    HttpResponse<String> direct = login("admin", ADMIN_PW);
    assertThat(
        direct.headers().firstValue("Set-Cookie").orElseThrow(), not(containsString("Secure")));
  }

  @Test
  void ignoresForwardedProtoWithoutTrustedProxy() throws Exception {
    setUpAdmin();

    HttpResponse<String> response =
        postJson("/__admin/auth/login", loginBody("admin", ADMIN_PW), null, "https");

    assertThat(
        response.headers().firstValue("Set-Cookie").orElseThrow(), not(containsString("Secure")));
  }

  // ---------------------------------------------------------------- helpers

  WireMockConfiguration sessionConfig() {
    return wireMockConfig()
        .dynamicPort()
        .usingFilesUnderDirectory(root.toString())
        .notifier(notifier)
        .adminSessionAuth();
  }

  void start(WireMockConfiguration config) {
    server = new WireMockServer(config);
    server.start();
  }

  String setupToken() {
    Matcher m =
        Pattern.compile("/__admin/webapp/setup#token=([A-Za-z0-9_-]+)").matcher(notifier.joined());
    assertThat("setup link logged", m.find(), is(true));
    String token = m.group(1);
    while (m.find()) {
      token = m.group(1);
    }
    return token;
  }

  /** Starts a session-auth server with an admin and returns the admin's session cookie. */
  String setUpAdmin() throws Exception {
    start(sessionConfig());
    return cookie(
        postJson("/__admin/auth/setup", setupBody(setupToken(), "admin", ADMIN_PW), null, null));
  }

  Admin adminSession() throws Exception {
    setUpAdmin();
    HttpResponse<String> login = login("admin", ADMIN_PW);
    return new Admin(cookie(login), json(login).get("csrfToken").asText());
  }

  class Admin {
    final String cookie;
    final String csrf;

    Admin(String cookie, String csrf) {
      this.cookie = cookie;
      this.csrf = csrf;
    }

    HttpResponse<String> post(String path, String body) throws Exception {
      return send("POST", path, body);
    }

    HttpResponse<String> send(String method, String path, String body) throws Exception {
      return AdminSessionAuthAcceptanceTest.this.send(method, path, body, cookie, csrf);
    }
  }

  HttpResponse<String> login(String user, String password) throws Exception {
    return postJson("/__admin/auth/login", loginBody(user, password), null, null);
  }

  static String loginBody(String user, String password) {
    return "{\"username\":\"" + user + "\",\"password\":\"" + password + "\"}";
  }

  static String setupBody(String token, String user, String password) {
    return "{\"token\":\""
        + token
        + "\",\"username\":\""
        + user
        + "\",\"password\":\""
        + password
        + "\"}";
  }

  HttpResponse<String> postJson(String path, String body, String cookie, String forwardedProto)
      throws Exception {
    HttpRequest.Builder builder =
        HttpRequest.newBuilder(uri(path))
            .header("Content-Type", "application/json")
            .POST(HttpRequest.BodyPublishers.ofString(body));
    if (cookie != null) {
      builder.header("Cookie", cookie);
    }
    if (forwardedProto != null) {
      builder.header("X-Forwarded-Proto", forwardedProto);
    }
    return http.send(builder.build(), HttpResponse.BodyHandlers.ofString());
  }

  HttpResponse<String> send(String method, String path, String body, String cookie, String csrf)
      throws Exception {
    HttpRequest.Builder builder =
        HttpRequest.newBuilder(uri(path))
            .header("Content-Type", "application/json")
            .method(
                method,
                body == null
                    ? HttpRequest.BodyPublishers.noBody()
                    : HttpRequest.BodyPublishers.ofString(body));
    if (cookie != null) {
      builder.header("Cookie", cookie);
    }
    if (csrf != null) {
      builder.header("X-WireMock-Csrf", csrf);
    }
    return http.send(builder.build(), HttpResponse.BodyHandlers.ofString());
  }

  HttpResponse<String> bearer(String method, String path, String body, String token)
      throws Exception {
    HttpRequest request =
        HttpRequest.newBuilder(uri(path))
            .header("Authorization", "Bearer " + token)
            .method(
                method,
                body == null
                    ? HttpRequest.BodyPublishers.noBody()
                    : HttpRequest.BodyPublishers.ofString(body))
            .build();
    return http.send(request, HttpResponse.BodyHandlers.ofString());
  }

  URI uri(String path) {
    return URI.create("http://localhost:" + server.port() + path);
  }

  static String cookie(HttpResponse<String> response) {
    String setCookie = response.headers().firstValue("Set-Cookie").orElseThrow();
    return setCookie.substring(0, setCookie.indexOf(';'));
  }

  static JsonNode json(HttpResponse<String> response) {
    return Json.node(response.body());
  }

  static class CapturingNotifier implements Notifier {
    final List<String> messages = new CopyOnWriteArrayList<>();

    @Override
    public void info(String message) {
      messages.add(message);
    }

    @Override
    public void error(String message) {
      messages.add(message);
    }

    @Override
    public void error(String message, Throwable t) {
      messages.add(message);
    }

    String joined() {
      return String.join("\n", messages);
    }
  }
}
