/*
 * Copyright (C) 2015-2026 Thomas Akehurst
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

import static com.github.tomakehurst.wiremock.jetty.HttpsProxyDetectingHandler.IS_HTTPS_PROXY_REQUEST_ATTRIBUTE;
import static com.github.tomakehurst.wiremock.jetty.RequestFormRecordingConnectionFactory.isAbsoluteFormRequest;

import jakarta.servlet.ServletResponse;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpServletResponseWrapper;
import java.net.Socket;
import java.nio.ByteBuffer;
import java.nio.channels.SocketChannel;
import org.eclipse.jetty.ee11.servlet.ServletApiResponse;
import org.eclipse.jetty.ee11.servlet.ServletContextRequest;
import org.eclipse.jetty.http.HttpScheme;
import org.eclipse.jetty.http.HttpVersion;
import org.eclipse.jetty.http.MetaData;
import org.eclipse.jetty.io.EndPoint;
import org.eclipse.jetty.io.SelectableChannelEndPoint;
import org.eclipse.jetty.io.ssl.SslConnection;
import org.eclipse.jetty.server.ConnectionMetaData;
import org.eclipse.jetty.server.HttpStream;
import org.eclipse.jetty.server.Response;
import org.eclipse.jetty.util.Callback;

public class Jetty12HttpUtils implements JettyHttpUtils {
  @Override
  public Response unwrapResponse(HttpServletResponse httpServletResponse) {
    ServletResponse response = httpServletResponse;
    while (response instanceof HttpServletResponseWrapper) {
      response = ((HttpServletResponseWrapper) response).getResponse();
    }
    return ((ServletApiResponse) response).getResponse();
  }

  @Override
  public Socket socket(Response response) {
    return socket(unwrapEndPoint(response));
  }

  @Override
  public Socket tlsSocket(Response response) {
    SslConnection.SslEndPoint sslEndPoint = (SslConnection.SslEndPoint) unwrapEndPoint(response);
    return socket(sslEndPoint.getSslConnection().getEndPoint());
  }

  private static Socket socket(EndPoint endPoint) {
    return ((SocketChannel) ((SelectableChannelEndPoint) endPoint).getChannel()).socket();
  }

  /**
   * Neither the servlet API nor Jetty has a way to set the reason phrase of a response, but Jetty
   * still sends the one of the response's metadata.
   */
  @Override
  public void setStatusWithReason(
      int status, String reason, HttpServletResponse httpServletResponse) {
    httpServletResponse.setStatus(status);
    unwrapResponse(httpServletResponse)
        .getRequest()
        .addHttpStreamWrapper(stream -> new ReasonSettingStream(stream, status, reason));
  }

  @Override
  public EndPoint unwrapEndPoint(Response jettyResponse) {
    return jettyResponse.getRequest().getConnectionMetaData().getConnection().getEndPoint();
  }

  @Override
  public boolean isBrowserProxyRequest(HttpServletRequest request) {
    if (Boolean.TRUE.equals(request.getAttribute(IS_HTTPS_PROXY_REQUEST_ATTRIBUTE))) {
      return true;
    }
    ServletContextRequest jettyRequest = ServletContextRequest.getServletContextRequest(request);
    ConnectionMetaData connection = jettyRequest.getConnectionMetaData();
    return connection.getHttpVersion() == HttpVersion.HTTP_2
        ? HttpScheme.HTTP.is(jettyRequest.getHttpURI().getScheme())
        : isAbsoluteFormRequest(connection);
  }

  // Jetty's HttpServletRequest.isSecure() reflects the scheme in the request URI, which the client
  // chooses, so the connection itself is consulted.
  @Override
  public boolean isSecure(HttpServletRequest request) {
    return ServletContextRequest.getServletContextRequest(request)
        .getConnectionMetaData()
        .isSecure();
  }

  private static class ReasonSettingStream extends HttpStream.Wrapper {

    private final int status;
    private final String reason;

    ReasonSettingStream(HttpStream stream, int status, String reason) {
      super(stream);
      this.status = status;
      this.reason = reason;
    }

    @Override
    public void send(
        MetaData.Request request,
        MetaData.Response response,
        boolean last,
        ByteBuffer content,
        Callback callback) {
      super.send(request, withReason(response), last, content, callback);
    }

    private MetaData.Response withReason(MetaData.Response response) {
      if (response == null || response.getStatus() != status) {
        return response;
      }
      return new MetaData.Response(
          status,
          reason,
          response.getHttpVersion(),
          response.getHttpFields(),
          response.getContentLength(),
          response.getTrailersSupplier());
    }
  }
}
