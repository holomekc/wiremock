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

/**
 * Who sent an admin request: a logged-in user (with session) or an API token (without session,
 * therefore not subject to the CSRF check).
 */
public final class Principal {

  private final String name;
  private final Role role;
  private final Session session;

  private Principal(String name, Role role, Session session) {
    this.name = name;
    this.role = role;
    this.session = session;
  }

  static Principal ofSession(User user, Session session) {
    return new Principal(user.username(), user.role(), session);
  }

  static Principal ofToken(ApiToken token) {
    return new Principal("token:" + token.name(), token.role(), null);
  }

  public String name() {
    return name;
  }

  public Role role() {
    return role;
  }

  /** The session, {@code null} for API token requests. */
  public Session session() {
    return session;
  }

  public boolean hasSession() {
    return session != null;
  }
}
