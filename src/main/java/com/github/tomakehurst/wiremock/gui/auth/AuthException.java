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

/** A failed auth operation, carrying the HTTP status that should be returned. */
public class AuthException extends RuntimeException {

  private final int status;

  public AuthException(int status, String message) {
    super(message);
    this.status = status;
  }

  public int status() {
    return status;
  }

  static AuthException badRequest(String message) {
    return new AuthException(400, message);
  }

  static AuthException notFound(String message) {
    return new AuthException(404, message);
  }

  static AuthException conflict(String message) {
    return new AuthException(409, message);
  }
}
