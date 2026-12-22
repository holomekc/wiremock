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
package com.github.tomakehurst.wiremock.admin;

import static com.github.tomakehurst.wiremock.client.WireMock.get;
import static com.github.tomakehurst.wiremock.client.WireMock.ok;
import static com.github.tomakehurst.wiremock.core.WireMockConfiguration.wireMockConfig;
import static java.nio.charset.StandardCharsets.ISO_8859_1;
import static java.nio.charset.StandardCharsets.UTF_8;
import static org.hamcrest.MatcherAssert.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.lessThan;
import static org.hamcrest.Matchers.not;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import com.github.tomakehurst.wiremock.WireMockServer;
import com.github.tomakehurst.wiremock.client.WireMock;
import com.github.tomakehurst.wiremock.stubbing.Scenario;
import java.io.File;
import java.net.Socket;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

/** Names in admin API paths that need percent-encoding. */
class EncodedNamesAcceptanceTest {

  private static final String FILES = "/__admin/files/";

  @TempDir Path root;

  private final HttpClient http = HttpClient.newHttpClient();
  private WireMockServer server;
  private Path files;

  @BeforeEach
  void start() throws Exception {
    files = Files.createDirectory(root.resolve("__files"));
    Files.writeString(root.resolve("secret.txt"), "secret");
    server =
        new WireMockServer(
            wireMockConfig().dynamicPort().usingFilesUnderDirectory(root.toString()));
    server.start();
  }

  @AfterEach
  void stop() {
    server.stop();
  }

  // ---------------------------------------------------------------- files

  @ParameterizedTest
  @CsvSource({
    "a%20b.json,a b.json",
    "%C3%A4%C3%B6%C3%BC.json,äöü.json",
    "dir%2Fa%40b.json,dir/a@b.json",
    "dir%20x/a%23b.json,dir x/a#b.json",
    "a+b.json,a+b.json",
    "a%2Bb.json,a+b.json",
    "100%25.json,100%.json",
    "a%2520b.json,a%20b.json",
  })
  void filesAreStoredReadAndDeletedUnderTheirDecodedName(String encoded, String name)
      throws Exception {
    assertThat(send("PUT", FILES + encoded, "content").statusCode(), is(200));

    assertThat(Files.readString(files.resolve(name)), is("content"));
    assertThat(send("GET", FILES + encoded, null).body(), is("content"));

    assertThat(send("DELETE", FILES + encoded, null).statusCode(), is(200));
    assertThat(Files.exists(files.resolve(name)), is(false));
  }

  @ParameterizedTest
  @ValueSource(
      strings = {
        "../secret.txt",
        "..%2fsecret.txt",
        "..%2Fsecret.txt",
        "%2e%2e/secret.txt",
        "%2e%2e%2fsecret.txt",
        "x/..%2f../secret.txt",
      })
  void filesOutsideTheFilesFolderStayOutOfReach(String path) throws Exception {
    assertOutOfReach(path);
  }

  @ParameterizedTest
  @ValueSource(strings = {"..%5csecret.txt", "%2e%2e%5Csecret.txt", "x%5c..%5c..%5csecret.txt"})
  void backslashesDoNotLeaveTheFilesFolderOnWindows(String path) throws Exception {
    assumeTrue(File.separatorChar == '\\');
    assertOutOfReach(path);
  }

  @Test
  void absolutePathsOutsideTheFilesFolderStayOutOfReach() throws Exception {
    String absolute = root.resolve("secret.txt").toAbsolutePath().toString();
    assertOutOfReach(java.net.URLEncoder.encode(absolute, UTF_8).replace("+", "%20"));
  }

  private void assertOutOfReach(String path) throws Exception {
    HttpResponse<String> read = send("GET", FILES + path, null);
    assertThat(read.statusCode(), is(403));
    assertThat(read.body(), not(containsString(root.getFileName().toString())));
    assertThat(send("PUT", FILES + path, "changed").statusCode(), is(403));
    assertThat(send("DELETE", FILES + path, null).statusCode(), is(403));
    assertThat(Files.readString(root.resolve("secret.txt")), is("secret"));
  }

