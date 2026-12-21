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

import static com.github.tomakehurst.wiremock.common.LocalNotifier.notifier;
import static java.util.concurrent.TimeUnit.MILLISECONDS;

import jakarta.websocket.Session;
import java.io.IOException;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.CopyOnWriteArraySet;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;

/**
 * Sends GUI events to all connected websocket sessions without blocking the caller.
 *
 * <p>Messages are queued and flushed by a single daemon thread at most once per flush interval.
 * Identical messages within one interval are sent only once. Sessions that are closed or fail to
 * receive a message are dropped.
 */
public class WebSocketBroadcaster {

  static final String THREAD_NAME = "wiremock-gui-websocket";
  static final long DEFAULT_FLUSH_INTERVAL_MILLIS = 250;

  private final long flushIntervalMillis;
  private final Set<Session> sessions = new CopyOnWriteArraySet<>();

  private final Object lock = new Object();
  private final Set<String> pending = new LinkedHashSet<>();
  private ScheduledExecutorService flusher;
  private boolean flushScheduled;

  public WebSocketBroadcaster() {
    this(DEFAULT_FLUSH_INTERVAL_MILLIS);
  }

  WebSocketBroadcaster(long flushIntervalMillis) {
    this.flushIntervalMillis = flushIntervalMillis;
  }

  public void addSession(Session session) {
    sessions.add(session);
  }

  public void removeSession(Session session) {
    sessions.remove(session);
  }

  /** Queues the message for all sessions. Returns immediately. */
  public void broadcast(String message) {
    if (sessions.isEmpty()) {
      return;
    }

    synchronized (lock) {
      pending.add(message);
      if (!flushScheduled) {
        flushScheduled = true;
        flusher().schedule(this::flush, flushIntervalMillis, MILLISECONDS);
      }
    }
  }

  /** Stops the flusher thread and drops queued messages. A later broadcast restarts it. */
  public void shutdown() {
    synchronized (lock) {
      if (flusher != null) {
        flusher.shutdownNow();
        flusher = null;
      }
      pending.clear();
      flushScheduled = false;
    }
  }

  void flush() {
    final List<String> messages;
    synchronized (lock) {
      messages = new ArrayList<>(pending);
      pending.clear();
      flushScheduled = false;
    }

    for (Session session : sessions) {
      if (!session.isOpen()) {
        removeSession(session);
        continue;
      }
      for (String message : messages) {
        if (!send(session, message) || !sessions.contains(session)) {
          break;
        }
      }
    }
  }

  public int sessionCount() {
    return sessions.size();
  }

  public boolean isFlusherRunning() {
    synchronized (lock) {
      return flusher != null;
    }
  }

  private boolean send(Session session, String message) {
    try {
      session
          .getAsyncRemote()
          .sendText(
              message,
              result -> {
                if (!result.isOK()) {
                  drop(session, result.getException());
                }
              });
      return true;
    } catch (RuntimeException e) {
      drop(session, e);
      return false;
    }
  }

  private void drop(Session session, Throwable cause) {
    removeSession(session);
    notifier().info("Dropped GUI websocket session: " + cause);
    try {
      session.close();
    } catch (IOException | RuntimeException ignored) {
      // session is already broken
    }
  }

  private ScheduledExecutorService flusher() {
    if (flusher == null) {
      flusher =
          Executors.newSingleThreadScheduledExecutor(
              runnable -> {
                Thread thread = new Thread(runnable, THREAD_NAME);
                thread.setDaemon(true);
                return thread;
              });
    }
    return flusher;
  }
}
