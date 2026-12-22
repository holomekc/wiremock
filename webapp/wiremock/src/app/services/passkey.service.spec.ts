import { TestBed } from "@angular/core/testing";
import { provideHttpClient, withXhr } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { provideRouter } from "@angular/router";

import { deviceName, isPasskeyCancelled, passkeyErrorMessage, passkeysWorkAt, PasskeyService } from "./passkey.service";
import { LoginService } from "./login.service";
import { environment } from "../../environments/environment";
import { bytesOf, fakeAssertion, fakeAttestation, passkeyOptions, settle } from "../testing/passkeys";

const AUTH = environment.url + "auth/";

describe("PasskeyService", () => {
  let service: PasskeyService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(withXhr()), provideHttpClientTesting(), provideRouter([])],
    });
    service = TestBed.inject(PasskeyService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  describe("where passkeys work", () => {
    it("needs a host name", () => {
      expect(passkeysWorkAt("localhost")).toBeTrue();
      expect(passkeysWorkAt("wiremock.example.org")).toBeTrue();
      expect(passkeysWorkAt("10.example.org")).toBeTrue();
      expect(passkeysWorkAt("192.168.1.20")).toBeFalse();
      expect(passkeysWorkAt("127.0.0.1")).toBeFalse();
      expect(passkeysWorkAt("[::1]")).toBeFalse();
    });

    it("needs a secure context", () => {
      spyOnProperty(window, "isSecureContext").and.returnValue(false);

      expect(passkeysWorkAt("wiremock.example.org")).toBeFalse();
    });

    it("needs a browser with WebAuthn", () => {
      const original = Object.getOwnPropertyDescriptor(window, "PublicKeyCredential")!;
      delete (window as { PublicKeyCredential?: unknown }).PublicKeyCredential;
      try {
        expect(passkeysWorkAt("wiremock.example.org")).toBeFalse();
      } finally {
        Object.defineProperty(window, "PublicKeyCredential", original);
      }
    });
  });

  it("logs in with the options of the server and sends the answer as base64url", async () => {
    const get = spyOn(navigator.credentials, "get").and.resolveTo(fakeAssertion());
    const next = jasmine.createSpy("next");

    service.login().subscribe(next);
    const options = http.expectOne(AUTH + "login/passkey/options");
    expect(options.request.method).toBe("POST");
    expect(options.request.body).toEqual({});
    options.flush({ challenge: "-_8", rpId: "localhost", timeout: 300000, userVerification: "required" });
    await settle();

    const publicKey = get.calls.mostRecent().args[0]!.publicKey!;
    expect(publicKey.challenge).toBeInstanceOf(ArrayBuffer);
    expect(bytesOf(publicKey.challenge)).toEqual([0xfb, 0xff]);
    expect(publicKey).toEqual(
      jasmine.objectContaining({ rpId: "localhost", timeout: 300000, userVerification: "required" })
    );
    const login = http.expectOne(AUTH + "login/passkey");
    expect(login.request.body).toEqual({
      id: "cred-1",
      clientDataJSON: "AQ",
      authenticatorData: "AgM",
      signature: "-_-_",
      userHandle: "BAUG",
    });
    login.flush({ mode: "session", authenticated: true, setupRequired: false, user: "alice", role: "ADMIN" });

    expect(next).toHaveBeenCalledWith(jasmine.objectContaining({ authenticated: true, user: "alice" }));
    expect(TestBed.inject(LoginService).state.user).toBe("alice");
  });

  it("creates a passkey with the options of the server and sends the public key", async () => {
    const create = spyOn(navigator.credentials, "create").and.resolveTo(fakeAttestation());
    const next = jasmine.createSpy("next");

    service.add("iPad", "a-long-password").subscribe(next);
    const options = http.expectOne(AUTH + "passkeys/options");
    expect(options.request.body).toEqual({ password: "a-long-password" });
    options.flush(passkeyOptions());
    await settle();

    const publicKey = create.calls.mostRecent().args[0]!.publicKey!;
    expect(bytesOf(publicKey.challenge)).toEqual([0xfb, 0xff]);
    expect(publicKey.user.id).toBeInstanceOf(ArrayBuffer);
    expect(bytesOf(publicKey.user.id)).toEqual([1]);
    expect(publicKey.user.name).toBe("alice");
    expect(publicKey.excludeCredentials!.map(c => [c.type, bytesOf(c.id)])).toEqual([["public-key", [2, 3]]]);
    expect(publicKey.rp).toEqual({ id: "localhost", name: "WireMock" });
    expect(publicKey.pubKeyCredParams.map(p => p.alg)).toEqual([-7, -257]);
    expect(publicKey.authenticatorSelection!.userVerification).toBe("required");
    expect(publicKey.attestation).toBe("none");
    expect(publicKey.timeout).toBe(300000);
    const save = http.expectOne(AUTH + "passkeys");
    expect(save.request.body).toEqual({
      name: "iPad",
      clientDataJSON: "AQ",
      authenticatorData: "AgM",
      publicKey: "BwgJ",
      publicKeyAlgorithm: -7,
    });
    const view = { id: "cred-1", name: "iPad", createdAt: "2026-12-22T10:00:00Z", lastUsedAt: null };
    save.flush(view, { status: 201, statusText: "Created" });

    expect(next).toHaveBeenCalledWith(view);
  });

  for (const [what, overrides] of [
    ["lacks getPublicKey", { getPublicKey: undefined }],
    ["returns no public key", { getPublicKey: () => null }],
  ] as const) {
    it(`saves nothing when the browser ${what}`, async () => {
      spyOn(navigator.credentials, "create").and.resolveTo(fakeAttestation(overrides));
      const error = jasmine.createSpy("error");

      service.add("iPad", "a-long-password").subscribe({ error });
      http.expectOne(AUTH + "passkeys/options").flush(passkeyOptions());
      await settle();

      http.expectNone(AUTH + "passkeys");
      expect(passkeyErrorMessage(error.calls.mostRecent().args[0], "add")).toBe(
        "This browser cannot add passkeys here"
      );
    });
  }

  it("lists and removes the own passkeys", () => {
    const next = jasmine.createSpy("next");
    service.list().subscribe(next);
    service.remove("a-_/1").subscribe();

    const passkey = { id: "p1", name: "iPad", createdAt: "2026-12-22T10:00:00Z", lastUsedAt: null };
    http.expectOne(r => r.method === "GET" && r.url === AUTH + "passkeys").flush({ passkeys: [passkey] });
    http
      .expectOne(r => r.method === "DELETE" && r.url === AUTH + "passkeys/a-_%2F1")
      .flush(null, { status: 204, statusText: "No Content" });

    expect(next).toHaveBeenCalledWith([passkey]);
  });

  it("knows when the user cancelled in the browser", () => {
    expect(isPasskeyCancelled(new DOMException("", "NotAllowedError"))).toBeTrue();
    expect(isPasskeyCancelled(new DOMException("", "AbortError"))).toBeTrue();
    expect(isPasskeyCancelled(new DOMException("", "InvalidStateError"))).toBeFalse();
    expect(isPasskeyCancelled(new Error("NotAllowedError"))).toBeFalse();
  });

  it("explains errors of the browser", () => {
    expect(passkeyErrorMessage(new DOMException("", "InvalidStateError"), "add")).toBe(
      "This device already has a passkey"
    );
    expect(passkeyErrorMessage(new DOMException("", "NotSupportedError"), "add")).toBe(
      "This browser cannot add passkeys here"
    );
    expect(passkeyErrorMessage(new DOMException("", "SecurityError"), "use")).toBe(
      "This browser cannot use passkeys here"
    );
  });

  it("suggests the platform as name", () => {
    const mac = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15";
    expect(deviceName(mac, 0)).toBe("Mac");
    expect(deviceName(mac, 5)).toBe("iPad");
    expect(deviceName("Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X)", 5)).toBe("iPad");
    expect(deviceName("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)", 5)).toBe("iPhone");
    expect(deviceName("Mozilla/5.0 (Linux; Android 15; K) Chrome/143", 5)).toBe("Android");
    expect(deviceName("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/143", 0)).toBe("Windows");
    expect(deviceName("Mozilla/5.0 (X11; Linux x86_64) Firefox/145", 0)).toBe("Linux");
    expect(deviceName("curl", 0)).toBe("Passkey");
  });
});
