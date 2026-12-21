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

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;

/** A stored user. {@code passwordHash} is an Argon2id PHC string, never a plain password. */
@JsonIgnoreProperties(ignoreUnknown = true)
public final class User {

  private final String username;
  private final Role role;
  private final String passwordHash;

  @JsonCreator
  public User(
      @JsonProperty("username") String username,
      @JsonProperty("role") Role role,
      @JsonProperty("passwordHash") String passwordHash) {
    this.username = username;
    this.role = role;
    this.passwordHash = passwordHash;
  }

  @JsonProperty("username")
  public String username() {
    return username;
  }

  @JsonProperty("role")
  public Role role() {
    return role;
  }

  @JsonProperty("passwordHash")
  public String passwordHash() {
    return passwordHash;
  }

  /** The user without the password hash, for API responses. */
  public UserView view() {
    return new UserView(username, role);
  }

  /** API representation of a user. */
  public static final class UserView {
    private final String username;
    private final Role role;

    public UserView(String username, Role role) {
      this.username = username;
      this.role = role;
    }

    @JsonProperty("username")
    public String username() {
      return username;
    }

    @JsonProperty("role")
    public Role role() {
      return role;
    }
  }
}
