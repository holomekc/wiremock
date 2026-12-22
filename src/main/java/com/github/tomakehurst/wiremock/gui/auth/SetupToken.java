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

import java.security.MessageDigest;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;

/**
 * One-time token for creating the first admin. Only its SHA-256 hash is kept in memory; it expires
 * after the configured lifetime and can be used exactly once.
 */
public class SetupToken {

  private final Duration lifetime;
  private final Clock clock;

  private byte[] hash;
  private Instant expiresAt;

  public SetupToken(Duration lifetime, Clock clock) {
    this.lifetime = lifetime;
    this.clock = clock;
  }

  public synchronized String issue() {
    String token = Secrets.randomToken();
    hash = Secrets.sha256(token);
    expiresAt = clock.instant().plus(lifetime);
    return token;
  }

  public synchronized boolean isValid(String token) {
    if (token == null || token.isEmpty() || hash == null) {
      return false;
    }
    boolean matches = MessageDigest.isEqual(hash, Secrets.sha256(token));
    return matches && clock.instant().isBefore(expiresAt);
  }

  public synchronized boolean consume(String token) {
    if (!isValid(token)) {
      return false;
    }
    hash = null;
    expiresAt = null;
    return true;
  }
}
