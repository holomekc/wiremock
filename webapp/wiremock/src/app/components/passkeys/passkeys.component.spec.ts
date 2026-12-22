import { ComponentFixture, TestBed } from "@angular/core/testing";
import { provideHttpClient, withXhr } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { provideRouter } from "@angular/router";
import { EMPTY, of } from "rxjs";

import { PasskeysComponent } from "./passkeys.component";
import { ConfirmDialogComponent } from "../../dialogs/confirm-dialog/confirm-dialog.component";
import { LoginService } from "../../services/login.service";
import { deviceName, Passkey, PasskeyService } from "../../services/passkey.service";
import { fakeAttestation, passkeyOptions, settle } from "../../testing/passkeys";
import { environment } from "../../../environments/environment";

const PASSKEYS = environment.url + "auth/passkeys";
const PASSWORD = "a-long-password";

const IPAD: Passkey = { id: "p1", name: "iPad", createdAt: "2026-12-20T10:00:00Z", lastUsedAt: null };
const PC: Passkey = { ...IPAD, id: "p2", name: "PC", lastUsedAt: "2026-12-22T09:30:00Z" };

describe("PasskeysComponent", () => {
  let fixture: ComponentFixture<PasskeysComponent>;
  let http: HttpTestingController;
  let createCredential: jasmine.Spy;

  beforeEach(async () => {
    createCredential = spyOn(navigator.credentials, "create").and.resolveTo(fakeAttestation());
    await TestBed.configureTestingModule({
      imports: [PasskeysComponent],
      providers: [provideHttpClient(withXhr()), provideHttpClientTesting(), provideRouter([])],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    TestBed.inject(LoginService).state$.next({
      mode: "session",
      authenticated: true,
      setupRequired: false,
      user: "alice",
      role: "READ_ONLY",
      csrfToken: "csrf",
    });
  });

  afterEach(() => http.verify());

  const el = <T extends HTMLElement>(selector: string): T | null =>
    (fixture.nativeElement as HTMLElement).querySelector<T>(selector);
  const text = (): string => (fixture.nativeElement as HTMLElement).textContent ?? "";
  const error = (): string | undefined => el("[role=alert]")?.textContent?.trim();

  /** Renders and runs what waits for the next rendering, e.g. the focus. */
  const render = async () => {
    fixture.detectChanges();
    await settle();
    fixture.detectChanges();
    TestBed.tick();
  };

  const flushList = async (passkeys: Passkey[]) => {
    http.expectOne(r => r.method === "GET" && r.url === PASSKEYS).flush({ passkeys });
    await render();
  };

  const create = async (passkeys: Passkey[] = []) => {
    fixture = TestBed.createComponent(PasskeysComponent);
    fixture.detectChanges();
    await flushList(passkeys);
  };

  const enter = (selector: string, value: string) => {
    const input = el<HTMLInputElement>(selector)!;
    input.value = value;
    input.dispatchEvent(new Event("input"));
  };

  const openForm = async () => {
    el("#wmPasskeyAdd")?.click();
    await render();
  };

  const submit = async () => {
    enter("#wmPasskeyPassword", PASSWORD);
    el("#wmNewPasskey button[type=submit]")?.click();
    fixture.detectChanges();
  };

  const submitAndGetOptions = async () => {
    await submit();
    http.expectOne(PASSKEYS + "/options").flush(passkeyOptions());
    await render();
  };

  it("shows None without a passkey", async () => {
    await create();

    expect(text()).toContain("None");
    expect(el(".wm-passkey-row")).toBeNull();
    expect(el<HTMLButtonElement>("#wmPasskeyAdd")?.disabled).toBeFalse();
  });

  it("lists the passkeys with their last use", async () => {
    await create([IPAD, PC]);

    const rows = (fixture.nativeElement as HTMLElement).querySelectorAll(".wm-passkey-row");
    expect(rows.length).toBe(2);
    expect(rows[0].textContent).toContain("iPad");
    expect(rows[0].querySelector(".wm-passkey-used")?.textContent?.trim()).toBe("Never used");
    expect(rows[1].querySelector(".wm-passkey-used")?.textContent?.trim()).toMatch(/^Last used 22 Dec 2026, \d\d:30$/);
    expect(text()).not.toContain("None");
  });

  it("shows when the list can not be loaded", async () => {
    fixture = TestBed.createComponent(PasskeysComponent);
    fixture.detectChanges();
    http.expectOne(PASSKEYS).flush({}, { status: 500, statusText: "Server Error" });
    fixture.detectChanges();

    expect(error()).toBe("500 Server Error");
    expect(text()).not.toContain("None");
  });

  it("asks for name and password after a click on Add", async () => {
    await create();
    expect(el("#wmNewPasskey")).toBeNull();

    await openForm();

    const name = el<HTMLInputElement>("#wmPasskeyName")!;
    expect(name.value).toBe(deviceName(navigator.userAgent, navigator.maxTouchPoints));
    expect(name.maxLength).toBe(100);
    expect(document.activeElement).toBe(name);
    expect(el<HTMLInputElement>("#wmPasskeyPassword")?.autocomplete).toBe("current-password");
    expect(el<HTMLInputElement>("input[autocomplete=username]")?.value).toBe("alice");
  });

  it("creates a passkey, reloads the list and closes the form", async () => {
    await create();
    await openForm();
    enter("#wmPasskeyName", " My iPad ");

    await submit();
    expect(el<HTMLButtonElement>("#wmPasskeySave")?.disabled).toBeTrue();
    expect(el<HTMLButtonElement>("#wmPasskeyCancel")?.disabled).toBeTrue();
    const options = http.expectOne(PASSKEYS + "/options");
    expect(options.request.body).toEqual({ password: PASSWORD });
    options.flush(passkeyOptions());
    await render();
    const save = http.expectOne(r => r.method === "POST" && r.url === PASSKEYS);
    expect(save.request.body.name).toBe("My iPad");
    save.flush(IPAD, { status: 201, statusText: "Created" });
    await flushList([IPAD]);

    expect(el("#wmNewPasskey")).toBeNull();
    expect(text()).toContain("iPad");
    expect(document.activeElement).toBe(el("#wmPasskeyAdd"));
    await openForm();
    expect(el<HTMLInputElement>("#wmPasskeyPassword")?.value).toBe("");
  });

  it("closes the form with Cancel", async () => {
    await create();
    await openForm();
    enter("#wmPasskeyPassword", PASSWORD);

    el("#wmPasskeyCancel")?.click();
    await render();

    expect(el("#wmNewPasskey")).toBeNull();
    expect(document.activeElement).toBe(el("#wmPasskeyAdd"));
    await openForm();
    expect(el<HTMLInputElement>("#wmPasskeyPassword")?.value).toBe("");
  });

  it("keeps the form without an error after a cancel in the browser", async () => {
    createCredential.and.rejectWith(new DOMException("", "NotAllowedError"));
    await create();
    await openForm();

    await submitAndGetOptions();

    expect(error()).toBeUndefined();
    expect(el<HTMLInputElement>("#wmPasskeyPassword")?.value).toBe(PASSWORD);
    expect(el<HTMLButtonElement>("#wmNewPasskey button[type=submit]")?.disabled).toBeFalse();
  });

  it("tells when the device has a passkey already", async () => {
    createCredential.and.rejectWith(new DOMException("", "InvalidStateError"));
    await create();
    await openForm();

    await submitAndGetOptions();

    expect(error()).toBe("This device already has a passkey");
  });

  it("tells when the browser gives no public key", async () => {
    createCredential.and.resolveTo(fakeAttestation({ getPublicKey: undefined }));
    await create();
    await openForm();

    await submitAndGetOptions();

    expect(error()).toBe("This browser cannot add passkeys here");
  });

  it("goes back to the password when it is wrong", async () => {
    await create();
    await openForm();

    await submit();
    http
      .expectOne(PASSKEYS + "/options")
      .flush({ errors: [{ code: 403, title: "Password is wrong" }] }, { status: 403, statusText: "Forbidden" });
    await render();

    expect(error()).toBe("Password is wrong");
    expect(createCredential).not.toHaveBeenCalled();
    const password = el<HTMLInputElement>("#wmPasskeyPassword");
    expect(password?.value).toBe("");
    expect(document.activeElement).toBe(password);
  });

  it("shows why the server refuses the passkey", async () => {
    await create();
    await openForm();
    await submitAndGetOptions();
    http
      .expectOne(r => r.method === "POST" && r.url === PASSKEYS)
      .flush({ errors: [{ code: 409, title: "Passkey exists already" }] }, { status: 409, statusText: "Conflict" });
    await render();

    expect(error()).toBe("Passkey exists already");
    expect(el<HTMLInputElement>("#wmPasskeyPassword")?.value).toBe(PASSWORD);
  });

  it("removes a passkey after confirmation", async () => {
    const open = spyOn(ConfirmDialogComponent, "open").and.returnValue(EMPTY);
    await create([IPAD, PC]);
    const remove = el(".wm-passkey-row .wm-remove-passkey");
    expect(remove?.getAttribute("aria-label")).toBe("Remove iPad");

    remove?.click();
    expect(open.calls.mostRecent().args[1]).toEqual(
      jasmine.objectContaining({ message: jasmine.stringContaining("iPad"), confirmLabel: "Remove" })
    );
    http.expectNone(r => r.method === "DELETE");

    open.and.returnValue(of(undefined));
    remove?.click();
    http
      .expectOne(r => r.method === "DELETE" && r.url === PASSKEYS + "/p1")
      .flush(null, { status: 204, statusText: "No Content" });
    await flushList([PC]);
    expect(text()).not.toContain("iPad");
    expect(document.activeElement).toBe(el("#wmPasskeyAdd"));
  });

  it("shows when a passkey can not be removed", async () => {
    spyOn(ConfirmDialogComponent, "open").and.returnValue(of(undefined));
    await create([IPAD]);

    el(".wm-remove-passkey")?.click();
    http
      .expectOne(r => r.method === "DELETE")
      .flush({ errors: [{ code: 404, title: "Passkey not found" }] }, { status: 404, statusText: "Not Found" });
    fixture.detectChanges();

    expect(error()).toBe("Passkey not found");
  });

  it("only removes where passkeys do not work", async () => {
    spyOn(TestBed.inject(PasskeyService), "worksHere").and.returnValue(false);
    await create([IPAD]);

    expect(el<HTMLButtonElement>("#wmPasskeyAdd")?.disabled).toBeTrue();
    expect(text()).toContain("Needs HTTPS and a host name");
    expect(el<HTMLButtonElement>(".wm-remove-passkey")?.disabled).toBeFalse();
  });
});
