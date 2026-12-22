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

import static com.github.tomakehurst.wiremock.common.LocalNotifier.notifier;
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
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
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
 *
 * <p>When a token was used is kept in {@code token-usage.json}: it changes with normal requests,
 * which must never write back tokens that were revoked by someone else.
 */
public class AuthStore {

  static final String USERS_FILE = "users.json";
  static final String TOKENS_FILE = "tokens.json";
  static final String TOKEN_USAGE_FILE = "token-usage.json";
  static final String TOKEN_PREFIX = "wmt_";
  static final Duration LAST_USED_INTERVAL = Duration.ofMinutes(1);
  static final int MIN_PASSWORD_LENGTH = 12;
  static final int MAX_PASSWORD_LENGTH = 1024;
  static final int MAX_PASSKEYS = 20;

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
    updateUser(username, password, role, false);
  }

  /** Like {@link #updateUser}, for a password reset: whoever added the passkeys is locked out. */
  public void updateUserAndRemovePasskeys(String username, String password, Role role) {
    updateUser(username, password, role, true);
  }

  private void updateUser(String username, String password, Role role, boolean removePasskeys) {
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
      User updated =
          current.withPasswordAndRole(hash == null ? current.passwordHash() : hash, newRole);
      users.put(
          username,
          removePasskeys
              ? updated.withPasskeys(updated.userHandle(), Collections.emptyList())
              : updated);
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

  /**
   * Turns on TOTP for a user.
   *
   * @param sealedSecret the TOTP key, encrypted by {@link SecretBox}
   * @param lastStep the time step of the code that confirmed the setup (can't be used again)
   * @param recoveryCodeHashes Argon2id hashes of the recovery codes
   */
  public synchronized void enableTotp(
      String username, String sealedSecret, long lastStep, List<String> recoveryCodeHashes) {
    User current = existing(username);
    if (current.totpEnabled()) {
      throw AuthException.conflict("Two-factor login is already enabled");
    }
    users.put(username, current.withTotp(sealedSecret, lastStep, recoveryCodeHashes));
    saveUsers();
  }

  /** Turns off TOTP and drops the recovery codes. {@code false} if it was not enabled. */
  public synchronized boolean disableTotp(String username) {
    User current = existing(username);
    if (!current.totpEnabled()) {
      return false;
    }
    users.put(username, current.withoutTotp());
    saveUsers();
    return true;
  }

  /**
   * Records a used TOTP time step. Only steps newer than the last accepted one are accepted, so
   * that every code works once.
   */
  public synchronized boolean acceptTotpStep(String username, long step) {
    User current = users.get(username);
    if (current == null || !current.totpEnabled() || step <= current.totpLastStep()) {
      return false;
    }
    users.put(username, current.withTotp(current.totpSecret(), step, current.recoveryCodes()));
    saveUsers();
    return true;
  }

  /** Removes a used recovery code. {@code false} if it was already used. */
  public synchronized boolean removeRecoveryCode(String username, String hash) {
    User current = users.get(username);
    if (current == null || !current.recoveryCodes().contains(hash)) {
      return false;
    }
    List<String> remaining = new ArrayList<>(current.recoveryCodes());
    remaining.remove(hash);
    users.put(username, current.withTotp(current.totpSecret(), current.totpLastStep(), remaining));
    saveUsers();
    return true;
  }

  /** Drops all recovery codes for new ones. {@code false} if TOTP is not enabled. */
  public synchronized boolean replaceRecoveryCodes(String username, List<String> hashes) {
    User current = existing(username);
    if (!current.totpEnabled()) {
      return false;
    }
    users.put(username, current.withTotp(current.totpSecret(), current.totpLastStep(), hashes));
    saveUsers();
    return true;
  }

  public synchronized boolean hasPasskeys() {
    return users.values().stream().anyMatch(u -> !u.passkeys().isEmpty());
  }

  /** The user who has the passkey with this (credential) id. */
  public synchronized Optional<User> findPasskeyOwner(String id) {
    return users.values().stream().filter(u -> u.passkey(id).isPresent()).findFirst();
  }

  /**
   * Adds a passkey to a user.
   *
   * @param userHandle the handle the passkey was created for; stored with the first passkey
   */
  public synchronized void addPasskey(String username, String userHandle, Passkey passkey) {
    User current = existing(username);
    if (findPasskeyOwner(passkey.id()).isPresent()) {
      throw AuthException.conflict("This passkey is registered already");
    }
    requireRoomForPasskey(current);
    List<Passkey> passkeys = new ArrayList<>(current.passkeys());
    passkeys.add(passkey);
    users.put(
        username,
        current.withPasskeys(
            current.userHandle() == null ? userHandle : current.userHandle(), passkeys));
    saveUsers();
  }

  static void requireRoomForPasskey(User user) {
    if (user.passkeys().size() >= MAX_PASSKEYS) {
      throw AuthException.badRequest("A user can have at most " + MAX_PASSKEYS + " passkeys");
    }
  }

  public synchronized void removePasskey(String username, String id) {
    User current = existing(username);
    List<Passkey> remaining = new ArrayList<>(current.passkeys());
    if (!remaining.removeIf(p -> p.id().equals(id))) {
      throw AuthException.notFound("Passkey not found");
    }
    users.put(username, current.withPasskeys(current.userHandle(), remaining));
    saveUsers();
  }

  /** Removes all passkeys of a user. {@code false} if there were none. */
  public synchronized boolean removePasskeys(String username) {
    User current = existing(username);
    if (current.passkeys().isEmpty()) {
      return false;
    }
    users.put(username, current.withPasskeys(current.userHandle(), Collections.emptyList()));
    saveUsers();
    return true;
  }

  /**
   * Records a login with a passkey. {@code false} if its signature counter did not grow, or if it
   * was removed in the meantime.
   */
  public synchronized boolean recordPasskeyUse(String username, String id, long signCount) {
    User current = users.get(username);
    if (current == null
        || current.passkey(id).filter(p -> p.acceptsSignCount(signCount)).isEmpty()) {
      return false;
    }
    String now = clock.instant().toString();
    users.put(
        username,
        current.withPasskeys(
            current.userHandle(),
            current.passkeys().stream()
                .map(p -> p.id().equals(id) ? p.usedAt(now, signCount) : p)
                .collect(Collectors.toList())));
    try {
      saveUsers();
    } catch (UncheckedIOException e) {
      // a full or read-only disk must not lock out users; the next login tries again
      notifier().error("Unable to record the use of a passkey", e);
    }
    return true;
  }

  private User existing(String username) {
    User current = username == null ? null : users.get(username);
    if (current == null) {
      throw AuthException.notFound("User not found");
    }
    return current;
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
            null,
            Secrets.sha256Hex(token));
    tokensByHash.put(stored.tokenHash(), stored);
    saveTokens();
    return new CreatedToken(stored.view(), token);
  }

  /** Finds the token of a request and records its use. */
  public synchronized Optional<ApiToken> findToken(String token) {
    if (token == null || !token.startsWith(TOKEN_PREFIX)) {
      return Optional.empty();
    }
    ApiToken found = tokensByHash.get(Secrets.sha256Hex(token));
    return Optional.ofNullable(found).map(this::recordUse);
  }

  /** Every request comes along here, so the file is written only once per interval and token. */
  private ApiToken recordUse(ApiToken token) {
    Instant now = clock.instant();
    if (token.lastUsedAt() != null
        && now.isBefore(Instant.parse(token.lastUsedAt()).plus(LAST_USED_INTERVAL))) {
      return token;
    }
    ApiToken used = token.usedAt(now.toString());
    tokensByHash.put(used.tokenHash(), used);
    try {
      saveTokenUsage();
    } catch (UncheckedIOException e) {
      // a full or read-only disk must not lock out valid tokens; the next interval tries again
      notifier().error("Unable to record the use of an API token", e);
    }
    return used;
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
    read(TOKEN_USAGE_FILE, TokenUsageFile.class)
        .ifPresent(
            f ->
                tokensByHash.replaceAll(
                    (hash, token) ->
                        f.lastUsedAt.containsKey(token.id())
                            ? token.usedAt(f.lastUsedAt.get(token.id()))
                            : token));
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

  private void saveTokenUsage() {
    Map<String, String> lastUsedAt = new LinkedHashMap<>();
    tokensByHash.values().stream()
        .filter(token -> token.lastUsedAt() != null)
        .forEach(token -> lastUsedAt.put(token.id(), token.lastUsedAt()));
    write(TOKEN_USAGE_FILE, new TokenUsageFile(lastUsedAt));
  }

  private void write(String file, Object content) {
    try {
      Files.createDirectories(dir);
      Path target = dir.resolve(file);
      Path tmp = Files.createTempFile(dir, file, ".tmp");
      try {
        OwnerOnlyFiles.restrict(tmp);
        Files.writeString(tmp, Json.write(content), UTF_8);
        move(tmp, target);
      } finally {
        Files.deleteIfExists(tmp);
      }
    } catch (IOException e) {
      throw new UncheckedIOException("Unable to write " + file + " in " + dir, e);
    }
  }

  private static void move(Path source, Path target) throws IOException {
    try {
      Files.move(
          source, target, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
    } catch (AtomicMoveNotSupportedException e) {
      Files.move(source, target, StandardCopyOption.REPLACE_EXISTING);
    }
  }

  @JsonIgnoreProperties(ignoreUnknown = true)
  static final class TokenUsageFile {
    /** By token id. */
    @JsonProperty("lastUsedAt")
    final Map<String, String> lastUsedAt;

    @JsonCreator
    TokenUsageFile(@JsonProperty("lastUsedAt") Map<String, String> lastUsedAt) {
      this.lastUsedAt = lastUsedAt == null ? Collections.emptyMap() : lastUsedAt;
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
