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

import static com.github.tomakehurst.wiremock.client.WireMock.get;
import static com.github.tomakehurst.wiremock.client.WireMock.ok;
import static com.github.tomakehurst.wiremock.core.WireMockConfiguration.wireMockConfig;
import static org.hamcrest.MatcherAssert.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.is;

import com.github.tomakehurst.wiremock.WireMockServer;
import com.github.tomakehurst.wiremock.testsupport.WireMockTestClient;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class ServerRestartAcceptanceTest {

  @TempDir Path tempDir;

  private WireMockServer server;

  @AfterEach
  void stop() {
    server.stop();
  }

  @Test
  void servesEverythingAfterEachRestart() throws Exception {
    Path files = Files.createDirectories(tempDir.resolve("__files"));
    Files.writeString(files.resolve("file.txt"), "content");
    server =
        new WireMockServer(
            wireMockConfig().dynamicPort().usingFilesUnderDirectory(tempDir.toString()));
    server.stubFor(get("/stubbed").willReturn(ok("still here")));

    for (int start = 1; start <= 3; start++) {
      server.start();
      WireMockTestClient client = new WireMockTestClient(server.port());

      assertThat(client.get("/stubbed").content(), is("still here"));
      assertThat(client.get("/file.txt").content(), is("content"));
      assertThat(client.get("/__admin/mappings").statusCode(), is(200));
      assertThat(client.get("/__admin/webapp/mappings").content(), containsString("<wm-root>"));

      server.stop();
    }
  }
}
