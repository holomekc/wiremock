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
package com.github.tomakehurst.wiremock.jetty.websockets;

import static java.util.concurrent.TimeUnit.SECONDS;
import static org.awaitility.Awaitility.await;
import static org.hamcrest.MatcherAssert.assertThat;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.empty;
import static org.hamcrest.Matchers.is;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import jakarta.websocket.RemoteEndpoint;
import jakarta.websocket.SendHandler;
import jakarta.websocket.SendResult;
import jakarta.websocket.Session;
import java.io.IOException;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

class WebSocketBroadcasterTest {

  private final WebSocketBroadcaster broadcaster = new WebSocketBroadcaster(50);

  @AfterEach
  void shutdown() {
    broadcaster.shutdown();
  }

  @Test
  void doesNotSendOnTheCallingThread() {
    FakeSession session = new FakeSession();
    broadcaster.addSession(session.session);

    broadcaster.broadcast("matched");

    assertThat(session.sent, is(empty()));
    await().atMost(5, SECONDS).until(() -> session.sent.size() == 1);
  }

  @Test
  void sendsToAllSessionsAfterTheFlushInterval() {
    FakeSession first = new FakeSession();
    FakeSession second = new FakeSession();
    broadcaster.addSession(first.session);
    broadcaster.addSession(second.session);

    broadcaster.broadcast("mappings");

    await().atMost(5, SECONDS).until(() -> first.sent.size() == 1 && second.sent.size() == 1);
    assertThat(first.sent, contains("mappings"));
    assertThat(second.sent, contains("mappings"));
  }

  @Test
  void collapsesDuplicateMessagesWithinOneFlushWindowAndKeepsOrder() {
    FakeSession session = new FakeSession();
    broadcaster.addSession(session.session);

    for (int i = 0; i < 100; i++) {
      broadcaster.broadcast("matched");
      broadcaster.broadcast("unmatched");
    }
    broadcaster.flush();

    assertThat(session.sent, contains("matched", "unmatched"));
  }

  @Test
  void removesClosedSessionsOnFlush() {
    FakeSession closed = new FakeSession();
    when(closed.session.isOpen()).thenReturn(false);
    broadcaster.addSession(closed.session);

    broadcaster.broadcast("matched");
    broadcaster.flush();

    assertThat(closed.sent, is(empty()));
    assertThat(broadcaster.sessionCount(), is(0));
  }

  @Test
  void removesSessionWhenAsyncSendFails() {
    FakeSession failing = new FakeSession();
    failing.result = new SendResult(new IOException("broken pipe"));
    FakeSession healthy = new FakeSession();
    broadcaster.addSession(failing.session);
    broadcaster.addSession(healthy.session);

    broadcaster.broadcast("matched");
    broadcaster.flush();

    assertThat(broadcaster.sessionCount(), is(1));
    assertThat(healthy.sent, contains("matched"));
  }

  @Test
  void removesSessionWhenSendThrows() {
    FakeSession throwing = new FakeSession();
    doThrow(new IllegalStateException("closed"))
        .when(throwing.async)
        .sendText(anyString(), any(SendHandler.class));
    broadcaster.addSession(throwing.session);

    broadcaster.broadcast("matched");
    broadcaster.broadcast("unmatched");
    broadcaster.flush();

    assertThat(broadcaster.sessionCount(), is(0));
    verify(throwing.async, times(1)).sendText(anyString(), any(SendHandler.class));
  }

  @Test
  void doesNotQueueOrStartAThreadWithoutSessions() {
    broadcaster.broadcast("matched");

    assertThat(broadcaster.isFlusherRunning(), is(false));
  }

  @Test
  void usesADaemonThreadThatStopsOnShutdownAndRestartsLazily() throws Exception {
    FakeSession session = new FakeSession();
    broadcaster.addSession(session.session);

    broadcaster.broadcast("matched");
    await().atMost(5, SECONDS).until(() -> session.sent.size() == 1);
    Thread flusher = findFlusherThread();
    assertThat(flusher.isDaemon(), is(true));

    broadcaster.shutdown();
    flusher.join(5000);
    assertThat(flusher.isAlive(), is(false));
    assertThat(broadcaster.isFlusherRunning(), is(false));

    broadcaster.broadcast("unmatched");
    await().atMost(5, SECONDS).until(() -> session.sent.size() == 2);
  }

  @Test
  void removedSessionsGetNoFurtherMessages() {
    FakeSession session = new FakeSession();
    broadcaster.addSession(session.session);
    broadcaster.removeSession(session.session);

    broadcaster.broadcast("matched");
    broadcaster.flush();

    verify(session.async, never()).sendText(anyString(), any(SendHandler.class));
  }

  private static Thread findFlusherThread() {
    return Thread.getAllStackTraces().keySet().stream()
        .filter(t -> t.getName().startsWith(WebSocketBroadcaster.THREAD_NAME))
        .filter(Thread::isAlive)
        .findFirst()
        .orElseThrow(() -> new AssertionError("flusher thread not found"));
  }

  private static class FakeSession {
    final Session session = mock(Session.class);
    final RemoteEndpoint.Async async = mock(RemoteEndpoint.Async.class);
    final List<String> sent = new CopyOnWriteArrayList<>();
    volatile SendResult result = new SendResult();

    FakeSession() {
      when(session.isOpen()).thenReturn(true);
      when(session.getAsyncRemote()).thenReturn(async);
      doAnswer(
              invocation -> {
                sent.add(invocation.getArgument(0));
                SendHandler handler = invocation.getArgument(1);
                handler.onResult(result);
                return null;
              })
          .when(async)
          .sendText(anyString(), any(SendHandler.class));
    }
  }
}
