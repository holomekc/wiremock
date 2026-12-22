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
import java.util.LinkedHashMap;
import java.util.Map;
import org.junit.jupiter.api.Test;

class PasskeyChallengesTest {

  private final MutableClock clock = new MutableClock();
  private final Map<String, PasskeyChallenges.Entry> entries = new LinkedHashMap<>();
  private final PasskeyChallenges challenges =
      new PasskeyChallenges(Duration.ofMinutes(5), 3, clock, entries);

  @Test
  void challengesAreRandomAndStoredOnlyHashed() {
    String a = challenges.forLogin();
    String b = challenges.forLogin();

    assertThat(a, not(b));
    assertThat(java.util.Base64.getUrlDecoder().decode(a).length, is(32));
    assertThat(entries.keySet(), containsInAnyOrder(Secrets.sha256Hex(a), Secrets.sha256Hex(b)));
  }

  @Test
  void eachChallengeWorksOnce() {
    String login = challenges.forLogin();
    String registration = challenges.forRegistration("alice", "handle");

    assertThat(challenges.useForLogin(login), is(true));
    assertThat(challenges.useForLogin(login), is(false));
    assertThat(challenges.useForRegistration(registration, "alice").orElseThrow(), is("handle"));
    assertThat(challenges.useForRegistration(registration, "alice").isPresent(), is(false));
    assertThat(challenges.useForLogin(null), is(false));
    assertThat(challenges.useForLogin("unknown"), is(false));
  }

  @Test
  void challengesAreBoundToTheirPurposeAndUsedUpByAMismatch() {
    String login = challenges.forLogin();
    String registration = challenges.forRegistration("alice", "handle");

    assertThat(challenges.useForRegistration(login, "alice").isPresent(), is(false));
    assertThat(challenges.useForLogin(login), is(false));
    assertThat(challenges.useForLogin(registration), is(false));
    assertThat(challenges.useForRegistration(registration, "alice").isPresent(), is(false));
  }

  @Test
  void registrationsAreBoundToTheUser() {
    String registration = challenges.forRegistration("alice", "handle");

    assertThat(challenges.useForRegistration(registration, "bob").isPresent(), is(false));
  }

  @Test
  void expireAfterTheirLifetime() {
    String login = challenges.forLogin();
    String registration = challenges.forRegistration("alice", "handle");
    clock.advance(Duration.ofMinutes(5).minusMillis(1));
    String second = challenges.forLogin();
    assertThat(challenges.useForLogin(second), is(true));

    clock.advance(Duration.ofMillis(1));

    assertThat(challenges.useForLogin(login), is(false));
    assertThat(challenges.useForRegistration(registration, "alice").isPresent(), is(false));
  }

  @Test
  void expiredChallengesAreDropped() {
    challenges.forLogin();
    challenges.forRegistration("alice", "handle");
    clock.advance(Duration.ofMinutes(5));

    challenges.forLogin();

    assertThat(entries, aMapWithSize(1));
  }

  @Test
  void loginChallengesAreCappedWithoutTouchingRegistrations() {
    String registration = challenges.forRegistration("alice", "handle");
    String first = challenges.forLogin();
    String second = challenges.forLogin();
    challenges.forLogin();
    challenges.forLogin();

    assertThat(entries, aMapWithSize(4));
    assertThat(challenges.useForLogin(first), is(false));
    assertThat(challenges.useForLogin(second), is(true));
    assertThat(challenges.useForRegistration(registration, "alice").isPresent(), is(true));
  }

  @Test
  void aUserHasOnlyOneRegistrationAtATime() {
    String old = challenges.forRegistration("alice", "handle-1");
    String bob = challenges.forRegistration("bob", "handle-2");
    String current = challenges.forRegistration("alice", "handle-3");

    assertThat(challenges.useForRegistration(old, "alice").isPresent(), is(false));
    assertThat(challenges.useForRegistration(current, "alice").isPresent(), is(true));
    assertThat(challenges.useForRegistration(bob, "bob").isPresent(), is(true));
  }
}
