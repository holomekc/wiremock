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

import com.google.common.io.BaseEncoding;
import java.net.URLEncoder;
import java.nio.ByteBuffer;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Instant;
import java.util.Locale;
import java.util.regex.Pattern;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

/**
 * Time-based one-time passwords after RFC 6238 as used by authenticator apps: HMAC-SHA1, 6 digits,
 * 30 second steps, one step of clock drift tolerated in both directions.
 */
public class Totp {

  static final int DIGITS = 6;
  static final long PERIOD_SECONDS = 30;
  static final int WINDOW = 1;
  static final int SECRET_BYTES = 20;

  private static final String ALGORITHM = "HmacSHA1";
  private static final Pattern CODE = Pattern.compile("^\\d{" + DIGITS + "}$");
  private static final BaseEncoding BASE32 = BaseEncoding.base32().omitPadding();
  private static final SecureRandom RANDOM = new SecureRandom();
  private static final int[] POWERS_OF_TEN = {
    1, 10, 100, 1_000, 10_000, 100_000, 1_000_000, 10_000_000, 100_000_000
  };

  private final Clock clock;

  public Totp(Clock clock) {
    this.clock = clock;
  }

  public long currentStep() {
    return step(clock.instant());
  }

  /**
   * Checks a code against the steps around now.
   *
   * @param lastUsedStep the newest step already accepted for this secret; it and older steps are
   *     rejected so that a code can't be replayed
   * @return the matching step, or {@code -1}
   */
  public long match(byte[] key, String code, long lastUsedStep) {
    String normalized = code == null ? "" : code.replaceAll("\\s", "");
    if (!CODE.matcher(normalized).matches()) {
      return -1;
    }
    byte[] presented = normalized.getBytes(UTF_8);
    long now = currentStep();
    long matched = -1;
    // Checks every step of the window without stopping early.
    for (long step = now - WINDOW; step <= now + WINDOW; step++) {
      boolean equal =
          MessageDigest.isEqual(code(key, step, DIGITS, ALGORITHM).getBytes(UTF_8), presented);
      if (equal && step > lastUsedStep && matched == -1) {
        matched = step;
      }
    }
    return matched;
  }

  static long step(Instant instant) {
    return Math.floorDiv(instant.getEpochSecond(), PERIOD_SECONDS);
  }

  /** The code for a time step (RFC 4226 dynamic truncation). */
  static String code(byte[] key, long step, int digits, String hmacAlgorithm) {
    try {
      Mac mac = Mac.getInstance(hmacAlgorithm);
      mac.init(new SecretKeySpec(key, hmacAlgorithm));
      byte[] hash = mac.doFinal(ByteBuffer.allocate(8).putLong(step).array());
      int offset = hash[hash.length - 1] & 0x0f;
      int binary =
          ((hash[offset] & 0x7f) << 24)
              | ((hash[offset + 1] & 0xff) << 16)
              | ((hash[offset + 2] & 0xff) << 8)
              | (hash[offset + 3] & 0xff);
      String value = Integer.toString(binary % POWERS_OF_TEN[digits]);
      return "0".repeat(digits - value.length()) + value;
    } catch (GeneralSecurityException e) {
      throw new IllegalStateException(e);
    }
  }

  static byte[] newSecret() {
    byte[] secret = new byte[SECRET_BYTES];
    RANDOM.nextBytes(secret);
    return secret;
  }

  static String base32(byte[] bytes) {
    return BASE32.encode(bytes);
  }

  static byte[] fromBase32(String value) {
    return BASE32.decode(value.toUpperCase(Locale.ROOT));
  }

  /** The {@code otpauth://} URI that authenticator apps import, usually as QR code. */
  static String uri(String issuer, String account, String base32Secret) {
    String label = encode(issuer) + ":" + encode(account);
    return "otpauth://totp/"
        + label
        + "?secret="
        + base32Secret
        + "&issuer="
        + encode(issuer)
        + "&algorithm=SHA1&digits="
        + DIGITS
        + "&period="
        + PERIOD_SECONDS;
  }

  private static String encode(String value) {
    return URLEncoder.encode(value, UTF_8).replace("+", "%20");
  }
}