  @Test
  void encodedParentsWithinTheFilesFolderWork() throws Exception {
    // Linux and macOS only resolve "dir/.." when dir exists.
    Files.createDirectory(files.resolve("dir"));
    Files.writeString(files.resolve("a.txt"), "a");

    assertThat(send("GET", FILES + "dir%2F..%2Fa.txt", null).body(), is("a"));
  }

  @ParameterizedTest
  @ValueSource(strings = {"100%", "a%zz", "a%2"})
  void brokenPercentSequencesAreBadRequests(String name) throws Exception {
    assertThat(rawStatus("GET", FILES + name), is(400));
    assertThat(rawStatus("PUT", FILES + name), is(400));
    assertThat(rawStatus("DELETE", FILES + name), is(400));
    assertThat(rawStatus("PUT", "/__admin/scenarios/" + name + "/state"), is(400));
  }

  @ParameterizedTest
  @ValueSource(strings = {"a%00b", "a%3Fb", "a%3Ab", "a%0Ab", "a%20/b", "%7C"})
  void namesThatTheFileSystemMayRefuseAreNoServerErrors(String name) throws Exception {
    assertThat(send("GET", FILES + name, null).statusCode(), is(lessThan(500)));
    assertThat(send("PUT", FILES + name, "x").statusCode(), is(lessThan(500)));
    assertThat(send("DELETE", FILES + name, null).statusCode(), is(lessThan(500)));
  }

  // ---------------------------------------------------------------- scenarios

  @ParameterizedTest
  @CsvSource({
    "to%20do,to do",
    "%C3%BCber/state,", // two segments: not a scenario route
    "%C3%BCber,über",
    "a%2Fb,a/b",
    "me%40home,me@home",
    "a+b,a+b",
    "50%25,50%",
  })
  void scenarioStatesAreSetAndResetByTheDecodedName(String encoded, String name) throws Exception {
    String path = "/__admin/scenarios/" + encoded + "/state";
    if (name == null) {
      assertThat(send("PUT", path, "{\"state\":\"two\"}").statusCode(), is(404));
      return;
    }
    stubScenario(name);

    assertThat(send("PUT", path, "{\"state\":\"two\"}").statusCode(), is(200));
    assertThat(stateOf(name), is("two"));
    assertThat(send("PUT", path, null).statusCode(), is(200));
    assertThat(stateOf(name), is(Scenario.STARTED));
  }

  @ParameterizedTest
  @ValueSource(strings = {"to do", "über", "a/b", "a+b", "50%", "a%20b", "me@home", "q?#&=;", "%s"})
  void theJavaClientReachesScenariosWithAnyName(String name) {
    stubScenario(name);
    WireMock client = WireMock.create().port(server.port()).build();

    client.setSingleScenarioState(name, "two");
    assertThat(stateOf(name), is("two"));
    client.resetScenarioState(name);
    assertThat(stateOf(name), is(Scenario.STARTED));
  }

  private void stubScenario(String name) {
    server.stubFor(get("/x").inScenario(name).willSetStateTo("two").willReturn(ok()));
    server.stubFor(get("/x").inScenario(name).whenScenarioStateIs("two").willReturn(ok()));
  }

  private String stateOf(String name) {
    return server.getAllScenarios().getScenarios().stream()
        .filter(s -> s.getName().equals(name))
        .findFirst()
        .orElseThrow()
        .getState();
  }

  // ---------------------------------------------------------------- helpers

  private HttpResponse<String> send(String method, String path, String body) throws Exception {
    HttpRequest request =
        HttpRequest.newBuilder(URI.create("http://localhost:" + server.port() + path))
            .method(
                method,
                body == null
                    ? HttpRequest.BodyPublishers.noBody()
                    : HttpRequest.BodyPublishers.ofString(body))
            .build();
    return http.send(request, HttpResponse.BodyHandlers.ofString());
  }

  /** Over a plain socket, as HTTP clients refuse to send a broken URL. */
  private int rawStatus(String method, String path) throws Exception {
    try (Socket socket = new Socket("localhost", server.port())) {
      String request =
          method
              + " "
              + path
              + " HTTP/1.1\r\nHost: localhost\r\nContent-Length: 0\r\n"
              + "Connection: close\r\n\r\n";
      socket.getOutputStream().write(request.getBytes(ISO_8859_1));
      String response = new String(socket.getInputStream().readAllBytes(), ISO_8859_1);
      return Integer.parseInt(response.split(" ")[1]);
    }
  }
}
