import { ComponentFixture, TestBed } from "@angular/core/testing";
import { provideHttpClient, withXhr } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { ActivatedRoute, provideRouter, Router } from "@angular/router";
import { Location } from "@angular/common";

import { SetupComponent } from "./setup.component";
import { AuthMode, LoginService, MeResponse } from "../../services/login.service";
import { environment } from "../../../environments/environment";

const SETUP = environment.url + "auth/setup";

const me = (overrides: Partial<MeResponse> = {}): MeResponse => {
  return {
    mode: "session",
    authenticated: true,
    setupRequired: false,
    user: "admin",
    role: "ADMIN",
    csrfToken: "csrf",
    ...overrides,
  };
};

describe("SetupComponent", () => {
  let fixture: ComponentFixture<SetupComponent>;
  let component: SetupComponent;
  let http: HttpTestingController;
  let router: Router;
  let location: jasmine.SpyObj<Location>;

  const create = async (fragment: string | null, mode: AuthMode = "session") => {
    location = jasmine.createSpyObj<Location>("Location", ["replaceState"]);
    await TestBed.configureTestingModule({
      imports: [SetupComponent],
      providers: [
        provideHttpClient(withXhr()),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { fragment } } },
        { provide: Location, useValue: location },
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    spyOn(router, "navigate").and.resolveTo(true);
    const loginService = TestBed.inject(LoginService);
    loginService.state$.next({ ...loginService.state, mode });
    fixture = TestBed.createComponent(SetupComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  };

  afterEach(() => http.verify());

  const text = (): string => {
    return (fixture.nativeElement as HTMLElement).textContent ?? "";
  };

  const fill = (username: string, password: string, repeat = password) => {
    component.username = username;
    component.password = password;
    component.passwordRepeat = repeat;
  };

  it("reads the token from the URL fragment and removes it from the address bar", async () => {
    await create("token=abc123");

    expect(component.token).toBe("abc123");
    expect(location.replaceState).toHaveBeenCalledWith("/setup");
  });

  it("creates the first admin and continues to the mappings", async () => {
    await create("token=abc123");
    fill("admin", "a-long-password");

    component.submit();
    const req = http.expectOne(SETUP);
    expect(req.request.method).toBe("POST");
    expect(req.request.body).toEqual({ token: "abc123", username: "admin", password: "a-long-password" });
    req.flush(me());

    expect(router.navigate).toHaveBeenCalledWith(["mappings"]);
  });

  it("shows a hint when the fragment has no token", async () => {
    await create(null);

    expect(component.token).toBeNull();
    expect(fixture.nativeElement.querySelector("form")).toBeNull();
    expect(text()).toContain("token");
  });

  for (const mode of ["none", "basic"] as const) {
    it(`leaves the page in mode ${mode}, there is nothing to set up`, async () => {
      await create("token=abc123", mode);

      expect(router.navigate).toHaveBeenCalledWith(["mappings"]);
    });
  }

  it("does not send a user name the server refuses", async () => {
    await create("token=abc123");
    fill("ad min", "a-long-password");

    component.submit();

    http.expectNone(SETUP);
    expect(component.error).toContain("Only letters");
  });

  it("does not send mismatching passwords", async () => {
    await create("token=abc123");
    fill("admin", "a-long-password", "another-password");

    component.submit();

    http.expectNone(SETUP);
    expect(component.error).toContain("match");
  });

  it("does not send too short passwords", async () => {
    await create("token=abc123");
    fill("admin", "short");

    component.submit();

    http.expectNone(SETUP);
    expect(component.error).toContain("12");
  });

  it("explains an invalid or expired token", async () => {
    await create("token=abc123");
    fill("admin", "a-long-password");

    component.submit();
    http
      .expectOne(SETUP)
      .flush({ errors: [{ code: 403, title: "Forbidden" }] }, { status: 403, statusText: "Forbidden" });
    fixture.detectChanges();

    expect(router.navigate).not.toHaveBeenCalled();
    expect(text()).toContain("invalid or expired");
  });

  it("points to the login page when users already exist", async () => {
    await create("token=abc123");
    fill("admin", "a-long-password");

    component.submit();
    http
      .expectOne(SETUP)
      .flush({ errors: [{ code: 409, title: "Conflict" }] }, { status: 409, statusText: "Conflict" });
    fixture.detectChanges();

    expect(text()).toContain("already");
  });
});
