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

/** A server-side login session. The role is looked up per request, never cached here. */
public final class Session {

  private final String id;
  private final String username;
  private final String csrfToken;
  private volatile long lastSeenMillis;

  Session(String id, String username, String csrfToken, long lastSeenMillis) {
    this.id = id;
    this.username = username;
    this.csrfToken = csrfToken;
    this.lastSeenMillis = lastSeenMillis;
  }

  public String id() {
    return id;
  }

  public String username() {
    return username;
  }

  public String csrfToken() {
    return csrfToken;
  }

  long lastSeenMillis() {
    return lastSeenMillis;
  }

  void touch(long nowMillis) {
    lastSeenMillis = nowMillis;
  }

  public boolean csrfMatches(String presented) {
    return Secrets.constantTimeEquals(csrfToken, presented);
  }
}
