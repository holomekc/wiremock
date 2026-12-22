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

import com.github.tomakehurst.wiremock.common.FileSource;
import com.github.tomakehurst.wiremock.common.Notifier;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.time.Clock;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * Configuration of the opt-in session login for the admin API and the web app ({@code
 * --admin-auth=session}). When disabled, WireMock behaves exactly as without this feature.
 *
 * <p>An enabled instance also owns the running {@link AdminSessionAuth} (users, sessions, setup
 * token), created on first use, so that the admin API and the HTTP server share the same sessions.
 */
public final class AdminAuthSettings {

  public static final AdminAuthSettings DISABLED = new Builder().build();

  public static final String MODE_SESSION = "session";

  private final boolean sessionEnabled;
  private final String authDir;
  private final boolean trustProxy;
  private final List<String> corsOrigins;

  private AdminSessionAuth runtime;

  private AdminAuthSettings(Builder builder) {
    this.sessionEnabled = builder.sessionEnabled;
    this.authDir = builder.authDir;
    this.trustProxy = builder.trustProxy;
    this.corsOrigins = Collections.unmodifiableList(builder.corsOrigins);
  }

  public static Builder builder() {
    return new Builder();
  }

  /** The session login with all defaults. */
  public static AdminAuthSettings session() {
    return builder().sessionEnabled(true).build();
  }

  /**
   * Reads the settings from command line options, falling back to the environment variables {@code
   * WIREMOCK_ADMIN_AUTH}, {@code WIREMOCK_ADMIN_AUTH_DIR}, {@code WIREMOCK_ADMIN_AUTH_TRUST_PROXY}
   * and {@code WIREMOCK_ADMIN_AUTH_CORS_ORIGINS}.
   *
   * @param option value of a command line option by name, {@code null} if absent, {@code ""} for a
   *     flag without value
   * @param env value of an environment variable, {@code null} if unset
   */
  public static AdminAuthSettings fromCommandLine(
      Function<String, String> option, Function<String, String> env) {
    String mode = firstNonNull(option.apply("admin-auth"), env.apply("WIREMOCK_ADMIN_AUTH"));
    if (mode == null || mode.isBlank() || mode.equalsIgnoreCase("none")) {
      return DISABLED;
    }
    if (!mode.equalsIgnoreCase(MODE_SESSION)) {
      throw new IllegalArgumentException(
          "Unsupported --admin-auth mode '" + mode + "', expected 'session'");
    }
    String trustProxy =
        firstNonNull(
            option.apply("admin-auth-trust-proxy"), env.apply("WIREMOCK_ADMIN_AUTH_TRUST_PROXY"));
    String origins =
        firstNonNull(
            option.apply("admin-auth-cors-origins"), env.apply("WIREMOCK_ADMIN_AUTH_CORS_ORIGINS"));
    return builder()
        .sessionEnabled(true)
        .authDir(firstNonNull(option.apply("admin-auth-dir"), env.apply("WIREMOCK_ADMIN_AUTH_DIR")))
        .trustProxy(
            trustProxy != null && (trustProxy.isEmpty() || Boolean.parseBoolean(trustProxy)))
        .corsOrigins(
            origins == null
                ? Collections.emptyList()
                : Arrays.stream(origins.split(","))
                    .map(String::trim)
                    .filter(s -> !s.isEmpty())
                    .collect(Collectors.toList()))
        .build();
  }

  public boolean isSessionEnabled() {
    return sessionEnabled;
  }

  /** The configured auth directory, {@code null} for the default {@code <root-dir>/auth}. */
  public String getAuthDir() {
    return authDir;
  }

  /**
   * Whether {@code X-Forwarded-Proto}, {@code X-Forwarded-For} and (for passkeys) {@code
   * X-Forwarded-Host} from a proxy are trusted.
   */
  public boolean isTrustProxy() {
    return trustProxy;
  }

  /** Origins allowed for cross-origin admin requests with credentials. Empty = same-origin only. */
  public List<String> getCorsOrigins() {
    return corsOrigins;
  }

  public Path resolveAuthDir(FileSource filesRoot) {
    return authDir != null ? Paths.get(authDir) : Paths.get(filesRoot.getPath(), "auth");
  }

  /** The running auth for these settings, created and started on first call. */
  public synchronized AdminSessionAuth runtime(FileSource filesRoot, Notifier notifier) {
    if (!sessionEnabled) {
      throw new IllegalStateException("The admin session login is not enabled");
    }
    if (runtime == null) {
      runtime =
          new AdminSessionAuth(
              this, resolveAuthDir(filesRoot), notifier, Clock.systemUTC(), new PasswordHasher());
    }
    return runtime;
  }

  private static String firstNonNull(String a, String b) {
    return a != null ? a : b;
  }

  public static final class Builder {
    private boolean sessionEnabled;
    private String authDir;
    private boolean trustProxy;
    private List<String> corsOrigins = Collections.emptyList();

    public Builder sessionEnabled(boolean sessionEnabled) {
      this.sessionEnabled = sessionEnabled;
      return this;
    }

    public Builder authDir(String authDir) {
      this.authDir = authDir;
      return this;
    }

    public Builder trustProxy(boolean trustProxy) {
      this.trustProxy = trustProxy;
      return this;
    }

    public Builder corsOrigins(List<String> corsOrigins) {
      this.corsOrigins = List.copyOf(corsOrigins);
      return this;
    }

    public AdminAuthSettings build() {
      return new AdminAuthSettings(this);
    }
  }
}
