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

import static org.hamcrest.MatcherAssert.assertThat;
import static org.hamcrest.Matchers.*;
import static org.junit.jupiter.api.Assertions.assertThrows;

import com.github.tomakehurst.wiremock.gui.auth.AdminSessionAuthAcceptanceTest.CapturingNotifier;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.HashSet;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class TotpServiceTest {

  @TempDir Path dir;

  private final MutableClock clock = new MutableClock();
  private final PasswordHasher hasher = new PasswordHasher(1024, 1, 1);
  private final CapturingNotifier notifier = new CapturingNotifier();
  private AuthStore store;
  private TotpService service;

  @BeforeEach
  void init() {
    store = new AuthStore(dir, hasher, clock);
    store.createUser("alice", "a long password!", Role.ADMIN);
    service = newService(dir.resolve("secret.key"));
  }

  @Test
  void enrollmentReturnsASecretAndAnOtpauthUriWithoutEnablingAnything() {
    TotpService.Enrollment enrollment = service.begin("alice");

    assertThat(enrollment.secret(), matchesPattern("[A-Z2-7]{32}"));
    assertThat(enrollment.otpauthUri(), is(Totp.uri("WireMock", "alice", enrollment.secret())));
    assertThat(user().totpEnabled(), is(false));
  }

  @Test
  void enablesWithAValidCodeAndReturnsTenOneTimeRecoveryCodes() throws Exception {
    TotpService.Enrollment enrollment = service.begin("alice");

    List<String> codes = service.enable("alice", code(enrollment.secret(), 0));

    assertThat(codes, hasSize(10));
    assertThat(new HashSet<>(codes), hasSize(10));
    codes.forEach(c -> assertThat(c, matchesPattern("[a-z2-7]{4}-[a-z2-7]{4}-[a-z2-7]{4}")));
    assertThat(user().totpEnabled(), is(true));
    assertThat(user().recoveryCodes(), hasSize(10));
    String json = Files.readString(dir.resolve("users.json"));
    assertThat(json, not(containsString(enrollment.secret())));
    assertThat(json, not(containsString(codes.get(0))));
  }

  @Test
  void rejectsWrongCodesUnknownAndExpiredEnrollments() {
    TotpService.Enrollment enrollment = service.begin("alice");

    assertThat(status(() -> service.enable("alice", wrong(code(enrollment.secret(), 0)))), is(400));
    assertThat(user().totpEnabled(), is(false));
    clock.advance(Duration.ofMinutes(11));
    assertThat(status(() -> service.enable("alice", code(enrollment.secret(), 0))), is(400));
    assertThat(status(() -> service.enable("alice", "123456")), is(400));
    assertThat(user().totpEnabled(), is(false));
  }

  @Test
  void enrollmentIsRefusedWhileTotpIsEnabled() {
    enable();

    assertThat(status(() -> service.begin("alice")), is(409));
  }

  @Test
  void verifiesCodesOnceAndNeverTheCodeThatEnabledTotp() {
    String secret = enable();
    String enablingCode = code(secret, 0);

    assertThat(service.verifyCode(user(), enablingCode), is(false));
    clock.advance(Duration.ofSeconds(30));
    String next = code(secret, 0);
    assertThat(service.verifyCode(user(), wrong(next)), is(false));
    assertThat(service.verifyCode(user(), next), is(true));
    assertThat(service.verifyCode(user(), next), is(false));
  }

  @Test
  void codesOfUsersWithoutTotpAreRejected() {
    assertThat(service.verifyCode(user(), "123456"), is(false));
    assertThat(service.verifyRecoveryCode(user(), "abcd-efgh-ijkl"), is(false));
  }

  @Test
  void recoveryCodesWorkOnceAndIgnoreCaseAndSeparators() {
    TotpService.Enrollment enrollment = service.begin("alice");
    List<String> codes = service.enable("alice", code(enrollment.secret(), 0));

    assertThat(service.verifyRecoveryCode(user(), "abcd-efgh-ijkl"), is(false));
    assertThat(service.verifyRecoveryCode(user(), codes.get(3)), is(true));
    assertThat(service.verifyRecoveryCode(user(), codes.get(3)), is(false));
    assertThat(
        service.verifyRecoveryCode(user(), " " + codes.get(4).replace("-", "").toUpperCase()),
        is(true));
    assertThat(user().recoveryCodes(), hasSize(8));
    assertThat(service.verifyRecoveryCode(user(), null), is(false));
  }

  @Test
  void newRecoveryCodesReplaceTheOldOnesAndKeepTheSecret() {
    TotpService.Enrollment enrollment = service.begin("alice");
    List<String> old = service.enable("alice", code(enrollment.secret(), 0));
    User before = user();

    List<String> renewed = service.renewRecoveryCodes("alice");

    assertThat(new HashSet<>(renewed), hasSize(10));
    assertThat(user().recoveryCodes(), not(hasItem(in(renewed))));
    assertThat(service.verifyRecoveryCode(user(), old.get(0)), is(false));
    assertThat(service.verifyRecoveryCode(before, old.get(0)), is(false));
    assertThat(service.verifyRecoveryCode(user(), renewed.get(0)), is(true));
    assertThat(service.verifyCode(user(), code(enrollment.secret(), 1)), is(true));
  }

  @Test
  void newRecoveryCodesNeedTotp() {
    AuthException e = assertThrows(AuthException.class, () -> service.renewRecoveryCodes("alice"));
    assertThat(e.status(), is(409));
  }

  @Test
  void disablingRemovesSecretAndRecoveryCodes() {
    enable();

    assertThat(service.disable("alice"), is(true));

    assertThat(user().totpEnabled(), is(false));
    assertThat(user().recoveryCodes(), empty());
  }

  @Test
  void reportsSecretsThatCanNoLongerBeDecrypted() throws Exception {
    String secret = enable();
    Files.delete(dir.resolve("secret.key"));
    TotpService other = newService(dir.resolve("secret.key"));
    clock.advance(Duration.ofSeconds(30));

    assertThat(other.verifyCode(user(), code(secret, 0)), is(false));
    assertThat(notifier.joined(), containsString("can't be decrypted"));
    assertThat(notifier.joined(), not(containsString(secret)));
  }

  private TotpService newService(Path keyFile) {
    return new TotpService(store, new SecretBox(keyFile), hasher, clock, notifier);
  }

  private String enable() {
    TotpService.Enrollment enrollment = service.begin("alice");
    service.enable("alice", code(enrollment.secret(), 0));
    return enrollment.secret();
  }

  private User user() {
    return store.user("alice").orElseThrow();
  }

  private String code(String secret, int stepOffset) {
    long step = Totp.step(clock.instant()) + stepOffset;
    return Totp.code(Totp.fromBase32(secret), step, 6, "HmacSHA1");
  }

  private static String wrong(String code) {
    return code.equals("000000") ? "111111" : "000000";
  }

  private static int status(Runnable action) {
    return assertThrows(AuthException.class, action::run).status();
  }
}
