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
import static java.nio.charset.StandardCharsets.ISO_8859_1;
import static java.util.stream.Collectors.joining;
import static org.hamcrest.MatcherAssert.assertThat;
import static org.hamcrest.Matchers.*;
import static org.junit.jupiter.api.Assertions.assertThrows;

import com.github.tomakehurst.wiremock.WireMockServer;
import com.github.tomakehurst.wiremock.core.WireMockConfiguration;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.WebSocket;
import java.net.http.WebSocketHandshakeException;
import java.nio.file.Path;
import java.security.GeneralSecurityException;
import java.util.Arrays;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionException;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import javax.net.ssl.SSLContext;
import org.apache.hc.client5.http.ssl.TrustAllStrategy;
import org.apache.hc.core5.ssl.SSLContextBuilder;
import org.eclipse.jetty.http.HostPortHttpField;
import org.eclipse.jetty.http.HttpFields;
import org.eclipse.jetty.http.HttpScheme;
import org.eclipse.jetty.http.MetaData;
import org.eclipse.jetty.http2.api.Session;
import org.eclipse.jetty.http2.api.Stream;
import org.eclipse.jetty.http2.client.HTTP2Client;
import org.eclipse.jetty.http2.frames.HeadersFrame;
import org.eclipse.jetty.http2.frames.SettingsFrame;
import org.eclipse.jetty.io.ClientConnector;
import org.eclipse.jetty.util.ssl.SslContextFactory;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/** The opt-in changes in the HTTP server: WebSocket handshake and CORS of the admin context. */
class AdminSessionAuthJettyAcceptanceTest {

  static final String ADMIN_PW = "admin password 1";
  static final SSLContext TRUST_ALL = trustAll();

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

  /** Raw requests, as HTTP clients normalise or reject most of these paths. */
  @ParameterizedTest
  @ValueSource(
      strings = {
        "/__admin/events",
        "/__admin/events?x=y",
        "/__admin/events;x=y",
        "/__admin;x=y/events",
        "/__admin/%65vents",
        "/__admin/events%3Bx",
        "/%5f_admin/events",
        "/__admin%2Fevents",
        "/__admin%2fevents",
        "/__admin/./events",
        "/__admin/%2e/events",
        "/__admin/x/../events",
        "/__admin/x/%2e%2e/events",
        "/__admin/x/..;y/events",
        "/__admin/webapp/../events",
        "/__admin/webapp/mappings/../../events",
        "/__admin//events",
        "//__admin/events",
        "/__admin/events/",
        "/__admin/events//",
        "/__admin/events/.",
        "/__admin/events/x",
        "/__admin/events%2F",
        "/__admin/events%20",
        "/x/../__admin/events",
        "http://localhost/__admin/events",
        "http://localhost//__admin/events"
      })
  void eventsWebSocketIsNeverOpenedWithoutASession(String requestTarget) throws Exception {
    start(sessionConfig(List.of()).dynamicHttpsPort());

    assertThat(rawHandshakeStatusLine(false, requestTarget), not(containsString(" 101")));
    assertThat(rawHandshakeStatusLine(true, requestTarget), not(containsString(" 101")));
  }

  @ParameterizedTest
  @ValueSource(strings = {"/__admin/events", "/__admin/%65vents", "/__admin/x/../events"})
  void eventsWebSocketIsOpenedWithASession(String requestTarget) throws Exception {
    start(sessionConfig(List.of()).dynamicHttpsPort());
    String cookie = "Cookie: " + setUpAdmin();

    assertThat(rawHandshakeStatusLine(false, requestTarget, cookie), startsWith("HTTP/1.1 101"));
    assertThat(rawHandshakeStatusLine(true, requestTarget, cookie), startsWith("HTTP/1.1 101"));
  }

  /** WebSockets over HTTP/2 (RFC 8441) are opened by a CONNECT request instead of an upgrade. */
  @ParameterizedTest
  @ValueSource(booleans = {false, true})
  void eventsWebSocketOverHttp2NeedsASession(boolean https) throws Exception {
    start(sessionConfig(List.of()).dynamicHttpsPort());
    String cookie = setUpAdmin();

    for (String path :
        List.of(
            "/__admin/events",
            "/__admin/events;x=y",
            "/__admin/%65vents",
            "/__admin/x/../events",
            "/__admin/webapp/../events",
            "/__admin/events/",
            "/__admin/events/x")) {
      assertThat(path, http2HandshakeStatus(https, path, null, null), not(is(200)));
    }
    assertThat(http2HandshakeStatus(https, "/__admin/events", null, null), is(401));
    assertThat(http2HandshakeStatus(https, "/__admin/events", cookie, null), is(200));
  }

