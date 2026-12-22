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

import static org.hamcrest.MatcherAssert.assertThat;
import static org.hamcrest.Matchers.is;

import java.util.regex.Pattern;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

class WebAppRewriteTest {

  private static final Pattern ROUTE = Pattern.compile(Jetty11HttpServer.WEBAPP_ROUTE_REGEX);

  @ParameterizedTest
  @ValueSource(
      strings = {
        "/__admin/webapp/mappings",
        "/__admin/webapp/mappings/abc",
        "/__admin/webapp/matched",
        "/__admin/webapp/unmatched",
        "/__admin/webapp/state",
        "/__admin/webapp/files",
        "/__admin/webapp/files/some.json",
        "/__admin/webapp/login",
        "/__admin/webapp/setup",
        "/__admin/webapp/users",
        "/__admin/webapp/password",
        "/__admin/webapp/any/future/route"
      })
  void rewritesClientRoutesToTheSinglePageApp(String path) {
    assertThat(ROUTE.matcher(path).matches(), is(true));
  }

  @ParameterizedTest
  @ValueSource(
      strings = {
        "/__admin/webapp/index.html",
        "/__admin/webapp/main-ABC123.js",
        "/__admin/webapp/styles-XYZ.css",
        "/__admin/webapp/assets/img/wiremock-concept-icon-01.png",
        "/__admin/webapp/favicon.ico",
        "/__admin/mappings",
        "/__admin/webapp"
      })
  void leavesStaticFilesAndOtherPathsAlone(String path) {
    assertThat(ROUTE.matcher(path).matches(), is(false));
  }
}
