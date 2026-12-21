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
import java.util.HashMap;
import java.util.Map;
import java.util.Optional;

/**
 * Logins waiting for their second factor: the password was right, the TOTP or recovery code is
 * still missing. Tokens are short-lived, bound to the user, allow a limited number of attempts and
 * are kept only as SHA-256 hash in memory.
 */
public class PendingLogins {

  private final long lifetimeMillis;
  private final int maxAttempts;
  private final Clock clock;
  private final Map<String, Entry> entries;

  public PendingLogins(Duration lifetime, int maxAttempts, Clock clock) {
    this(lifetime, maxAttempts, clock, new HashMap<>());
  }

  PendingLogins(Duration lifetime, int maxAttempts, Clock clock, Map<String, Entry> entries) {
    this.lifetimeMillis = lifetime.toMillis();
    this.maxAttempts = maxAttempts;
    this.clock = clock;
    this.entries = entries;
  }

  /**
   * @param passwordHash the password hash at login time; a password change in between invalidates
   *     the pending login
   */
  public synchronized String create(String username, String passwordHash) {
    purgeExpired();
    String token = Secrets.randomToken();
    entries.put(
        Secrets.sha256Hex(token),
        new Entry(new Pending(username, passwordHash), clock.millis() + lifetimeMillis));
    return token;
  }

  /**
   * Counts an attempt to complete the login.
   *
   * @return the pending login, or empty if the token is unknown, expired or out of attempts
   */
  public synchronized Optional<Pending> attempt(String token) {
    if (token == null) {
      return Optional.empty();
    }
    String key = Secrets.sha256Hex(token);
    Entry entry = entries.get(key);
    if (entry == null) {
      return Optional.empty();
    }
    if (clock.millis() >= entry.expiresAtMillis || entry.attempts >= maxAttempts) {
      entries.remove(key);
      return Optional.empty();
    }
    entry.attempts++;
    return Optional.of(entry.pending);
  }

  public synchronized void complete(String token) {
    if (token != null) {
      entries.remove(Secrets.sha256Hex(token));
    }
  }

  private void purgeExpired() {
    long now = clock.millis();
    entries.values().removeIf(e -> now >= e.expiresAtMillis);
  }

  /** A login waiting for its second factor. */
  public static final class Pending {
    private final String username;
    private final String passwordHash;

    Pending(String username, String passwordHash) {
      this.username = username;
      this.passwordHash = passwordHash;
    }

    public String username() {
      return username;
    }

    public String passwordHash() {
      return passwordHash;
    }
  }

  static final class Entry {
    final Pending pending;
    final long expiresAtMillis;
    int attempts;

    Entry(Pending pending, long expiresAtMillis) {
      this.pending = pending;
      this.expiresAtMillis = expiresAtMillis;
    }
  }
}
