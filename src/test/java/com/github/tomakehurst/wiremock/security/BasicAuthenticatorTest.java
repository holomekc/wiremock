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
package com.github.tomakehurst.wiremock.security;

import static com.github.tomakehurst.wiremock.matching.MockRequest.mockRequest;
import static org.hamcrest.MatcherAssert.assertThat;
import static org.hamcrest.Matchers.is;

import com.github.tomakehurst.wiremock.client.BasicCredentials;
import org.junit.jupiter.api.Test;

class BasicAuthenticatorTest {

  private final BasicAuthenticator authenticator =
      new BasicAuthenticator(
          new BasicCredentials("user1", "password1"), new BasicCredentials("user2", "password2"));

  @Test
  void acceptsAnyOfTheConfiguredCredentials() {
    assertThat(authenticator.authenticate(withAuth("user1", "password1")), is(true));
    assertThat(authenticator.authenticate(withAuth("user2", "password2")), is(true));
  }

  @Test
  void rejectsWrongPasswordPrefixAndMissingHeader() {
    assertThat(authenticator.authenticate(withAuth("user1", "password2")), is(false));
    assertThat(authenticator.authenticate(withAuth("user1", "password")), is(false));
    assertThat(authenticator.authenticate(withAuth("user1", "password11")), is(false));
    assertThat(authenticator.authenticate(mockRequest()), is(false));
  }

  private static com.github.tomakehurst.wiremock.http.Request withAuth(String user, String pass) {
    return mockRequest()
        .header("Authorization", new BasicCredentials(user, pass).asAuthorizationHeaderValue());
  }
}
