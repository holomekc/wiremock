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
import static org.hamcrest.Matchers.*;
import static org.junit.jupiter.api.Assertions.assertThrows;

import com.github.tomakehurst.wiremock.common.SingleRootFileSource;
import com.github.tomakehurst.wiremock.standalone.CommandLineOptions;
import java.nio.file.Paths;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class AdminAuthSettingsTest {

  private static final Map<String, String> NO_ENV = Map.of();

  @Test
  void isDisabledByDefault() {
    AdminAuthSettings settings = AdminAuthSettings.fromCommandLine(name -> null, NO_ENV::get);

    assertThat(settings.isSessionEnabled(), is(false));
    assertThat(new CommandLineOptions().getAdminAuthSettings().isSessionEnabled(), is(false));
  }

  @Test
  void readsAllCommandLineOptions() {
    CommandLineOptions options =
        new CommandLineOptions(
            "--admin-auth=session",
            "--admin-auth-dir=/data/auth",
            "--admin-auth-trust-proxy",
            "--admin-auth-cors-origins=https://a.example, https://b.example");

    AdminAuthSettings settings = options.getAdminAuthSettings();
    assertThat(settings.isSessionEnabled(), is(true));
    assertThat(settings.getAuthDir(), is("/data/auth"));
    assertThat(settings.isTrustProxy(), is(true));
    assertThat(settings.getCorsOrigins(), is(List.of("https://a.example", "https://b.example")));
    assertThat(options.toString(), containsString("admin-auth"));
  }

  @Test
  void fallsBackToEnvironmentVariables() {
    Map<String, String> env =
        Map.of(
            "WIREMOCK_ADMIN_AUTH", "session",
            "WIREMOCK_ADMIN_AUTH_DIR", "/env/auth",
            "WIREMOCK_ADMIN_AUTH_TRUST_PROXY", "true",
            "WIREMOCK_ADMIN_AUTH_CORS_ORIGINS", "https://c.example");

    AdminAuthSettings settings = AdminAuthSettings.fromCommandLine(name -> null, env::get);

    assertThat(settings.isSessionEnabled(), is(true));
    assertThat(settings.getAuthDir(), is("/env/auth"));
    assertThat(settings.isTrustProxy(), is(true));
    assertThat(settings.getCorsOrigins(), is(List.of("https://c.example")));
  }

  @Test
  void commandLineWinsOverEnvironment() {
    Map<String, String> env =
        Map.of("WIREMOCK_ADMIN_AUTH", "session", "WIREMOCK_ADMIN_AUTH_DIR", "/env");
    Map<String, String> cli = Map.of("admin-auth-dir", "/cli");

    AdminAuthSettings settings = AdminAuthSettings.fromCommandLine(cli::get, env::get);

    assertThat(settings.getAuthDir(), is("/cli"));
    assertThat(settings.isTrustProxy(), is(false));
  }

  @Test
  void rejectsUnknownModes() {
    IllegalArgumentException e =
        assertThrows(
            IllegalArgumentException.class, () -> new CommandLineOptions("--admin-auth=ldap"));
    assertThat(e.getMessage(), containsString("ldap"));
  }

  @Test
  void rejectsTheCombinationWithBasicAuth() {
    IllegalArgumentException e =
        assertThrows(
            IllegalArgumentException.class,
            () ->
                new CommandLineOptions(
                    "--admin-auth=session", "--admin-api-basic-auth=user:password"));
    assertThat(e.getMessage(), containsString("--admin-api-basic-auth"));
  }

  @Test
  void defaultsTheAuthDirToTheRootDir() {
    SingleRootFileSource root = new SingleRootFileSource("/srv/wiremock");

    assertThat(
        AdminAuthSettings.session().resolveAuthDir(root),
        is(Paths.get(root.getPath(), "auth")));
    assertThat(
        AdminAuthSettings.builder().authDir("/x").build().resolveAuthDir(root),
        is(Paths.get("/x")));
  }
}
