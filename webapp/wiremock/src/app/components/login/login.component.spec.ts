import { ComponentFixture, TestBed } from "@angular/core/testing";
import { provideHttpClient, withXhr } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { provideRouter, Router } from "@angular/router";

import { FaIconLibrary } from "@fortawesome/angular-fontawesome";
import { fas } from "@fortawesome/free-solid-svg-icons";

import { LoginComponent } from "./login.component";
import { MeResponse } from "../../services/login.service";
import { PasskeyService } from "../../services/passkey.service";
import { fakeAssertion, settle } from "../../testing/passkeys";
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

    TestBed.inject(FaIconLibrary).addIconPacks(fas);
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

  /** Renders and runs what waits for the next rendering, e.g. the focus. */
  const render = () => {
    fixture.detectChanges();
    TestBed.tick();
  };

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

  it("lets password managers fill the form and starts in the username", () => {
    http.expectOne(ME).flush(me());
    render();

    const username = fixture.nativeElement.querySelector("#username") as HTMLInputElement;
    expect(username.autocomplete).toBe("username");
    expect(fixture.nativeElement.querySelector("#password").autocomplete).toBe("current-password");
    expect(document.activeElement).toBe(username);
  });

  it("submits with the button enabled, so a value filled by the browser counts", () => {
    http.expectOne(ME).flush(me());
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector("button[type=submit]").disabled).toBeFalse();
  });

  it("announces the error and goes back to the password", () => {
    http.expectOne(ME).flush(me());
    render();
    component.username = "alice";
    component.password = "wrong";

    component.login();
    http.expectOne(environment.url + "auth/login").flush({}, { status: 401, statusText: "Unauthorized" });
    render();

    expect(fixture.nativeElement.querySelector("#wmLoginError").getAttribute("role")).toBe("alert");
    expect(document.activeElement).toBe(fixture.nativeElement.querySelector("#password"));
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
      render();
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

    it("moves the focus to the code, then to the recovery code", () => {
      expect(el("#totpCode")?.autocomplete).toBe("one-time-code");
      expect(document.activeElement).toBe(el("#totpCode"));

      component.toggleRecoveryCode();
      render();

      expect(document.activeElement).toBe(el("#recoveryCode"));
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

  describe("passkey login", () => {
    const OPTIONS = environment.url + "auth/login/passkey/options";
    const LOGIN = environment.url + "auth/login/passkey";

    const button = (): HTMLButtonElement | null =>
      (fixture.nativeElement as HTMLElement).querySelector("#wmPasskeyLogin");

    const clickAndGetOptions = async () => {
      button()?.click();
      http
        .expectOne(OPTIONS)
        .flush({ challenge: "AQ", rpId: "localhost", timeout: 300000, userVerification: "required" });
      await settle();
    };

    it("is offered when a user has a passkey, but does not start by itself", async () => {
      const get = spyOn(navigator.credentials, "get");
      http.expectOne(ME).flush(me({ passkeyLogin: true }));
      render();
      await settle();

      expect(button()?.textContent?.trim()).toBe("Use passkey");
      expect(button()?.querySelector("svg[data-icon=fingerprint]")).not.toBeNull();
      expect(button()?.type).toBe("button");
      expect(get).not.toHaveBeenCalled();
    });

    it("is not offered without a passkey, also by older servers", () => {
      http.expectOne(ME).flush(me());
      render();

      expect(button()).toBeNull();
    });

    it("is not offered where the browser can not do it", () => {
      spyOn(TestBed.inject(PasskeyService), "worksHere").and.returnValue(false);
      http.expectOne(ME).flush(me({ passkeyLogin: true }));
      render();

      expect(button()).toBeNull();
    });

    it("is not offered in basic mode", () => {
      http.expectOne(ME).flush({ passkeyLogin: true }, { status: 401, statusText: "Unauthorized" });
      render();

      expect(button()).toBeNull();
    });

    it("logs in and navigates to the mappings", async () => {
      spyOn(navigator.credentials, "get").and.resolveTo(fakeAssertion());
      http.expectOne(ME).flush(me({ passkeyLogin: true }));
      render();

      await clickAndGetOptions();
      http.expectOne(LOGIN).flush(me({ authenticated: true, user: "alice", role: "ADMIN" }));

      expect(router.navigate).toHaveBeenCalledWith(["mappings"]);
    });

    for (const name of ["NotAllowedError", "AbortError"]) {
      it(`shows no error after a cancel in the browser (${name}) and can start again`, async () => {
        spyOn(navigator.credentials, "get").and.rejectWith(new DOMException("", name));
        http.expectOne(ME).flush(me({ passkeyLogin: true }));
        render();

        button()?.click();
        fixture.detectChanges();
        expect(button()?.disabled).toBeTrue();
        http.expectOne(OPTIONS).flush({ challenge: "AQ" });
        await settle();
        render();

        expect(fixture.nativeElement.querySelector("#wmLoginError")).toBeNull();
        expect(button()?.disabled).toBeFalse();
        expect(document.activeElement).toBe(button());
        expect(router.navigate).not.toHaveBeenCalled();
      });
    }

    it("shows the error of the server", async () => {
      spyOn(navigator.credentials, "get").and.resolveTo(fakeAssertion());
      http.expectOne(ME).flush(me({ passkeyLogin: true }));
      render();

      await clickAndGetOptions();
      http
        .expectOne(LOGIN)
        .flush({ errors: [{ code: 401, title: "Passkey not accepted" }] }, { status: 401, statusText: "Unauthorized" });
      render();

      expect(fixture.nativeElement.querySelector("#wmLoginError").textContent).toBe("Passkey not accepted");
      expect(button()?.disabled).toBeFalse();
      expect(router.navigate).not.toHaveBeenCalled();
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
