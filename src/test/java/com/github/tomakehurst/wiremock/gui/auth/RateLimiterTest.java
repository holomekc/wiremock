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
import static org.hamcrest.Matchers.is;

import java.time.Duration;
import org.junit.jupiter.api.Test;

class RateLimiterTest {

  private final MutableClock clock = new MutableClock();
  private final RateLimiter limiter = new RateLimiter(3, 5, Duration.ofMinutes(1), clock);

  @Test
  void limitsPerKeyWithinAFixedWindow() {
    assertThat(limiter.tryAcquire("1.1.1.1"), is(true));
    assertThat(limiter.tryAcquire("1.1.1.1"), is(true));
    assertThat(limiter.tryAcquire("1.1.1.1"), is(true));
    assertThat(limiter.tryAcquire("1.1.1.1"), is(false));
    assertThat(limiter.tryAcquire("2.2.2.2"), is(true));
  }

  @Test
  void limitsGloballyAcrossKeys() {
    for (int i = 0; i < 5; i++) {
      assertThat(limiter.tryAcquire("ip" + i), is(true));
    }
    assertThat(limiter.tryAcquire("another"), is(false));
  }

  @Test
  void resetsWhenTheWindowHasPassed() {
    for (int i = 0; i < 3; i++) {
      limiter.tryAcquire("1.1.1.1");
    }
    assertThat(limiter.tryAcquire("1.1.1.1"), is(false));

    clock.advance(Duration.ofSeconds(61));

    assertThat(limiter.tryAcquire("1.1.1.1"), is(true));
  }

  @Test
  void rejectedAttemptsDoNotConsumeTheGlobalBudget() {
    for (int i = 0; i < 10; i++) {
      limiter.tryAcquire("noisy");
    }
    assertThat(limiter.tryAcquire("quiet"), is(true));
    assertThat(limiter.tryAcquire("quiet2"), is(true));
  }
}
