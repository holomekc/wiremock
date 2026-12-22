import { ComponentFixture, TestBed } from "@angular/core/testing";
import { provideHttpClient, withXhr } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { provideRouter } from "@angular/router";

import { TwoFactorComponent } from "./two-factor.component";
import { AuthState, LoginService, MeResponse } from "../../services/login.service";
import { UtilService } from "../../services/util.service";
import { environment } from "../../../environments/environment";

const AUTH = environment.url + "auth/";
const CODES = ["aaaa-bbbb-cccc", "dddd-eeee-ffff"];

const me = (overrides: Partial<MeResponse> = {}): MeResponse => ({
  mode: "session",
  authenticated: true,
  setupRequired: false,
  user: "alice",
  role: "READ_ONLY",
  csrfToken: "csrf",
  ...overrides,
});

describe("TwoFactorComponent", () => {
  let fixture: ComponentFixture<TwoFactorComponent>;
  let component: TwoFactorComponent;
  let http: HttpTestingController;
  let loginService: LoginService;

  const create = (state: Partial<AuthState>) => {
    loginService.state$.next({
      mode: "session",
      authenticated: true,
      setupRequired: false,
      user: "alice",
      role: "READ_ONLY",
      csrfToken: "csrf",
      ...state,
    });
    fixture = TestBed.createComponent(TwoFactorComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TwoFactorComponent],
      providers: [provideHttpClient(withXhr()), provideHttpClientTesting(), provideRouter([])],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    loginService = TestBed.inject(LoginService);
  });

  afterEach(() => http.verify());

  const text = (): string => (fixture.nativeElement as HTMLElement).textContent ?? "";
  const el = (selector: string): HTMLElement | null => (fixture.nativeElement as HTMLElement).querySelector(selector);

  const startSetup = () => {
    component.startSetup();
    const req = http.expectOne(AUTH + "totp/setup");
    expect(req.request.method).toBe("POST");
    req.flush({
      secret: "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP",
      otpauthUri: "otpauth://totp/WireMock:alice?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP&issuer=WireMock",
      issuer: "WireMock",
      account: "alice",
    });
    fixture.detectChanges();
  };

  const enable = () => {
    component.code = "123 456";
    component.enable();
    const req = http.expectOne(AUTH + "totp/enable");
    expect(req.request.body).toEqual({ code: "123456" });
    req.flush({ recoveryCodes: CODES });
    http.expectOne(AUTH + "me").flush(me({ totpEnabled: true, recoveryCodesLeft: 2 }));
    fixture.detectChanges();
  };

  it("is off by default and offers the setup", () => {
    create({ totpEnabled: false });

    expect(text()).toContain("Off");
    expect(el("#wmTotpStart")).not.toBeNull();
  });

  it("shows QR code, secret and otpauth link for the authenticator app", () => {
    create({ totpEnabled: false });

    startSetup();

    expect(text()).toContain("JBSW Y3DP EHPK 3PXP JBSW Y3DP EHPK 3PXP");
    expect(el("#wmTotpQr path")?.getAttribute("d")).toMatch(/^M/);
    expect((el("#wmTotpUri") as HTMLAnchorElement).href).toContain("otpauth://totp/WireMock:alice");
    expect(el("#wmTotpCode")).not.toBeNull();
  });

  it("enables with a code and shows the recovery codes only once", () => {
    create({ totpEnabled: false });
    startSetup();

    enable();

    expect(text()).toContain(CODES[0]);
    expect(text()).toContain(CODES[1]);
    expect(el("#wmTotpCode")).toBeNull();
    component.finishRecoveryCodes();
    fixture.detectChanges();
    expect(text()).not.toContain(CODES[0]);
    expect(text()).toContain("On");
    expect(text()).toContain("2 recovery codes left");
  });

  it("keeps the setup open after a wrong code", () => {
    create({ totpEnabled: false });
    startSetup();

    component.code = "000000";
    component.enable();
    http
      .expectOne(AUTH + "totp/enable")
      .flush({ errors: [{ code: 400, title: "The code is wrong" }] }, { status: 400, statusText: "Bad Request" });
    fixture.detectChanges();

    expect(text()).toContain("The code is wrong");
    expect(el("#wmTotpCode")).not.toBeNull();
  });

  it("cancels the setup", () => {
    create({ totpEnabled: false });
    startSetup();

    component.cancelSetup();
    fixture.detectChanges();

    expect(el("#wmTotpCode")).toBeNull();
    expect(text()).not.toContain("JBSW");
  });

  it("downloads the recovery codes as a text file", async () => {
    create({ totpEnabled: false });
    startSetup();
    enable();
    const createObjectURL = spyOn(URL, "createObjectURL").and.returnValue("blob:codes");
    spyOn(URL, "revokeObjectURL");
    const click = spyOn(HTMLAnchorElement.prototype, "click");

    component.downloadRecoveryCodes();

    expect(click).toHaveBeenCalled();
    const blob = createObjectURL.calls.mostRecent().args[0] as Blob;
    const content = await blob.text();
    expect(content).toContain(CODES[0]);
    expect(content).toContain(CODES[1]);
    expect(content).toContain("alice");
  });

  it("copies the recovery codes", () => {
    create({ totpEnabled: false });
    startSetup();
    enable();
    const copy = spyOn(UtilService, "copyToClipboard").and.returnValue(true);

    component.copyRecoveryCodes();

    expect(copy).toHaveBeenCalledWith(CODES.join("\n"));
    expect(component.copied).toBeTrue();
  });

  it("turns off with the password", () => {
    create({ totpEnabled: true, recoveryCodesLeft: 7 });
    expect(text()).toContain("7 recovery codes left");

    component.confirm("off");
    component.password = "a-long-password";
    component.submitPassword();
    const req = http.expectOne(AUTH + "totp/disable");
    expect(req.request.body).toEqual({ password: "a-long-password" });
    req.flush(null, { status: 204, statusText: "No Content" });
    http.expectOne(AUTH + "me").flush(me({ totpEnabled: false }));
    fixture.detectChanges();

    expect(component.password).toBe("");
    expect(el("#wmTotpStart")).not.toBeNull();
  });

  it("copies the secret", () => {
    create({ totpEnabled: false });
    startSetup();
    const copy = spyOn(UtilService, "copyToClipboard").and.returnValue(true);

    el("#wmTotpCopySecret")?.click();

    expect(copy).toHaveBeenCalledWith("JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP");
  });

  it("asks for the password only after a click", () => {
    create({ totpEnabled: true, recoveryCodesLeft: 7 });
    expect(el("#wmTotpPassword")).toBeNull();

    el("#wmTotpOff")?.click();
    fixture.detectChanges();

    expect(el("#wmTotpPassword")).not.toBeNull();
  });

  it("gets new recovery codes with the password and stays on", () => {
    create({ totpEnabled: true, recoveryCodesLeft: 1 });
    el("#wmTotpNewCodes")?.click();
    fixture.detectChanges();
    expect(text()).not.toContain("off until");

    component.password = "a-long-password";
    component.submitPassword();
    const req = http.expectOne(AUTH + "totp/recovery-codes");
    expect(req.request.body).toEqual({ password: "a-long-password" });
    req.flush({ recoveryCodes: CODES });
    http.expectOne(AUTH + "me").flush(me({ totpEnabled: true, recoveryCodesLeft: 2 }));
    fixture.detectChanges();

    expect(text()).toContain(CODES[0]);
    expect(component.password).toBe("");
    component.finishRecoveryCodes();
    fixture.detectChanges();
    expect(el("#wmTotpPassword")).toBeNull();
    expect(text()).toContain("2 recovery codes left");
  });

  it("reports a wrong password for new recovery codes and asks again", () => {
    create({ totpEnabled: true, recoveryCodesLeft: 7 });
    component.confirm("codes");

    component.password = "wrong";
    component.submitPassword();
    http
      .expectOne(AUTH + "totp/recovery-codes")
      .flush({ errors: [{ code: 403, title: "Password is wrong" }] }, { status: 403, statusText: "Forbidden" });
    fixture.detectChanges();

    expect(text()).toContain("Password is wrong");
    expect(el("#wmTotpPassword")).not.toBeNull();
  });

  it("reports a wrong password when turning off", () => {
    create({ totpEnabled: true, recoveryCodesLeft: 7 });
    component.confirm("off");

    component.password = "wrong";
    component.submitPassword();
    http
      .expectOne(AUTH + "totp/disable")
      .flush({ errors: [{ code: 403, title: "Password is wrong" }] }, { status: 403, statusText: "Forbidden" });
    fixture.detectChanges();

    expect(text()).toContain("Password is wrong");
  });

  it("warns when few recovery codes are left", () => {
    create({ totpEnabled: true, recoveryCodesLeft: 1 });

    expect(el("#wmTotpFewCodes")).not.toBeNull();
  });
});
