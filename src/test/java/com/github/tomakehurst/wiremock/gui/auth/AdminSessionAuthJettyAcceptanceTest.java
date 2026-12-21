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

import com.github.tomakehurst.wiremock.WireMockServer;
import com.github.tomakehurst.wiremock.core.WireMockConfiguration;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.WebSocket;
import java.net.http.WebSocketHandshakeException;
import java.nio.file.Path;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.CompletionException;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/** The opt-in changes in the HTTP server: WebSocket handshake and CORS of the admin context. */
class AdminSessionAuthJettyAcceptanceTest {

  static final String ADMIN_PW = "admin password 1";

  @TempDir Path root;

  final AdminSessionAuthAcceptanceTest.CapturingNotifier notifier =
      new AdminSessionAuthAcceptanceTest.CapturingNotifier();
  final HttpClient http = HttpClient.newHttpClient();
  WireMockServer server;

  @AfterEach
  void stop() {
    if (server != null) {
      server.stop();
    }
  }

  @Test
  void eventsWebSocketIsOpenWithoutTheOption() {
    start(wireMockConfig().dynamicPort().usingFilesUnderDirectory(root.toString()));

    assertThat(connectEvents(null, null).isPresent(), is(true));
  }

  @Test
  void eventsWebSocketNeedsASessionWithTheOption() throws Exception {
    start(sessionConfig(List.of()));
    String cookie = setUpAdmin();

    assertThat(handshakeStatus(null, null), is(401));
    assertThat(handshakeStatus("wiremock_session=invalid", null), is(401));
    assertThat(connectEvents(cookie, null).isPresent(), is(true));
  }

  @Test
  void eventsWebSocketCannotBeReachedAroundTheGuard() {
    start(sessionConfig(List.of()));

    assertThat(handshakeStatus(null, null, "/__admin/events;x=y"), is(401));
    assertThat(handshakeStatus(null, null, "/__admin/%65vents"), is(401));
    assertThat(handshakeStatus(null, null, "/__admin/./events"), is(401));
  }

  @Test
  void eventsWebSocketRejectsForeignOrigins() throws Exception {
    start(sessionConfig(List.of()));
    String cookie = setUpAdmin();

    assertThat(handshakeStatus(cookie, "https://evil.example"), is(403));
    assertThat(connectEvents(cookie, "http://localhost:" + server.port()).isPresent(), is(true));
  }

  @Test
  void adminContextAllowsNoCrossOriginCallsByDefaultWithTheOption() throws Exception {
    start(sessionConfig(List.of()));

    HttpResponse<String> preflight = preflight("https://evil.example");

    assertThat(preflight.headers().firstValue("Access-Control-Allow-Origin"), is(Optional.empty()));
  }

  @Test
  void adminContextAllowsConfiguredOriginsWithCredentials() throws Exception {
    start(sessionConfig(List.of("https://ui.example")));

    HttpResponse<String> allowed = preflight("https://ui.example");
    assertThat(
        allowed.headers().firstValue("Access-Control-Allow-Origin").orElse(null),
        is("https://ui.example"));
    assertThat(
        allowed.headers().firstValue("Access-Control-Allow-Credentials").orElse(null), is("true"));
    assertThat(
        allowed.headers().firstValue("Access-Control-Allow-Headers").orElse("").toLowerCase(),
        containsString("x-wiremock-csrf"));

    HttpResponse<String> other = preflight("https://evil.example");
    assertThat(other.headers().firstValue("Access-Control-Allow-Origin"), is(Optional.empty()));
  }

  @Test
  void adminContextKeepsTheWildcardCorsWithoutTheOption() throws Exception {
    start(wireMockConfig().dynamicPort().usingFilesUnderDirectory(root.toString()));

    HttpResponse<String> preflight = preflight("https://any.example");

    assertThat(
        preflight.headers().firstValue("Access-Control-Allow-Origin").orElse(null),
        is("https://any.example"));
  }

  // ---------------------------------------------------------------- helpers

  WireMockConfiguration sessionConfig(List<String> corsOrigins) {
    return wireMockConfig()
        .dynamicPort()
        .usingFilesUnderDirectory(root.toString())
        .notifier(notifier)
        .adminAuthSettings(
            AdminAuthSettings.builder().sessionEnabled(true).corsOrigins(corsOrigins).build());
  }

  void start(WireMockConfiguration config) {
    server = new WireMockServer(config);
    server.start();
  }

  String setUpAdmin() throws Exception {
    Matcher m = Pattern.compile("#token=([A-Za-z0-9_-]+)").matcher(notifier.joined());
    assertThat(m.find(), is(true));
    HttpRequest request =
        HttpRequest.newBuilder(URI.create(base() + "/__admin/auth/setup"))
            .header("Content-Type", "application/json")
            .POST(
                HttpRequest.BodyPublishers.ofString(
                    "{\"token\":\""
                        + m.group(1)
                        + "\",\"username\":\"admin\",\"password\":\""
                        + ADMIN_PW
                        + "\"}"))
            .build();
    HttpResponse<String> response = http.send(request, HttpResponse.BodyHandlers.ofString());
    assertThat(response.statusCode(), is(200));
    return AdminSessionAuthAcceptanceTest.cookie(response);
  }

  HttpResponse<String> preflight(String origin) throws Exception {
    HttpRequest request =
        HttpRequest.newBuilder(URI.create(base() + "/__admin/mappings"))
            .header("Origin", origin)
            .header("Access-Control-Request-Method", "POST")
            .header("Access-Control-Request-Headers", "content-type,x-wiremock-csrf")
            .method("OPTIONS", HttpRequest.BodyPublishers.noBody())
            .build();
    return http.send(request, HttpResponse.BodyHandlers.ofString());
  }

  Optional<WebSocket> connectEvents(String cookie, String origin) {
    WebSocket.Builder builder = http.newWebSocketBuilder();
    if (cookie != null) {
      builder.header("Cookie", cookie);
    }
    if (origin != null) {
      builder.header("Origin", origin);
    }
    try {
      WebSocket ws =
          builder
              .buildAsync(URI.create(wsBase() + "/__admin/events"), new WebSocket.Listener() {})
              .get(10, TimeUnit.SECONDS);
      ws.sendClose(WebSocket.NORMAL_CLOSURE, "bye");
      return Optional.of(ws);
    } catch (Exception e) {
      return Optional.empty();
    }
  }

  int handshakeStatus(String cookie, String origin) {
    return handshakeStatus(cookie, origin, "/__admin/events");
  }

  int handshakeStatus(String cookie, String origin, String path) {
    WebSocket.Builder builder = http.newWebSocketBuilder();
    if (cookie != null) {
      builder.header("Cookie", cookie);
    }
    if (origin != null) {
      builder.header("Origin", origin);
    }
    CompletionException e =
        assertThrows(
            CompletionException.class,
            () ->
                builder
                    .buildAsync(URI.create(wsBase() + path), new WebSocket.Listener() {})
                    .join());
    assertThat(e.getCause(), instanceOf(WebSocketHandshakeException.class));
    return ((WebSocketHandshakeException) e.getCause()).getResponse().statusCode();
  }

  String base() {
    return "http://localhost:" + server.port();
  }

  String wsBase() {
    return "ws://localhost:" + server.port();
  }
}
