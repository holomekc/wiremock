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

import org.eclipse.jetty.http.HttpVersion;
import org.eclipse.jetty.io.Connection;
import org.eclipse.jetty.io.EndPoint;
import org.eclipse.jetty.server.ConnectionMetaData;
import org.eclipse.jetty.server.Connector;
import org.eclipse.jetty.server.HttpConfiguration;
import org.eclipse.jetty.server.HttpConnectionFactory;
import org.eclipse.jetty.server.internal.HttpConnection;

/**
 * Remembers whether an HTTP/1.x client sent the request target as an absolute {@code http://} URI,
 * which is how it talks to a forward proxy. Jetty makes every request URI absolute before it calls
 * the handlers, so it cannot be told from the request any more.
 */
class RequestFormRecordingConnectionFactory extends HttpConnectionFactory {

  private static final String IS_ABSOLUTE_FORM_ATTRIBUTE = "wiremock.isAbsoluteFormRequest";

  RequestFormRecordingConnectionFactory(HttpConfiguration config) {
    super(config);
  }

  static boolean isAbsoluteFormRequest(ConnectionMetaData connection) {
    return Boolean.TRUE.equals(connection.getAttribute(IS_ABSOLUTE_FORM_ATTRIBUTE));
  }

  @Override
  public Connection newConnection(Connector connector, EndPoint endPoint) {
    return configure(
        new RequestFormRecordingConnection(getHttpConfiguration(), connector, endPoint),
        connector,
        endPoint);
  }

  private static class RequestFormRecordingConnection extends HttpConnection {

    RequestFormRecordingConnection(
        HttpConfiguration configuration, Connector connector, EndPoint endPoint) {
      super(configuration, connector, endPoint);
    }

    /** Called once per request: a connection handles its HTTP/1.x requests one after the other. */
    @Override
    protected HttpStreamOverHTTP1 newHttpStream(String method, String uri, HttpVersion version) {
      setAttribute(
          IS_ABSOLUTE_FORM_ATTRIBUTE,
          uri != null && uri.regionMatches(true, 0, "http://", 0, "http://".length()));
      return super.newHttpStream(method, uri, version);
    }
  }
}
