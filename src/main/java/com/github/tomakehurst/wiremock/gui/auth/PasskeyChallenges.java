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
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;

/**
 * Challenges handed out for passkeys, waiting for the signed answer. They are random, short-lived,
 * bound to their purpose, used up by the first answer (right or wrong) and kept only as SHA-256
 * hash in memory. Login challenges are given to anybody, so their number is limited (the oldest is
 * dropped); registrations are limited to one per user.
 */
class PasskeyChallenges {

  private final long lifetimeMillis;
  private final int maxLogins;
  private final Clock clock;

  /** By hash, oldest first. */
  private final Map<String, Entry> entries;

  PasskeyChallenges(Duration lifetime, int maxLogins, Clock clock) {
    this(lifetime, maxLogins, clock, new LinkedHashMap<>());
  }

  PasskeyChallenges(Duration lifetime, int maxLogins, Clock clock, Map<String, Entry> entries) {
    this.lifetimeMillis = lifetime.toMillis();
    this.maxLogins = maxLogins;
    this.clock = clock;
    this.entries = entries;
  }

  synchronized String forLogin() {
    purgeExpired();
    if (entries.values().stream().filter(Entry::isLogin).count() >= maxLogins) {
      dropOldestLogin();
    }
    return add(null, null);
  }

  /**
   * Replaces a registration of the user that was not finished.
   *
   * @param userHandle the handle the new passkey is created for, returned when it is finished
   */
  synchronized String forRegistration(String username, String userHandle) {
    purgeExpired();
    entries.values().removeIf(e -> username.equals(e.username));
    return add(username, userHandle);
  }

  synchronized boolean useForLogin(String challenge) {
    return use(challenge).filter(Entry::isLogin).isPresent();
  }

  /** Returns the user handle of the registration. */
  synchronized Optional<String> useForRegistration(String challenge, String username) {
    return use(challenge).filter(e -> username.equals(e.username)).map(e -> e.userHandle);
  }

  private String add(String username, String userHandle) {
    String challenge = Secrets.randomToken();
    entries.put(
        Secrets.sha256Hex(challenge),
        new Entry(username, userHandle, clock.millis() + lifetimeMillis));
    return challenge;
  }

  private Optional<Entry> use(String challenge) {
    return Optional.ofNullable(challenge)
        .map(c -> entries.remove(Secrets.sha256Hex(c)))
        .filter(e -> clock.millis() < e.expiresAtMillis);
  }

  private void purgeExpired() {
    long now = clock.millis();
    entries.values().removeIf(e -> now >= e.expiresAtMillis);
  }

  private void dropOldestLogin() {
    for (Iterator<Entry> it = entries.values().iterator(); it.hasNext(); ) {
      if (it.next().isLogin()) {
        it.remove();
        return;
      }
    }
  }

  static final class Entry {
    /** {@code null} for a login. */
    final String username;

    final String userHandle;
    final long expiresAtMillis;

    Entry(String username, String userHandle, long expiresAtMillis) {
      this.username = username;
      this.userHandle = userHandle;
      this.expiresAtMillis = expiresAtMillis;
    }

    boolean isLogin() {
      return username == null;
    }
  }
}
