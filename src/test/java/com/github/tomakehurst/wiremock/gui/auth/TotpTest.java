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

import static java.nio.charset.StandardCharsets.US_ASCII;
import static org.hamcrest.MatcherAssert.assertThat;
import static org.hamcrest.Matchers.*;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.time.Duration;
import java.time.Instant;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class TotpTest {

  static final byte[] SHA1_SEED = "12345678901234567890".getBytes(US_ASCII);
  static final byte[] SHA256_SEED = "12345678901234567890123456789012".getBytes(US_ASCII);
  static final byte[] SHA512_SEED =
      "1234567890123456789012345678901234567890123456789012345678901234".getBytes(US_ASCII);

  private final MutableClock clock = new MutableClock();
  private final Totp totp = new Totp(clock);

  /** RFC 6238, Appendix B. */
  @ParameterizedTest
  @CsvSource({
    "59, 94287082, 46119246, 90693936",
    "1111111109, 07081804, 68084774, 25091201",
    "1111111111, 14050471, 67062674, 99943326",
    "1234567890, 89005924, 91819424, 93441116",
    "2000000000, 69279037, 90698825, 38618901",
    "20000000000, 65353130, 77737706, 47863826"
  })
  void matchesTheRfc6238TestVectors(long seconds, String sha1, String sha256, String sha512) {
    long step = Totp.step(Instant.ofEpochSecond(seconds));

    assertThat(Totp.code(SHA1_SEED, step, 8, "HmacSHA1"), is(sha1));
    assertThat(Totp.code(SHA256_SEED, step, 8, "HmacSHA256"), is(sha256));
    assertThat(Totp.code(SHA512_SEED, step, 8, "HmacSHA512"), is(sha512));
  }

  @Test
  void usesSixDigitSha1CodesWith30SecondSteps() {
    long step = totp.currentStep();
    String code = Totp.code(SHA1_SEED, step, 6, "HmacSHA1");

    assertThat(code, matchesPattern("\\d{6}"));
    assertThat(totp.match(SHA1_SEED, code, -1), is(step));
    clock.advance(Duration.ofSeconds(30));
    assertThat(totp.currentStep(), is(step + 1));
  }

  @Test
  void acceptsOneStepOfClockDriftInBothDirectionsButNotTwo() {
    long now = totp.currentStep();

    assertThat(totp.match(SHA1_SEED, sixDigits(now - 1), -1), is(now - 1));
    assertThat(totp.match(SHA1_SEED, sixDigits(now + 1), -1), is(now + 1));
    assertThat(totp.match(SHA1_SEED, sixDigits(now - 2), -1), is(-1L));
    assertThat(totp.match(SHA1_SEED, sixDigits(now + 2), -1), is(-1L));
  }

  @Test
  void rejectsStepsThatWereAlreadyUsed() {
    long now = totp.currentStep();
    String code = sixDigits(now);

    assertThat(totp.match(SHA1_SEED, code, now), is(-1L));
    assertThat(totp.match(SHA1_SEED, sixDigits(now - 1), now - 1), is(-1L));
    assertThat(totp.match(SHA1_SEED, code, now - 1), is(now));
  }

  @Test
  void rejectsMalformedCodesAndToleratesSpaces() {
    long now = totp.currentStep();
    String code = sixDigits(now);

    assertThat(totp.match(SHA1_SEED, code.substring(0, 3) + " " + code.substring(3), -1), is(now));
    assertThat(totp.match(SHA1_SEED, null, -1), is(-1L));
    assertThat(totp.match(SHA1_SEED, "", -1), is(-1L));
    assertThat(totp.match(SHA1_SEED, code + "0", -1), is(-1L));
    assertThat(totp.match(SHA1_SEED, "12a456", -1), is(-1L));
    assertThat(totp.match(SHA1_SEED, "000000".equals(code) ? "111111" : "000000", -1), is(-1L));
  }

  @Test
  void createsRandom160BitSecretsAsUnpaddedBase32() {
    byte[] secret = Totp.newSecret();
    String encoded = Totp.base32(secret);

    assertThat(secret.length, is(20));
    assertThat(encoded, matchesPattern("[A-Z2-7]{32}"));
    assertThat(Totp.fromBase32(encoded), is(secret));
    assertThat(Totp.fromBase32(encoded.toLowerCase()), is(secret));
    assertThat(Totp.base32(Totp.newSecret()), not(encoded));
    assertThat(
        Totp.base32("12345678901234567890".getBytes(US_ASCII)),
        is("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"));
  }

  @Test
  void buildsAnOtpauthUriForAuthenticatorApps() {
    String uri = Totp.uri("WireMock", "alice@example.com", "JBSWY3DPEHPK3PXP");

    assertThat(
        uri,
        is(
            "otpauth://totp/WireMock:alice%40example.com?secret=JBSWY3DPEHPK3PXP"
                + "&issuer=WireMock&algorithm=SHA1&digits=6&period=30"));
  }

  @Test
  void rejectsInvalidBase32() {
    assertThrows(IllegalArgumentException.class, () -> Totp.fromBase32("not base32!"));
  }

  private String sixDigits(long step) {
    return Totp.code(SHA1_SEED, step, 6, "HmacSHA1");
  }
}
