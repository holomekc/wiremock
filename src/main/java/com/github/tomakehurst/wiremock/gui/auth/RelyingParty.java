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

import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * The site passkeys belong to, as the browser sees it: the host name of the request (the WebAuthn
 * {@code rpId}) and the origins that may use it. Whether TLS is used is taken from the origin the
 * browser reports, as TLS may end at a proxy in front of WireMock.
 */
final class RelyingParty {

  private static final String HOST = "([a-z0-9_-]+(?:\\.[a-z0-9_-]+)*)(?::(\\d{1,5}))?";
  private static final Pattern HOST_HEADER = Pattern.compile(HOST);
  private static final Pattern ORIGIN = Pattern.compile("(https?)://" + HOST);

  /** Hosts whose last label is a number are IPv4 addresses, however they are written. */
  private static final Pattern IP_ADDRESS = Pattern.compile("(?:.*\\.)?(?:\\d+|0x[0-9a-f]*)");

  private final String id;
  private final String port;
  private final List<String> corsOrigins;

  private RelyingParty(String id, String port, List<String> corsOrigins) {
    this.id = id;
    this.port = port;
    this.corsOrigins = corsOrigins;
  }

  /**
   * @param host the {@code Host} header, with or without port
   * @param corsOrigins further origins to accept, if their host is the same
   * @return empty for IP addresses and anything else that is not a host name
   */
  static Optional<RelyingParty> of(String host, List<String> corsOrigins) {
    Matcher m = HOST_HEADER.matcher(host == null ? "" : host.trim().toLowerCase(Locale.ROOT));
    if (!m.matches() || IP_ADDRESS.matcher(m.group(1)).matches()) {
      return Optional.empty();
    }
    return Optional.of(new RelyingParty(m.group(1), m.group(2), corsOrigins));
  }

  /** The host name without port, in lower case. */
  String id() {
    return id;
  }

  /** Whether the origin reported by the browser is this site. */
  boolean acceptsOrigin(String origin) {
    Matcher m = ORIGIN.matcher(origin == null ? "" : origin);
    if (!m.matches() || !m.group(2).equals(id) || !isSecure(m)) {
      return false;
    }
    int originPort = port(m.group(3), m.group(1));
    return originPort == port(port, m.group(1))
        || corsOrigins.stream()
            .map(allowed -> ORIGIN.matcher(allowed.trim().toLowerCase(Locale.ROOT)))
            .anyMatch(
                allowed ->
                    allowed.matches()
                        && allowed.group(1).equals(m.group(1))
                        && allowed.group(2).equals(id)
                        && port(allowed.group(3), allowed.group(1)) == originPort);
  }

  /**
   * Whether browsers offer passkeys to a page: only with https or on localhost.
   *
   * @param origin the {@code Origin} header, {@code null} (not sent by a browser) is let through as
   *     the origin is checked again with every passkey
   */
  static boolean supportsPage(String origin) {
    if (origin == null) {
      return true;
    }
    Matcher m = ORIGIN.matcher(origin);
    return m.matches() && isSecure(m);
  }

  private static boolean isSecure(Matcher origin) {
    String host = origin.group(2);
    return origin.group(1).equals("https")
        || host.equals("localhost")
        || host.endsWith(".localhost");
  }

  private static int port(String port, String scheme) {
    return port != null ? Integer.parseInt(port) : scheme.equals("https") ? 443 : 80;
  }
}
