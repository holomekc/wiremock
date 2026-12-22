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
import java.util.Optional;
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

  private static int status(Runnable action) {
    return assertThrows(AuthException.class, action::run).status();
  }
}
