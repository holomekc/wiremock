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
import static com.github.tomakehurst.wiremock.gui.auth.AdminSessionAuthAcceptanceTest.json;
import static com.github.tomakehurst.wiremock.gui.auth.AdminSessionAuthAcceptanceTest.loginBody;
import static com.github.tomakehurst.wiremock.gui.auth.AdminSessionAuthAcceptanceTest.password;
import static com.github.tomakehurst.wiremock.gui.auth.AdminSessionAuthAcceptanceTest.setupBody;
import static java.nio.charset.StandardCharsets.UTF_8;
import static org.hamcrest.MatcherAssert.assertThat;
import static org.hamcrest.Matchers.*;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.github.tomakehurst.wiremock.WireMockServer;
import com.github.tomakehurst.wiremock.common.Json;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Path;
import java.time.Instant;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.eclipse.jetty.client.api.ContentResponse;
import org.eclipse.jetty.client.util.StringRequestContent;
import org.eclipse.jetty.http.HttpVersion;
import org.eclipse.jetty.http2.client.HTTP2Client;
import org.eclipse.jetty.http2.client.http.HttpClientTransportOverHTTP2;
import org.eclipse.jetty.io.ClientConnector;
import org.eclipse.jetty.util.ssl.SslContextFactory;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class PasskeyAcceptanceTest {

  static final String ADMIN_PW = "admin password 1";
  static final String VIEWER_PW = "viewer password";
  static final String OWN = "/__admin/auth/passkeys";
  static final String OWN_OPTIONS = "/__admin/auth/passkeys/options";
  static final String LOGIN = "/__admin/auth/login/passkey";
  static final String LOGIN_OPTIONS = "/__admin/auth/login/passkey/options";
  static final String HTTPS_AND_HOST_NAME = "Passkeys need HTTPS and a host name";

  @TempDir Path root;

  final AdminSessionAuthAcceptanceTest.CapturingNotifier notifier =
      new AdminSessionAuthAcceptanceTest.CapturingNotifier();
  final HttpClient http = HttpClient.newHttpClient();
  final SoftwareAuthenticator device = SoftwareAuthenticator.ec();
  WireMockServer server;
  Client admin;
  int nextIp = 1;

  @AfterEach
  void stop() {
    if (server != null) {
      server.stop();
    }
  }

  @Test
  void withoutTheOptionThereAreNoPasskeyRoutes() throws Exception {
    server =
        new WireMockServer(
            wireMockConfig().dynamicPort().usingFilesUnderDirectory(root.toString()));
    server.start();
    Client anonymous = new Client();

    assertThat(anonymous.post(LOGIN_OPTIONS, "{}").statusCode(), is(404));
    assertThat(anonymous.post(LOGIN, "{}").statusCode(), is(404));
    assertThat(anonymous.send("GET", OWN, null).statusCode(), is(404));
  }

  @Test
  void usersAddAPasskeyAndLogInWithItAlone() throws Exception {
    startWithAdmin();
    Client anonymous = new Client();
    assertThat(me(anonymous).get("passkeyLogin").asBoolean(true), is(false));

    HttpResponse<String> options = admin.post(OWN_OPTIONS, password(ADMIN_PW));
    assertThat(options.statusCode(), is(200));
    assertThat(options.headers().firstValue("Cache-Control").orElseThrow(), is("no-store"));
    assertThat(json(options).get("rp").get("id").asText(), is("localhost"));
    HttpResponse<String> added =
        admin.post(OWN, atServer(device).register(challenge(options), " iPad ").toString());

    assertThat(added.body(), added.statusCode(), is(201));
    JsonNode view = json(added);
    assertThat(view.get("id").asText(), is(device.id()));
    assertThat(view.get("name").asText(), is("iPad"));
    assertThat(view.has("lastUsedAt"), is(true));
    assertThat(view.get("lastUsedAt").isNull(), is(true));
    assertThat(view.size(), is(4));
    assertThat(json(admin.send("GET", OWN, null)).get("passkeys").get(0), is(view));
    assertThat(me(anonymous).get("passkeyLogin").asBoolean(), is(true));
    assertThat(me(anonymous).get("authenticated").asBoolean(), is(false));
    assertThat(passkeyCounts(), is("admin=1"));

    HttpResponse<String> login = passkeyLogin(device);
    assertThat(login.body(), login.statusCode(), is(200));
    JsonNode body = json(login);
    assertThat(body.get("authenticated").asBoolean(), is(true));
    assertThat(body.get("user").asText(), is("admin"));
    assertThat(body.get("role").asText(), is("ADMIN"));
    assertThat(body.get("passkeyLogin").asBoolean(), is(true));
    assertThat(login.headers().firstValue("Set-Cookie").orElseThrow(), containsString("HttpOnly"));
    Client viaPasskey = new Client(login);
    assertThat(viaPasskey.send("GET", "/__admin/mappings", null).statusCode(), is(200));
    assertThat(viaPasskey.post("/__admin/mappings/reset", "").statusCode(), is(200));
    JsonNode used = json(admin.send("GET", OWN, null)).get("passkeys").get(0);
    assertThat(Instant.parse(used.get("lastUsedAt").asText()), lessThanOrEqualTo(Instant.now()));
    assertThat(notifier.joined(), containsString("passkey_added user=admin"));
    assertThat(notifier.joined(), containsString("login_with_passkey user=admin"));

    server.stop();
    start(List.of(), true);
    assertThat(passkeyLogin(device).statusCode(), is(200));
  }

  @Test
  void aPasskeyLoginNeedsNoTotpAndThePasswordStillDoes() throws Exception {
    startWithAdmin();
    addPasskey(admin, ADMIN_PW, device);
    String secret = json(admin.post("/__admin/auth/totp/setup", "{}")).get("secret").asText();
    String code = AdminSessionAuthAcceptanceTest.totp(secret, 0);
    assertThat(
        admin.post("/__admin/auth/totp/enable", "{\"code\":\"" + code + "\"}").statusCode(),
        is(200));

    HttpResponse<String> login = passkeyLogin(device);

    assertThat(login.statusCode(), is(200));
    assertThat(json(login).get("totpEnabled").asBoolean(), is(true));
    assertThat(json(login).has("mfaRequired"), is(false));
    assertThat(json(login("admin", ADMIN_PW)).get("mfaRequired").asBoolean(), is(true));
  }

  @Test
  void everyFailedLoginLooksTheSameAndTheReasonIsOnlyInTheAuditLog() throws Exception {
    startWithAdmin();
    addPasskey(admin, ADMIN_PW, device);
    SoftwareAuthenticator unknown = SoftwareAuthenticator.ec();
    SoftwareAuthenticator wrongKey = SoftwareAuthenticator.ec();
    wrongKey.credentialId = device.credentialId;
    atServer(device);

    List<String> answers =
        List.of(
            atServer(unknown).login(loginChallenge(), null).toString(),
            atServer(wrongKey).login(loginChallenge(), null).toString(),
            device.login("unknown", null).toString(),
            device.login(loginChallenge(), "AAAA").toString(),
            device.login(loginChallenge(), null).put("id", "!!!").toString(),
            device.login(loginChallenge(), null).put("authenticatorData", "AAAA").toString(),
            "{}",
            "[]",
            "",
            "{\"id\":");
    String expected = null;
    for (String answer : answers) {
      HttpResponse<String> response = new Client().post(LOGIN, answer);
      assertThat(answer, response.statusCode(), is(401));
      assertThat(response.headers().firstValue("Set-Cookie").isPresent(), is(false));
      assertThat(title(response), is("Passkey not accepted"));
      expected = expected == null ? response.body() : expected;
      assertThat(response.body(), is(expected));
    }

    String log = notifier.joined();
    assertThat(log, containsString("login_passkey_failed user=- "));
    assertThat(log, containsString("reason=\"unknown passkey\""));
    assertThat(log, containsString("login_passkey_failed user=admin "));
    assertThat(log, containsString("reason=\"signature is wrong\""));
    assertThat(log, containsString("reason=\"challenge unknown, used or expired\""));
  }

  @Test
  void anAnswerWorksOnlyOnce() throws Exception {
    startWithAdmin();
    addPasskey(admin, ADMIN_PW, device);
    String answer = atServer(device).login(loginChallenge(), null).toString();

    assertThat(new Client().post(LOGIN, answer).statusCode(), is(200));
    assertThat(new Client().post(LOGIN, answer).statusCode(), is(401));
  }

  @Test
  void passkeyRoutesShareTheRateLimitOfTheLogin() throws Exception {
    startWithAdmin();
    Client client = new Client().fromIp("10.1.1.1");
    for (int i = 0; i < 5; i++) {
      assertThat(client.post(LOGIN_OPTIONS, "{}").statusCode(), is(200));
      assertThat(client.post(LOGIN, "{}").statusCode(), is(401));
    }

    HttpResponse<String> login = client.post(LOGIN, "{}");
    assertThat(login.statusCode(), is(429));
    assertThat(title(login), is("Too many login attempts, try again later"));
    assertThat(client.post(LOGIN_OPTIONS, "{}").statusCode(), is(429));
    assertThat(
        client.post("/__admin/auth/login", loginBody("admin", ADMIN_PW)).statusCode(), is(429));
    admin.fromIp("10.1.1.1");
    assertThat(admin.post(OWN_OPTIONS, password(ADMIN_PW)).statusCode(), is(429));
    assertThat(notifier.joined(), containsString("login_rate_limited"));

    admin.fromIp("10.1.1.2");
    for (int i = 0; i < 10; i++) {
      assertThat(admin.post(OWN_OPTIONS, password("wrong password!!")).statusCode(), is(403));
    }
    assertThat(admin.post(OWN_OPTIONS, password(ADMIN_PW)).statusCode(), is(429));
  }

  @Test
  void addingAPasskeyNeedsThePassword() throws Exception {
    startWithAdmin();

    HttpResponse<String> wrong = admin.post(OWN_OPTIONS, password("wrong password!!"));

    assertThat(wrong.statusCode(), is(403));
    assertThat(title(wrong), is("Password is wrong"));
    assertThat(admin.post(OWN_OPTIONS, "{}").statusCode(), is(403));
    assertThat(notifier.joined(), containsString("passkey_setup_failed user=admin"));
  }

  @Test
  void ownPasskeysNeedASessionCsrfAndJson() throws Exception {
    startWithAdmin();
    addPasskey(admin, ADMIN_PW, device);
    String one = OWN + "/" + device.id();
    Client anonymous = new Client();
    Client noCsrf = new Client();
    noCsrf.cookie = admin.cookie;
    Client token = new Client();
    token.bearer =
        json(admin.post("/__admin/auth/tokens", "{\"name\":\"ci\",\"role\":\"ADMIN\"}"))
            .get("token")
            .asText();

    assertThat(anonymous.send("GET", OWN, null).statusCode(), is(401));
    assertThat(noCsrf.send("GET", OWN, null).statusCode(), is(200));
    assertThat(token.send("GET", OWN, null).statusCode(), is(400));
    for (String[] route :
        new String[][] {
          {"POST", OWN_OPTIONS, password(ADMIN_PW)}, {"POST", OWN, "{}"}, {"DELETE", one, null}
        }) {
      assertThat(route[1], anonymous.send(route[0], route[1], route[2]).statusCode(), is(401));
      assertThat(route[1], noCsrf.send(route[0], route[1], route[2]).statusCode(), is(403));
      assertThat(route[1], token.send(route[0], route[1], route[2]).statusCode(), is(400));
    }
    admin.contentType = "text/plain";
    anonymous.contentType = "text/plain";
    assertThat(admin.post(OWN_OPTIONS, password(ADMIN_PW)).statusCode(), is(415));
    assertThat(admin.post(OWN, "{}").statusCode(), is(415));
    assertThat(anonymous.post(LOGIN_OPTIONS, "{}").statusCode(), is(415));
    assertThat(anonymous.post(LOGIN, "{}").statusCode(), is(415));
    assertThat(passkeyCounts(), is("admin=1"));
  }

  @Test
  void encodedAndWrongPathsDoNotGetAroundTheAccessRules() throws Exception {
    startWithAdmin();
    addPasskey(admin, ADMIN_PW, device);
    Client viewer = viewer();
    Client anonymous = new Client();

    for (String[] route :
        new String[][] {
          {"POST", "/__admin/auth/%70asskeys"},
          {"POST", "/__admin/auth/login/passkey/%2e%2e/%2e%2e/passkeys"},
          {"POST", "/__admin/auth/login/passkey%2Foptions"},
          {"DELETE", "/__admin/auth/login/passkey/..%2F..%2Fusers/admin/passkeys"},
          {"HEAD", LOGIN},
          {"HEAD", OWN},
          {"GET", LOGIN_OPTIONS},
        }) {
      assertThat(route[1], anonymous.send(route[0], route[1], null).statusCode(), is(401));
    }
    assertThat(anonymous.send("OPTIONS", OWN, null).body(), not(containsString("iPad")));
    for (String path :
        List.of(
            "/__admin/auth/users/admin/passkeys",
            "/__admin/auth/users/%61dmin/passkeys",
            "/__admin/auth/passkeys/..%2Fusers%2Fadmin%2Fpasskeys",
            "/__admin/auth/passkeys/%2e%2e/users/admin/passkeys")) {
      assertThat(path, viewer.send("DELETE", path, null).statusCode(), oneOf(403, 404));
    }
    assertThat(passkeyCounts(), is("admin=1,viewer=0"));
  }

  @Test
  void ipAddressesAndPagesWithoutHttpsAreRefusedWithAHint() throws Exception {
    startWithAdmin();
    Client byAddress = new Client();
    byAddress.host = "127.0.0.1";
    admin.host = "127.0.0.1";

    assertHint(byAddress.post(LOGIN_OPTIONS, "{}"));
    assertHint(admin.post(OWN_OPTIONS, password(ADMIN_PW)));
    assertHint(admin.post(OWN, "{}"));
    assertThat(byAddress.post(LOGIN, "{}").statusCode(), is(401));

    admin.host = "localhost";
    Client page = new Client();
    for (Client client : List.of(page, admin)) {
      client.forwardedHost = "mock.example.com";
      client.origin = "http://mock.example.com";
    }
    assertHint(page.post(LOGIN_OPTIONS, "{}"));
    assertHint(admin.post(OWN_OPTIONS, password(ADMIN_PW)));
    page.forwardedHost = "[2001:db8::1]:8443";
    page.origin = "https://[2001:db8::1]:8443";
    assertHint(page.post(LOGIN_OPTIONS, "{}"));
    page.forwardedHost = "mock.example.com";
    page.origin = "https://mock.example.com";
    assertThat(page.post(LOGIN_OPTIONS, "{}").statusCode(), is(200));
  }

  @Test
  void worksBehindATrustedProxyThatChangesTheHost() throws Exception {
    startWithAdmin();
    device.at("mock.example.com", "https://mock.example.com");
    admin.forwardedHost = "mock.example.com";

    addPasskey(admin, ADMIN_PW, device);

    Client page = new Client();
    page.forwardedHost = "Mock.Example.com:443";
    HttpResponse<String> options = page.post(LOGIN_OPTIONS, "{}");
    assertThat(json(options).get("rpId").asText(), is("mock.example.com"));
    HttpResponse<String> login =
        page.post(LOGIN, device.login(challenge(options), null).toString());
    assertThat(login.statusCode(), is(200));
  }

  @Test
  void theForwardedHostIsIgnoredWithoutATrustedProxy() throws Exception {
    start(List.of(), false);
    setUpAdmin();
    Client page = new Client();
    page.forwardedHost = "mock.example.com";

    assertThat(json(page.post(LOGIN_OPTIONS, "{}")).get("rpId").asText(), is("localhost"));
  }

  @Test
  void configuredOriginsMayUsePasskeysOfTheirOwnHostName() throws Exception {
    start(List.of("http://localhost:5173", "https://ui.example"), true);
    setUpAdmin();
    addPasskey(admin, ADMIN_PW, device.at("localhost", "http://localhost:5173"));

    HttpResponse<String> login =
        new Client().post(LOGIN, device.login(loginChallenge(), null).toString());
    device.at("localhost", "https://ui.example");
    HttpResponse<String> other =
        new Client().post(LOGIN, device.login(loginChallenge(), null).toString());

    assertThat(login.statusCode(), is(200));
    assertThat(other.statusCode(), is(401));
  }

  @Test
  void refusedAndDoublePasskeysAreNotAdded() throws Exception {
    startWithAdmin();
    addPasskey(admin, ADMIN_PW, device);
    Client viewer = viewer();

    HttpResponse<String> twice =
        viewer.post(OWN, device.register(ownChallenge(viewer, VIEWER_PW), "copy").toString());
    assertThat(twice.statusCode(), is(409));
    SoftwareAuthenticator other = atServer(SoftwareAuthenticator.ec());
    other.flags = SoftwareAuthenticator.UP;
    HttpResponse<String> unverified =
        viewer.post(OWN, other.register(ownChallenge(viewer, VIEWER_PW), "x").toString());
    assertThat(unverified.statusCode(), is(400));
    assertThat(title(unverified), is("Passkey not accepted: user verification missing"));
    assertThat(viewer.post(OWN, "{").statusCode(), is(400));
    assertThat(viewer.post(OWN, "{}").statusCode(), is(400));

    assertThat(passkeyCounts(), is("admin=1,viewer=0"));
    assertThat(
        notifier.joined(),
        containsString(
            "passkey_add_failed user=viewer ip=10.0.0.")); // the reason follows the address
  }

  @Test
  void readOnlyUsersManageTheirOwnPasskeysAndAdminsRemoveThem() throws Exception {
    startWithAdmin();
    Client viewer = viewer();
    addPasskey(admin, ADMIN_PW, SoftwareAuthenticator.ec());
    addPasskey(viewer, VIEWER_PW, device);
    addPasskey(viewer, VIEWER_PW, SoftwareAuthenticator.rsa());
    assertThat(passkeyCounts(), is("admin=1,viewer=2"));
    assertThat(json(viewer.send("GET", OWN, null)).get("passkeys").size(), is(2));
    assertThat(
        json(admin.send("GET", "/__admin/auth/users", null)).toString(),
        not(containsString(device.id())));

    HttpResponse<String> notMine = admin.send("DELETE", OWN + "/" + device.id(), null);
    assertThat(notMine.statusCode(), is(404));
    assertThat(title(notMine), is("Passkey not found"));

    String path = "/__admin/auth/users/viewer/passkeys";
    assertThat(viewer.send("DELETE", path, null).statusCode(), is(403));
    assertThat(admin.send("DELETE", path, null).statusCode(), is(204));
    assertThat(viewer.send("GET", OWN, null).statusCode(), is(401));
    assertThat(passkeyLogin(device).statusCode(), is(401));
    assertThat(login("viewer", VIEWER_PW).statusCode(), is(200));
    assertThat(passkeyCounts(), is("admin=1,viewer=0"));
    assertThat(admin.send("DELETE", path, null).statusCode(), is(204));
    assertThat(
        admin.send("DELETE", "/__admin/auth/users/nobody/passkeys", null).statusCode(), is(404));
    assertThat(notifier.joined(), containsString("passkeys_reset user=viewer?by:admin"));
  }

  @Test
  void removingAPasskeyEndsTheOtherSessionsOfTheUser() throws Exception {
    startWithAdmin();
    addPasskey(admin, ADMIN_PW, device);
    Client viewer = viewer();
    Client other = new Client(passkeyLogin(device));
    assertThat(other.send("GET", "/__admin/mappings", null).statusCode(), is(200));

    assertThat(admin.send("DELETE", OWN + "/" + device.id(), null).statusCode(), is(204));

    assertThat(other.send("GET", "/__admin/mappings", null).statusCode(), is(401));
    assertThat(admin.send("GET", "/__admin/mappings", null).statusCode(), is(200));
    assertThat(viewer.send("GET", "/__admin/mappings", null).statusCode(), is(200));
    assertThat(passkeyLogin(device).statusCode(), is(401));
    assertThat(me(admin).get("passkeyLogin").asBoolean(true), is(false));
    assertThat(admin.send("DELETE", OWN + "/" + device.id(), null).statusCode(), is(404));
    assertThat(notifier.joined(), containsString("passkey_removed user=admin"));
  }

  @Test
  void adminsKeepTheirSessionWhenTheyRemoveTheirOwnPasskeysUnderUsers() throws Exception {
    startWithAdmin();
    addPasskey(admin, ADMIN_PW, device);
    Client other = new Client(passkeyLogin(device));

    assertThat(
        admin.send("DELETE", "/__admin/auth/users/admin/passkeys", null).statusCode(), is(204));

    assertThat(admin.send("GET", "/__admin/mappings", null).statusCode(), is(200));
    assertThat(other.send("GET", "/__admin/mappings", null).statusCode(), is(401));
  }

  @Test
  void aPasswordResetForAnotherUserRemovesThePasskeys() throws Exception {
    startWithAdmin();
    Client viewer = viewer();
    addPasskey(viewer, VIEWER_PW, device);

    admin.send("PUT", "/__admin/auth/users/viewer", "{\"role\":\"ADMIN\"}");
    assertThat(passkeyCounts(), is("admin=0,viewer=1"));
    HttpResponse<String> reset =
        admin.send("PUT", "/__admin/auth/users/viewer", password("a new viewer password"));

    assertThat(reset.statusCode(), is(200));
    assertThat(json(reset).get("passkeys").asInt(), is(0));
    assertThat(passkeyLogin(device).statusCode(), is(401));
    assertThat(notifier.joined(), containsString("passkeys_reset user=viewer?by:admin"));
  }

  @Test
  void changingTheOwnPasswordKeepsThePasskeys() throws Exception {
    startWithAdmin();
    addPasskey(admin, ADMIN_PW, device);

    assertThat(
        admin
            .post(
                "/__admin/auth/password",
                "{\"currentPassword\":\"" + ADMIN_PW + "\",\"newPassword\":\"new admin password\"}")
            .statusCode(),
        is(204));
    assertThat(
        admin
            .send("PUT", "/__admin/auth/users/admin", password("newer admin password"))
            .statusCode(),
        is(200));

    assertThat(passkeyLogin(device).statusCode(), is(200));
  }

  @Test
  void theBodiesOfPasskeyRequestsAreNotLogged() throws Exception {
    startWithAdmin();
    HttpResponse<String> options = admin.post(OWN_OPTIONS, password(ADMIN_PW));
    ObjectNode registration = atServer(device).register(challenge(options), "iPad");
    admin.post(OWN, registration.toString());
    ObjectNode login = device.login(loginChallenge(), null);
    new Client().post(LOGIN, login.toString());

    String log = notifier.joined();
    assertThat(log, containsString("POST /auth/login/passkey"));
    assertThat(log, containsString("<redacted>"));
    assertThat(log, not(containsString(ADMIN_PW)));
    assertThat(log, not(containsString(challenge(options))));
    assertThat(log, not(containsString(registration.get("publicKey").asText())));
    assertThat(log, not(containsString(login.get("signature").asText())));
    assertThat(log, not(containsString(login.get("clientDataJSON").asText())));
  }

  /** What browsers use with https; the host name is not in a {@code Host} header there. */
  @Test
  void worksOverHttp2() throws Exception {
    server =
        new WireMockServer(
            wireMockConfig()
                .dynamicPort()
                .dynamicHttpsPort()
                .usingFilesUnderDirectory(root.toString())
                .notifier(notifier)
                .adminSessionAuth());
    server.start();
    setUpAdmin();
    addPasskey(admin, ADMIN_PW, device);
    String page = "https://localhost:" + server.httpsPort();
    device.at("localhost", page);
    ClientConnector connector = new ClientConnector();
    connector.setSslContextFactory(new SslContextFactory.Client(true));
    org.eclipse.jetty.client.HttpClient http2 =
        new org.eclipse.jetty.client.HttpClient(
            new HttpClientTransportOverHTTP2(new HTTP2Client(connector)));
    http2.start();
    try {
      ContentResponse options = http2Post(http2, page, LOGIN_OPTIONS, "{}");
      assertThat(options.getVersion(), is(HttpVersion.HTTP_2));
      assertThat(options.getContentAsString(), options.getStatus(), is(200));
      String challenge = Json.node(options.getContentAsString()).get("challenge").asText();

      ContentResponse login =
          http2Post(http2, page, LOGIN, device.login(challenge, null).toString());

      assertThat(login.getContentAsString(), login.getStatus(), is(200));
      assertThat(login.getHeaders().get("Set-Cookie"), containsString("; Secure"));
    } finally {
      http2.stop();
    }
  }

  static ContentResponse http2Post(
      org.eclipse.jetty.client.HttpClient http2, String page, String path, String body)
      throws Exception {
    return http2
        .POST(page + path)
        .headers(headers -> headers.add("Origin", page))
        .body(new StringRequestContent("application/json", body, UTF_8))
        .send();
  }

  // ---------------------------------------------------------------- helpers

  void start(List<String> corsOrigins, boolean trustProxy) {
    server =
        new WireMockServer(
            wireMockConfig()
                .dynamicPort()
                .usingFilesUnderDirectory(root.toString())
                .notifier(notifier)
                .adminAuthSettings(
                    AdminAuthSettings.builder()
                        .sessionEnabled(true)
                        .trustProxy(trustProxy)
                        .corsOrigins(corsOrigins)
                        .build()));
    server.start();
  }

  void startWithAdmin() throws Exception {
    start(List.of(), true);
    setUpAdmin();
  }

  void setUpAdmin() throws Exception {
    Matcher m = Pattern.compile("#token=([A-Za-z0-9_-]+)").matcher(notifier.joined());
    assertThat(m.find(), is(true));
    admin =
        new Client(
            new Client().post("/__admin/auth/setup", setupBody(m.group(1), "admin", ADMIN_PW)));
  }

  /** Creates and logs in a user with the role READ_ONLY. */
  Client viewer() throws Exception {
    admin.post(
        "/__admin/auth/users",
        "{\"username\":\"viewer\",\"password\":\"" + VIEWER_PW + "\",\"role\":\"READ_ONLY\"}");
    return new Client(login("viewer", VIEWER_PW));
  }

  HttpResponse<String> login(String user, String password) throws Exception {
    return new Client().post("/__admin/auth/login", loginBody(user, password));
  }

  SoftwareAuthenticator atServer(SoftwareAuthenticator authenticator) {
    return authenticator.at("localhost", "http://localhost:" + server.port());
  }

  String ownChallenge(Client user, String password) throws Exception {
    return challenge(user.post(OWN_OPTIONS, password(password)));
  }

  String loginChallenge() throws Exception {
    return challenge(new Client().post(LOGIN_OPTIONS, "{}"));
  }

  static String challenge(HttpResponse<String> options) {
    assertThat(options.body(), options.statusCode(), is(200));
    return json(options).get("challenge").asText();
  }

  void addPasskey(Client user, String password, SoftwareAuthenticator authenticator)
      throws Exception {
    if (authenticator.origin.equals("http://localhost:8080")) {
      atServer(authenticator);
    }
    HttpResponse<String> added =
        user.post(OWN, authenticator.register(ownChallenge(user, password), "iPad").toString());
    assertThat(added.body(), added.statusCode(), is(201));
  }

  HttpResponse<String> passkeyLogin(SoftwareAuthenticator authenticator) throws Exception {
    return new Client()
        .post(LOGIN, atServer(authenticator).login(loginChallenge(), null).toString());
  }

  static JsonNode me(Client client) throws Exception {
    return json(client.send("GET", "/__admin/auth/me", null));
  }

  String passkeyCounts() throws Exception {
    StringBuilder counts = new StringBuilder();
    json(admin.send("GET", "/__admin/auth/users", null))
        .get("users")
        .forEach(
            u ->
                counts
                    .append(counts.length() == 0 ? "" : ",")
                    .append(u.get("username").asText())
                    .append("=")
                    .append(u.get("passkeys").asInt()));
    return counts.toString();
  }

  static String title(HttpResponse<String> response) {
    return json(response).get("errors").get(0).get("title").asText();
  }

  static void assertHint(HttpResponse<String> response) {
    assertThat(response.body(), response.statusCode(), is(400));
    assertThat(title(response), is(HTTPS_AND_HOST_NAME));
  }

  /** Sends requests; each from its own address, so that the rate limit does not get in the way. */
  class Client {
    String cookie;
    String csrf;
    String bearer;
    String ip;
    String host = "localhost";
    String forwardedHost;
    String origin;
    String contentType = "application/json";

    Client() {}

    Client(HttpResponse<String> login) {
      assertThat(login.body(), login.statusCode(), is(200));
      this.cookie = AdminSessionAuthAcceptanceTest.cookie(login);
      this.csrf = json(login).get("csrfToken").asText();
    }

    Client fromIp(String ip) {
      this.ip = ip;
      return this;
    }

    HttpResponse<String> post(String path, String body) throws Exception {
      return send("POST", path, body);
    }

    HttpResponse<String> send(String method, String path, String body) throws Exception {
      HttpRequest.Builder builder =
          HttpRequest.newBuilder(URI.create("http://" + host + ":" + server.port() + path))
              .header("Content-Type", contentType)
              .header("X-Forwarded-For", ip == null ? "10.0.0." + nextIp++ : ip)
              .method(
                  method,
                  body == null
                      ? HttpRequest.BodyPublishers.noBody()
                      : HttpRequest.BodyPublishers.ofString(body));
      header(builder, "Cookie", cookie);
      header(builder, AdminSessionAuth.CSRF_HEADER, csrf);
      header(builder, "Authorization", bearer == null ? null : "Bearer " + bearer);
      header(builder, "X-Forwarded-Host", forwardedHost);
      header(builder, "Origin", origin);
      return http.send(builder.build(), HttpResponse.BodyHandlers.ofString());
    }

    private void header(HttpRequest.Builder builder, String name, String value) {
      if (value != null) {
        builder.header(name, value);
      }
    }
  }
}
