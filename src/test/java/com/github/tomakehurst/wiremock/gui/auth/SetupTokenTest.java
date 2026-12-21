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
import org.junit.jupiter.api.Test;

class SetupTokenTest {

  private final MutableClock clock = new MutableClock();
  private final SetupToken setupToken = new SetupToken(Duration.ofMinutes(15), clock);

  @Test
  void issuedTokenIsAcceptedExactlyOnce() {
    String token = setupToken.issue();

    assertThat(token.length(), greaterThanOrEqualTo(40));
    assertThat(setupToken.consume(token), is(true));
    assertThat(setupToken.consume(token), is(false));
  }

  @Test
  void rejectsWrongMissingAndExpiredTokens() {
    String token = setupToken.issue();

    assertThat(setupToken.consume(token + "x"), is(false));
    assertThat(setupToken.consume(null), is(false));
    assertThat(setupToken.consume(""), is(false));

    clock.advance(Duration.ofMinutes(15).plusSeconds(1));
    assertThat(setupToken.consume(token), is(false));
  }

  @Test
  void reissuingInvalidatesThePreviousToken() {
    String first = setupToken.issue();
    String second = setupToken.issue();

    assertThat(setupToken.consume(first), is(false));
    assertThat(setupToken.consume(second), is(true));
  }

  @Test
  void peekDoesNotConsume() {
    String token = setupToken.issue();

    assertThat(setupToken.isValid(token), is(true));
    assertThat(setupToken.consume(token), is(true));
    assertThat(setupToken.isValid(token), is(false));
  }

  @Test
  void neverKeepsThePlainTokenInMemory() throws Exception {
    String token = setupToken.issue();
    for (java.lang.reflect.Field field : SetupToken.class.getDeclaredFields()) {
      field.setAccessible(true);
      Object value = field.get(setupToken);
      assertThat(String.valueOf(value), not(containsString(token)));
    }
  }
}
