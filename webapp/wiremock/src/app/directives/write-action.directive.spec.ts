import { Component, ChangeDetectionStrategy } from "@angular/core";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { provideHttpClient, withXhr } from "@angular/common/http";
import { provideHttpClientTesting } from "@angular/common/http/testing";
import { provideRouter } from "@angular/router";

import { WriteActionDirective } from "./write-action.directive";
import { AuthState, LoginService, Role } from "../services/login.service";

@Component({
  imports: [WriteActionDirective],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <button id="plain" type="button" wmWriteAction (click)="clicked = clicked + 1">Delete</button>
    <button id="conditional" type="button" wmWriteAction [disabled]="noSelection">Remove</button>
    <a id="link" wmWriteAction (click)="clicked = clicked + 1">Upload</a>
    <button id="hidden" type="button" wmWriteAction wmWriteActionMode="hide">Reset</button>
  `,
})
class HostComponent {
  noSelection = false;
  clicked = 0;
}

describe("WriteActionDirective", () => {
  let fixture: ComponentFixture<HostComponent>;
  let loginService: LoginService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [provideHttpClient(withXhr()), provideHttpClientTesting(), provideRouter([])],
    }).compileComponents();
    loginService = TestBed.inject(LoginService);
  });

  const create = (state: Partial<AuthState>) => {
    loginService.state$.next({
      mode: "session",
      authenticated: true,
      setupRequired: false,
      user: "alice",
      role: "ADMIN",
      csrfToken: "csrf",
      ...state,
    });
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
  };

  const el = <T extends HTMLElement>(id: string): T => {
    return fixture.nativeElement.querySelector("#" + id) as T;
  };

  const role = (r: Role): Partial<AuthState> => {
    return { role: r };
  };

  describe("READ_ONLY", () => {
    beforeEach(() => create(role("READ_ONLY")));

    it("disables buttons", () => {
      expect(el<HTMLButtonElement>("plain").disabled).toBeTrue();
      expect(el("plain").classList).toContain("wm-read-only");
      expect(el("plain").getAttribute("title")).toContain("read-only");
    });

    it("keeps buttons disabled when their own [disabled] binding changes", () => {
      fixture.componentInstance.noSelection = true;
      fixture.detectChanges();
      fixture.componentInstance.noSelection = false;
      fixture.detectChanges();

      expect(el<HTMLButtonElement>("conditional").disabled).toBeTrue();
    });

    it("disables other elements and swallows their clicks", () => {
      el("link").click();

      expect(el("link").classList).toContain("disabled");
      expect(el("link").getAttribute("aria-disabled")).toBe("true");
      expect(fixture.componentInstance.clicked).toBe(0);
    });

    it("hides elements in hide mode", () => {
      expect(el("hidden").classList).toContain("d-none");
    });
  });

  describe("ADMIN", () => {
    beforeEach(() => create(role("ADMIN")));

    it("keeps write actions active", () => {
      el("plain").click();
      el("link").click();

      expect(el<HTMLButtonElement>("plain").disabled).toBeFalse();
      expect(el("plain").classList).not.toContain("wm-read-only");
      expect(el("link").classList).not.toContain("disabled");
      expect(el("hidden").classList).not.toContain("d-none");
      expect(fixture.componentInstance.clicked).toBe(2);
    });

    it("does not interfere with the own [disabled] binding", () => {
      fixture.componentInstance.noSelection = true;
      fixture.detectChanges();
      expect(el<HTMLButtonElement>("conditional").disabled).toBeTrue();

      fixture.componentInstance.noSelection = false;
      fixture.detectChanges();
      expect(el<HTMLButtonElement>("conditional").disabled).toBeFalse();
    });
  });

  it("keeps write actions active without authentication", () => {
    create({ mode: "none", role: null, user: null, csrfToken: null });

    expect(el<HTMLButtonElement>("plain").disabled).toBeFalse();
  });
});
