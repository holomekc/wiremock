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
package com.github.tomakehurst.wiremock.gui;

import static com.github.tomakehurst.wiremock.client.WireMock.get;
import static com.github.tomakehurst.wiremock.client.WireMock.ok;
import static com.github.tomakehurst.wiremock.core.WireMockConfiguration.wireMockConfig;
import static java.util.concurrent.TimeUnit.SECONDS;
import static org.awaitility.Awaitility.await;
import static org.hamcrest.MatcherAssert.assertThat;
import static org.hamcrest.Matchers.lessThan;

import com.github.tomakehurst.wiremock.WireMockServer;
import com.github.tomakehurst.wiremock.testsupport.WireMockTestClient;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.WebSocket;
import java.util.List;
import java.util.concurrent.CompletionStage;
import java.util.concurrent.CopyOnWriteArrayList;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

class GuiWebSocketAcceptanceTest {

  private WireMockServer wireMockServer;
  private WireMockTestClient testClient;
  private WebSocket webSocket;
  private final List<String> received = new CopyOnWriteArrayList<>();

  @BeforeEach
  void init() {
    wireMockServer = new WireMockServer(wireMockConfig().dynamicPort());
    wireMockServer.start();
    testClient = new WireMockTestClient(wireMockServer.port());
    webSocket =
        HttpClient.newHttpClient()
            .newWebSocketBuilder()
            .buildAsync(
                URI.create("ws://localhost:" + wireMockServer.port() + "/__admin/events"),
                new CollectingListener())
            .join();
  }

  @AfterEach
  void stop() {
    webSocket.abort();
    wireMockServer.stop();
  }

  @Test
  void bundlesMatchedEventsOfManyRequests() {
    wireMockServer.stubFor(get("/hello").willReturn(ok()));
    received.clear();

    int requests = 20;
    for (int i = 0; i < requests; i++) {
      testClient.get("/hello");
    }

    await().atMost(5, SECONDS).until(() -> received.contains("matched"));
    long matchedMessages = received.stream().filter("matched"::equals).count();
    assertThat(matchedMessages, lessThan((long) requests));
  }

  private class CollectingListener implements WebSocket.Listener {
    private final StringBuilder buffer = new StringBuilder();

    @Override
    public CompletionStage<?> onText(WebSocket webSocket, CharSequence data, boolean last) {
      buffer.append(data);
      if (last) {
        received.add(buffer.toString());
        buffer.setLength(0);
      }
      webSocket.request(1);
      return null;
    }
  }
}
