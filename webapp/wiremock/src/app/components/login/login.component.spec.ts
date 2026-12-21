import { ComponentFixture, TestBed } from "@angular/core/testing";
import { provideHttpClient, withXhr } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { provideRouter, Router } from "@angular/router";

import { LoginComponent } from "./login.component";
import { MeResponse } from "../../services/login.service";
import { environment } from "../../../environments/environment";

const ME = environment.url + "auth/me";

const me = (overrides: Partial<MeResponse> = {}): MeResponse => {
  return {
    mode: "session",
    authenticated: false,
    setupRequired: false,
    user: null,
    role: null,
    csrfToken: null,
    ...overrides,
  };
};

describe("LoginComponent", () => {
  let component: LoginComponent;
  let fixture: ComponentFixture<LoginComponent>;
  let http: HttpTestingController;
  let router: Router;

  beforeEach(async () => {
    sessionStorage.clear();
    await TestBed.configureTestingModule({
      imports: [LoginComponent],
      providers: [provideHttpClient(withXhr()), provideHttpClientTesting(), provideRouter([])],
    }).compileComponents();

    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    spyOn(router, "navigate").and.resolveTo(true);
    fixture = TestBed.createComponent(LoginComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    http.verify();
    sessionStorage.clear();
  });

  const text = (): string => {
    return (fixture.nativeElement as HTMLElement).textContent ?? "";
  };

  it("asks the server for the auth mode", () => {
    http.expectOne(ME).flush(me());
    fixture.detectChanges();

    expect(component).toBeTruthy();
    expect(fixture.nativeElement.querySelector("form")).not.toBeNull();
  });

  it("logs in and navigates to the mappings", () => {
    http.expectOne(ME).flush(me());
    component.username = "alice";
    component.password = "a-long-password";

    component.login();
    http.expectOne(environment.url + "auth/login").flush(me({ authenticated: true, user: "alice", role: "ADMIN" }));

    expect(router.navigate).toHaveBeenCalledWith(["mappings"]);
  });

  it("shows an error for wrong credentials", () => {
    http.expectOne(ME).flush(me());
    component.username = "alice";
    component.password = "wrong";

    component.login();
    http
      .expectOne(environment.url + "auth/login")
      .flush({ errors: [{ code: 401, title: "Invalid credentials" }] }, { status: 401, statusText: "Unauthorized" });
    fixture.detectChanges();

    expect(router.navigate).not.toHaveBeenCalled();
    expect(text()).toContain("Invalid username or password");
  });

  it("shows a rate limit error", () => {
    http.expectOne(ME).flush(me());

    component.login();
    http.expectOne(environment.url + "auth/login").flush({}, { status: 429, statusText: "Too Many Requests" });
    fixture.detectChanges();

    expect(text()).toContain("Too many");
  });

  describe("two-factor login", () => {
    const LOGIN_TOTP = environment.url + "auth/login/totp";

    beforeEach(() => {
      http.expectOne(ME).flush(me());
      component.username = "alice";
      component.password = "a-long-password";
      component.login();
      http
        .expectOne(environment.url + "auth/login")
        .flush({ mode: "session", authenticated: false, setupRequired: false, mfaRequired: true, pendingToken: "p-1" });
      fixture.detectChanges();
    });

    const el = (selector: string): HTMLInputElement | null =>
      (fixture.nativeElement as HTMLElement).querySelector(selector);

    it("asks for the code after the password and then logs in", () => {
      expect(router.navigate).not.toHaveBeenCalled();
      expect(el("#password")).toBeNull();
      expect(el("#totpCode")).not.toBeNull();
      expect(component.password).toBe("");

      component.code = "123 456";
      component.submitSecondFactor();
      const req = http.expectOne(LOGIN_TOTP);
      expect(req.request.body).toEqual({ pendingToken: "p-1", code: "123456" });
      req.flush(me({ authenticated: true, user: "alice", role: "ADMIN", totpEnabled: true }));

      expect(router.navigate).toHaveBeenCalledWith(["mappings"]);
    });

    it("accepts a recovery code instead", () => {
      component.toggleRecoveryCode();
      fixture.detectChanges();
      expect(el("#totpCode")).toBeNull();
      expect(el("#recoveryCode")).not.toBeNull();

      component.recoveryCode = "abcd-efgh-ijkl";
      component.submitSecondFactor();
      const req = http.expectOne(LOGIN_TOTP);
      expect(req.request.body).toEqual({ pendingToken: "p-1", recoveryCode: "abcd-efgh-ijkl" });
      req.flush(me({ authenticated: true, user: "alice", role: "ADMIN" }));

      expect(router.navigate).toHaveBeenCalledWith(["mappings"]);
    });

    it("stays on the second step after a wrong code", () => {
      component.code = "000000";
      component.submitSecondFactor();
      http
        .expectOne(LOGIN_TOTP)
        .flush({ errors: [{ code: 401, title: "Invalid code" }] }, { status: 401, statusText: "Unauthorized" });
      fixture.detectChanges();

      expect(text()).toContain("Invalid code");
      expect(el("#totpCode")).not.toBeNull();
      expect(component.code).toBe("");
    });

    it("starts over when the pending login expired", () => {
      component.code = "000000";
      component.submitSecondFactor();
      http
        .expectOne(LOGIN_TOTP)
        .flush(
          { errors: [{ code: 401, title: "Login expired, please log in again" }] },
          { status: 401, statusText: "Unauthorized" }
        );
      fixture.detectChanges();

      expect(el("#password")).not.toBeNull();
      expect(text()).toContain("Login expired");
    });

    it("goes back to the password", () => {
      component.cancelSecondFactor();
      fixture.detectChanges();

      expect(el("#password")).not.toBeNull();
      expect(el("#totpCode")).toBeNull();
    });
  });

  it("points to the setup link when no user exists yet", () => {
    http.expectOne(ME).flush(me({ setupRequired: true }));
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector("form")).toBeNull();
    expect(text()).toContain("setup#token=");
  });

  it("goes straight to the mappings when already logged in", () => {
    http.expectOne(ME).flush(me({ authenticated: true, user: "alice", role: "ADMIN", csrfToken: "c" }));

    expect(router.navigate).toHaveBeenCalledWith(["mappings"]);
  });

  it("goes straight to the mappings when the server has no authentication", () => {
    http.expectOne(ME).flush({}, { status: 404, statusText: "Not Found" });

    expect(router.navigate).toHaveBeenCalledWith(["mappings"]);
  });

  it("shows the form in basic mode", () => {
    http.expectOne(ME).flush({}, { status: 401, statusText: "Unauthorized" });
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector("form")).not.toBeNull();
    expect(text()).toContain("Basic");
  });
});
