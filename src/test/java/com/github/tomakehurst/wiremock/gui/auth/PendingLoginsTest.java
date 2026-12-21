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

import java.time.Duration;
import java.util.HashMap;
import java.util.Map;
import org.junit.jupiter.api.Test;

class PendingLoginsTest {

  private final MutableClock clock = new MutableClock();
  private final Map<String, PendingLogins.Entry> entries = new HashMap<>();
  private final PendingLogins pending = new PendingLogins(Duration.ofMinutes(5), 5, clock, entries);

  @Test
  void returnsTheUserOfAPendingLoginUntilItIsCompleted() {
    String token = pending.create("alice", "hash-1");

    PendingLogins.Pending found = pending.attempt(token).orElseThrow();
    assertThat(found.username(), is("alice"));
    assertThat(found.passwordHash(), is("hash-1"));

    pending.complete(token);
    assertThat(pending.attempt(token).isPresent(), is(false));
  }

  @Test
  void tokensAreRandomAndUnknownTokensAreRejected() {
    String a = pending.create("alice", "hash");
    String b = pending.create("alice", "hash");

    assertThat(a, not(b));
    assertThat(a.length(), greaterThan(40));
    assertThat(pending.attempt(a + "x").isPresent(), is(false));
    assertThat(pending.attempt(null).isPresent(), is(false));
  }

  @Test
  void expiresAfterItsLifetime() {
    String token = pending.create("alice", "hash");

    clock.advance(Duration.ofMinutes(5));

    assertThat(pending.attempt(token).isPresent(), is(false));
  }

  @Test
  void allowsAtMostFiveAttemptsPerToken() {
    String token = pending.create("alice", "hash");

    for (int i = 0; i < 5; i++) {
      assertThat(pending.attempt(token).isPresent(), is(true));
    }

    assertThat(pending.attempt(token).isPresent(), is(false));
    assertThat(pending.attempt(token).isPresent(), is(false));
  }

  @Test
  void dropsExpiredLoginsWhenCreatingNewOnes() {
    pending.create("alice", "hash");
    clock.advance(Duration.ofMinutes(6));

    pending.create("bob", "hash");

    assertThat(entries, aMapWithSize(1));
  }
}
