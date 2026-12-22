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

/**
 * A passkey (or an answer signed with it) that failed a check. When adding a passkey the reason is
 * shown, for a login it only goes to the audit log. Reasons are fixed texts without any input.
 */
class PasskeyRejectedException extends AuthException {

  private final String reason;
  private final String username;

  PasskeyRejectedException(String reason) {
    this(reason, null);
  }

  private PasskeyRejectedException(String reason, String username) {
    super(400, "Passkey not accepted: " + reason);
    this.reason = reason;
    this.username = username;
  }

  PasskeyRejectedException forUser(String owner) {
    return new PasskeyRejectedException(reason, owner);
  }

  String reason() {
    return reason;
  }

  /** The owner of the passkey, {@code null} if unknown. */
  String username() {
    return username;
  }
}
