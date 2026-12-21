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

import static com.github.tomakehurst.wiremock.client.WireMock.equalTo;
import static com.github.tomakehurst.wiremock.client.WireMock.get;
import static com.github.tomakehurst.wiremock.client.WireMock.matchingJsonPath;
import static com.github.tomakehurst.wiremock.client.WireMock.ok;
import static com.github.tomakehurst.wiremock.common.Metadata.metadata;
import static com.github.tomakehurst.wiremock.core.WireMockConfiguration.wireMockConfig;
import static com.github.tomakehurst.wiremock.stubbing.StubImport.stubImport;
import static java.util.concurrent.TimeUnit.MILLISECONDS;
import static java.util.concurrent.TimeUnit.SECONDS;
import static java.util.stream.Collectors.toList;
import static org.awaitility.Awaitility.await;
import static org.hamcrest.MatcherAssert.assertThat;
import static org.hamcrest.Matchers.containsInAnyOrder;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.lessThan;

import com.fasterxml.jackson.databind.JsonNode;
import com.github.tomakehurst.wiremock.WireMockServer;
import com.github.tomakehurst.wiremock.common.Json;
import com.github.tomakehurst.wiremock.stubbing.StubMapping;
import com.github.tomakehurst.wiremock.testsupport.WireMockTestClient;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.WebSocket;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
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
    awaitSessionRegistered();
  }

  // The server registers the WebSocket session asynchronously after the handshake. Trigger
  // events until one arrives, so that no test loses its first message to that race.
  private void awaitSessionRegistered() {
    await()
        .atMost(10, SECONDS)
        .pollInterval(100, MILLISECONDS)
        .until(
            () -> {
              testClient.get("/__session-probe");
              return !received.isEmpty();
            });
    sleepPastFlushWindow();
    received.clear();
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

  @Test
  void addEditAndRemoveNameTheChangedStub() {
    StubMapping stub = wireMockServer.stubFor(get("/one").willReturn(ok()));
    JsonNode added = awaitSingleMappingsMessage();
    assertThat(added.get("action").asText(), is("add"));
    assertThat(ids(added), containsInAnyOrder(stub.getId().toString()));

    received.clear();
    wireMockServer.editStub(get("/one").withId(stub.getId()).willReturn(ok("edited")));
    JsonNode edited = awaitSingleMappingsMessage();
    assertThat(edited.get("action").asText(), is("edit"));
    assertThat(ids(edited), containsInAnyOrder(stub.getId().toString()));

    received.clear();
    wireMockServer.removeStub(stub);
    JsonNode removed = awaitSingleMappingsMessage();
    assertThat(removed.get("action").asText(), is("remove"));
    assertThat(ids(removed), containsInAnyOrder(stub.getId().toString()));
  }

  @Test
  void importSendsOneMessage() {
    wireMockServer.importStubs(
        stubImport()
            .stub(get("/a").willReturn(ok()))
            .stub(get("/b").willReturn(ok()))
            .stub(get("/c").willReturn(ok()))
            .deleteAllExistingStubsNotInImport()
            .build());

    JsonNode message = awaitSingleMappingsMessage();
    assertThat(message.get("action").asText(), is("import"));
  }

  @Test
  void removeByMetadataSendsOneMessageWithAllIds() {
    UUID first = UUID.randomUUID();
    UUID second = UUID.randomUUID();
    wireMockServer.stubFor(
        get("/a").withId(first).withMetadata(metadata().attr("tag", "x")).willReturn(ok()));
    wireMockServer.stubFor(
        get("/b").withId(second).withMetadata(metadata().attr("tag", "x")).willReturn(ok()));
    await().atMost(5, SECONDS).until(() -> !mappingsMessages().isEmpty());
    sleepPastFlushWindow();
    received.clear();

    wireMockServer.removeStubsByMetadata(matchingJsonPath("$.tag", equalTo("x")));

    JsonNode message = awaitSingleMappingsMessage();
    assertThat(message.get("action").asText(), is("remove"));
    assertThat(ids(message), containsInAnyOrder(first.toString(), second.toString()));
  }

  @Test
  void resetSendsReset() {
    wireMockServer.resetMappings();

    assertThat(awaitSingleMappingsMessage().get("action").asText(), is("reset"));
  }

  private JsonNode awaitSingleMappingsMessage() {
    await()
        .atMost(5, SECONDS)
        .during(600, MILLISECONDS)
        .until(() -> mappingsMessages().size() == 1);
    return mappingsMessages().get(0);
  }

  private List<JsonNode> mappingsMessages() {
    return received.stream()
        .filter(m -> m.startsWith("{"))
        .map(Json::node)
        .filter(node -> "mappings".equals(node.path("type").asText()))
        .collect(toList());
  }

  private static List<String> ids(JsonNode message) {
    List<String> ids = new ArrayList<>();
    message.path("ids").forEach(id -> ids.add(id.asText()));
    return ids;
  }

  private static void sleepPastFlushWindow() {
    try {
      Thread.sleep(600);
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
    }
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
