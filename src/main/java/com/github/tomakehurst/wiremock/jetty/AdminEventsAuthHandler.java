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
package com.github.tomakehurst.wiremock.jetty;

import static java.util.stream.Collectors.toList;

import com.github.tomakehurst.wiremock.gui.auth.AdminSessionAuth;
import java.net.URI;
import java.util.List;
import org.eclipse.jetty.http.HttpCookie;
import org.eclipse.jetty.http.HttpHeader;
import org.eclipse.jetty.http.HttpStatus;
import org.eclipse.jetty.server.Handler;
import org.eclipse.jetty.server.Request;
import org.eclipse.jetty.server.Response;
import org.eclipse.jetty.util.Callback;

/**
 * Guards the WebSocket handshake of {@code /__admin/events} when the admin session login is
 * enabled: requires a valid session cookie (or API token) and, if the browser sends an {@code
 * Origin}, the same origin or one of the configured CORS origins.
 *
 * <p>Has to be a handler inside the admin context: there it sees the very path that the WebSocket
 * mapping is matched against, however the client wrote the request target, and runs before the
 * upgrade.
 */
public class AdminEventsAuthHandler extends Handler.Wrapper {

  private static final String EVENTS_PATH = "/events";

  private final AdminSessionAuth auth;

  public AdminEventsAuthHandler(AdminSessionAuth auth) {
    this.auth = auth;
  }

  @Override
  public boolean handle(Request request, Response response, Callback callback) throws Exception {
    if (!isEventsPath(Request.getPathInContext(request))) {
      return super.handle(request, response, callback);
    }
    String authorization = request.getHeaders().get(HttpHeader.AUTHORIZATION);
    if (auth.authenticate(authorization, sessionCookies(request)).isEmpty()) {
      Response.writeError(request, response, callback, HttpStatus.UNAUTHORIZED_401);
      return true;
    }
    String origin = request.getHeaders().get(HttpHeader.ORIGIN);
    if (origin != null && !isAllowedOrigin(origin, host(request))) {
      Response.writeError(request, response, callback, HttpStatus.FORBIDDEN_403);
      return true;
    }
    return super.handle(request, response, callback);
  }

  private static String host(Request request) {
    String host = request.getHeaders().get(HttpHeader.HOST);
    // HTTP/2 requests have an authority instead
    return host != null ? host : request.getHttpURI().getAuthority();
  }

  private static boolean isEventsPath(String pathInContext) {
    return pathInContext.equals(EVENTS_PATH) || pathInContext.startsWith(EVENTS_PATH + "/");
  }

  private boolean isAllowedOrigin(String origin, String host) {
    if (auth.settings().getCorsOrigins().contains(origin)) {
      return true;
    }
    try {
      String authority = URI.create(origin).getRawAuthority();
      return authority != null && authority.equalsIgnoreCase(host);
    } catch (IllegalArgumentException e) {
      return false;
    }
  }

  private static List<String> sessionCookies(Request request) {
    return Request.getCookies(request).stream()
        .filter(cookie -> AdminSessionAuth.COOKIE_NAME.equals(cookie.getName()))
        .map(HttpCookie::getValue)
        .collect(toList());
  }
}
