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

import static com.github.tomakehurst.wiremock.http.RequestMethod.*;
import static org.hamcrest.MatcherAssert.assertThat;
import static org.hamcrest.Matchers.is;

import com.github.tomakehurst.wiremock.http.RequestMethod;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class AdminAccessPolicyTest {

  private final AdminAccessPolicy policy = new AdminAccessPolicy();

  @ParameterizedTest
  @CsvSource({
    "GET,/auth/me",
    "POST,/auth/login",
    "POST,/auth/setup",
    "POST,/auth/login/totp",
    "POST,/auth/login/passkey",
    "POST,/auth/login/passkey/options",
    "GET,/health",
  })
  void publicRoutes(String method, String path) {
    assertThat(policy.isPublic(RequestMethod.fromString(method), path), is(true));
  }

  @ParameterizedTest
  @CsvSource({
    "POST,/auth/logout",
    "GET,/auth/users",
    "GET,/mappings",
    "GET,/version",
    "POST,/auth/me",
    "GET,/auth/login",
    "POST,/auth/totp/setup",
    "GET,/auth/login/totp",
    "GET,/auth/login/passkey",
    "HEAD,/auth/login/passkey/options",
    "OPTIONS,/auth/login/passkey",
    "DELETE,/auth/login/passkey",
    "POST,/auth/login/passkey/",
    "POST,/auth/login/passkey/options/x",
    "POST,/auth/login/passkey%2Foptions",
    "POST,/auth/login/passkey/%2e%2e/%2e%2e/users",
    "GET,/auth/passkeys",
    "HEAD,/auth/passkeys",
    "POST,/auth/passkeys",
    "POST,/auth/passkeys/options",
    "DELETE,/auth/passkeys/abc",
    "DELETE,/auth/users/bob/passkeys",
    "POST,/auth/totp/recovery-codes",
    "GET,/health/x",
    "GET,/auth/%6de",
    "GET,/auth/me%2F..%2Fusers",
    "GET,/health/%2e%2e/mappings",
  })
  void nonPublicRoutes(String method, String path) {
    assertThat(policy.isPublic(RequestMethod.fromString(method), path), is(false));
  }

  @ParameterizedTest
  @CsvSource({
    "GET,/",
    "GET,''",
    "GET,/mappings",
    "GET,/mappings/unmatched",
    "GET,/mappings/2b2e8f56-6b3a-4f0b-9c47-0e1d3c0a9b11",
    "GET,/files",
    "GET,/files/some/nested/file.json",
    "GET,/scenarios",
    "GET,/requests",
    "GET,/requests/unmatched",
    "GET,/requests/unmatched/near-misses",
    "GET,/requests/2b2e8f56-6b3a-4f0b-9c47-0e1d3c0a9b11",
    "GET,/recordings/status",
    "GET,/recorder",
    "GET,/settings",
    "GET,/docs",
    "GET,/docs/swagger",
    "GET,/certs/wiremock-ca.crt",
    "GET,/health",
    "GET,/version",
    "GET,/proxy",
    "HEAD,/mappings",
    "POST,/requests/count",
    "POST,/requests/find",
    "POST,/near-misses/request",
    "POST,/near-misses/request-pattern",
    "POST,/mappings/find-by-metadata",
    "GET,/auth/me",
    "POST,/auth/logout",
    "POST,/auth/password",
    "POST,/auth/totp/setup",
    "POST,/auth/totp/enable",
    "POST,/auth/totp/disable",
    "POST,/auth/totp/recovery-codes",
    "GET,/auth/passkeys",
    "HEAD,/auth/passkeys",
    "POST,/auth/passkeys/options",
    "POST,/auth/passkeys",
    "DELETE,/auth/passkeys/A-b_9",
  })
  void readOnlyMayUse(String method, String path) {
    assertThat(policy.isAllowedForReadOnly(RequestMethod.fromString(method), path), is(true));
  }

  @ParameterizedTest
  @CsvSource({
    "POST,/reset",
    "POST,/mappings",
    "DELETE,/mappings",
    "POST,/mappings/edit",
    "POST,/mappings/save",
    "POST,/mappings/reset",
    "DELETE,/mappings/unmatched",
    "PUT,/mappings/abc",
    "POST,/mappings/remove",
    "DELETE,/mappings/abc",
    "POST,/mappings/remove-by-metadata",
    "POST,/mappings/import",
    "PUT,/files/a.json",
    "DELETE,/files/a.json",
    "POST,/scenarios/reset",
    "PUT,/scenarios/s/state",
    "DELETE,/requests",
    "DELETE,/requests/abc",
    "POST,/requests/remove",
    "POST,/requests/remove-by-metadata",
    "POST,/recordings/snapshot",
    "POST,/recordings/start",
    "POST,/recordings/stop",
    "PUT,/settings",
    "POST,/settings",
    "PATCH,/settings/extended",
    "POST,/shutdown",
    "PUT,/proxy/abc",
    "DELETE,/proxy/abc",
    "GET,/auth/users",
    "POST,/auth/users",
    "PUT,/auth/users/bob",
    "DELETE,/auth/users/bob",
    "GET,/auth/tokens",
    "POST,/auth/tokens",
    "DELETE,/auth/tokens/abc",
    "DELETE,/auth/users/bob/totp",
    "DELETE,/auth/users/bob/passkeys",
    "DELETE,/auth/passkeys",
    "PUT,/auth/passkeys/abc",
    "OPTIONS,/auth/passkeys",
    "DELETE,/auth/passkeys/a/b",
    "DELETE,/auth/passkeys/../users/bob",
    "GET,/some-extension/route",
    "GET,/mappings/a/b",
    "POST,/requests/find/extra",
    "GET,/mappings%2F..%2Fauth%2Fusers",
    "POST,/requests/find%2F..%2F..%2Freset",
    "PUT,/files/%61.json",
  })
  void readOnlyMayNotUse(String method, String path) {
    assertThat(policy.isAllowedForReadOnly(RequestMethod.fromString(method), path), is(false));
  }

  @ParameterizedTest
  @CsvSource({"POST,true", "PUT,true", "PATCH,true", "DELETE,true", "GET,false", "HEAD,false"})
  void csrfIsRequiredForAllNonReadingMethods(String method, boolean required) {
    assertThat(policy.requiresCsrf(RequestMethod.fromString(method)), is(required));
  }

  @org.junit.jupiter.api.Test
  void optionsDoesNotRequireCsrf() {
    assertThat(policy.requiresCsrf(OPTIONS), is(false));
    assertThat(policy.requiresCsrf(GET), is(false));
    assertThat(policy.requiresCsrf(POST), is(true));
  }
}
