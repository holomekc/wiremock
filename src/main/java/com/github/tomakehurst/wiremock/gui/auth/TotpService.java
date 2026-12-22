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

import com.github.tomakehurst.wiremock.common.Notifier;
import java.time.Clock;
import java.time.Duration;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/**
 * Optional two-factor login with TOTP per user: enrollment (secret, confirmation by code, recovery
 * codes), verification of codes and recovery codes, new recovery codes, and turning it off again.
 */
public class TotpService {

  static final String ISSUER = "WireMock";
  static final int RECOVERY_CODE_COUNT = 10;
  static final Duration ENROLLMENT_LIFETIME = Duration.ofMinutes(10);

  private static final int RECOVERY_CODE_CHARS = 12;

  private final AuthStore store;
  private final SecretBox secretBox;
  private final PasswordHasher hasher;
  private final Clock clock;
  private final Notifier notifier;
  private final Totp totp;
  private final Map<String, Enrollment> enrollments = new ConcurrentHashMap<>();

  public TotpService(
      AuthStore store, SecretBox secretBox, PasswordHasher hasher, Clock clock, Notifier notifier) {
    this.store = store;
    this.secretBox = secretBox;
    this.hasher = hasher;
    this.clock = clock;
    this.notifier = notifier;
    this.totp = new Totp(clock);
  }

  /** Starts (or restarts) the setup: a new secret, kept in memory until confirmed by a code. */
  public Enrollment begin(String username) {
    User user = store.user(username).orElseThrow(() -> AuthException.notFound("User not found"));
    if (user.totpEnabled()) {
      throw AuthException.conflict("Two-factor login is already enabled");
    }
    String secret = Totp.base32(Totp.newSecret());
    Enrollment enrollment =
        new Enrollment(
            secret,
            Totp.uri(ISSUER, username, secret),
            clock.millis() + ENROLLMENT_LIFETIME.toMillis());
    enrollments.put(username, enrollment);
    return enrollment;
  }

  /**
   * Confirms the setup with a code from the authenticator app.
   *
   * @return the recovery codes in plain text; only their hashes are stored
   */
  public List<String> enable(String username, String code) {
    Enrollment enrollment = enrollments.get(username);
    if (enrollment == null || clock.millis() >= enrollment.expiresAtMillis) {
      enrollments.remove(username);
      throw AuthException.badRequest("No two-factor setup in progress, start again");
    }
    long step = totp.match(Totp.fromBase32(enrollment.secret), code, -1);
    if (step < 0) {
      throw AuthException.badRequest("The code is wrong, check the time of your device");
    }
    List<String> codes = newRecoveryCodes();
    String sealed = secretBox.encrypt(Totp.fromBase32(enrollment.secret), username);
    store.enableTotp(username, sealed, step, hashes(codes));
    enrollments.remove(username, enrollment);
    return codes;
  }

  /** Checks a TOTP code; each time step is accepted only once. */
  public boolean verifyCode(User user, String code) {
    if (!user.totpEnabled()) {
      return false;
    }
    Optional<byte[]> key = secretBox.decrypt(user.totpSecret(), user.username());
    if (key.isEmpty()) {
      notifier.error(
          "[admin-auth] TOTP secret of user "
              + AdminSessionAuth.sanitize(user.username())
              + " can't be decrypted (secret.key changed?); an admin can reset the user's"
              + " two-factor login");
      return false;
    }
    long step = totp.match(key.get(), code, user.totpLastStep());
    return step >= 0 && store.acceptTotpStep(user.username(), step);
  }

  /** Checks a recovery code and uses it up. */
  public boolean verifyRecoveryCode(User user, String code) {
    if (!user.totpEnabled() || code == null) {
      return false;
    }
    String normalized = normalizeRecoveryCode(code);
    if (normalized.length() != RECOVERY_CODE_CHARS) {
      return false;
    }
    for (String hash : user.recoveryCodes()) {
      if (hasher.verify(normalized, hash)) {
        return store.removeRecoveryCode(user.username(), hash);
      }
    }
    return false;
  }

  /**
   * Replaces the recovery codes, the old ones stop working.
   *
   * @return the new codes in plain text; only their hashes are stored
   */
  public List<String> renewRecoveryCodes(String username) {
    if (store.user(username).filter(User::totpEnabled).isEmpty()) {
      throw notEnabled();
    }
    List<String> codes = newRecoveryCodes();
    if (!store.replaceRecoveryCodes(username, hashes(codes))) {
      throw notEnabled();
    }
    return codes;
  }

  static AuthException notEnabled() {
    return AuthException.conflict("Two-factor login is not enabled");
  }

  /** Turns two-factor login off. {@code false} if it was not enabled. */
  public boolean disable(String username) {
    enrollments.remove(username);
    return store.disableTotp(username);
  }

  private static List<String> newRecoveryCodes() {
    return Stream.generate(TotpService::newRecoveryCode)
        .limit(RECOVERY_CODE_COUNT)
        .collect(Collectors.toList());
  }

  private List<String> hashes(List<String> recoveryCodes) {
    return recoveryCodes.stream()
        .map(code -> hasher.hash(normalizeRecoveryCode(code)))
        .collect(Collectors.toList());
  }

  private static String newRecoveryCode() {
    String chars = Totp.base32(Totp.newSecret()).toLowerCase(Locale.ROOT);
    return chars.substring(0, 4) + "-" + chars.substring(4, 8) + "-" + chars.substring(8, 12);
  }

  private static String normalizeRecoveryCode(String code) {
    return code.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]", "");
  }

  /** A started TOTP setup. */
  public static final class Enrollment {
    private final String secret;
    private final String otpauthUri;
    private final long expiresAtMillis;

    Enrollment(String secret, String otpauthUri, long expiresAtMillis) {
      this.secret = secret;
      this.otpauthUri = otpauthUri;
      this.expiresAtMillis = expiresAtMillis;
    }

    /** Base32, for typing into the authenticator app. */
    public String secret() {
      return secret;
    }

    public String otpauthUri() {
      return otpauthUri;
    }
  }
}
