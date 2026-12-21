import { TestBed } from "@angular/core/testing";
import { provideHttpClient, withXhr } from "@angular/common/http";
import { provideHttpClientTesting } from "@angular/common/http/testing";
import {
  ActivatedRouteSnapshot,
  CanActivateFn,
  provideRouter,
  Router,
  RouterStateSnapshot,
  UrlTree,
} from "@angular/router";

import { adminGuard, authGuard, sessionGuard } from "./auth.guard";
import { AuthState, LoginService } from "../services/login.service";

describe("auth guards", () => {
  let loginService: LoginService;
  let router: Router;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(withXhr()), provideHttpClientTesting(), provideRouter([])],
    });
    loginService = TestBed.inject(LoginService);
    router = TestBed.inject(Router);
  });

  const setState = (state: Partial<AuthState>) => {
    loginService.state$.next({
      mode: "session",
      authenticated: true,
      setupRequired: false,
      user: "alice",
      role: "ADMIN",
      csrfToken: "csrf",
      ...state,
    });
  };

  const run = (guard: CanActivateFn): boolean | UrlTree => {
    return TestBed.runInInjectionContext(() => guard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot)) as
      boolean | UrlTree;
  };

  const redirect = (result: boolean | UrlTree): string => {
    expect(result).toBeInstanceOf(UrlTree);
    return router.serializeUrl(result as UrlTree);
  };

  describe("authGuard", () => {
    it("lets logged in session users through", () => {
      setState({});
      expect(run(authGuard)).toBeTrue();
    });

    it("sends logged out session users to the login page", () => {
      setState({ authenticated: false, user: null, role: null, csrfToken: null });
      expect(redirect(run(authGuard))).toBe("/login");
    });

    it("sends users to the login page (with the setup hint) while setup is required", () => {
      setState({ authenticated: false, setupRequired: true, user: null, role: null, csrfToken: null });
      expect(redirect(run(authGuard))).toBe("/login");
    });

    it("sends basic mode users without credentials to the login page", () => {
      setState({ mode: "basic", authenticated: false, user: null, role: null, csrfToken: null });
      expect(redirect(run(authGuard))).toBe("/login");
    });

    it("lets basic mode users with credentials through", () => {
      setState({ mode: "basic", role: null, csrfToken: null });
      expect(run(authGuard)).toBeTrue();
    });

    it("lets everybody through when the server has no authentication", () => {
      setState({ mode: "none", role: null, csrfToken: null });
      expect(run(authGuard)).toBeTrue();
    });
  });

  describe("adminGuard", () => {
    it("lets admins through", () => {
      setState({});
      expect(run(adminGuard)).toBeTrue();
    });

    it("sends read-only users to the mappings", () => {
      setState({ role: "READ_ONLY" });
      expect(redirect(run(adminGuard))).toBe("/mappings");
    });

    it("sends users of other modes to the mappings", () => {
      setState({ mode: "none", role: null });
      expect(redirect(run(adminGuard))).toBe("/mappings");
    });
  });

  describe("sessionGuard", () => {
    it("lets read-only session users through", () => {
      setState({ role: "READ_ONLY" });
      expect(run(sessionGuard)).toBeTrue();
    });

    it("sends users of other modes to the mappings", () => {
      setState({ mode: "basic", role: null });
      expect(redirect(run(sessionGuard))).toBe("/mappings");
    });
  });
});
