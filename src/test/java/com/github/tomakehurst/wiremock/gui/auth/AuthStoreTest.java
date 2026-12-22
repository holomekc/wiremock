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

import static com.github.tomakehurst.wiremock.gui.auth.Role.ADMIN;
import static com.github.tomakehurst.wiremock.gui.auth.Role.READ_ONLY;
import static org.hamcrest.MatcherAssert.assertThat;
import static org.hamcrest.Matchers.*;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.AclFileAttributeView;
import java.nio.file.attribute.PosixFileAttributeView;
import java.time.Duration;
import java.util.List;
import java.util.Optional;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class AuthStoreTest {

  @TempDir Path dir;

  private final MutableClock clock = new MutableClock();
  private final PasswordHasher hasher = new PasswordHasher(1024, 1, 1);
  private AuthStore store;

  @BeforeEach
  void init() {
    store = new AuthStore(dir, hasher, clock);
  }

  @Test
  void startsEmptyWithoutFiles() {
    assertThat(store.hasUsers(), is(false));
    assertThat(store.users(), empty());
    assertThat(store.tokens(), empty());
  }

  @Test
  void createsUsersAndPersistsOnlyTheHash() throws Exception {
    store.createUser("alice", "a long password!", ADMIN);

    String json = Files.readString(dir.resolve("users.json"), StandardCharsets.UTF_8);
    assertThat(json, containsString("alice"));
    assertThat(json, containsString("$argon2id$"));
    assertThat(json, not(containsString("a long password!")));

    AuthStore reloaded = new AuthStore(dir, hasher, clock);
    assertThat(reloaded.hasUsers(), is(true));
    assertThat(reloaded.users().get(0).username(), is("alice"));
    assertThat(reloaded.users().get(0).role(), is(ADMIN));
  }

  @Test
  void verifiesPasswords() {
    store.createUser("alice", "a long password!", READ_ONLY);

    assertThat(
        store.verifyPassword("alice", "a long password!").map(User::role),
        is(Optional.of(READ_ONLY)));
    assertThat(store.verifyPassword("alice", "wrong password!!").isPresent(), is(false));
    assertThat(store.verifyPassword("bob", "a long password!").isPresent(), is(false));
    assertThat(store.verifyPassword(null, null).isPresent(), is(false));
  }

  @Test
  void rejectsDuplicateUsersInvalidNamesAndShortPasswords() {
    store.createUser("alice", "a long password!", ADMIN);

    assertThat(status(() -> store.createUser("alice", "another password", ADMIN)), is(409));
    assertThat(status(() -> store.createUser("bad name", "a long password!", ADMIN)), is(400));
    assertThat(status(() -> store.createUser("", "a long password!", ADMIN)), is(400));
    assertThat(status(() -> store.createUser("x".repeat(65), "a long password!", ADMIN)), is(400));
    assertThat(status(() -> store.createUser("bob", "too short", ADMIN)), is(400));
    assertThat(status(() -> store.createUser("bob", "a long password!", null)), is(400));
  }

  @Test
  void updatesPasswordAndRole() {
    store.createUser("alice", "a long password!", ADMIN);
    store.createUser("bob", "a long password!", READ_ONLY);

    store.updateUser("bob", "a new long password", ADMIN);

    assertThat(
        store.verifyPassword("bob", "a new long password").map(User::role), is(Optional.of(ADMIN)));
    assertThat(status(() -> store.updateUser("carol", null, ADMIN)), is(404));
    assertThat(status(() -> store.updateUser("bob", "short", null)), is(400));
  }

  @Test
  void neverRemovesOrDemotesTheLastAdmin() {
    store.createUser("alice", "a long password!", ADMIN);
    store.createUser("bob", "a long password!", READ_ONLY);

    assertThat(status(() -> store.deleteUser("alice")), is(409));
    assertThat(status(() -> store.updateUser("alice", null, READ_ONLY)), is(409));

    store.deleteUser("bob");
    assertThat(store.users(), hasSize(1));
    assertThat(status(() -> store.deleteUser("bob")), is(404));
  }

  @Test
  void createsTokensStoringOnlyTheirHash() throws Exception {
    AuthStore.CreatedToken created = store.createToken("ci", READ_ONLY, "alice");

    assertThat(created.token(), startsWith("wmt_"));
    String json = Files.readString(dir.resolve("tokens.json"), StandardCharsets.UTF_8);
    assertThat(json, containsString("\"ci\""));
    assertThat(json, not(containsString(created.token())));

    AuthStore reloaded = new AuthStore(dir, hasher, clock);
    ApiToken found = reloaded.findToken(created.token()).orElseThrow();
    assertThat(found.name(), is("ci"));
    assertThat(found.role(), is(READ_ONLY));
    assertThat(found.createdBy(), is("alice"));
    assertThat(reloaded.findToken(created.token() + "x").isPresent(), is(false));
    assertThat(reloaded.findToken(null).isPresent(), is(false));
  }

  @Test
  void remembersWhenATokenWasUsedLast() throws Exception {
    AuthStore.CreatedToken used = store.createToken("used", ADMIN, "alice");
    store.createToken("unused", ADMIN, "alice");
    assertThat(store.tokens().get(0).lastUsedAt(), nullValue());

    clock.advance(Duration.ofHours(1));
    store.findToken(used.token());

    assertThat(store.tokens().get(0).lastUsedAt(), is("2026-12-21T11:00:00Z"));
    assertThat(store.tokens().get(1).lastUsedAt(), nullValue());
    List<ApiToken.TokenView> reloaded = new AuthStore(dir, hasher, clock).tokens();
    assertThat(reloaded.get(0).name(), is("used"));
    assertThat(reloaded.get(0).lastUsedAt(), is("2026-12-21T11:00:00Z"));
    assertThat(reloaded.get(1).lastUsedAt(), nullValue());
  }

  @Test
  void writesTheUseOfATokenAtMostOncePerMinute() throws Exception {
    Path usage = dir.resolve("token-usage.json");
    String token = store.createToken("ci", ADMIN, "alice").token();
    store.findToken(token);
    Files.delete(usage);

    clock.advance(Duration.ofSeconds(59));
    store.findToken(token);
    assertThat(Files.exists(usage), is(false));

    clock.advance(Duration.ofSeconds(1));
    store.findToken(token);
    assertThat(
        Files.readString(usage, StandardCharsets.UTF_8), containsString("2026-12-21T10:01:00Z"));
  }

  @Test
  void usingATokenDoesNotBringBackOnesThatAnotherServerRevoked() {
    AuthStore.CreatedToken revoked = store.createToken("revoked", ADMIN, "alice");
    String used = store.createToken("used", ADMIN, "alice").token();
    new AuthStore(dir, hasher, clock).revokeToken(revoked.info().id());

    store.findToken(used);

    AuthStore reloaded = new AuthStore(dir, hasher, clock);
    assertThat(reloaded.findToken(revoked.token()).isPresent(), is(false));
    assertThat(reloaded.findToken(used).isPresent(), is(true));
  }

  @Test
  void tokensWorkEvenIfTheirUseCannotBeWritten() throws Exception {
    String token = store.createToken("ci", ADMIN, "alice").token();
    Files.createDirectories(dir.resolve("token-usage.json").resolve("blocks-the-file"));

    assertThat(store.findToken(token).isPresent(), is(true));

    try (Stream<Path> files = Files.list(dir)) {
      assertThat(
          files.map(f -> f.getFileName().toString()).collect(Collectors.toList()),
          containsInAnyOrder("tokens.json", "token-usage.json"));
    }
  }

  @Test
  void loadsTokensWrittenBeforeTheirUseWasRecorded() throws Exception {
    Files.writeString(
        dir.resolve("tokens.json"),
        "{\"tokens\":[{\"id\":\"t1\",\"name\":\"old\",\"role\":\"ADMIN\",\"createdBy\":\"alice\","
            + "\"createdAt\":\"2026-01-01T00:00:00Z\",\"tokenHash\":\""
            + Secrets.sha256Hex("wmt_old")
            + "\"}]}");

    AuthStore reloaded = new AuthStore(dir, hasher, clock);

    assertThat(reloaded.tokens().get(0).lastUsedAt(), nullValue());
    assertThat(reloaded.findToken("wmt_old").orElseThrow().lastUsedAt(), notNullValue());
  }

  @Test
  void revokesTokens() {
    AuthStore.CreatedToken created = store.createToken("ci", ADMIN, "alice");

    store.revokeToken(created.info().id());

    assertThat(store.findToken(created.token()).isPresent(), is(false));
    assertThat(store.tokens(), empty());
    assertThat(status(() -> store.revokeToken(created.info().id())), is(404));
  }

  @Test
  void validatesTokenNameAndRole() {
    assertThat(status(() -> store.createToken("", ADMIN, "alice")), is(400));
    assertThat(status(() -> store.createToken("x".repeat(101), ADMIN, "alice")), is(400));
    assertThat(status(() -> store.createToken("ci", null, "alice")), is(400));
  }

  @Test
  void storesTotpAndRecoveryCodesPerUserAndKeepsThemOnUpdates() throws Exception {
    store.createUser("alice", "a long password!", ADMIN);
    store.createUser("bob", "a long password!", READ_ONLY);

    store.enableTotp("alice", "v1:sealed", 100, List.of("hash-1", "hash-2"));
    store.updateUser("alice", "a new long password", ADMIN);

    AuthStore reloaded = new AuthStore(dir, hasher, clock);
    User alice = reloaded.user("alice").orElseThrow();
    assertThat(alice.totpEnabled(), is(true));
    assertThat(alice.totpSecret(), is("v1:sealed"));
    assertThat(alice.totpLastStep(), is(100L));
    assertThat(alice.recoveryCodes(), contains("hash-1", "hash-2"));
    assertThat(reloaded.user("bob").orElseThrow().totpEnabled(), is(false));
    assertThat(reloaded.users().stream().filter(User.UserView::totpEnabled).count(), is(1L));
    String json = Files.readString(dir.resolve("users.json"), StandardCharsets.UTF_8);
    assertThat(json, containsString("totpSecret"));
    assertThat(json.split("totpSecret").length, is(2));
  }

  @Test
  void enablingTotpTwiceOrForUnknownUsersFails() {
    store.createUser("alice", "a long password!", ADMIN);
    store.enableTotp("alice", "v1:sealed", 100, List.of("hash"));

    assertThat(status(() -> store.enableTotp("alice", "v1:other", 101, List.of())), is(409));
    assertThat(status(() -> store.enableTotp("carol", "v1:other", 101, List.of())), is(404));
  }

  @Test
  void acceptsEachTotpStepOnlyOnceAndOnlyNewerSteps() {
    store.createUser("alice", "a long password!", ADMIN);
    store.enableTotp("alice", "v1:sealed", 100, List.of());

    assertThat(store.acceptTotpStep("alice", 100), is(false));
    assertThat(store.acceptTotpStep("alice", 99), is(false));
    assertThat(store.acceptTotpStep("alice", 101), is(true));
    assertThat(store.acceptTotpStep("alice", 101), is(false));
    assertThat(
        new AuthStore(dir, hasher, clock).user("alice").orElseThrow().totpLastStep(), is(101L));
    assertThat(store.acceptTotpStep("carol", 500), is(false));
  }

  @Test
  void removesEachRecoveryCodeOnlyOnce() {
    store.createUser("alice", "a long password!", ADMIN);
    store.enableTotp("alice", "v1:sealed", 100, List.of("hash-1", "hash-2"));

    assertThat(store.removeRecoveryCode("alice", "hash-1"), is(true));
    assertThat(store.removeRecoveryCode("alice", "hash-1"), is(false));
    assertThat(
        new AuthStore(dir, hasher, clock).user("alice").orElseThrow().recoveryCodes(),
        contains("hash-2"));
    assertThat(store.removeRecoveryCode("carol", "hash-2"), is(false));
  }

  @Test
  void disablesTotp() throws Exception {
    store.createUser("alice", "a long password!", ADMIN);
    store.enableTotp("alice", "v1:sealed", 100, List.of("hash-1"));

    assertThat(store.disableTotp("alice"), is(true));
    assertThat(store.disableTotp("alice"), is(false));

    User alice = new AuthStore(dir, hasher, clock).user("alice").orElseThrow();
    assertThat(alice.totpEnabled(), is(false));
    assertThat(alice.recoveryCodes(), empty());
    assertThat(
        Files.readString(dir.resolve("users.json"), StandardCharsets.UTF_8),
        not(containsString("hash-1")));
    assertThat(status(() -> store.disableTotp("carol")), is(404));
  }

  @Test
  void storesPasskeysPerUserWithAStableUserHandle() {
    store.createUser("alice", "a long password!", ADMIN);
    store.createUser("bob", "a long password!", READ_ONLY);
    assertThat(store.hasPasskeys(), is(false));

    store.addPasskey("alice", "handle-1", passkey("one", 0));
    store.addPasskey("alice", "handle-2", passkey("two", 7));

    AuthStore reloaded = new AuthStore(dir, hasher, clock);
    assertThat(reloaded.hasPasskeys(), is(true));
    User alice = reloaded.findPasskeyOwner("two").orElseThrow();
    assertThat(alice.username(), is("alice"));
    assertThat(alice.userHandle(), is("handle-1"));
    assertThat(alice.passkeys(), hasSize(2));
    Passkey two = alice.passkey("two").orElseThrow();
    assertThat(two.name(), is("name of two"));
    assertThat(two.publicKey(), is("key"));
    assertThat(two.algorithm(), is(-7));
    assertThat(two.rpId(), is("localhost"));
    assertThat(two.signCount(), is(7L));
    assertThat(two.createdAt(), is("2026-12-21T10:00:00Z"));
    assertThat(two.lastUsedAt(), is(nullValue()));
    assertThat(reloaded.findPasskeyOwner("three").isPresent(), is(false));
    assertThat(
        reloaded.users().stream().map(User.UserView::passkeys).collect(Collectors.toList()),
        contains(2, 0));

    reloaded.removePasskeys("alice");
    reloaded.addPasskey("alice", "handle-3", passkey("three", 0));
    assertThat(reloaded.user("alice").orElseThrow().userHandle(), is("handle-1"));
  }

  @Test
  void passkeysAreUniqueOverAllUsersAndLimitedPerUser() {
    store.createUser("alice", "a long password!", ADMIN);
    store.createUser("bob", "a long password!", READ_ONLY);
    store.addPasskey("alice", "handle", passkey("one", 0));

    assertThat(status(() -> store.addPasskey("alice", "h", passkey("one", 0))), is(409));
    assertThat(status(() -> store.addPasskey("bob", "h", passkey("one", 0))), is(409));
    assertThat(status(() -> store.addPasskey("carol", "h", passkey("two", 0))), is(404));
    for (int i = 1; i < 20; i++) {
      store.addPasskey("alice", "handle", passkey("more-" + i, 0));
    }
    assertThat(status(() -> store.addPasskey("alice", "h", passkey("last", 0))), is(400));
    store.addPasskey("bob", "h", passkey("last", 0));
  }

  @Test
  void removesPasskeys() {
    store.createUser("alice", "a long password!", ADMIN);
    store.createUser("bob", "a long password!", READ_ONLY);
    store.addPasskey("alice", "handle", passkey("one", 0));
    store.addPasskey("alice", "handle", passkey("two", 0));
    store.addPasskey("alice", "handle", passkey("three", 0));

    assertThat(status(() -> store.removePasskey("bob", "one")), is(404));
    assertThat(status(() -> store.removePasskey("alice", "unknown")), is(404));
    store.removePasskey("alice", "one");
    assertThat(
        new AuthStore(dir, hasher, clock).user("alice").orElseThrow().passkeys(), hasSize(2));

    assertThat(store.removePasskeys("alice"), is(true));
    assertThat(store.removePasskeys("alice"), is(false));
    assertThat(status(() -> store.removePasskeys("carol")), is(404));
    assertThat(new AuthStore(dir, hasher, clock).hasPasskeys(), is(false));
  }

  @Test
  void passkeysAndTotpSurviveEachOtherAndUpdatesOfTheUser() {
    store.createUser("alice", "a long password!", ADMIN);
    store.createUser("bob", "a long password!", ADMIN);
    store.addPasskey("alice", "handle", passkey("one", 0));

    store.enableTotp("alice", "v1:sealed", 100, List.of("hash-1", "hash-2"));
    store.acceptTotpStep("alice", 101);
    store.removeRecoveryCode("alice", "hash-1");
    store.replaceRecoveryCodes("alice", List.of("hash-3"));
    store.updateUser("alice", "a new long password", READ_ONLY);
    User alice = new AuthStore(dir, hasher, clock).user("alice").orElseThrow();
    assertThat(alice.passkeys(), hasSize(1));
    assertThat(alice.userHandle(), is("handle"));

    store.recordPasskeyUse("alice", "one", 5);
    store.removePasskey("alice", "one");
    alice = new AuthStore(dir, hasher, clock).user("alice").orElseThrow();
    assertThat(alice.totpEnabled(), is(true));
    assertThat(alice.totpLastStep(), is(101L));
    assertThat(alice.recoveryCodes(), contains("hash-3"));
    assertThat(alice.role(), is(READ_ONLY));

    store.addPasskey("alice", "handle", passkey("two", 0));
    store.disableTotp("alice");
    alice = new AuthStore(dir, hasher, clock).user("alice").orElseThrow();
    assertThat(alice.passkeys(), hasSize(1));
    assertThat(alice.userHandle(), is("handle"));
  }

  @Test
  void aPasswordResetCanRemoveThePasskeys() {
    store.createUser("alice", "a long password!", ADMIN);
    store.addPasskey("alice", "handle", passkey("one", 0));

    assertThat(status(() -> store.updateUserAndRemovePasskeys("alice", "short", null)), is(400));
    assertThat(store.hasPasskeys(), is(true));
    store.updateUserAndRemovePasskeys("alice", "a new long password", null);

    AuthStore reloaded = new AuthStore(dir, hasher, clock);
    assertThat(reloaded.hasPasskeys(), is(false));
    assertThat(reloaded.verifyPassword("alice", "a new long password").isPresent(), is(true));
  }

  @Test
  void recordsTheUseOfAPasskeyAndRefusesCountersThatDoNotGrow() {
    store.createUser("alice", "a long password!", ADMIN);
    store.addPasskey("alice", "handle", passkey("counting", 5));
    store.addPasskey("alice", "handle", passkey("synced", 0));
    clock.advance(Duration.ofHours(1));

    assertThat(store.recordPasskeyUse("alice", "counting", 5), is(false));
    assertThat(store.recordPasskeyUse("alice", "counting", 4), is(false));
    assertThat(store.recordPasskeyUse("alice", "counting", 0), is(false));
    assertThat(
        store.user("alice").orElseThrow().passkey("counting").orElseThrow().lastUsedAt(),
        is(nullValue()));
    assertThat(store.recordPasskeyUse("alice", "counting", 6), is(true));
    assertThat(store.recordPasskeyUse("alice", "synced", 0), is(true));
    assertThat(store.recordPasskeyUse("alice", "synced", 0), is(true));
    assertThat(store.recordPasskeyUse("alice", "synced", 1), is(true));
    assertThat(store.recordPasskeyUse("alice", "synced", 0), is(false));
    assertThat(store.recordPasskeyUse("alice", "unknown", 9), is(false));
    assertThat(store.recordPasskeyUse("carol", "counting", 9), is(false));

    Passkey counting =
        new AuthStore(dir, hasher, clock)
            .user("alice")
            .orElseThrow()
            .passkey("counting")
            .orElseThrow();
    assertThat(counting.signCount(), is(6L));
    assertThat(counting.lastUsedAt(), is("2026-12-21T11:00:00Z"));
  }

  @Test
  void passkeysWorkEvenIfTheirUseCannotBeWritten() throws Exception {
    store.createUser("alice", "a long password!", ADMIN);
    store.addPasskey("alice", "handle", passkey("one", 5));
    Files.delete(dir.resolve("users.json"));
    Files.createDirectories(dir.resolve("users.json").resolve("in-the-way"));

    assertThat(store.recordPasskeyUse("alice", "one", 6), is(true));
    assertThat(store.recordPasskeyUse("alice", "one", 6), is(false));
  }

  @Test
  void loadsUsersWrittenBeforeThereWerePasskeys() throws Exception {
    Files.writeString(
        dir.resolve("users.json"),
        "{\"users\":[{\"username\":\"alice\",\"role\":\"ADMIN\",\"passwordHash\":\"x\","
            + "\"totpSecret\":\"v1:sealed\",\"totpLastStep\":3,\"recoveryCodes\":[\"h\"]}]}");

    User alice = new AuthStore(dir, hasher, clock).user("alice").orElseThrow();

    assertThat(alice.passkeys(), empty());
    assertThat(alice.userHandle(), is(nullValue()));
    assertThat(alice.totpEnabled(), is(true));
  }

  private Passkey passkey(String id, long signCount) {
    return new Passkey(
        id, "name of " + id, "key", -7, "localhost", signCount, clock.instant().toString(), null);
  }

  @Test
  void restrictsTheUsersFileToItsOwner() throws Exception {
    store.createUser("alice", "a long password!", ADMIN);

    AclFileAttributeView acl =
        Files.getFileAttributeView(dir.resolve("users.json"), AclFileAttributeView.class);
    if (acl != null && Files.getFileAttributeView(dir, PosixFileAttributeView.class) == null) {
      assertThat(acl.getAcl(), hasSize(1));
    }
  }

  private static int status(Runnable action) {
    return assertThrows(AuthException.class, action::run).status();
  }
}