  /** HTTP/2 requests have an authority instead of a Host header. */
  @Test
  void eventsWebSocketOverHttp2ChecksTheOrigin() throws Exception {
    start(sessionConfig(List.of()).dynamicHttpsPort());
    String cookie = setUpAdmin();
    String own = "https://localhost:" + server.httpsPort();

    assertThat(http2HandshakeStatus(true, "/__admin/events", cookie, own), is(200));
    assertThat(
        http2HandshakeStatus(true, "/__admin/events", cookie, "https://evil.example"), is(403));
  }

  @Test
  void eventsPathNeedsASessionWithoutAHandshake() throws Exception {
    start(sessionConfig(List.of()));

    HttpRequest get = HttpRequest.newBuilder(URI.create(base() + "/__admin/events")).build();

    assertThat(http.send(get, HttpResponse.BodyHandlers.ofString()).statusCode(), is(401));
  }

  @Test
  void eventsWebSocketAcceptsConfiguredOrigins() throws Exception {
    start(sessionConfig(List.of("https://ui.example")));
    String cookie = setUpAdmin();

    assertThat(connectEvents(cookie, "https://ui.example").isPresent(), is(true));
    assertThat(handshakeStatus(cookie, "https://evil.example"), is(403));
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

  String rawHandshakeStatusLine(boolean https, String requestTarget, String... headers)
      throws Exception {
    try (Socket socket =
        https
            ? TRUST_ALL.getSocketFactory().createSocket("localhost", server.httpsPort())
            : new Socket("localhost", server.port())) {
      socket.setSoTimeout(10_000);
      String request =
          "GET "
              + requestTarget
              + " HTTP/1.1\r\n"
              + "Host: localhost\r\n"
              + "Upgrade: websocket\r\n"
              + "Connection: Upgrade\r\n"
              + "Sec-WebSocket-Version: 13\r\n"
              + "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n"
              + Arrays.stream(headers).map(header -> header + "\r\n").collect(joining())
              + "\r\n";
      socket.getOutputStream().write(request.getBytes(ISO_8859_1));
      return new BufferedReader(new InputStreamReader(socket.getInputStream(), ISO_8859_1))
          .readLine();
    }
  }

  int http2HandshakeStatus(boolean https, String path, String cookie, String origin)
      throws Exception {
    int port = https ? server.httpsPort() : server.port();
    ClientConnector connector = new ClientConnector();
    connector.setSslContextFactory(new SslContextFactory.Client(true));
    HTTP2Client client = new HTTP2Client(connector);
    client.start();
    try {
      CompletableFuture<Void> settingsReceived = new CompletableFuture<>();
      Session session =
          client
              .connect(
                  https ? connector.getSslContextFactory() : null,
                  new InetSocketAddress("localhost", port),
                  new Session.Listener() {
                    @Override
                    public void onSettings(Session session, SettingsFrame frame) {
                      settingsReceived.complete(null);
                    }
                  })
              .get(10, TimeUnit.SECONDS);
      settingsReceived.get(10, TimeUnit.SECONDS);

      HttpFields.Mutable headers = HttpFields.build().put("Sec-WebSocket-Version", "13");
      if (cookie != null) {
        headers.put("Cookie", cookie);
      }
      if (origin != null) {
        headers.put("Origin", origin);
      }
      MetaData.Request handshake =
          new MetaData.ConnectRequest(
              https ? HttpScheme.HTTPS : HttpScheme.HTTP,
              new HostPortHttpField("localhost:" + port),
              path,
              headers,
              "websocket");
      CompletableFuture<Integer> status = new CompletableFuture<>();
      session.newStream(
          new HeadersFrame(handshake, null, false),
          new Stream.Listener() {
            @Override
            public void onHeaders(Stream stream, HeadersFrame frame) {
              status.complete(((MetaData.Response) frame.getMetaData()).getStatus());
            }
          });
      return status.get(10, TimeUnit.SECONDS);
    } finally {
      client.stop();
    }
  }

  static SSLContext trustAll() {
    try {
      return SSLContextBuilder.create().loadTrustMaterial(TrustAllStrategy.INSTANCE).build();
    } catch (GeneralSecurityException e) {
      throw new IllegalStateException(e);
    }
  }

  String base() {
    return "http://localhost:" + server.port();
  }

  String wsBase() {
    return "ws://localhost:" + server.port();
  }
}
