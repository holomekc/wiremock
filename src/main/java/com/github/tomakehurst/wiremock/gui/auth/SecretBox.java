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

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.ByteBuffer;
import java.nio.file.FileAlreadyExistsException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.GeneralSecurityException;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.Optional;
import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

/**
 * AES-256-GCM encryption of small secrets (TOTP keys) stored in {@code users.json}. The key lives
 * in a separate file ({@code secret.key}), created on first use and restricted to its owner.
 *
 * <p>Trade-off: the key file sits next to {@code users.json}. This protects the secrets when only
 * {@code users.json} leaks (backups, copies, version control of the root directory), not against
 * someone who can read the whole auth directory.
 */
final class SecretBox {

  static final String KEY_FILE = "secret.key";

  private static final String PREFIX = "v1:";
  private static final int KEY_BYTES = 32;
  private static final int IV_BYTES = 12;
  private static final int TAG_BITS = 128;
  private static final SecureRandom RANDOM = new SecureRandom();

  private final Path keyFile;
  private SecretKeySpec key;

  SecretBox(Path keyFile) {
    this.keyFile = keyFile;
  }

  /**
   * @param context bound to the ciphertext (e.g. the user name), so that it can't be moved to
   *     another user
   */
  String encrypt(byte[] plaintext, String context) {
    byte[] iv = new byte[IV_BYTES];
    RANDOM.nextBytes(iv);
    try {
      Cipher cipher = cipher(Cipher.ENCRYPT_MODE, iv, context);
      byte[] encrypted = cipher.doFinal(plaintext);
      byte[] out = ByteBuffer.allocate(IV_BYTES + encrypted.length).put(iv).put(encrypted).array();
      return PREFIX + Base64.getEncoder().encodeToString(out);
    } catch (GeneralSecurityException e) {
      throw new IllegalStateException("Unable to encrypt", e);
    }
  }

  /** The plaintext, or empty if the value was tampered with or encrypted with another key. */
  Optional<byte[]> decrypt(String sealed, String context) {
    if (sealed == null || !sealed.startsWith(PREFIX)) {
      return Optional.empty();
    }
    try {
      byte[] raw = Base64.getDecoder().decode(sealed.substring(PREFIX.length()));
      if (raw.length <= IV_BYTES) {
        return Optional.empty();
      }
      byte[] iv = new byte[IV_BYTES];
      System.arraycopy(raw, 0, iv, 0, IV_BYTES);
      Cipher cipher = cipher(Cipher.DECRYPT_MODE, iv, context);
      return Optional.of(cipher.doFinal(raw, IV_BYTES, raw.length - IV_BYTES));
    } catch (IllegalArgumentException | GeneralSecurityException e) {
      return Optional.empty();
    }
  }

  private Cipher cipher(int mode, byte[] iv, String context) throws GeneralSecurityException {
    Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
    cipher.init(mode, key(), new GCMParameterSpec(TAG_BITS, iv));
    cipher.updateAAD(context.getBytes(UTF_8));
    return cipher;
  }

  private synchronized SecretKeySpec key() {
    if (key == null) {
      key = new SecretKeySpec(loadOrCreate(), "AES");
    }
    return key;
  }

  private byte[] loadOrCreate() {
    try {
      if (!Files.exists(keyFile)) {
        create();
      }
      byte[] bytes = Files.readAllBytes(keyFile);
      if (bytes.length != KEY_BYTES) {
        throw new IllegalStateException(
            keyFile + " must contain exactly " + KEY_BYTES + " bytes; restore or remove it");
      }
      return bytes;
    } catch (IOException e) {
      throw new UncheckedIOException("Unable to read or create " + keyFile, e);
    }
  }

  private void create() throws IOException {
    Path dir = keyFile.toAbsolutePath().getParent();
    Files.createDirectories(dir);
    byte[] bytes = new byte[KEY_BYTES];
    RANDOM.nextBytes(bytes);
    Path tmp = Files.createTempFile(dir, KEY_FILE, ".tmp");
    try {
      OwnerOnlyFiles.restrict(tmp);
      Files.write(tmp, bytes);
      // No REPLACE_EXISTING: an existing key always wins, it may protect stored secrets.
      Files.move(tmp, keyFile);
    } catch (FileAlreadyExistsException e) {
      // created concurrently by another process
    } finally {
      Files.deleteIfExists(tmp);
    }
  }
}
