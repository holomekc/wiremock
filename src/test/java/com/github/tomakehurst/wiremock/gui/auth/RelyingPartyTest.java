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

import static org.hamcrest.MatcherAssert.assertThat;
import static org.hamcrest.Matchers.is;

import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

class RelyingPartyTest {

  @ParameterizedTest
  @CsvSource({
    "localhost:8080,localhost",
    "localhost,localhost",
    "Mock.Example.COM,mock.example.com",
    "mock.example.com:8443,mock.example.com",
    "pc,pc",
    "10.example,10.example",
  })
  void theIdIsTheHostNameWithoutPortInLowerCase(String host, String id) {
    assertThat(RelyingParty.of(host, List.of()).orElseThrow().id(), is(id));
  }

  @ParameterizedTest
  @ValueSource(
      strings = {
        "192.168.1.5",
        "192.168.1.5:8080",
        "127.0.0.1",
        "127.1",
        "2130706433",
        "0x7f.0x1",
        "[::1]",
        "[::1]:8080",
        "[2001:db8::1]:443",
        "::1",
        "",
        " ",
        "a b",
        "user@host",
        "host/path",
        "host:port",
        "host:123456",
        ".example",
        "example.com.",
        "a,b",
      })
  void addressesAndInvalidHostsHaveNoId(String host) {
    assertThat(RelyingParty.of(host, List.of()).isPresent(), is(false));
  }

  @Test
  void aMissingHostHasNoId() {
    assertThat(RelyingParty.of(null, List.of()).isPresent(), is(false));
  }

  @ParameterizedTest
  @CsvSource({
    "localhost:8080,http://localhost:8080,true",
    "localhost:8080,https://localhost:8080,true",
    "localhost:8080,http://localhost:8081,false",
    "localhost:8080,http://localhost,false",
    "localhost,http://localhost,true",
    "localhost:80,http://localhost,true",
    "app.localhost:8080,http://app.localhost:8080,true",
    "mylocalhost:8080,http://mylocalhost:8080,false",
    "mock.example.com,https://mock.example.com,true",
    "MOCK.example.com,https://mock.example.com,true",
    "mock.example.com:443,https://mock.example.com,true",
    "mock.example.com,https://mock.example.com:443,true",
    "mock.example.com:8443,https://mock.example.com:8443,true",
    "mock.example.com:8443,https://mock.example.com,false",
    "mock.example.com,https://mock.example.com:8443,false",
    "mock.example.com,http://mock.example.com,false",
    "mock.example.com,https://example.com,false",
    "mock.example.com,https://evil.example,false",
    "mock.example.com,https://mock.example.com.evil.example,false",
    "mock.example.com,https://mock.example.com/,false",
    "mock.example.com,https://evil@mock.example.com,false",
    "mock.example.com,https://mock.example.com:99999999999,false",
    "mock.example.com,null,false",
    "mock.example.com,'',false",
    "mock.example.com,,false",
  })
  void acceptsOnlyTheOwnOrigin(String host, String origin, boolean accepted) {
    assertThat(RelyingParty.of(host, List.of()).orElseThrow().acceptsOrigin(origin), is(accepted));
  }

  @Test
  void acceptsConfiguredOriginsOnlyForTheSameHost() {
    RelyingParty rp =
        RelyingParty.of(
                "mock.example.com",
                List.of(
                    "https://Mock.example.com:8443",
                    "https://ui.example.com",
                    "http://mock.example.com:8080"))
            .orElseThrow();

    assertThat(rp.acceptsOrigin("https://mock.example.com:8443"), is(true));
    assertThat(rp.acceptsOrigin("https://mock.example.com:9443"), is(false));
    assertThat(rp.acceptsOrigin("https://ui.example.com"), is(false));
    assertThat(rp.acceptsOrigin("http://mock.example.com:8080"), is(false));
  }

  @ParameterizedTest
  @CsvSource({
    "http://localhost:8080,true",
    "http://app.localhost,true",
    "https://mock.example.com,true",
    "http://mock.example.com,false",
    "null,false",
    ",true",
  })
  void aPageNeedsHttpsOrLocalhost(String origin, boolean supported) {
    assertThat(RelyingParty.supportsPage(origin), is(supported));
  }
}
