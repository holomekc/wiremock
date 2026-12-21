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

import java.time.Clock;
import java.time.Duration;
import java.util.HashMap;
import java.util.Map;

/** Fixed-window rate limiter with a per-key and a global budget. */
public class RateLimiter {

  private final int perKeyLimit;
  private final int globalLimit;
  private final long windowMillis;
  private final Clock clock;

  private final Map<String, Integer> perKey = new HashMap<>();
  private long windowStart;
  private int global;

  public RateLimiter(int perKeyLimit, int globalLimit, Duration window, Clock clock) {
    this.perKeyLimit = perKeyLimit;
    this.globalLimit = globalLimit;
    this.windowMillis = window.toMillis();
    this.clock = clock;
    this.windowStart = clock.millis();
  }

  public synchronized boolean tryAcquire(String key) {
    long now = clock.millis();
    if (now - windowStart >= windowMillis) {
      windowStart = now;
      global = 0;
      perKey.clear();
    }
    int used = perKey.getOrDefault(key, 0);
    if (used >= perKeyLimit || global >= globalLimit) {
      return false;
    }
    perKey.put(key, used + 1);
    global++;
    return true;
  }
}
