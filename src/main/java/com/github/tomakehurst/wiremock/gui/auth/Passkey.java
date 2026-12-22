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

/**
 * A stored passkey: only the public key, so nothing that allows a login. {@code id} and {@code
 * publicKey} (X.509 SubjectPublicKeyInfo) are base64url, {@code rpId} is the host name it was
 * created for.
 */
@JsonIgnoreProperties(ignoreUnknown = true)
public final class Passkey {

  private final String id;
  private final String name;
  private final String publicKey;
  private final int algorithm;
  private final String rpId;
  private final long signCount;
  private final String createdAt;
  private final String lastUsedAt;

  @JsonCreator
  public Passkey(
      @JsonProperty("id") String id,
      @JsonProperty("name") String name,
      @JsonProperty("publicKey") String publicKey,
      @JsonProperty("algorithm") int algorithm,
      @JsonProperty("rpId") String rpId,
      @JsonProperty("signCount") long signCount,
      @JsonProperty("createdAt") String createdAt,
      @JsonProperty("lastUsedAt") String lastUsedAt) {
    this.id = id;
    this.name = name;
    this.publicKey = publicKey;
    this.algorithm = algorithm;
    this.rpId = rpId;
    this.signCount = signCount;
    this.createdAt = createdAt;
    this.lastUsedAt = lastUsedAt;
  }

  @JsonProperty("id")
  public String id() {
    return id;
  }

  @JsonProperty("name")
  public String name() {
    return name;
  }

  @JsonProperty("publicKey")
  public String publicKey() {
    return publicKey;
  }

  /** COSE algorithm, see {@link PasskeyKey}. */
  @JsonProperty("algorithm")
  public int algorithm() {
    return algorithm;
  }

  @JsonProperty("rpId")
  public String rpId() {
    return rpId;
  }

  /** The newest signature counter, 0 if the authenticator doesn't count (synced passkeys). */
  @JsonProperty("signCount")
  public long signCount() {
    return signCount;
  }

  @JsonProperty("createdAt")
  public String createdAt() {
    return createdAt;
  }

  @JsonProperty("lastUsedAt")
  public String lastUsedAt() {
    return lastUsedAt;
  }

  /** A counter that does not grow means that there is a copy of the passkey. */
  boolean acceptsSignCount(long newSignCount) {
    return (signCount == 0 && newSignCount == 0) || newSignCount > signCount;
  }

  Passkey usedAt(String when, long newSignCount) {
    return new Passkey(id, name, publicKey, algorithm, rpId, newSignCount, createdAt, when);
  }

  public PasskeyView view() {
    return new PasskeyView(id, name, createdAt, lastUsedAt);
  }

  /** API representation of a passkey. */
  public static final class PasskeyView {
    private final String id;
    private final String name;
    private final String createdAt;
    private final String lastUsedAt;

    PasskeyView(String id, String name, String createdAt, String lastUsedAt) {
      this.id = id;
      this.name = name;
      this.createdAt = createdAt;
      this.lastUsedAt = lastUsedAt;
    }

    @JsonProperty("id")
    public String id() {
      return id;
    }

    @JsonProperty("name")
    public String name() {
      return name;
    }

    @JsonProperty("createdAt")
    public String createdAt() {
      return createdAt;
    }

    @JsonProperty("lastUsedAt")
    @JsonInclude(JsonInclude.Include.ALWAYS)
    public String lastUsedAt() {
      return lastUsedAt;
    }
  }
}
