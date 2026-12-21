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
    assertThat(tokens.toString(), not(containsString(full.get("token").asText())));

    assertThat(
        admin.send("DELETE", "/__admin/auth/tokens/" + full.get("id").asText(), null).statusCode(),
        is(204));
    assertThat(
        bearer("GET", "/__admin/mappings", null, full.get("token").asText()).statusCode(), is(401));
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
