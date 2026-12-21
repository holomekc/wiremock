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

import static java.nio.charset.StandardCharsets.UTF_8;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;
import com.github.tomakehurst.wiremock.common.Json;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.attribute.PosixFilePermissions;
import java.time.Clock;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/**
 * Users ({@code users.json}) and API tokens ({@code tokens.json}) of the admin session login,
 * persisted in the auth directory. Files are written atomically and, where supported, readable by
 * the owner only.
 */
public class AuthStore {

  static final String USERS_FILE = "users.json";
  static final String TOKENS_FILE = "tokens.json";
  static final String TOKEN_PREFIX = "wmt_";
  static final int MIN_PASSWORD_LENGTH = 12;
  static final int MAX_PASSWORD_LENGTH = 1024;

  private static final Pattern USERNAME = Pattern.compile("^[A-Za-z0-9._@-]{1,64}$");

  private final Path dir;
  private final PasswordHasher hasher;
  private final Clock clock;

  private final Map<String, User> users = new LinkedHashMap<>();
  private final Map<String, ApiToken> tokensByHash = new LinkedHashMap<>();

  public AuthStore(Path dir, PasswordHasher hasher, Clock clock) {
    this.dir = dir;
    this.hasher = hasher;
    this.clock = clock;
    load();
  }

  public synchronized boolean hasUsers() {
    return !users.isEmpty();
  }

  public synchronized Optional<User> user(String username) {
    return Optional.ofNullable(username).map(users::get);
  }

  public synchronized List<User.UserView> users() {
    return users.values().stream().map(User::view).collect(Collectors.toList());
  }

  /**
   * Checks a password. Takes the same time whether or not the user exists, as unknown users are
   * verified against a dummy hash.
   */
  public Optional<User> verifyPassword(String username, String password) {
    Optional<User> user = user(username);
    if (user.isEmpty() || password == null) {
      hasher.burn(password);
      return Optional.empty();
    }
    return hasher.verify(password, user.get().passwordHash()) ? user : Optional.empty();
  }

  public void createUser(String username, String password, Role role) {
    validateUsername(username);
    validatePassword(password);
    requireRole(role);
    String hash = hasher.hash(password);
    synchronized (this) {
      if (users.containsKey(username)) {
        throw AuthException.conflict("User already exists");
      }
      users.put(username, new User(username, role, hash));
      saveUsers();
    }
  }

  /** Changes password and/or role; {@code null} keeps the current value. */
  public void updateUser(String username, String password, Role role) {
    if (password != null) {
      validatePassword(password);
    }
    String hash = password == null ? null : hasher.hash(password);
    synchronized (this) {
      User current = users.get(username);
      if (current == null) {
        throw AuthException.notFound("User not found");
      }
      Role newRole = role == null ? current.role() : role;
      if (current.role() == Role.ADMIN && newRole != Role.ADMIN && adminCount() == 1) {
        throw AuthException.conflict("The last admin can't be demoted");
      }
      users.put(
          username, new User(username, newRole, hash == null ? current.passwordHash() : hash));
      saveUsers();
    }
  }

  public synchronized void deleteUser(String username) {
    User current = users.get(username);
    if (current == null) {
      throw AuthException.notFound("User not found");
    }
    if (current.role() == Role.ADMIN && adminCount() == 1) {
      throw AuthException.conflict("The last admin can't be deleted");
    }
    users.remove(username);
    saveUsers();
  }

  public synchronized List<ApiToken.TokenView> tokens() {
    return tokensByHash.values().stream().map(ApiToken::view).collect(Collectors.toList());
  }

  public synchronized CreatedToken createToken(String name, Role role, String createdBy) {
    if (name == null || name.isBlank() || name.length() > 100) {
      throw AuthException.badRequest("Token name must have 1 to 100 characters");
    }
    requireRole(role);
    String token = TOKEN_PREFIX + Secrets.randomToken();
    ApiToken stored =
        new ApiToken(
            Secrets.randomToken().substring(0, 12),
            name.trim(),
            role,
            createdBy,
            clock.instant().toString(),
            Secrets.sha256Hex(token));
    tokensByHash.put(stored.tokenHash(), stored);
    saveTokens();
    return new CreatedToken(stored.view(), token);
  }

