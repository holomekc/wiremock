import { inject, Injectable } from "@angular/core";
import { HttpClient, HttpErrorResponse } from "@angular/common/http";
import { from, map, Observable, switchMap } from "rxjs";
import { authErrorMessage } from "./auth-errors";
import { AuthState, LoginService } from "./login.service";

export interface Passkey {
  id: string;
  name: string;
  createdAt: string;
  lastUsedAt: string | null;
}

interface LoginOptions {
  challenge: string;
  rpId: string;
  timeout: number;
  userVerification: UserVerificationRequirement;
}

const fromBase64Url = (text: string): ArrayBuffer =>
  Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0)).buffer;

const toBase64Url = (bytes: ArrayBuffer): string =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

/** Browsers only allow passkeys in a secure context and never for an IP address. */
export const passkeysWorkAt = (hostname: string): boolean =>
  window.isSecureContext && "PublicKeyCredential" in window && !/^\[|^\d+(\.\d+){3}$/.test(hostname);

/** The user closed the question of the browser, or it timed out. */
export const isPasskeyCancelled = (err: unknown): boolean =>
  err instanceof DOMException && (err.name === "NotAllowedError" || err.name === "AbortError");

export const passkeyErrorMessage = (err: unknown, action: "add" | "use"): string => {
  if (err instanceof HttpErrorResponse) {
    return authErrorMessage(err, { 429: "Too many failed attempts. Please try again later." });
  }
  return err instanceof DOMException && err.name === "InvalidStateError"
    ? "This device already has a passkey"
    : `This browser cannot ${action} passkeys here`;
};

// Android also says Linux
const PLATFORMS = ["iPad", "iPhone", "Android", "Macintosh", "Windows", "Linux"];

/** Name suggested for a new passkey. */
export const deviceName = (userAgent: string, maxTouchPoints: number): string => {
  // Safari on the iPad says it is a Mac
  if (/Macintosh/.test(userAgent) && maxTouchPoints > 1) {
    return "iPad";
  }
  const name = PLATFORMS.find(platform => userAgent.includes(platform)) ?? "Passkey";
  return name === "Macintosh" ? "Mac" : name;
};

/** Login with passkeys (WebAuthn) and the passkeys of the own user. */
@Injectable({
  providedIn: "root",
})
export class PasskeyService {
  private readonly http = inject(HttpClient);
  private readonly loginService = inject(LoginService);

  worksHere(): boolean {
    return passkeysWorkAt(window.location.hostname);
  }

  login(): Observable<AuthState> {
    return this.http.post<LoginOptions>(LoginService.url("auth/login/passkey/options"), {}).pipe(
      switchMap(options =>
        from(navigator.credentials.get({ publicKey: { ...options, challenge: fromBase64Url(options.challenge) } }))
      ),
      switchMap(credential => {
        const { id, response } = credential as PublicKeyCredential;
        const { clientDataJSON, authenticatorData, signature, userHandle } = response as AuthenticatorAssertionResponse;
        return this.loginService.loginPasskey({
          id,
          clientDataJSON: toBase64Url(clientDataJSON),
          authenticatorData: toBase64Url(authenticatorData),
          signature: toBase64Url(signature),
          // the server refuses an empty one
          userHandle: userHandle?.byteLength ? toBase64Url(userHandle) : null,
        });
      })
    );
  }

  list(): Observable<Passkey[]> {
    return this.http.get<{ passkeys: Passkey[] }>(LoginService.url("auth/passkeys")).pipe(map(r => r.passkeys ?? []));
  }

  /** Creates a passkey on this device and saves it for the own user. */
  add(name: string, password: string): Observable<Passkey> {
    return this.http
      .post<PublicKeyCredentialCreationOptionsJSON>(LoginService.url("auth/passkeys/options"), { password })
      .pipe(
        switchMap(options =>
          from(navigator.credentials.create({ publicKey: PasskeyService.creationOptions(options) }))
        ),
        switchMap(credential => {
          const response = (credential as PublicKeyCredential).response as AuthenticatorAttestationResponse;
          // older browsers lack these functions, the call then throws like any other browser error
          const publicKey = response.getPublicKey();
          if (!publicKey) {
            throw new Error("The browser gives no public key");
          }
          return this.http.post<Passkey>(LoginService.url("auth/passkeys"), {
            name,
            clientDataJSON: toBase64Url(response.clientDataJSON),
            authenticatorData: toBase64Url(response.getAuthenticatorData()),
            publicKey: toBase64Url(publicKey),
            publicKeyAlgorithm: response.getPublicKeyAlgorithm(),
          });
        })
      );
  }

  remove(id: string): Observable<void> {
    return this.http.delete<void>(LoginService.url("auth/passkeys/" + encodeURIComponent(id)));
  }

  private static creationOptions(options: PublicKeyCredentialCreationOptionsJSON): PublicKeyCredentialCreationOptions {
    return {
      ...options,
      challenge: fromBase64Url(options.challenge),
      user: { ...options.user, id: fromBase64Url(options.user.id) },
      excludeCredentials: options.excludeCredentials?.map(({ id }) => ({ type: "public-key", id: fromBase64Url(id) })),
    } as PublicKeyCredentialCreationOptions;
  }
}
