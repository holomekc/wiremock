/*
 * Copyright (C) 2017-2026 Thomas Akehurst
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

import static com.github.tomakehurst.wiremock.common.ContentTypes.AUTHORIZATION;
import static java.nio.charset.StandardCharsets.UTF_8;
import static java.util.Arrays.asList;

import com.github.tomakehurst.wiremock.client.BasicCredentials;
import com.github.tomakehurst.wiremock.http.Request;
import java.security.MessageDigest;
import java.util.List;

public class BasicAuthenticator implements Authenticator {

  private final List<BasicCredentials> credentials;

  public BasicAuthenticator(List<BasicCredentials> credentials) {
    this.credentials = credentials;
  }

  public BasicAuthenticator(BasicCredentials... credentials) {
    this.credentials = asList(credentials);
  }

  public BasicAuthenticator(String username, String password) {
    this(new BasicCredentials(username, password));
  }

  @Override
  public boolean authenticate(Request request) {
    if (!request.containsHeader(AUTHORIZATION)) {
      return false;
    }
    byte[] presented = request.header(AUTHORIZATION).firstValue().getBytes(UTF_8);
    boolean matched = false;
    // Compare against every credential in constant time, so neither the position of a match
    // nor the length of the common prefix leaks through the response time.
    for (BasicCredentials credential : credentials) {
      byte[] expected = credential.asAuthorizationHeaderValue().getBytes(UTF_8);
      matched |= MessageDigest.isEqual(expected, presented);
    }
    return matched;
  }
}
