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

import static java.nio.charset.StandardCharsets.UTF_8;
import static org.hamcrest.MatcherAssert.assertThat;
import static org.hamcrest.Matchers.*;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.AclEntry;
import java.nio.file.attribute.AclFileAttributeView;
import java.nio.file.attribute.PosixFileAttributeView;
import java.nio.file.attribute.PosixFilePermissions;
import java.util.Base64;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class SecretBoxTest {

  static final byte[] SECRET = "12345678901234567890".getBytes(UTF_8);

  @TempDir Path dir;

  @Test
  void encryptsAndDecryptsWithAKeyFileCreatedOnFirstUse() {
    Path keyFile = dir.resolve("secret.key");
    SecretBox box = new SecretBox(keyFile);
    assertThat(Files.exists(keyFile), is(false));

    String sealed = box.encrypt(SECRET, "alice");

    assertThat(Files.exists(keyFile), is(true));
    assertThat(sealed, startsWith("v1:"));
    assertThat(box.decrypt(sealed, "alice").orElseThrow(), is(SECRET));
    assertThat(box.encrypt(SECRET, "alice"), not(sealed));
  }

  @Test
  void anotherInstanceWithTheSameKeyFileDecrypts() {
    Path keyFile = dir.resolve("secret.key");
    String sealed = new SecretBox(keyFile).encrypt(SECRET, "alice");

    assertThat(new SecretBox(keyFile).decrypt(sealed, "alice").orElseThrow(), is(SECRET));
  }

  @Test
  void failsForAnotherContextAnotherKeyOrTamperedData() {
    SecretBox box = new SecretBox(dir.resolve("secret.key"));
    String sealed = box.encrypt(SECRET, "alice");
    byte[] raw = Base64.getDecoder().decode(sealed.substring(3));
    raw[raw.length - 1] ^= 1;
    String tampered = "v1:" + Base64.getEncoder().encodeToString(raw);

    assertThat(box.decrypt(sealed, "bob"), is(Optional.empty()));
    assertThat(box.decrypt(tampered, "alice"), is(Optional.empty()));
    assertThat(box.decrypt("garbage", "alice"), is(Optional.empty()));
    assertThat(box.decrypt(null, "alice"), is(Optional.empty()));
    assertThat(
        new SecretBox(dir.resolve("other.key")).decrypt(sealed, "alice"), is(Optional.empty()));
  }

  @Test
  void rejectsAKeyFileWithTheWrongLength() throws Exception {
    Path keyFile = dir.resolve("secret.key");
    Files.write(keyFile, new byte[] {1, 2, 3});

    IllegalStateException e =
        assertThrows(
            IllegalStateException.class, () -> new SecretBox(keyFile).encrypt(SECRET, "a"));
    assertThat(e.getMessage(), containsString("secret.key"));
  }

  @Test
  void restrictsTheKeyFileToItsOwner() throws Exception {
    Path keyFile = dir.resolve("secret.key");
    new SecretBox(keyFile).encrypt(SECRET, "alice");

    PosixFileAttributeView posix =
        Files.getFileAttributeView(keyFile, PosixFileAttributeView.class);
    AclFileAttributeView acl = Files.getFileAttributeView(keyFile, AclFileAttributeView.class);
    if (posix != null) {
      assertThat(
          PosixFilePermissions.toString(posix.readAttributes().permissions()), is("rw-------"));
    } else if (acl != null) {
      List<AclEntry> entries = acl.getAcl();
      assertThat(entries, hasSize(1));
      assertThat(entries.get(0).principal(), is(acl.getOwner()));
    }
  }
}
