/*
 * Copyright (C) 2019-2026 Thomas Akehurst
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

import static com.github.tomakehurst.wiremock.common.ResourceUtil.getResource;
import static com.github.tomakehurst.wiremock.core.WireMockApp.ADMIN_CONTEXT_ROOT;
import static com.github.tomakehurst.wiremock.jetty.JettyUtils.createHttpConfig;
import static com.github.tomakehurst.wiremock.jetty.SslContexts.buildManInTheMiddleSslContextFactory;
import static java.util.concurrent.Executors.newScheduledThreadPool;

import com.github.tomakehurst.wiremock.common.AsynchronousResponseSettings;
import com.github.tomakehurst.wiremock.common.FileSource;
import com.github.tomakehurst.wiremock.common.HttpsSettings;
import com.github.tomakehurst.wiremock.common.JettySettings;
import com.github.tomakehurst.wiremock.common.Notifier;
import com.github.tomakehurst.wiremock.core.Options;
import com.github.tomakehurst.wiremock.gui.auth.AdminAuthSettings;
import com.github.tomakehurst.wiremock.http.AdminRequestHandler;
import com.github.tomakehurst.wiremock.http.RequestHandler;
import com.github.tomakehurst.wiremock.http.StubRequestHandler;
import com.github.tomakehurst.wiremock.jetty.websockets.WebSocketEndpoint;
import com.github.tomakehurst.wiremock.servlet.FaultInjectorFactory;
import com.github.tomakehurst.wiremock.servlet.IndexFileCharsetFilter;
import com.github.tomakehurst.wiremock.servlet.MultipartRequestConfigurer;
import com.github.tomakehurst.wiremock.servlet.NotMatchedServlet;
import com.github.tomakehurst.wiremock.servlet.TrailingSlashFilter;
import com.github.tomakehurst.wiremock.servlet.WireMockHandlerDispatchingServlet;
import jakarta.servlet.DispatcherType;
import java.io.IOException;
import java.net.InetAddress;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.regex.Pattern;
import java.util.stream.Stream;
import org.eclipse.jetty.alpn.server.ALPNServerConnectionFactory;
import org.eclipse.jetty.ee11.servlet.FilterHolder;
import org.eclipse.jetty.ee11.servlet.ResourceServlet;
import org.eclipse.jetty.ee11.servlet.ServletContextHandler;
import org.eclipse.jetty.ee11.servlet.ServletContextRequest;
import org.eclipse.jetty.ee11.servlet.ServletHolder;
import org.eclipse.jetty.ee11.servlets.CrossOriginFilter;
import org.eclipse.jetty.ee11.websocket.jakarta.server.config.JakartaWebSocketServletContainerInitializer;
import org.eclipse.jetty.http.HttpURI;
import org.eclipse.jetty.http.HttpVersion;
import org.eclipse.jetty.http.MimeTypes;
import org.eclipse.jetty.http.content.HttpContent;
import org.eclipse.jetty.http.content.ResourceHttpContentFactory;
import org.eclipse.jetty.http2.server.HTTP2CServerConnectionFactory;
import org.eclipse.jetty.http2.server.HTTP2ServerConnectionFactory;
import org.eclipse.jetty.io.ByteBufferPool;
import org.eclipse.jetty.io.NetworkTrafficListener;
import org.eclipse.jetty.rewrite.handler.RewriteHandler;
import org.eclipse.jetty.rewrite.handler.Rule;
import org.eclipse.jetty.server.*;
import org.eclipse.jetty.server.handler.gzip.GzipHandler;
import org.eclipse.jetty.util.Callback;
import org.eclipse.jetty.util.component.LifeCycle;
import org.eclipse.jetty.util.resource.Resource;
import org.eclipse.jetty.util.resource.ResourceFactory;
import org.eclipse.jetty.util.resource.Resources;
import org.eclipse.jetty.util.ssl.SslContextFactory;

public class Jetty12HttpServer extends JettyHttpServer {

  /** Client-side routes of the web app, all served by its index.html (any path without a dot). */
  static final String WEBAPP_ROUTE_REGEX =
      "/__admin/webapp/((mappings|matched|unmatched|state|files|login).*|[^.]*)";

  private ServerConnector mitmProxyConnector;

  public Jetty12HttpServer(
      Options options,
      AdminRequestHandler adminRequestHandler,
      StubRequestHandler stubRequestHandler) {
    super(options, adminRequestHandler, stubRequestHandler);
  }

  @Override
  protected ServerConnector createHttpConnector(
      String bindAddress, int port, JettySettings jettySettings, NetworkTrafficListener listener) {

    HttpConfiguration httpConfig = createHttpConfig(jettySettings);

    ConnectionFactory[] connectionFactories =
        Stream.of(
                new RequestFormRecordingConnectionFactory(httpConfig),
                options.getHttp2PlainDisabled()
                    ? null
                    : new HTTP2CServerConnectionFactory(httpConfig))
            .filter(Objects::nonNull)
            .toArray(ConnectionFactory[]::new);

    return JettyUtils.createServerConnector(
        jettyServer, bindAddress, jettySettings, port, listener, connectionFactories);
  }

  @Override
  protected ServerConnector createHttpsConnector(
      String bindAddress,
      HttpsSettings httpsSettings,
      JettySettings jettySettings,
      NetworkTrafficListener listener) {

    HttpConfiguration httpConfig = createHttpConfig(jettySettings);

    ConnectionFactory[] connectionFactories;

    if (!options.getHttp2TlsDisabled()) {

      SslContextFactory.Server http2SslContextFactory =
          SslContexts.buildHttp2SslContextFactory(httpsSettings);

      HttpConnectionFactory http = new HttpConnectionFactory(httpConfig);
      HTTP2ServerConnectionFactory h2 = new HTTP2ServerConnectionFactory(httpConfig);

      try {
        ALPNServerConnectionFactory alpn = new ALPNServerConnectionFactory();

        SslConnectionFactory ssl =
            new SslConnectionFactory(http2SslContextFactory, alpn.getProtocol());

        connectionFactories = new ConnectionFactory[] {ssl, alpn, h2, http};
      } catch (IllegalStateException e) {
        SslConnectionFactory ssl =
            new SslConnectionFactory(http2SslContextFactory, http.getProtocol());

        connectionFactories = new ConnectionFactory[] {ssl, http};
      }
    } else {
      final SslContextFactory.Server sslContextFactory =
          SslContexts.buildHttp1_1SslContextFactory(httpsSettings);
      final SslConnectionFactory ssl = new SslConnectionFactory(sslContextFactory, "http/1.1");
      final HttpConnectionFactory http = new HttpConnectionFactory(httpConfig);
      connectionFactories = new ConnectionFactory[] {ssl, http};
    }

    return JettyUtils.createServerConnector(
        jettyServer,
        bindAddress,
        jettySettings,
        httpsSettings.port(),
        listener,
        connectionFactories);
  }

  @Override
  protected void applyAdditionalServerConfiguration(Server jettyServer, Options options) {
    if (options.browserProxySettings().enabled()) {
      final SslConnectionFactory ssl =
          new SslConnectionFactory(
              buildManInTheMiddleSslContextFactory(
                  options.httpsSettings(), options.browserProxySettings(), options.notifier()),
              /*
              If the proxy CONNECT request is made over HTTPS, and the
              actual content request is made using HTTP/2 tunneled over
              HTTPS, and an exception is thrown, the server blocks for 30
              seconds before flushing the response.

              To fix this, force HTTP/1.1 over TLS when tunneling HTTPS.

              This also means the HTTP mitmProxyConnector does not need the alpn &
              h2 connection factories as it will not use them.

              Unfortunately it has proven too hard to write a test to
              demonstrate the bug; it requires an HTTP client capable of
              doing ALPN & HTTP/2, which will only offer HTTP/1.1 in the
              ALPN negotiation when using HTTPS for the initial CONNECT
              request but will then offer both HTTP/1.1 and HTTP/2 for the
              actual request (this is how curl 7.64.1 behaves!). Neither
              Apache HTTP 4, 5, 5 Async, OkHttp, nor the Jetty client
              could do this. It might be possible to write one using
              Netty, but it would be hard and time consuming.
               */
              HttpVersion.HTTP_1_1.asString());

      JettySettings jettySettings = options.jettySettings();
      HttpConfiguration httpConfig = createHttpConfig(jettySettings);
      HttpConnectionFactory http = new HttpConnectionFactory(httpConfig);
      mitmProxyConnector =
          new NetworkTrafficServerConnector(jettyServer, null, null, null, 2, 2, ssl, http);

      // Only WireMock itself connects here, when tunnelling a CONNECT request
      mitmProxyConnector.setHost(InetAddress.getLoopbackAddress().getHostAddress());
      mitmProxyConnector.setPort(0);
      mitmProxyConnector.setShutdownIdleTimeout(
          jettySettings.getShutdownIdleTimeout().orElse(100L));

      jettyServer.addConnector(mitmProxyConnector);
    }
  }

  @Override
  protected Handler createHandler(
      Options options,
      AdminRequestHandler adminRequestHandler,
      StubRequestHandler stubRequestHandler) {
    Notifier notifier = options.notifier();
    ServletContextHandler adminContext = addAdminContext(adminRequestHandler, notifier);
    // Opt-in session login: the events WebSocket needs a session, too
    if (options.getAdminAuthSettings().isSessionEnabled()) {
      adminContext.insertHandler(
          new AdminEventsAuthHandler(
              options.getAdminAuthSettings().runtime(options.filesRoot(), notifier)));
    }
    ServletContextHandler mockServiceContext =
        addMockServiceContext(
            adminContext,
            stubRequestHandler,
            options.filesRoot(),
            options.getAsynchronousResponseSettings(),
            options.getChunkedEncodingPolicy(),
            options.getStubCorsEnabled(),
            options.browserProxySettings().enabled(),
            notifier);

    List<Handler> handlers = new ArrayList<>();
    if (options.browserProxySettings().enabled()) {
      handlers.add(new ManInTheMiddleSslConnectHandler(mitmProxyConnector));
      handlers.add(new HttpsProxyDetectingHandler(mitmProxyConnector));
    }
    // wiremock-gui: the web app needs its routes rewritten before they reach the admin context
    handlers.add(
        webAppRewriteHandler(
            options.getGzipDisabled() ? adminContext : gzipHandlerForAdmin(adminContext)));
    handlers.addAll(List.of(extensionHandlers()));
    handlers.add(
        options.getGzipDisabled() ? mockServiceContext : gzipHandlerFor(mockServiceContext));

    return new Handler.Sequence(handlers);
  }

  private ServletContextHandler addMockServiceContext(
      ServletContextHandler adminContext,
      StubRequestHandler stubRequestHandler,
      FileSource fileSource,
      AsynchronousResponseSettings asynchronousResponseSettings,
      Options.ChunkedEncodingPolicy chunkedEncodingPolicy,
      boolean stubCorsEnabled,
      boolean browserProxyingEnabled,
      Notifier notifier) {
    ServletContextHandler mockServiceContext = newContext("/");
    // Otherwise Jetty would serve symbolic links on some systems, also to files outside __files
    mockServiceContext.clearAliasChecks();
    mockServiceContext.insertHandler(new AsyncTimeoutSettingHandler(options.timeout()));

    decorateMockServiceContextBeforeConfig(mockServiceContext);

    addStaticFilesServlet(mockServiceContext, FILES_URL_MATCH);
    if (!fileSource.getPath().isEmpty()) {
      setBaseResourceOnStart(mockServiceContext, fileSource.getPath());
    }

    final Jetty12HttpUtils utils = new Jetty12HttpUtils();
    mockServiceContext.setAttribute(JettyHttpUtils.class.getName(), utils);

    mockServiceContext.setAttribute(
        JettyFaultInjectorFactory.class.getName(), new JettyFaultInjectorFactory(utils));
    mockServiceContext.setAttribute(StubRequestHandler.class.getName(), stubRequestHandler);
    mockServiceContext.setAttribute(Notifier.KEY, notifier);
    mockServiceContext.setAttribute(
        Options.ChunkedEncodingPolicy.class.getName(), chunkedEncodingPolicy);
    mockServiceContext.setAttribute("browserProxyingEnabled", browserProxyingEnabled);
    ServletHolder servletHolder =
        mockServiceContext.addServlet(WireMockHandlerDispatchingServlet.class, "/");
    servletHolder.setInitOrder(1);
    servletHolder.setInitParameter(
        RequestHandler.HANDLER_CLASS_KEY, StubRequestHandler.class.getName());
    servletHolder.setInitParameter(
        FaultInjectorFactory.INJECTOR_CLASS_KEY, JettyFaultInjectorFactory.class.getName());
    servletHolder.setInitParameter(
        WireMockHandlerDispatchingServlet.SHOULD_FORWARD_TO_FILES_CONTEXT, "true");

    if (asynchronousResponseSettings.isEnabled()) {
      scheduledExecutorService = newScheduledThreadPool(asynchronousResponseSettings.getThreads());
      mockServiceContext.setAttribute(
          WireMockHandlerDispatchingServlet.ASYNCHRONOUS_RESPONSE_EXECUTOR,
          scheduledExecutorService);
    }

    mockServiceContext.setAttribute(
        MultipartRequestConfigurer.KEY, buildMultipartRequestConfigurer());

    MimeTypes.Mutable mimeTypes = mockServiceContext.getMimeTypes();
    mimeTypes.addMimeMapping("json", "application/json");
    mimeTypes.addMimeMapping("html", "text/html");
    mimeTypes.addMimeMapping("xml", "application/xml");
    mimeTypes.addMimeMapping("txt", "text/plain");
    mockServiceContext.setAttribute(
        HttpContent.Factory.class.getName(), mockFilesFactory(fileSource.getPath(), mimeTypes));
    mockServiceContext.setWelcomeFiles(
        new String[] {"index.json", "index.html", "index.xml", "index.txt"});

    NotFoundHandler errorHandler = new NotFoundHandler(adminContext);
    mockServiceContext.setErrorHandler(errorHandler);

    mockServiceContext.addFilter(
        IndexFileCharsetFilter.class, FILES_URL_MATCH, EnumSet.of(DispatcherType.FORWARD));
    mockServiceContext.addFilter(
        TrailingSlashFilter.class, FILES_URL_MATCH, EnumSet.allOf(DispatcherType.class));

    if (stubCorsEnabled) {
      addCorsFilter(mockServiceContext);
    }

    decorateMockServiceContextAfterConfig(mockServiceContext);

    return mockServiceContext;
  }

  protected void decorateMockServiceContextBeforeConfig(ServletContextHandler mockServiceContext) {}

  protected void decorateMockServiceContextAfterConfig(ServletContextHandler mockServiceContext) {}

  private ServletContextHandler addAdminContext(
      AdminRequestHandler adminRequestHandler, Notifier notifier) {
    ServletContextHandler adminContext = newContext(ADMIN_CONTEXT_ROOT);

    decorateAdminServiceContextBeforeConfig(adminContext);

    addStaticFilesServlet(adminContext, "/swagger-ui/*").setAsyncSupported(false);
    addStaticFilesServlet(adminContext, "/recorder/*");
    setBaseResourceOnStart(adminContext, assetsPath());

    ServletHolder servletHolder =
        adminContext.addServlet(WireMockHandlerDispatchingServlet.class, "/");
    servletHolder.setInitParameter(
        RequestHandler.HANDLER_CLASS_KEY, AdminRequestHandler.class.getName());
    adminContext.setAttribute(AdminRequestHandler.class.getName(), adminRequestHandler);
    adminContext.setAttribute(Notifier.KEY, notifier);
    adminContext.setAttribute(JettyHttpUtils.class.getName(), new Jetty12HttpUtils());

    adminContext.setAttribute(MultipartRequestConfigurer.KEY, buildMultipartRequestConfigurer());

    adminContext.addServlet(NotMatchedServlet.class, "/not-matched");

    addAdminCorsFilter(adminContext);

    // wiremock-gui Include into admin context
    addStaticFilesServlet(adminContext, "/webapp/*").setAsyncSupported(false);

    // wiremock-gui Include websocket into admin context
    JakartaWebSocketServletContainerInitializer.configure(
        adminContext,
        (servletContext, serverContainer) -> {
          serverContainer.addEndpoint(WebSocketEndpoint.class);
        });

    decorateAdminServiceContextAfterConfig(adminContext);

    return adminContext;
  }

  protected void decorateAdminServiceContextBeforeConfig(
      ServletContextHandler adminServiceContext) {}

  protected void decorateAdminServiceContextAfterConfig(
      ServletContextHandler adminServiceContext) {}

  private ServletContextHandler newContext(String contextPath) {
    ServletContextHandler context = new ServletContextHandler();
    context.setServer(jettyServer);
    context.setContextPath(contextPath);
    // Otherwise the servlet API refuses paths with e.g. an encoded slash
    context.getServletHandler().setDecodeAmbiguousURIs(true);
    // Otherwise Jetty adds a charset to these content types when a response does not name one
    Stream.of("text/plain", "text/xml", "text/html", "application/xhtml+xml")
        .forEach(mimeType -> context.getMimeTypes().addInferred(mimeType, null));
    return context;
  }

  private static String assetsPath() {
    String javaVendor = System.getProperty("java.vendor");
    if (javaVendor != null && javaVendor.toLowerCase().contains("android")) {
      // Special case for Android, fixes IllegalArgumentException("resource assets not found."):
      //  The Android ClassLoader apparently does not resolve directories.
      //  Furthermore, lib assets will be merged into a single asset directory when a jar file is
      // assimilated into an apk.
      //  As resources can be addressed like "assets/swagger-ui/index.html", a static path element
      // will suffice.
      return "assets";
    }
    return getResource(JettyHttpServer.class, "assets").toString();
  }

  /**
   * Opens the base resource with each start, as the one of a jar file is closed when the server is
   * stopped.
   */
  private static void setBaseResourceOnStart(ServletContextHandler context, String location) {
    context.addEventListener(
        new LifeCycle.Listener() {
          @Override
          public void lifeCycleStarting(LifeCycle event) {
            Resource baseResource = ResourceFactory.of(context).newResource(location);
            if (Resources.isReadable(baseResource)) {
              context.setBaseResource(baseResource);
            }
          }
        });
  }

  /**
   * Without it, Jetty would serve the files of the current directory when the given one is missing.
   * It may be created later.
   */
  private HttpContent.Factory mockFilesFactory(String directory, MimeTypes mimeTypes) {
    if (directory.isEmpty()) {
      return pathInContext -> null;
    }
    return new ResourceHttpContentFactory(
        ResourceFactory.root()
            .newResource(realPathOf(Path.of(directory).toAbsolutePath().normalize())),
        new MimeTypes(mimeTypes) {
          @Override
          public String getMimeByExtension(String filename) {
            return Objects.requireNonNullElse(
                super.getMimeByExtension(filename), "application/json");
          }
        },
        new ByteBufferPool.Sized(jettyServer.getByteBufferPool()));
  }

  /**
   * Jetty does not serve files whose path is not the real one, e.g. because of a symbolic link or a
   * short name on Windows. The directory, or some of its parents, may not exist yet.
   */
  private static Path realPathOf(Path path) {
    try {
      return path.toRealPath();
    } catch (IOException e) {
      Path parent = path.getParent();
      return parent == null ? path : realPathOf(parent).resolve(path.getFileName());
    }
  }

  /**
   * Serves the files below the context's base resource, resolving the whole path in the context.
   */
  private static ServletHolder addStaticFilesServlet(
      ServletContextHandler context, String urlPattern) {
    ServletHolder servletHolder = context.addServlet(ResourceServlet.class, urlPattern);
    servletHolder.setInitParameters(
        Map.of(
            "pathInfoOnly", "false",
            "dirAllowed", "false",
            "allowAliases", "false"));
    return servletHolder;
  }

  // wiremock-gui
  /**
   * Rewrite web app. We use Angular. We must rewrite every /__admin/webapp path to the index.html
   * of our single page application.
   *
   * @param adminHandler admin handler is used to provide the static file content
   * @return the rewrite handler
   */
  private static RewriteHandler webAppRewriteHandler(Handler adminHandler) {
    RewriteHandler rewrite = new RewriteHandler();
    rewrite.addRule(new WebAppRouteRule());
    rewrite.setHandler(adminHandler);
    return rewrite;
  }

  /**
   * Without the session login, the admin API allows any origin as before. With it, no cross-origin
   * calls are allowed unless origins are configured, as the session cookie is a credential.
   */
  private void addAdminCorsFilter(ServletContextHandler adminContext) {
    AdminAuthSettings authSettings = options.getAdminAuthSettings();
    if (!authSettings.isSessionEnabled()) {
      addCorsFilter(adminContext);
      return;
    }
    if (authSettings.getCorsOrigins().isEmpty()) {
      return;
    }
    FilterHolder filterHolder = new FilterHolder(CrossOriginFilter.class);
    filterHolder.setInitParameters(
        Map.of(
            "chainPreflight",
            "false",
            "allowedOrigins",
            String.join(",", authSettings.getCorsOrigins()),
            "allowedHeaders",
            "Content-Type,Authorization,X-WireMock-Csrf",
            "allowedMethods",
            "OPTIONS,GET,POST,PUT,PATCH,DELETE",
            "allowCredentials",
            "true"));
    adminContext.addFilter(filterHolder, "/*", EnumSet.of(DispatcherType.REQUEST));
  }

  private void addCorsFilter(ServletContextHandler context) {
    context.addFilter(buildCorsFilter(), "/*", EnumSet.of(DispatcherType.REQUEST));
  }

  private FilterHolder buildCorsFilter() {
    FilterHolder filterHolder = new FilterHolder(CrossOriginFilter.class);
    filterHolder.setInitParameters(
        Map.of(
            "chainPreflight",
            "false",
            "allowedOrigins",
            "*",
            "allowedHeaders",
            "*",
            "allowedMethods",
            "OPTIONS,GET,POST,PUT,PATCH,DELETE"));
    return filterHolder;
  }

  private static GzipHandler gzipHandlerFor(ServletContextHandler mockServiceContext) {
    GzipHandler gzipHandler = newGzipHandler();
    gzipHandler.setHandler(mockServiceContext);
    gzipHandler.setVary(null);
    return gzipHandler;
  }

  /**
   * Around the context, as Jetty writes static files past the handlers inside of it. Limited to the
   * admin paths, as all the other requests pass by here as well.
   */
  private static GzipHandler gzipHandlerForAdmin(ServletContextHandler adminContext) {
    GzipHandler gzipHandler = newGzipHandler();
    gzipHandler.setHandler(adminContext);
    gzipHandler.setIncludedPaths(ADMIN_CONTEXT_ROOT + "/*");
    return gzipHandler;
  }

  private static GzipHandler newGzipHandler() {
    GzipHandler gzipHandler = new GzipHandler();
    gzipHandler.addIncludedMethods(GZIPPABLE_METHODS);
    return gzipHandler;
  }

  /** Has to be inside the context, as the servlet state of a request does not exist outside. */
  private static class AsyncTimeoutSettingHandler extends Handler.Wrapper {

    private final long timeout;

    AsyncTimeoutSettingHandler(long timeout) {
      this.timeout = timeout;
    }

    @Override
    public boolean handle(Request request, Response response, Callback callback) throws Exception {
      Request.as(request, ServletContextRequest.class).getState().setTimeout(timeout);
      return super.handle(request, response, callback);
    }
  }

  /**
   * Jetty's own regex rule matches the path as the client wrote it, so that an encoded {@code ..}
   * would lead from the web app to any other admin path.
   */
  private static class WebAppRouteRule extends Rule {

    private static final Pattern ROUTE = Pattern.compile(WEBAPP_ROUTE_REGEX);

    @Override
    public Handler matchAndApply(Handler input) {
      HttpURI uri = input.getHttpURI();
      if (!ROUTE.matcher(uri.getCanonicalPath()).matches()) {
        return null;
      }
      return new HttpURIHandler(
          input, HttpURI.build(uri, "/__admin/webapp/index.html", null, uri.getQuery()));
    }
  }
}
