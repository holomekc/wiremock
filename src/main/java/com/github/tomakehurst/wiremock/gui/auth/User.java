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
import java.util.Optional;

/**
 * A stored user. {@code passwordHash} is an Argon2id PHC string, never a plain password. With TOTP
 * enabled, {@code totpSecret} is the key encrypted by {@link SecretBox}, {@code totpLastStep} the
 * newest time step accepted (replay protection) and {@code recoveryCodes} Argon2id hashes of the
 * unused recovery codes. {@code userHandle} is the random id under which devices store the {@code
 * passkeys} of the user; it is created with the first passkey and never changes.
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
  private final String userHandle;
  private final List<Passkey> passkeys;

  public User(String username, Role role, String passwordHash) {
    this(username, role, passwordHash, null, null, null, null, null);
  }

  @JsonCreator
  public User(
      @JsonProperty("username") String username,
      @JsonProperty("role") Role role,
      @JsonProperty("passwordHash") String passwordHash,
      @JsonProperty("totpSecret") String totpSecret,
      @JsonProperty("totpLastStep") Long totpLastStep,
      @JsonProperty("recoveryCodes") List<String> recoveryCodes,
      @JsonProperty("userHandle") String userHandle,
      @JsonProperty("passkeys") List<Passkey> passkeys) {
    this.username = username;
    this.role = role;
    this.passwordHash = passwordHash;
    this.totpSecret = totpSecret;
    this.totpLastStep = totpSecret == null ? null : totpLastStep;
    this.recoveryCodes =
        totpSecret == null || recoveryCodes == null
            ? Collections.emptyList()
            : List.copyOf(recoveryCodes);
    this.userHandle = userHandle;
    this.passkeys = passkeys == null ? Collections.emptyList() : List.copyOf(passkeys);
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

  /** The random id of the user on the user's devices, {@code null} before the first passkey. */
  @JsonProperty("userHandle")
  public String userHandle() {
    return userHandle;
  }

  @JsonProperty("passkeys")
  public List<Passkey> passkeys() {
    return passkeys;
  }

  public boolean totpEnabled() {
    return totpSecret != null;
  }

  Optional<Passkey> passkey(String id) {
    return passkeys.stream().filter(p -> p.id().equals(id)).findFirst();
  }

  User withPasswordAndRole(String newPasswordHash, Role newRole) {
    return new User(
        username,
        newRole,
        newPasswordHash,
        totpSecret,
        totpLastStep,
        recoveryCodes,
        userHandle,
        passkeys);
  }

  User withTotp(String secret, Long lastStep, List<String> codes) {
    return new User(username, role, passwordHash, secret, lastStep, codes, userHandle, passkeys);
  }

  User withoutTotp() {
    return withTotp(null, null, null);
  }

  User withPasskeys(String newUserHandle, List<Passkey> newPasskeys) {
    return new User(
        username,
        role,
        passwordHash,
        totpSecret,
        totpLastStep,
        recoveryCodes,
        newUserHandle,
        newPasskeys);
  }

  /** The user without password hash and secrets, for API responses. */
  public UserView view() {
    return new UserView(username, role, totpEnabled(), passkeys.size());
  }

  /** API representation of a user. */
  public static final class UserView {
    private final String username;
    private final Role role;
    private final boolean totpEnabled;
    private final int passkeys;

    public UserView(String username, Role role, boolean totpEnabled, int passkeys) {
      this.username = username;
      this.role = role;
      this.totpEnabled = totpEnabled;
      this.passkeys = passkeys;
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

    /** The number of passkeys. */
    @JsonProperty("passkeys")
    public int passkeys() {
      return passkeys;
    }
  }
}
