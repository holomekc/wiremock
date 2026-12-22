import { ComponentFixture, TestBed } from "@angular/core/testing";

import { HomeComponent } from "./home.component";
import { WiremockTestingModule } from "../../testing/wiremock-testing.module";
import { AuthState, LoginService } from "../../services/login.service";

describe("HomeComponent", () => {
  let component: HomeComponent;
  let fixture: ComponentFixture<HomeComponent>;
  let loginService: LoginService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [WiremockTestingModule],
    }).compileComponents();
  });

  beforeEach(() => {
    loginService = TestBed.inject(LoginService);
    fixture = TestBed.createComponent(HomeComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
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
    fixture.detectChanges();
  };

  const menu = (): HTMLElement => {
    return fixture.nativeElement as HTMLElement;
  };

  it("should create", () => {
    expect(component).toBeTruthy();
  });

  it("shows the logged in user, role, change password and logout in session mode", () => {
    setState({ role: "READ_ONLY" });

    expect(menu().querySelector("#wmCurrentUser")?.textContent).toContain("alice");
    expect(menu().querySelector("#wmCurrentUser")?.textContent).toContain("Read-only");
    expect(menu().querySelector("#wmChangePassword")).not.toBeNull();
    expect(menu().querySelector("#wmLogout")).not.toBeNull();
    expect(menu().querySelector("#wmUsersAndTokens")).toBeNull();
  });

  it("links admins to users and tokens", () => {
    setState({ role: "ADMIN" });

    expect(menu().querySelector("#wmUsersAndTokens")).not.toBeNull();
  });

  it("disables reset, recording, snapshot and shutdown for read-only users", () => {
    setState({ role: "READ_ONLY" });

    const writeActions = Array.from(menu().querySelectorAll<HTMLButtonElement>("button[wmWriteAction]"));
    expect(writeActions.map(b => b.textContent?.trim())).toEqual([
      "Reset all",
      "Start recording",
      "Stop recording",
      "Snapshot",
      "Shutdown",
    ]);
    expect(writeActions.every(b => b.disabled)).toBeTrue();
  });

  it("hides account entries when the server has no authentication", () => {
    setState({ mode: "none", user: null, role: null, csrfToken: null });

    expect(menu().querySelector("#wmCurrentUser")).toBeNull();
    expect(menu().querySelector("#wmChangePassword")).toBeNull();
    expect(menu().querySelector("#wmLogout")).toBeNull();
  });

  it("offers logout but no password change in basic mode", () => {
    setState({ mode: "basic", user: "bob", role: null, csrfToken: null });

    expect(menu().querySelector("#wmCurrentUser")?.textContent).toContain("bob");
    expect(menu().querySelector("#wmChangePassword")).toBeNull();
    expect(menu().querySelector("#wmLogout")).not.toBeNull();
  });
});
