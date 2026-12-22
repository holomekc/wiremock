import { TestBed } from "@angular/core/testing";
import {
  HTTP_INTERCEPTORS,
  HttpClient,
  HttpErrorResponse,
  provideHttpClient,
  withInterceptorsFromDi,
  withXhr,
} from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { provideRouter } from "@angular/router";

import { AuthInterceptor } from "./auth-interceptor";
import { AuthState, LoginService } from "../services/login.service";
import { MessageService } from "../components/message/message.service";
import { environment } from "../../environments/environment";
import { isAllowedForReadOnly } from "./read-only-requests";

const ADMIN = environment.url;

describe("AuthInterceptor", () => {
  let http: HttpTestingController;
  let client: HttpClient;
  let loginService: LoginService;
  let messageService: jasmine.SpyObj<MessageService>;

  beforeEach(() => {
    sessionStorage.clear();
    messageService = jasmine.createSpyObj<MessageService>("MessageService", ["setMessage"]);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withXhr(), withInterceptorsFromDi()),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: HTTP_INTERCEPTORS, useClass: AuthInterceptor, multi: true },
        { provide: MessageService, useValue: messageService },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    client = TestBed.inject(HttpClient);
    loginService = TestBed.inject(LoginService);
    spyOn(loginService, "handleUnauthorized");
  });

  afterEach(() => {
    http.verify();
    sessionStorage.clear();
  });

  const setState = (state: Partial<AuthState>) => {
    loginService.state$.next({
      mode: "session",
      authenticated: true,
      setupRequired: false,
      user: "alice",
      role: "ADMIN",
      csrfToken: "csrf-1",
      ...state,
    });
  };

  describe("session mode", () => {
    beforeEach(() => setState({}));

    it("sends the CSRF header with mutating requests", () => {
      client.post(ADMIN + "mappings", {}).subscribe();
      client.put(ADMIN + "mappings/1", {}).subscribe();
      client.delete(ADMIN + "mappings/1").subscribe();

      for (const req of http.match(() => true)) {
        expect(req.request.headers.get("X-WireMock-Csrf")).toBe("csrf-1");
        expect(req.request.withCredentials).toBeTrue();
        req.flush({});
      }
    });

    it("does not send the CSRF header with reading requests", () => {
      client.get(ADMIN + "mappings").subscribe();

      const req = http.expectOne(ADMIN + "mappings");
      expect(req.request.headers.has("X-WireMock-Csrf")).toBeFalse();
      expect(req.request.withCredentials).toBeTrue();
      req.flush({});
    });

    it("never sends a Basic header", () => {
      sessionStorage.setItem("username", "bob");
      sessionStorage.setItem("password", "secret");

      client.get(ADMIN + "mappings").subscribe();

      const req = http.expectOne(ADMIN + "mappings");
      expect(req.request.headers.has("Authorization")).toBeFalse();
      req.flush({});
    });

    it("leaves requests to the stub server untouched", () => {
      client.post(environment.wiremockUrl + "some/stub", {}).subscribe();

      const req = http.expectOne(environment.wiremockUrl + "some/stub");
      expect(req.request.headers.has("X-WireMock-Csrf")).toBeFalse();
      expect(req.request.withCredentials).toBeFalse();
      req.flush({});
    });

    it("logs out on 401", () => {
      const next = jasmine.createSpy("next");
      const error = jasmine.createSpy("error");
      client.get(ADMIN + "mappings").subscribe({ next, error });

      http.expectOne(ADMIN + "mappings").flush({}, { status: 401, statusText: "Unauthorized" });

      expect(loginService.handleUnauthorized).toHaveBeenCalled();
      expect(next).not.toHaveBeenCalled();
      expect(error).not.toHaveBeenCalled();
    });

    for (const path of [
      "auth/me",
      "auth/login",
      "auth/login/totp",
      "auth/login/passkey",
      "auth/login/passkey/options",
      "auth/setup",
      "auth/password",
      "auth/logout",
    ]) {
      it(`does not log out on 401 from ${path}`, () => {
        const error = jasmine.createSpy("error");
        client.post(ADMIN + path, {}).subscribe({ error });

        http.expectOne(ADMIN + path).flush({}, { status: 401, statusText: "Unauthorized" });

        expect(loginService.handleUnauthorized).not.toHaveBeenCalled();
        expect(error).toHaveBeenCalledWith(jasmine.any(HttpErrorResponse));
      });
    }

    it("does not log out on 403 but passes the error on", () => {
      const error = jasmine.createSpy("error");
      client.post(ADMIN + "mappings", {}).subscribe({ error });

      http.expectOne(ADMIN + "mappings").flush({}, { status: 403, statusText: "Forbidden" });

      expect(loginService.handleUnauthorized).not.toHaveBeenCalled();
      expect(error).toHaveBeenCalledWith(jasmine.objectContaining({ status: 403 }));
    });
  });

  describe("READ_ONLY", () => {
    beforeEach(() => setState({ role: "READ_ONLY" }));

    it("does not send mutating requests and shows a message", () => {
      const next = jasmine.createSpy("next");
      const error = jasmine.createSpy("error");
      client.delete(ADMIN + "mappings").subscribe({ next, error });

      http.expectNone(ADMIN + "mappings");
      expect(messageService.setMessage).toHaveBeenCalled();
      expect(next).not.toHaveBeenCalled();
      expect(error).not.toHaveBeenCalled();
    });

    it("sends reading POST requests", () => {
      client.post(ADMIN + "requests/find", {}).subscribe();
      client.post(ADMIN + "mappings/find-by-metadata", {}).subscribe();

      http.expectOne(ADMIN + "requests/find").flush({});
      http.expectOne(ADMIN + "mappings/find-by-metadata").flush({});
      expect(messageService.setMessage).not.toHaveBeenCalled();
    });

    it("sends reading requests", () => {
      client.get(ADMIN + "mappings").subscribe();

      http.expectOne(ADMIN + "mappings").flush({});
    });

    it("still sends requests to the stub server", () => {
      client.post(environment.wiremockUrl + "some/stub", {}).subscribe();

      http.expectOne(environment.wiremockUrl + "some/stub").flush({});
    });
  });

  describe("basic mode", () => {
    beforeEach(() => {
      sessionStorage.setItem("username", "bob");
      sessionStorage.setItem("password", "secret");
      setState({ mode: "basic", role: null, csrfToken: null, user: "bob" });
    });

    it("sends the Basic header but no CSRF header", () => {
      client.post(ADMIN + "mappings", {}).subscribe();

      const req = http.expectOne(ADMIN + "mappings");
      expect(req.request.headers.get("Authorization")).toBe("Basic " + btoa("bob:secret"));
      expect(req.request.headers.has("X-WireMock-Csrf")).toBeFalse();
      req.flush({});
    });

    it("logs out on 401", () => {
      client.get(ADMIN + "mappings").subscribe();

      http.expectOne(ADMIN + "mappings").flush({}, { status: 401, statusText: "Unauthorized" });

      expect(loginService.handleUnauthorized).toHaveBeenCalled();
    });
  });

  describe("unknown and none mode", () => {
    it("sends no auth headers while the mode is unknown", () => {
      sessionStorage.setItem("username", "bob");
      sessionStorage.setItem("password", "secret");
      setState({ mode: "unknown", authenticated: false, csrfToken: null });

      client.get(ADMIN + "auth/me").subscribe();

      const req = http.expectOne(ADMIN + "auth/me");
      expect(req.request.headers.has("Authorization")).toBeFalse();
      req.flush({});
    });

    it("sends no auth headers in none mode", () => {
      setState({ mode: "none", csrfToken: null, role: null });

      client.post(ADMIN + "mappings", {}).subscribe();

      const req = http.expectOne(ADMIN + "mappings");
      expect(req.request.headers.has("Authorization")).toBeFalse();
      expect(req.request.headers.has("X-WireMock-Csrf")).toBeFalse();
      req.flush({});
    });
  });
});

