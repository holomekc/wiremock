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
package com.github.tomakehurst.wiremock.jetty;

import static com.github.tomakehurst.wiremock.core.WireMockConfiguration.wireMockConfig;
import static java.nio.charset.StandardCharsets.ISO_8859_1;
import static org.hamcrest.MatcherAssert.assertThat;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.oneOf;
import static org.hamcrest.Matchers.startsWith;
import static org.junit.jupiter.api.Assumptions.abort;

import com.github.tomakehurst.wiremock.WireMockServer;
import com.github.tomakehurst.wiremock.testsupport.WireMockTestClient;
import java.io.IOException;
import java.net.Socket;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class StaticFilesAcceptanceTest {

  @TempDir Path tempDir;

  private WireMockServer server;
  private WireMockTestClient client;

  @AfterEach
  void stop() {
    if (server != null) {
      server.stop();
    }
  }

  @Test
  void servesFilesFromADirectoryCreatedAfterTheStart() throws Exception {
    Path root = tempDir.resolve("created-later");
    start(root);

    assertThat(client.get("/file.txt").statusCode(), is(404));

    Files.createDirectories(root.resolve("__files"));
    Files.writeString(root.resolve("__files/file.txt"), "content");

    assertThat(client.get("/file.txt").content(), is("content"));
  }

  /** E.g. a symbolic link, or on Windows another case or a short name like RUNNER~1. */
  @Test
  void servesFilesWhenTheRootDirectoryHasAnotherName() throws Exception {
    Path root = Files.createDirectories(tempDir.resolve("root"));
    Files.writeString(
        Files.createDirectories(root.resolve("__files")).resolve("file.txt"), "content");
    Path otherName = tempDir.resolve("ROOT");
    if (Files.notExists(otherName)) {
      link(otherName, root);
    }
    start(otherName);

    assertThat(client.get("/file.txt").content(), is("content"));
  }

  @Test
  void servesFilesWhenOnlyTheParentOfTheRootDirectoryExistsUnderAnotherName() throws Exception {
    Path parent = Files.createDirectories(tempDir.resolve("parent"));
    Path otherName = tempDir.resolve("PARENT");
    if (Files.notExists(otherName)) {
      link(otherName, parent);
    }
    start(otherName.resolve("root"));

    Path files = Files.createDirectories(parent.resolve("root/__files"));
    Files.writeString(files.resolve("file.txt"), "content");

    assertThat(client.get("/file.txt").content(), is("content"));
  }

  @Test
  void servesLargeFilesWithoutKeepingThemOpen() throws Exception {
    Path file = Files.createDirectories(tempDir.resolve("__files")).resolve("large.txt");
    String content = "0123456789".repeat(300_000);
    Files.writeString(file, content);
    start(tempDir);

    assertThat(client.get("/large.txt").content(), is(content));

    Files.writeString(file, "changed");
    assertThat(client.get("/large.txt").content(), is("changed"));
    Files.delete(file);
    assertThat(client.get("/large.txt").statusCode(), is(404));
  }

  @Test
  void doesNotServeLinkedFiles() throws Exception {
    Path target = Files.writeString(tempDir.resolve("target.txt"), "outside");
    Path files = Files.createDirectories(tempDir.resolve("root/__files"));
    Files.writeString(files.resolve("file.txt"), "content");
    link(files.resolve("link.txt"), target);
    link(files.resolve("dir"), tempDir);
    start(tempDir.resolve("root"));

    assertThat(client.get("/file.txt").content(), is("content"));
    assertThat(client.get("/link.txt").statusCode(), is(404));
    assertThat(client.get("/dir/target.txt").statusCode(), is(404));
  }

  @Test
  void doesNotServeFilesOutsideOfTheFilesDirectory() throws Exception {
    Files.createDirectories(tempDir.resolve("__files/dir"));
    Files.writeString(tempDir.resolve("secret.txt"), "secret");
    start(tempDir);

    for (String path :
        List.of(
            "/..%2fsecret.txt",
            "/%2e%2e%2fsecret.txt",
            "/%2e%2e/secret.txt",
            "/dir/..%2f..%2fsecret.txt",
            "/dir%2f..%2f..%2fsecret.txt",
            "/dir/..%2f..%2f..%2fsecret.txt",
            "/..%5csecret.txt",
            "/__files/..%2fsecret.txt")) {
      assertThat(path, statusOf(path), oneOf(400, 404));
    }
  }

  @Test
  void servesFilesOfUnknownTypesAsJson() throws Exception {
    Path files = Files.createDirectories(tempDir.resolve("__files"));
    Files.writeString(files.resolve("no-extension"), "{}");
    Files.writeString(files.resolve("unknown.extension"), "{}");
    Files.writeString(files.resolve("image.png"), "png");
    start(tempDir);

    assertThat(
        client.get("/no-extension").firstHeader("Content-Type"), startsWith("application/json"));
    assertThat(
        client.get("/unknown.extension").firstHeader("Content-Type"),
        startsWith("application/json"));
    assertThat(client.get("/image.png").firstHeader("Content-Type"), is("image/png"));
  }

  /** Raw, as HTTP clients normalize such paths. */
  private int statusOf(String path) throws IOException {
    try (Socket socket = new Socket("localhost", server.port())) {
      socket.setSoTimeout(10_000);
      String request = "GET " + path + " HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n";
      socket.getOutputStream().write(request.getBytes(ISO_8859_1));
      String response = new String(socket.getInputStream().readAllBytes(), ISO_8859_1);
      return Integer.parseInt(response.split(" ")[1]);
    }
  }

  private static void link(Path link, Path target) {
    try {
      Files.createSymbolicLink(link, target);
    } catch (IOException | UnsupportedOperationException e) {
      abort("Symbolic links are not allowed here: " + e);
    }
  }

  private void start(Path root) {
    server =
        new WireMockServer(
            wireMockConfig().dynamicPort().usingFilesUnderDirectory(root.toString()));
    server.start();
    client = new WireMockTestClient(server.port());
  }
}
