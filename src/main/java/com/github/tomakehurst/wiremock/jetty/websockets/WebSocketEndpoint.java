/*
 * Copyright (C) 2023-2026 Thomas Akehurst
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

import static com.github.tomakehurst.wiremock.common.LocalNotifier.notifier;

import jakarta.websocket.*;
import jakarta.websocket.server.ServerEndpoint;

/**
 * @author Christopher Holomek
 */
@ServerEndpoint("/events")
public class WebSocketEndpoint {

  private static final WebSocketBroadcaster broadcaster = new WebSocketBroadcaster();

  @OnOpen
  public void onWebSocketConnect(final Session session) {
    broadcaster.addSession(session);
  }

  @OnMessage
  public void onWebSocketText(final String message) {
    notifier().info("Received TEXT message: " + message);
  }

  @OnClose
  public void onWebSocketClose(final CloseReason reason, final Session session) {
    broadcaster.removeSession(session);
  }

  @OnError
  public void onWebSocketError(final Session session, final Throwable cause) {
    broadcaster.removeSession(session);
  }

  /** Queues the message for all GUI sessions. Never blocks the caller. */
  public static void broadcast(final Message message) {
    broadcaster.broadcast(message.getMessage());
  }

  /** Queues a message naming the changed stub mappings. Never blocks the caller. */
  public static void broadcast(final MappingsMessage message) {
    broadcaster.broadcast(message.getMessage());
  }

  /** Stops the background sender. It restarts on the next broadcast. */
  public static void shutdown() {
    broadcaster.shutdown();
  }
}
