import { ComponentFixture, TestBed } from "@angular/core/testing";
import { provideHttpClient, withXhr } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { provideRouter } from "@angular/router";

import { ChangePasswordComponent } from "./change-password.component";
import { LoginService } from "../../services/login.service";
import { environment } from "../../../environments/environment";

const PASSWORD = environment.url + "auth/password";

describe("ChangePasswordComponent", () => {
  let fixture: ComponentFixture<ChangePasswordComponent>;
  let component: ChangePasswordComponent;
  let http: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ChangePasswordComponent],
      providers: [provideHttpClient(withXhr()), provideHttpClientTesting(), provideRouter([])],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ChangePasswordComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    http.expectOne(environment.url + "auth/passkeys").flush({ passkeys: [] });
  });

  afterEach(() => http.verify());

  const fill = (current: string, password: string, repeat = password) => {
    component.currentPassword = current;
    component.newPassword = password;
    component.newPasswordRepeat = repeat;
  };

  it("changes the password and clears the form", () => {
    fill("old-password", "new-long-password");

    component.submit();
    const req = http.expectOne(PASSWORD);
    expect(req.request.body).toEqual({ currentPassword: "old-password", newPassword: "new-long-password" });
    req.flush(null, { status: 204, statusText: "No Content" });

    expect(component.success).toBeTrue();
    expect(component.currentPassword).toBe("");
    expect(component.newPassword).toBe("");
  });

  it("does not send a mismatching repetition", () => {
    fill("old-password", "new-long-password", "other-long-password");

    component.submit();

    http.expectNone(PASSWORD);
    expect(component.error).toContain("match");
  });

  it("tells password managers whose password changes", () => {
    TestBed.inject(LoginService).state$.next({ ...TestBed.inject(LoginService).state, user: "alice" });
    fixture.detectChanges();

    const field = (name: string) =>
      (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>(`input[autocomplete="${name}"]`);
    expect(field("username")?.value).toBe("alice");
    expect(field("current-password")).not.toBeNull();
    expect(field("new-password")).not.toBeNull();
  });

  it("has the passkeys below the authenticator app", () => {
    const section = (fixture.nativeElement as HTMLElement).querySelector("wm-two-factor")?.parentElement;
    expect(section?.querySelector("wm-two-factor + wm-passkeys")).not.toBeNull();
  });

  it("shows when the current password is wrong", () => {
    fill("wrong-password", "new-long-password");

    component.submit();
    http.expectOne(PASSWORD).flush({}, { status: 403, statusText: "Forbidden" });

    expect(component.success).toBeFalse();
    expect(component.error).toContain("Current password");
  });
});
