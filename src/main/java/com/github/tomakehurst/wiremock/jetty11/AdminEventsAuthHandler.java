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
package com.github.tomakehurst.wiremock.jetty11;

import static com.github.tomakehurst.wiremock.core.WireMockApp.ADMIN_CONTEXT_ROOT;

import com.github.tomakehurst.wiremock.gui.auth.AdminSessionAuth;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.net.URI;
import java.util.ArrayList;
import java.util.List;
import org.eclipse.jetty.server.Request;
import org.eclipse.jetty.server.handler.AbstractHandler;

/**
 * Guards the WebSocket handshake of {@code /__admin/events} when the admin session login is
 * enabled: requires a valid session cookie (or API token) and, if the browser sends an {@code
 * Origin}, the same origin or one of the configured CORS origins. Runs before the admin context, so
 * the WebSocket endpoint itself stays unchanged.
 */
public class AdminEventsAuthHandler extends AbstractHandler {

  static final String EVENTS_PATH = ADMIN_CONTEXT_ROOT + "/events";

  private final AdminSessionAuth auth;

  public AdminEventsAuthHandler(AdminSessionAuth auth) {
    this.auth = auth;
  }

  @Override
  public void handle(
      String target, Request baseRequest, HttpServletRequest request, HttpServletResponse response)
      throws IOException {
    if (!isEventsPath(baseRequest.getHttpURI().getDecodedPath())) {
      return;
    }
    if (auth.authenticate(request.getHeader("Authorization"), sessionCookies(request)).isEmpty()) {
      reject(baseRequest, response, HttpServletResponse.SC_UNAUTHORIZED);
      return;
    }
    String origin = request.getHeader("Origin");
    if (origin != null && !isAllowedOrigin(origin, request.getHeader("Host"))) {
      reject(baseRequest, response, HttpServletResponse.SC_FORBIDDEN);
    }
  }

  /** Decoded, without path parameters and dot segments, as the servlet mapping sees it. */
  private static boolean isEventsPath(String decodedPath) {
    return decodedPath != null
        && (decodedPath.equals(EVENTS_PATH) || decodedPath.startsWith(EVENTS_PATH + "/"));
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

  private static List<String> sessionCookies(HttpServletRequest request) {
    List<String> values = new ArrayList<>();
    Cookie[] cookies = request.getCookies();
    if (cookies != null) {
      for (Cookie cookie : cookies) {
        if (AdminSessionAuth.COOKIE_NAME.equals(cookie.getName())) {
          values.add(cookie.getValue());
        }
      }
    }
    return values;
  }

  private static void reject(Request baseRequest, HttpServletResponse response, int status)
      throws IOException {
    response.sendError(status);
    baseRequest.setHandled(true);
  }
}
