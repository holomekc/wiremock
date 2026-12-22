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

import static com.github.tomakehurst.wiremock.client.WireMock.get;
import static com.github.tomakehurst.wiremock.client.WireMock.ok;
import static com.github.tomakehurst.wiremock.core.WireMockConfiguration.wireMockConfig;
import static org.hamcrest.MatcherAssert.assertThat;
import static org.hamcrest.Matchers.is;

import com.github.tomakehurst.wiremock.junit5.WireMockExtension;
import com.github.tomakehurst.wiremock.testsupport.WireMockTestClient;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.RegisterExtension;

class AsyncTimeoutAcceptanceTest {

  @RegisterExtension
  WireMockExtension wm =
      WireMockExtension.newInstance()
          .options(
              wireMockConfig()
                  .dynamicPort()
                  .asynchronousResponseEnabled(true)
                  .asynchronousResponseThreads(2)
                  .timeout(500))
          .build();

  @Test
  void appliesTheConfiguredTimeoutToAsynchronousResponses() {
    wm.stubFor(get("/slow").willReturn(ok("late").withFixedDelay(3000)));
    wm.stubFor(get("/quick").willReturn(ok("in time").withFixedDelay(50)));
    WireMockTestClient client = new WireMockTestClient(wm.getPort());

    assertThat(client.get("/slow").statusCode(), is(500));
    assertThat(client.get("/quick").content(), is("in time"));
  }
}
