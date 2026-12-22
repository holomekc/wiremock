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

import com.fasterxml.jackson.databind.JsonNode;
import java.util.Optional;

/**
 * A way to log in (first factor). Phase 1 only has {@link PasswordLoginMethod}; further providers
 * (OIDC) are meant to be added as additional implementations, with {@code POST /__admin/auth/login}
 * selecting the method via the {@code method} field of the body. The optional second factor (TOTP
 * or recovery code, see {@link TotpService}) is not a login method: users with TOTP get a pending
 * login from {@code /auth/login} and finish it at {@code /auth/login/totp}. Passkeys need a
 * challenge first and no second factor, so they have their own routes ({@link PasskeyService}).
 */
public interface LoginMethod {

  /** The value of the {@code method} field selecting this method, e.g. {@code password}. */
  String id();

  /**
   * Verifies the credentials in the login request body.
   *
   * @return the authenticated user, or empty if the credentials are wrong. Implementations must
   *     take the same time for unknown users and wrong credentials.
   */
  Optional<User> authenticate(JsonNode body);
}