describe("isAllowedForReadOnly", () => {
  it("allows reading methods", () => {
    expect(isAllowedForReadOnly("GET", "mappings")).toBeTrue();
    expect(isAllowedForReadOnly("HEAD", "mappings")).toBeTrue();
    expect(isAllowedForReadOnly("OPTIONS", "mappings")).toBeTrue();
  });

  it("allows listed POST paths, also with query or trailing slash", () => {
    expect(isAllowedForReadOnly("POST", "requests/count")).toBeTrue();
    expect(isAllowedForReadOnly("POST", "requests/find?limit=1")).toBeTrue();
    expect(isAllowedForReadOnly("POST", "near-misses/request-pattern/")).toBeTrue();
  });

  it("allows the own two-factor login, like the server", () => {
    for (const path of ["auth/totp/setup", "auth/totp/enable", "auth/totp/disable", "auth/totp/recovery-codes"]) {
      expect(isAllowedForReadOnly("POST", path)).toBeTrue();
    }
    expect(isAllowedForReadOnly("DELETE", "auth/users/bob/totp")).toBeFalse();
  });

  it("allows the own passkeys, like the server", () => {
    expect(isAllowedForReadOnly("POST", "auth/passkeys/options")).toBeTrue();
    expect(isAllowedForReadOnly("POST", "auth/passkeys")).toBeTrue();
    expect(isAllowedForReadOnly("DELETE", "auth/passkeys/a-_1")).toBeTrue();
    expect(isAllowedForReadOnly("DELETE", "auth/passkeys")).toBeFalse();
    expect(isAllowedForReadOnly("PUT", "auth/passkeys/a-_1")).toBeFalse();
    expect(isAllowedForReadOnly("DELETE", "auth/users/bob/passkeys")).toBeFalse();
  });

  it("rejects other mutations", () => {
    expect(isAllowedForReadOnly("POST", "mappings")).toBeFalse();
    expect(isAllowedForReadOnly("PUT", "requests/find")).toBeFalse();
    expect(isAllowedForReadOnly("DELETE", "requests")).toBeFalse();
    expect(isAllowedForReadOnly("POST", "reset")).toBeFalse();
  });
});
