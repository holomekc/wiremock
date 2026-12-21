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

import java.time.Clock;
import java.time.Duration;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

/** In-memory sessions with an idle timeout. Sessions don't survive a restart. */
public class SessionStore {

  private final long idleTimeoutMillis;
  private final Clock clock;
  private final Map<String, Session> sessions = new ConcurrentHashMap<>();

  public SessionStore(Duration idleTimeout, Clock clock) {
    this.idleTimeoutMillis = idleTimeout.toMillis();
    this.clock = clock;
  }

  public Session create(String username) {
    purgeExpired();
    Session session =
        new Session(Secrets.randomToken(), username, Secrets.randomToken(), clock.millis());
    sessions.put(session.id(), session);
    return session;
  }

  public Optional<Session> find(String id) {
    if (id == null) {
      return Optional.empty();
    }
    Session session = sessions.get(id);
    if (session == null) {
      return Optional.empty();
    }
    long now = clock.millis();
    if (now - session.lastSeenMillis() > idleTimeoutMillis) {
      sessions.remove(id);
      return Optional.empty();
    }
    session.touch(now);
    return Optional.of(session);
  }

  public void invalidate(String id) {
    if (id != null) {
      sessions.remove(id);
    }
  }

  /** Ends all sessions of a user, except {@code keepId} (may be null). */
  public void invalidateUser(String username, String keepId) {
    sessions.values().removeIf(s -> s.username().equals(username) && !s.id().equals(keepId));
  }

  private void purgeExpired() {
    long now = clock.millis();
    sessions.values().removeIf(s -> now - s.lastSeenMillis() > idleTimeoutMillis);
  }
}
