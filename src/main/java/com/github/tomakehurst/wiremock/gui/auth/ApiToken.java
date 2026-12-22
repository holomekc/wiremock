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

/**
 * A stored API token. Only the SHA-256 hash of the token is kept; createdAt and lastUsedAt are
 * ISO-8601. lastUsedAt is {@code null} for unused tokens.
 */
@JsonIgnoreProperties(ignoreUnknown = true)
public final class ApiToken {

  private final TokenView info;
  private final String tokenHash;

  @JsonCreator
  public ApiToken(
      @JsonProperty("id") String id,
      @JsonProperty("name") String name,
      @JsonProperty("role") Role role,
      @JsonProperty("createdBy") String createdBy,
      @JsonProperty("createdAt") String createdAt,
      @JsonProperty("lastUsedAt") String lastUsedAt,
      @JsonProperty("tokenHash") String tokenHash) {
    this.info = new TokenView(id, name, role, createdBy, createdAt, lastUsedAt);
    this.tokenHash = tokenHash;
  }

  ApiToken usedAt(String lastUsedAt) {
    return new ApiToken(id(), name(), role(), createdBy(), createdAt(), lastUsedAt, tokenHash);
  }

  @JsonProperty("id")
  public String id() {
    return info.id;
  }

  @JsonProperty("name")
  public String name() {
    return info.name;
  }

  @JsonProperty("role")
  public Role role() {
    return info.role;
  }

  @JsonProperty("createdBy")
  public String createdBy() {
    return info.createdBy;
  }

  @JsonProperty("createdAt")
  public String createdAt() {
    return info.createdAt;
  }

  @JsonProperty("lastUsedAt")
  public String lastUsedAt() {
    return info.lastUsedAt;
  }

  @JsonProperty("tokenHash")
  public String tokenHash() {
    return tokenHash;
  }

  /** The token without its hash, for API responses. */
  public TokenView view() {
    return info;
  }

  /** API representation of a token. */
  public static final class TokenView {
    private final String id;
    private final String name;
    private final Role role;
    private final String createdBy;
    private final String createdAt;
    private final String lastUsedAt;

    TokenView(
        String id, String name, Role role, String createdBy, String createdAt, String lastUsedAt) {
      this.id = id;
      this.name = name;
      this.role = role;
      this.createdBy = createdBy;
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

    @JsonProperty("role")
    public Role role() {
      return role;
    }

    @JsonProperty("createdBy")
    public String createdBy() {
      return createdBy;
    }

    @JsonProperty("createdAt")
    public String createdAt() {
      return createdAt;
    }

    @JsonProperty("lastUsedAt")
    public String lastUsedAt() {
      return lastUsedAt;
    }
  }
}
