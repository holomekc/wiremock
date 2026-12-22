import { ComponentFixture, TestBed } from "@angular/core/testing";

import { HomeComponent } from "./home.component";
import { WiremockTestingModule } from "../../testing/wiremock-testing.module";
import { AuthState, LoginService } from "../../services/login.service";
import { WiremockService } from "../../services/wiremock.service";
import { WebSocketService } from "../../services/web-socket.service";
import { AutoRefreshService } from "../../services/auto-refresh.service";
import { RecordingStatus } from "../../model/wiremock/recording-status";
import { NEVER, of, Subject } from "rxjs";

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
      "Start recording",
      "Snapshot",
      "Reset all",
      "Shut down",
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

  it("links to all pages", () => {
    const links = Array.from(menu().querySelectorAll<HTMLAnchorElement>("#wmNavigation a.wmNavItem"));

    expect(links.map(a => a.querySelector(".wmNavText")!.textContent!.trim())).toEqual([
      "Mappings",
      "Requests",
      "Files",
      "Scenarios",
    ]);
    expect(links.map(a => a.getAttribute("href"))).toEqual(["/mappings", "/requests", "/files", "/state"]);
  });

  it("offers auto, light and dark theme", () => {
    const buttons = Array.from(menu().querySelectorAll<HTMLButtonElement>("#wmThemeSwitcher button"));
    expect(buttons.map(b => b.textContent!.trim())).toEqual(["Auto", "Light", "Dark"]);

    buttons[2].click();
    fixture.detectChanges();

    expect(component.theme).toBe("dark");
    expect(buttons[2].getAttribute("aria-pressed")).toBe("true");
    buttons[0].click();
  });

  it("shows the recording and stops it on click", () => {
    expect(menu().querySelector("#wmRecordingIndicator")).toBeNull();
    const stop = spyOn(TestBed.inject(WiremockService), "stopRecording").and.returnValue(NEVER);

    component.currentRecordingStatus = RecordingStatus.Recording;
    fixture.detectChanges();
    menu().querySelector<HTMLButtonElement>("#wmRecordingIndicator")!.click();

    expect(stop).toHaveBeenCalledTimes(1);
    expect(menu().querySelector("#wmStartRecording")).toBeNull();
    expect(menu().querySelector("#wmStopRecording")).not.toBeNull();
  });

  it("does not let read-only users stop the recording", () => {
    const stop = spyOn(TestBed.inject(WiremockService), "stopRecording").and.returnValue(NEVER);
    component.currentRecordingStatus = RecordingStatus.Recording;
    setState({ role: "READ_ONLY" });

    const indicator = menu().querySelector<HTMLButtonElement>("#wmRecordingIndicator")!;
    indicator.click();

    expect(indicator.disabled).toBeTrue();
    expect(stop).not.toHaveBeenCalled();
  });

  it("remembers whether the navigation is collapsed", () => {
    localStorage.removeItem("wm.nav.collapsed");
    const nav = () => fixture.nativeElement.querySelector("#wmNavigation") as HTMLElement;
    const create = () => {
      fixture = TestBed.createComponent(HomeComponent);
      fixture.detectChanges();
    };
    create();
    const before = nav().classList.contains("wmCollapsed");

    nav().querySelector<HTMLButtonElement>("#wmToggleNavigation")!.click();
    fixture.detectChanges();
    expect(nav().classList.contains("wmCollapsed")).toBe(!before);

    create();
    expect(nav().classList.contains("wmCollapsed")).toBe(!before);
    localStorage.removeItem("wm.nav.collapsed");
  });

  describe("unmatched badge", () => {
    let events: Subject<MessageEvent>;
    let count: jasmine.Spy;
    const badge = () => menu().querySelector("#wmUnmatchedCount")?.textContent?.trim();

    beforeEach(() => {
      jasmine.clock().install();
      events = new Subject();
      spyOn(TestBed.inject(WebSocketService), "observe").and.callFake(key => (key === "unmatched" ? events : NEVER));
      count = spyOn(TestBed.inject(WiremockService), "getUnmatchedCount").and.returnValue(of(3));
      fixture = TestBed.createComponent(HomeComponent);
      fixture.detectChanges();
    });
    afterEach(() => jasmine.clock().uninstall());

    it("shows the number of unmatched requests", () => {
      expect(badge()).toBe("3");
    });

    it("follows new requests, at most once per second", () => {
      count.calls.reset();
      count.and.returnValue(of(150));
      for (let i = 0; i < 5; i++) {
        events.next({} as MessageEvent);
        jasmine.clock().tick(150);
      }
      jasmine.clock().tick(1000);
      fixture.detectChanges();

      expect(count).toHaveBeenCalledTimes(1);
      expect(badge()).toBe("99+");
    });

    it("stays when auto refresh is paused", () => {
      count.calls.reset();
      TestBed.inject(AutoRefreshService).setAutoRefresh(false);
      events.next({} as MessageEvent);
      jasmine.clock().tick(2000);

      expect(count).not.toHaveBeenCalled();
    });

    it("is hidden without unmatched requests", () => {
      count.and.returnValue(of(0));
      events.next({} as MessageEvent);
      jasmine.clock().tick(2000);
      fixture.detectChanges();

      expect(badge()).toBeUndefined();
    });
  });
});
