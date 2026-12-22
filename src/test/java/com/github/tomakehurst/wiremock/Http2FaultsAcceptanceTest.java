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
package com.github.tomakehurst.wiremock;

import static com.github.tomakehurst.wiremock.client.WireMock.aResponse;
import static com.github.tomakehurst.wiremock.client.WireMock.get;
import static com.github.tomakehurst.wiremock.client.WireMock.ok;
import static com.github.tomakehurst.wiremock.core.WireMockConfiguration.wireMockConfig;
import static org.awaitility.Awaitility.await;
import static org.hamcrest.Matchers.greaterThan;
import static org.hamcrest.Matchers.is;

import com.github.tomakehurst.wiremock.http.Fault;
import java.net.InetSocketAddress;
import java.util.Arrays;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.stream.Stream;
import org.eclipse.jetty.http.HttpFields;
import org.eclipse.jetty.http.HttpURI;
import org.eclipse.jetty.http.HttpVersion;
import org.eclipse.jetty.http.MetaData;
import org.eclipse.jetty.http2.api.Session;
import org.eclipse.jetty.http2.client.HTTP2Client;
import org.eclipse.jetty.http2.frames.HeadersFrame;
import org.eclipse.jetty.io.ClientConnector;
import org.eclipse.jetty.util.ssl.SslContextFactory;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;

/** With HTTP/2 a fault also hits the other requests of the same connection. */
class Http2FaultsAcceptanceTest {

  private static final int BODY_SIZE = 20_000_000;

  WireMockServer wm;
  HTTP2Client client;
  CountDownLatch keepReading = new CountDownLatch(1);

  @BeforeEach
  void start() throws Exception {
    wm = new WireMockServer(wireMockConfig().dynamicPort().dynamicHttpsPort());
    wm.start();
    ClientConnector connector = new ClientConnector();
    connector.setSslContextFactory(new SslContextFactory.Client(true));
    client = new HTTP2Client(connector);
    client.setInitialSessionRecvWindow(BODY_SIZE);
    client.setInitialStreamRecvWindow(BODY_SIZE);
    client.start();
  }

  @AfterEach
  void stop() throws Exception {
    keepReading.countDown();
    client.stop();
    wm.stop();
  }

  static Stream<Arguments> faults() {
    // MALFORMED_RESPONSE_CHUNK sends a proper response first, so it has to wait for the client
    return Stream.of(
            Fault.CONNECTION_RESET_BY_PEER, Fault.EMPTY_RESPONSE, Fault.RANDOM_DATA_THEN_CLOSE)
        .flatMap(fault -> Stream.of(Arguments.of(fault, true), Arguments.of(fault, false)));
  }

  @ParameterizedTest
  @MethodSource("faults")
  void faultReleasesTheOtherRequestsOfTheConnection(Fault fault, boolean https) throws Exception {
    wm.stubFor(get("/large").willReturn(ok("x".repeat(BODY_SIZE))));
    wm.stubFor(get("/fault").willReturn(aResponse().withFault(fault)));
    Session session = connect(https);

    request(session, https, "/large");
    await()
        .during(500, TimeUnit.MILLISECONDS)
        .atMost(10, TimeUnit.SECONDS)
        .until(this::blockedWrites, greaterThan(0L));
    request(session, https, "/fault");

    await().atMost(5, TimeUnit.SECONDS).until(this::blockedWrites, is(0L));
  }

  private Session connect(boolean https) throws Exception {
    return client
        .connect(
            https ? client.getClientConnector().getSslContextFactory() : null,
            new InetSocketAddress("localhost", https ? wm.httpsPort() : wm.port()),
            new Session.Listener() {})
        .get(10, TimeUnit.SECONDS);
  }

  /** Stops reading from the connection at the first response, so the server gets stuck writing. */
  private void request(Session session, boolean https, String path) {
    HttpURI uri = HttpURI.from(https ? wm.url(path) : "http://localhost:" + wm.port() + path);
    session.newStream(
        new HeadersFrame(
            new MetaData.Request("GET", uri, HttpVersion.HTTP_2, HttpFields.EMPTY), null, true),
        new org.eclipse.jetty.http2.api.Stream.Listener() {
          @Override
          public void onHeaders(org.eclipse.jetty.http2.api.Stream stream, HeadersFrame frame) {
            try {
              keepReading.await();
            } catch (InterruptedException e) {
              Thread.currentThread().interrupt();
            }
          }
        });
  }

  private long blockedWrites() {
    return Thread.getAllStackTraces().values().stream()
        .filter(
            stack ->
                Arrays.stream(stack)
                    .anyMatch(
                        frame ->
                            frame.getClassName().endsWith(".HttpOutput")
                                && frame.getMethodName().equals("channelWrite")))
        .count();
  }
}
