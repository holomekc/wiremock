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

import org.junit.jupiter.api.Test;

class PasswordHasherTest {

  private final PasswordHasher hasher = new PasswordHasher();

  @Test
  void hashesWithArgon2idInPhcFormatAndVerifies() {
    String hash = hasher.hash("correct horse battery");

    assertThat(hash, startsWith("$argon2id$v=19$m=19456,t=2,p=1$"));
    assertThat(hasher.verify("correct horse battery", hash), is(true));
    assertThat(hasher.verify("correct horse batterz", hash), is(false));
    assertThat(hasher.verify("", hash), is(false));
  }

  @Test
  void usesARandomSaltPerHash() {
    assertThat(hasher.hash("same password"), not(hasher.hash("same password")));
  }

  @Test
  void verifiesHashesWithTheirOwnStoredParameters() {
    PasswordHasher cheap = new PasswordHasher(1024, 1, 1);
    String hash = cheap.hash("pw with cheap params");

    assertThat(hash, startsWith("$argon2id$v=19$m=1024,t=1,p=1$"));
    assertThat(hasher.verify("pw with cheap params", hash), is(true));
  }

  @Test
  void rejectsMalformedOrForeignHashes() {
    assertThat(hasher.verify("x", null), is(false));
    assertThat(hasher.verify("x", ""), is(false));
    assertThat(hasher.verify("x", "$argon2i$v=19$m=1024,t=1,p=1$c2FsdHNhbHQ$aGFzaA"), is(false));
    assertThat(hasher.verify("x", "$argon2id$v=19$garbage"), is(false));
  }

  @Test
  void burnDoesTheSameWorkAsAVerificationWithoutAcceptingAnything() {
    long start = System.nanoTime();
    hasher.burn("whatever");
    long burn = System.nanoTime() - start;

    String hash = hasher.hash("whatever");
    start = System.nanoTime();
    hasher.verify("whatever", hash);
    long verify = System.nanoTime() - start;

    // Generous bounds: only guards against burn() being a no-op.
    assertThat(burn * 4, greaterThan(verify));
  }
}
