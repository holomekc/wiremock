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

import static com.github.tomakehurst.wiremock.client.WireMock.any;
import static com.github.tomakehurst.wiremock.client.WireMock.anyUrl;
import static com.github.tomakehurst.wiremock.client.WireMock.get;
import static com.github.tomakehurst.wiremock.client.WireMock.ok;
import static com.github.tomakehurst.wiremock.core.WireMockConfiguration.wireMockConfig;
import static java.nio.charset.StandardCharsets.ISO_8859_1;
import static org.hamcrest.MatcherAssert.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.is;

import com.github.tomakehurst.wiremock.junit5.WireMockExtension;
import java.io.IOException;
import java.net.Socket;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.RegisterExtension;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/** Raw requests, as HTTP clients choose the form of the request target themselves. */
class BrowserProxyDetectionTest {

  @RegisterExtension
  WireMockExtension proxy =
      WireMockExtension.newInstance()
          .options(wireMockConfig().dynamicPort().enableBrowserProxying(true))
          .build();

  @RegisterExtension
  WireMockExtension target =
      WireMockExtension.newInstance().options(wireMockConfig().dynamicPort()).build();

  @BeforeEach
  void init() {
    target.stubFor(any(anyUrl()).willReturn(ok("from the target")));
  }

  @Test
  void anAbsoluteRequestTargetIsProxied() throws Exception {
    String host = "localhost:" + target.getPort();

    assertThat(
        send("GET http://" + host + "/path HTTP/1.1", "Host: " + host),
        containsString("from the target"));
    assertThat(isBrowserProxyRequest(), is(true));
  }

  /** E.g. behind a port mapping or a load balancer. */
  @ParameterizedTest
  @ValueSource(strings = {"localhost", "wiremock.example", "wiremock.example:8443"})
  void aForeignHostHeaderDoesNotMakeAProxyRequest(String host) throws Exception {
    proxy.stubFor(get("/path").willReturn(ok("from the stub")));

    assertThat(send("GET /path HTTP/1.1", "Host: " + host), containsString("from the stub"));
    assertThat(isBrowserProxyRequest(), is(false));
  }

  @Test
  void eachRequestOfAConnectionIsDetectedOnItsOwn() throws Exception {
    proxy.stubFor(get("/path").willReturn(ok("from the stub")));

    String targetHost = "localhost:" + target.getPort();
    String responses =
        send(
            "GET http://" + targetHost + "/x HTTP/1.1\r\nHost: " + targetHost + "\r\n",
            "GET /path HTTP/1.1",
            "Host: localhost");

    assertThat(responses, containsString("from the target"));
    assertThat(responses, containsString("from the stub"));
    assertThat(isBrowserProxyRequest(), is(false));
  }

  private boolean isBrowserProxyRequest() {
    return proxy.getAllServeEvents().get(0).getRequest().isBrowserProxyRequest();
  }

  private String send(String... lines) throws IOException {
    try (Socket socket = new Socket("localhost", proxy.getPort())) {
      socket.setSoTimeout(10_000);
      String request = String.join("\r\n", lines) + "\r\nConnection: close\r\n\r\n";
      socket.getOutputStream().write(request.getBytes(ISO_8859_1));
      return new String(socket.getInputStream().readAllBytes(), ISO_8859_1);
    }
  }
}
