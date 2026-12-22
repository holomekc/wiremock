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

import static com.github.tomakehurst.wiremock.http.RequestMethod.DELETE;
import static com.github.tomakehurst.wiremock.http.RequestMethod.GET;
import static com.github.tomakehurst.wiremock.http.RequestMethod.HEAD;
import static com.github.tomakehurst.wiremock.http.RequestMethod.OPTIONS;
import static com.github.tomakehurst.wiremock.http.RequestMethod.POST;

import com.github.tomakehurst.wiremock.http.RequestMethod;
import java.util.List;
import java.util.regex.Pattern;

/**
 * Which admin routes (paths relative to {@code /__admin}, without query) are public and which a
 * {@link Role#READ_ONLY} user may use. Everything that is not explicitly allowed needs {@link
 * Role#ADMIN}, including routes contributed by extensions.
 */
public class AdminAccessPolicy {

  private static final List<Rule> PUBLIC =
      List.of(
          rule(GET, "/auth/me"),
          rule(POST, "/auth/login"),
          rule(POST, "/auth/setup"),
          rule(POST, "/auth/login/totp"),
          rule(POST, "/auth/login/passkey"),
          rule(POST, "/auth/login/passkey/options"),
          rule(GET, "/health"));

  private static final List<Rule> READ_ONLY_ALLOWED =
      List.of(
          rule(GET, ""),
          rule(GET, "/"),
          rule(GET, "/mappings"),
          rule(GET, "/mappings/unmatched"),
          rule(GET, "/mappings/{id}"),
          rule(POST, "/mappings/find-by-metadata"),
          rule(GET, "/files"),
          rule(GET, "/files/**"),
          rule(GET, "/scenarios"),
          rule(GET, "/requests"),
          rule(POST, "/requests/count"),
          rule(POST, "/requests/find"),
          rule(GET, "/requests/unmatched"),
          rule(GET, "/requests/unmatched/near-misses"),
          rule(GET, "/requests/{id}"),
          rule(GET, "/recordings/status"),
          rule(GET, "/recorder"),
          rule(POST, "/near-misses/request"),
          rule(POST, "/near-misses/request-pattern"),
          rule(GET, "/settings"),
          rule(GET, "/docs/swagger"),
          rule(GET, "/docs"),
          rule(GET, "/certs/wiremock-ca.crt"),
          rule(GET, "/health"),
          rule(GET, "/version"),
          rule(GET, "/proxy"),
          rule(GET, "/auth/me"),
          rule(POST, "/auth/logout"),
          rule(POST, "/auth/password"),
          rule(POST, "/auth/totp/setup"),
          rule(POST, "/auth/totp/enable"),
          rule(POST, "/auth/totp/disable"),
          rule(POST, "/auth/totp/recovery-codes"),
          rule(GET, "/auth/passkeys"),
          rule(POST, "/auth/passkeys"),
          rule(POST, "/auth/passkeys/options"),
          rule(DELETE, "/auth/passkeys/{id}"));

  public boolean isPublic(RequestMethod method, String path) {
    return matchesAny(PUBLIC, method, path);
  }

  public boolean isAllowedForReadOnly(RequestMethod method, String path) {
    return matchesAny(READ_ONLY_ALLOWED, method, path);
  }

  public boolean requiresCsrf(RequestMethod method) {
    return !method.isOneOf(GET, HEAD, OPTIONS);
  }

  private static boolean matchesAny(List<Rule> rules, RequestMethod method, String path) {
    RequestMethod effective = HEAD.equals(method) ? GET : method;
    return rules.stream()
        .anyMatch(r -> r.method.equals(effective) && r.path.matcher(path).matches());
  }

  private static Rule rule(RequestMethod method, String template) {
    String regex =
        Pattern.quote(template).replace("{id}", "\\E[^/]+\\Q").replace("/**", "\\E/.+\\Q");
    return new Rule(method, Pattern.compile(regex));
  }

  private static final class Rule {
    final RequestMethod method;
    final Pattern path;

    Rule(RequestMethod method, Pattern path) {
      this.method = method;
      this.path = path;
    }
  }
}
