import { TestBed } from "@angular/core/testing";
import { provideHttpClient, withXhr } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting, TestRequest } from "@angular/common/http/testing";
import { provideRouter, Router } from "@angular/router";
import { firstValueFrom } from "rxjs";

import { AuthState, isMfaChallenge, LoginService, MeResponse, MfaChallenge } from "./login.service";
import { environment } from "../../environments/environment";

const ME = environment.url + "auth/me";

const me = (overrides: Partial<MeResponse> = {}): MeResponse => {
  return {
    mode: "session",
    authenticated: true,
    setupRequired: false,
    user: "alice",
    role: "ADMIN",
    csrfToken: "csrf-1",
    ...overrides,
  };
};

describe("LoginService", () => {
  let service: LoginService;
  let http: HttpTestingController;
  let router: Router;

  beforeEach(() => {
    localStorage.removeItem("username");
    localStorage.removeItem("password");
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(withXhr()), provideHttpClientTesting(), provideRouter([])],
    });
    service = TestBed.inject(LoginService);
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    spyOn(router, "navigate").and.resolveTo(true);
  });

  afterEach(() => {
    http.verify();
    sessionStorage.clear();
  });

  const init = (respond: (req: TestRequest) => void): Promise<AuthState> => {
    const result = firstValueFrom(service.init());
    respond(http.expectOne(ME));
    return result;
  };

  describe("mode detection", () => {
    it("starts in unknown mode", () => {
      expect(service.state.mode).toBe("unknown");
    });

    it("uses session mode when auth/me answers 200", async () => {
      const state = await init(req => req.flush(me()));

      expect(state.mode).toBe("session");
      expect(state.authenticated).toBeTrue();
      expect(state.user).toBe("alice");
      expect(state.role).toBe("ADMIN");
      expect(state.csrfToken).toBe("csrf-1");
      expect(service.state).toEqual(state);
    });

    it("keeps passkeyLogin from auth/me, older servers do not send it", async () => {
      const withPasskeys = await init(req => req.flush(me({ authenticated: false, passkeyLogin: true })));
      expect(withPasskeys.passkeyLogin).toBeTrue();

      const older = await init(req => req.flush(me({ authenticated: false })));
      expect(older.passkeyLogin).toBeFalse();
    });

    it("keeps setupRequired from auth/me", async () => {
      const state = await init(req =>
        req.flush(me({ authenticated: false, setupRequired: true, user: null, role: null, csrfToken: null }))
      );

      expect(state.mode).toBe("session");
      expect(state.authenticated).toBeFalse();
      expect(state.setupRequired).toBeTrue();
    });

    it("uses none mode when auth/me answers 404", async () => {
      const state = await init(req => req.flush({}, { status: 404, statusText: "Not Found" }));

      expect(state.mode).toBe("none");
      expect(state.authenticated).toBeTrue();
    });

    it("uses basic mode when auth/me answers 401", async () => {
      const state = await init(req => req.flush({}, { status: 401, statusText: "Unauthorized" }));

      expect(state.mode).toBe("basic");
      expect(state.authenticated).toBeFalse();
    });

    it("is authenticated in basic mode when credentials are in sessionStorage", async () => {
      sessionStorage.setItem("username", "bob");
      sessionStorage.setItem("password", "secret");

      const state = await init(req => req.flush({}, { status: 401, statusText: "Unauthorized" }));

      expect(state.mode).toBe("basic");
      expect(state.authenticated).toBeTrue();
      expect(state.user).toBe("bob");
    });

    it("falls back to none mode when WireMock is not reachable", async () => {
      const state = await init(req => req.error(new ProgressEvent("error")));

      expect(state.mode).toBe("none");
    });

    it("removes old plain text credentials from localStorage", async () => {
      localStorage.setItem("username", "old");
      localStorage.setItem("password", "old-secret");

      await init(req => req.flush({}, { status: 404, statusText: "Not Found" }));

      expect(localStorage.getItem("username")).toBeNull();
      expect(localStorage.getItem("password")).toBeNull();
    });
  });

  describe("session mode", () => {
    beforeEach(async () => {
      await init(req => req.flush(me({ authenticated: false, user: null, role: null, csrfToken: null })));
    });

    it("logs in via POST auth/login", async () => {
      const result = firstValueFrom(service.login("alice", "a-long-password"));

      const req = http.expectOne(environment.url + "auth/login");
      expect(req.request.method).toBe("POST");
      expect(req.request.body).toEqual({ username: "alice", password: "a-long-password" });
      req.flush(me({ role: "READ_ONLY", csrfToken: "csrf-2" }));

      const state = (await result) as AuthState;
      expect(state.authenticated).toBeTrue();
      expect(state.role).toBe("READ_ONLY");
      expect(service.state.csrfToken).toBe("csrf-2");
      expect(service.isReadOnly()).toBeTrue();
      expect(service.isAdmin()).toBeFalse();
    });

    it("never stores the password in browser storage", async () => {
      const result = firstValueFrom(service.login("alice", "a-long-password"));
      http.expectOne(environment.url + "auth/login").flush(me());
      await result;

      const stored = JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage });
      expect(stored).not.toContain("a-long-password");
    });

    it("propagates a failed login and stays logged out", async () => {
      const result = firstValueFrom(service.login("alice", "wrong-password"));
      http
        .expectOne(environment.url + "auth/login")
        .flush({ errors: [{ code: 401, title: "Invalid credentials" }] }, { status: 401, statusText: "Unauthorized" });

      await expectAsync(result).toBeRejected();
      expect(service.state.authenticated).toBeFalse();
    });

    it("logs out via POST auth/logout and navigates to login", () => {
      service.logout();

      const req = http.expectOne(environment.url + "auth/logout");
      expect(req.request.method).toBe("POST");
      // the login page asks auth/me again, so wait until the server ended the session
      expect(router.navigate).not.toHaveBeenCalled();
      req.flush(null, { status: 204, statusText: "No Content" });

      expect(service.state.authenticated).toBeFalse();
      expect(service.state.csrfToken).toBeNull();
      expect(service.state.mode).toBe("session");
      expect(router.navigate).toHaveBeenCalledWith(["login"]);
    });

    it("sets up the first admin via POST auth/setup", async () => {
      const result = firstValueFrom(service.setup("tok", "admin", "a-long-password"));

      const req = http.expectOne(environment.url + "auth/setup");
      expect(req.request.method).toBe("POST");
      expect(req.request.body).toEqual({ token: "tok", username: "admin", password: "a-long-password" });
      req.flush(me({ user: "admin" }));

      const state = await result;
      expect(state.authenticated).toBeTrue();
      expect(state.setupRequired).toBeFalse();
      expect(state.user).toBe("admin");
    });

    it("asks for a second factor when the password is right and the user has TOTP", async () => {
      const result = firstValueFrom(service.login("alice", "a-long-password"));
      http.expectOne(environment.url + "auth/login").flush({
        mode: "session",
        authenticated: false,
        setupRequired: false,
        mfaRequired: true,
        pendingToken: "pending-1",
      });

      const outcome = await result;
      expect(isMfaChallenge(outcome)).toBeTrue();
      expect((outcome as MfaChallenge).pendingToken).toBe("pending-1");
      expect(service.state.authenticated).toBeFalse();
    });

    it("finishes the login with a TOTP code via POST auth/login/totp", async () => {
      const result = firstValueFrom(service.loginSecondFactor("pending-1", { code: "123456" }));

      const req = http.expectOne(environment.url + "auth/login/totp");
      expect(req.request.method).toBe("POST");
      expect(req.request.body).toEqual({ pendingToken: "pending-1", code: "123456" });
      req.flush(me({ totpEnabled: true, recoveryCodesLeft: 10 }));

      const state = await result;
      expect(state.authenticated).toBeTrue();
      expect(service.state.totpEnabled).toBeTrue();
      expect(service.state.recoveryCodesLeft).toBe(10);
    });

    it("finishes the login with a recovery code", async () => {
      const result = firstValueFrom(service.loginSecondFactor("pending-1", { recoveryCode: "abcd-efgh-ijkl" }));

      const req = http.expectOne(environment.url + "auth/login/totp");
      expect(req.request.body).toEqual({ pendingToken: "pending-1", recoveryCode: "abcd-efgh-ijkl" });
      req.flush(me({ totpEnabled: true, recoveryCodesLeft: 9 }));

      expect((await result).recoveryCodesLeft).toBe(9);
    });

    it("sets up, enables and disables TOTP for the own user", async () => {
      const setup = firstValueFrom(service.startTotpSetup());
      const setupReq = http.expectOne(environment.url + "auth/totp/setup");
      expect(setupReq.request.method).toBe("POST");
      setupReq.flush({
        secret: "JBSWY3DPEHPK3PXP",
        otpauthUri: "otpauth://totp/x",
        issuer: "WireMock",
        account: "alice",
      });
      expect((await setup).secret).toBe("JBSWY3DPEHPK3PXP");

      const enable = firstValueFrom(service.enableTotp("123456"));
      const enableReq = http.expectOne(environment.url + "auth/totp/enable");
      expect(enableReq.request.body).toEqual({ code: "123456" });
      enableReq.flush({ recoveryCodes: ["a", "b"] });
      expect(await enable).toEqual(["a", "b"]);

      const disable = firstValueFrom(service.disableTotp("a-long-password"), { defaultValue: undefined });
      const disableReq = http.expectOne(environment.url + "auth/totp/disable");
      expect(disableReq.request.body).toEqual({ password: "a-long-password" });
      disableReq.flush(null, { status: 204, statusText: "No Content" });
      await disable;

      const renew = firstValueFrom(service.renewRecoveryCodes("a-long-password"));
      const renewReq = http.expectOne(environment.url + "auth/totp/recovery-codes");
      expect(renewReq.request.method).toBe("POST");
      expect(renewReq.request.body).toEqual({ password: "a-long-password" });
      renewReq.flush({ recoveryCodes: ["c", "d"] });
      expect(await renew).toEqual(["c", "d"]);
    });

    it("changes the password via POST auth/password", async () => {
      const result = firstValueFrom(service.changePassword("old-password", "new-long-password"), {
        defaultValue: undefined,
      });

      const req = http.expectOne(environment.url + "auth/password");
      expect(req.request.method).toBe("POST");
      expect(req.request.body).toEqual({ currentPassword: "old-password", newPassword: "new-long-password" });
      req.flush(null, { status: 204, statusText: "No Content" });

      await result;
    });

    it("navigates to login even if the logout request fails", () => {
      service.logout();

      http.expectOne(environment.url + "auth/logout").error(new ProgressEvent("error"));

      expect(service.state.authenticated).toBeFalse();
      expect(router.navigate).toHaveBeenCalledWith(["login"]);
    });

    it("handles an expired session without calling the server", () => {
      service.handleUnauthorized();

      expect(service.state.authenticated).toBeFalse();
      expect(router.navigate).toHaveBeenCalledWith(["login"]);
    });
  });

  describe("basic mode", () => {
    beforeEach(async () => {
      await init(req => req.flush({}, { status: 401, statusText: "Unauthorized" }));
    });

    it("stores credentials only in sessionStorage", async () => {
      const state = (await firstValueFrom(service.login("bob", "secret"))) as AuthState;

      expect(state.authenticated).toBeTrue();
      expect(service.basicCredentials()).toEqual({ username: "bob", password: "secret" });
      expect(sessionStorage.getItem("password")).toBe("secret");
      expect(localStorage.getItem("password")).toBeNull();
    });

    it("forgets credentials on logout without calling the server", async () => {
      await firstValueFrom(service.login("bob", "secret"));

      service.logout();

      expect(service.basicCredentials()).toBeNull();
      expect(service.state.authenticated).toBeFalse();
      expect(router.navigate).toHaveBeenCalledWith(["login"]);
    });

    it("forgets credentials when the server rejects them", async () => {
      await firstValueFrom(service.login("bob", "wrong"));

      service.handleUnauthorized();

      expect(service.basicCredentials()).toBeNull();
    });
  });

  it("cannot log out without authentication", async () => {
    await init(req => req.flush({}, { status: 404, statusText: "Not Found" }));

    expect(service.canLogout()).toBeFalse();
  });
});
