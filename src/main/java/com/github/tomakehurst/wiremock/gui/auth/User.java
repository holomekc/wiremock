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
import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import java.util.Collections;
import java.util.List;

/**
 * A stored user. {@code passwordHash} is an Argon2id PHC string, never a plain password. With TOTP
 * enabled, {@code totpSecret} is the key encrypted by {@link SecretBox}, {@code totpLastStep} the
 * newest time step accepted (replay protection) and {@code recoveryCodes} Argon2id hashes of the
 * unused recovery codes.
 */
@JsonIgnoreProperties(ignoreUnknown = true)
@JsonInclude(JsonInclude.Include.NON_EMPTY)
public final class User {

  private final String username;
  private final Role role;
  private final String passwordHash;
  private final String totpSecret;
  private final Long totpLastStep;
  private final List<String> recoveryCodes;

  public User(String username, Role role, String passwordHash) {
    this(username, role, passwordHash, null, null, null);
  }

  @JsonCreator
  public User(
      @JsonProperty("username") String username,
      @JsonProperty("role") Role role,
      @JsonProperty("passwordHash") String passwordHash,
      @JsonProperty("totpSecret") String totpSecret,
      @JsonProperty("totpLastStep") Long totpLastStep,
      @JsonProperty("recoveryCodes") List<String> recoveryCodes) {
    this.username = username;
    this.role = role;
    this.passwordHash = passwordHash;
    this.totpSecret = totpSecret;
    this.totpLastStep = totpSecret == null ? null : totpLastStep;
    this.recoveryCodes =
        totpSecret == null || recoveryCodes == null
            ? Collections.emptyList()
            : List.copyOf(recoveryCodes);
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

  @JsonProperty("totpSecret")
  public String totpSecret() {
    return totpSecret;
  }

  /** The newest TOTP time step already used, {@code -1} if none. */
  @JsonProperty("totpLastStep")
  public Long totpLastStep() {
    return totpSecret == null ? null : (totpLastStep == null ? -1L : totpLastStep);
  }

  @JsonProperty("recoveryCodes")
  public List<String> recoveryCodes() {
    return recoveryCodes;
  }

  public boolean totpEnabled() {
    return totpSecret != null;
  }

  User withPasswordAndRole(String newPasswordHash, Role newRole) {
    return new User(username, newRole, newPasswordHash, totpSecret, totpLastStep, recoveryCodes);
  }

  User withTotp(String secret, long lastStep, List<String> codes) {
    return new User(username, role, passwordHash, secret, lastStep, codes);
  }

  User withoutTotp() {
    return new User(username, role, passwordHash);
  }

  /** The user without password hash and secrets, for API responses. */
  public UserView view() {
    return new UserView(username, role, totpEnabled());
  }

  /** API representation of a user. */
  public static final class UserView {
    private final String username;
    private final Role role;
    private final boolean totpEnabled;

    public UserView(String username, Role role, boolean totpEnabled) {
      this.username = username;
      this.role = role;
      this.totpEnabled = totpEnabled;
    }

    @JsonProperty("username")
    public String username() {
      return username;
    }

    @JsonProperty("role")
    public Role role() {
      return role;
    }

    @JsonProperty("totpEnabled")
    public boolean totpEnabled() {
      return totpEnabled;
    }
  }
}