  public synchronized Optional<ApiToken> findToken(String token) {
    if (token == null || !token.startsWith(TOKEN_PREFIX)) {
      return Optional.empty();
    }
    return Optional.ofNullable(tokensByHash.get(Secrets.sha256Hex(token)));
  }

  public synchronized void revokeToken(String id) {
    boolean removed = tokensByHash.values().removeIf(t -> t.id().equals(id));
    if (!removed) {
      throw AuthException.notFound("Token not found");
    }
    saveTokens();
  }

  /** A newly created token. {@code token} is the only time the plain value is available. */
  public static final class CreatedToken {
    private final ApiToken.TokenView info;
    private final String token;

    CreatedToken(ApiToken.TokenView info, String token) {
      this.info = info;
      this.token = token;
    }

    public ApiToken.TokenView info() {
      return info;
    }

    public String token() {
      return token;
    }
  }

  static void validatePassword(String password) {
    if (password == null
        || password.length() < MIN_PASSWORD_LENGTH
        || password.length() > MAX_PASSWORD_LENGTH) {
      throw AuthException.badRequest(
          "Password must have at least " + MIN_PASSWORD_LENGTH + " characters");
    }
  }

  private static void validateUsername(String username) {
    if (username == null || !USERNAME.matcher(username).matches()) {
      throw AuthException.badRequest(
          "User name must have 1 to 64 characters out of A-Z, a-z, 0-9, '.', '_', '@', '-'");
    }
  }

  private static void requireRole(Role role) {
    if (role == null) {
      throw AuthException.badRequest("Role must be one of ADMIN, READ_ONLY");
    }
  }

  private long adminCount() {
    return users.values().stream().filter(u -> u.role() == Role.ADMIN).count();
  }

  private void load() {
    read(USERS_FILE, UsersFile.class)
        .ifPresent(f -> f.users.forEach(u -> users.put(u.username(), u)));
    read(TOKENS_FILE, TokensFile.class)
        .ifPresent(f -> f.tokens.forEach(t -> tokensByHash.put(t.tokenHash(), t)));
  }

  private <T> Optional<T> read(String file, Class<T> type) {
    Path path = dir.resolve(file);
    if (!Files.exists(path)) {
      return Optional.empty();
    }
    try {
      String json = Files.readString(path, UTF_8);
      return json.isBlank() ? Optional.empty() : Optional.of(Json.read(json, type));
    } catch (IOException e) {
      throw new UncheckedIOException("Unable to read " + path, e);
    }
  }

  private void saveUsers() {
    write(USERS_FILE, new UsersFile(new ArrayList<>(users.values())));
  }

  private void saveTokens() {
    write(TOKENS_FILE, new TokensFile(new ArrayList<>(tokensByHash.values())));
  }

  private void write(String file, Object content) {
    try {
      Files.createDirectories(dir);
      Path target = dir.resolve(file);
      Path tmp = Files.createTempFile(dir, file, ".tmp");
      restrictToOwner(tmp);
      Files.writeString(tmp, Json.write(content), UTF_8);
      try {
        Files.move(
            tmp, target, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
      } catch (AtomicMoveNotSupportedException e) {
        Files.move(tmp, target, StandardCopyOption.REPLACE_EXISTING);
      }
    } catch (IOException e) {
      throw new UncheckedIOException("Unable to write " + file + " in " + dir, e);
    }
  }

  private static void restrictToOwner(Path path) {
    try {
      Files.setPosixFilePermissions(path, PosixFilePermissions.fromString("rw-------"));
    } catch (UnsupportedOperationException | IOException ignored) {
      // Not a POSIX file system (e.g. Windows); rely on the directory permissions.
    }
  }

  @JsonIgnoreProperties(ignoreUnknown = true)
  static final class UsersFile {
    @JsonProperty("users")
    final List<User> users;

    @JsonCreator
    UsersFile(@JsonProperty("users") List<User> users) {
      this.users = users == null ? Collections.emptyList() : users;
    }
  }

  @JsonIgnoreProperties(ignoreUnknown = true)
  static final class TokensFile {
    @JsonProperty("tokens")
    final List<ApiToken> tokens;

    @JsonCreator
    TokensFile(@JsonProperty("tokens") List<ApiToken> tokens) {
      this.tokens = tokens == null ? Collections.emptyList() : tokens;
    }
  }
}
