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
import java.util.Optional;
import org.junit.jupiter.api.Test;

class SessionStoreTest {

  private final MutableClock clock = new MutableClock();
  private final SessionStore sessions = new SessionStore(Duration.ofHours(12), clock);

  @Test
  void createsSessionsWithRandomIdsAndCsrfTokens() {
    Session a = sessions.create("alice");
    Session b = sessions.create("alice");

    assertThat(a.id(), not(b.id()));
    assertThat(a.csrfToken(), not(b.csrfToken()));
    assertThat(a.id().length(), greaterThanOrEqualTo(40));
    assertThat(sessions.find(a.id()).map(Session::username), is(Optional.of("alice")));
  }

  @Test
  void expiresAfterIdleTimeoutButActivityKeepsItAlive() {
    Session session = sessions.create("alice");

    clock.advance(Duration.ofHours(11));
    assertThat(sessions.find(session.id()).isPresent(), is(true));
    clock.advance(Duration.ofHours(11));
    assertThat(sessions.find(session.id()).isPresent(), is(true));

    clock.advance(Duration.ofHours(12).plusSeconds(1));
    assertThat(sessions.find(session.id()).isPresent(), is(false));
  }

  @Test
  void invalidateRemovesTheSession() {
    Session session = sessions.create("alice");
    sessions.invalidate(session.id());

    assertThat(sessions.find(session.id()).isPresent(), is(false));
  }

  @Test
  void invalidateUserRemovesAllSessionsOfThatUserOnlyExceptTheKeptOne() {
    Session a1 = sessions.create("alice");
    Session a2 = sessions.create("alice");
    Session b = sessions.create("bob");

    sessions.invalidateUser("alice", a2.id());

    assertThat(sessions.find(a1.id()).isPresent(), is(false));
    assertThat(sessions.find(a2.id()).isPresent(), is(true));
    assertThat(sessions.find(b.id()).isPresent(), is(true));
  }

  @Test
  void unknownOrNullIdsAreNotFound() {
    assertThat(sessions.find(null).isPresent(), is(false));
    assertThat(sessions.find("nope").isPresent(), is(false));
  }

  @Test
  void csrfCheckIsExact() {
    Session session = sessions.create("alice");

    assertThat(session.csrfMatches(session.csrfToken()), is(true));
    assertThat(session.csrfMatches(session.csrfToken() + "x"), is(false));
    assertThat(session.csrfMatches(null), is(false));
  }
}
