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

import java.nio.ByteBuffer;
import java.security.MessageDigest;
import java.util.Arrays;

/**
 * The WebAuthn authenticator data: hash of the rpId (32 bytes), flags (1), signature counter (4)
 * and, for a new passkey, its AAGUID (16), id length (2), id and COSE key. The COSE key is not read
 * as the browser hands out the same key in the X.509 format, too.
 */
final class AuthenticatorData {

  private static final int USER_PRESENT = 0x01;
  private static final int USER_VERIFIED = 0x04;
  private static final int CREDENTIAL_INCLUDED = 0x40;

  private static final int HEADER_LENGTH = 37;
  private static final int AAGUID_LENGTH = 16;
  private static final int MIN_ID_LENGTH = 16;
  private static final int MAX_ID_LENGTH = 1023;

  private final byte[] bytes;

  private AuthenticatorData(byte[] bytes) {
    this.bytes = bytes;
  }

  static AuthenticatorData parse(byte[] bytes) {
    if (bytes.length < HEADER_LENGTH) {
      throw truncated();
    }
    return new AuthenticatorData(bytes);
  }

  /** Checks what is the same for new passkeys and logins: the site and that a user was verified. */
  void check(String rpId) {
    if (!MessageDigest.isEqual(Secrets.sha256(rpId), Arrays.copyOf(bytes, 32))) {
      throw new PasskeyRejectedException("signed for another site");
    }
    if (!hasFlag(USER_PRESENT)) {
      throw new PasskeyRejectedException("user presence missing");
    }
    if (!hasFlag(USER_VERIFIED)) {
      throw new PasskeyRejectedException("user verification missing");
    }
  }

  long signCount() {
    return Integer.toUnsignedLong(ByteBuffer.wrap(bytes).getInt(33));
  }

  /** The id of a new passkey. */
  byte[] credentialId() {
    if (!hasFlag(CREDENTIAL_INCLUDED)) {
      throw new PasskeyRejectedException("no credential included");
    }
    int lengthAt = HEADER_LENGTH + AAGUID_LENGTH;
    int idAt = lengthAt + 2;
    if (bytes.length < idAt) {
      throw truncated();
    }
    int length = Short.toUnsignedInt(ByteBuffer.wrap(bytes).getShort(lengthAt));
    if (length < MIN_ID_LENGTH || length > MAX_ID_LENGTH) {
      throw new PasskeyRejectedException("credential id too short or too long");
    }
    if (bytes.length <= idAt + length) {
      throw truncated();
    }
    return Arrays.copyOfRange(bytes, idAt, idAt + length);
  }

  private boolean hasFlag(int flag) {
    return (bytes[32] & flag) != 0;
  }

  private static PasskeyRejectedException truncated() {
    return new PasskeyRejectedException("authenticator data incomplete");
  }
}
