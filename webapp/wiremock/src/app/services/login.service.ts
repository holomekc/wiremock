import { inject, Injectable } from "@angular/core";
import { HttpClient, HttpErrorResponse } from "@angular/common/http";
import { Router } from "@angular/router";
import { BehaviorSubject, catchError, finalize, map, Observable, of, tap } from "rxjs";
import { distinctUntilChanged } from "rxjs/operators";
import { environment } from "../../environments/environment";

/**
 * - unknown: auth/me not answered yet
 * - session: server has user accounts, login via auth/login and an HttpOnly session cookie
 * - basic: server uses --admin-api-basic-auth, credentials are sent with every request
 * - none: admin API is not protected
 */
export type AuthMode = "unknown" | "session" | "basic" | "none";

export type Role = "ADMIN" | "READ_ONLY";

export const ROLES: Role[] = ["ADMIN", "READ_ONLY"];

export const PASSWORD_MIN_LENGTH = 12;

export const USERNAME_PATTERN = "^[A-Za-z0-9._@-]{1,64}$";

export interface MeResponse {
  mode: "session";
  authenticated: boolean;
  setupRequired: boolean;
  user: string | null;
  role: Role | null;
  csrfToken: string | null;
  totpEnabled?: boolean | null;
  recoveryCodesLeft?: number | null;
  /** missing on older servers */
  passkeyLogin?: boolean;
}

export interface AuthState {
  mode: AuthMode;
  authenticated: boolean;
  setupRequired: boolean;
  user: string | null;
  role: Role | null;
  csrfToken: string | null;
  /** whether the logged-in user has two-factor login (TOTP) */
  totpEnabled?: boolean;
  recoveryCodesLeft?: number | null;
  /** whether any user can log in with a passkey */
  passkeyLogin?: boolean;
}

/** auth/login answer for users with TOTP: the password was right, a code is still needed. */
export interface MfaChallenge {
  mfaRequired: true;
  pendingToken: string;
}

/** Answer of the browser to a passkey login, bytes as base64url. */
export interface PasskeyAssertion {
  id: string;
  clientDataJSON: string;
  authenticatorData: string;
  signature: string;
  userHandle: string | null;
}

export type SecondFactor = { code: string } | { recoveryCode: string };

/** Started TOTP setup of the own user. */
export interface TotpSetup {
  secret: string;
  otpauthUri: string;
  issuer: string;
  account: string;
}

export const isMfaChallenge = (value: unknown): value is MfaChallenge =>
  typeof value === "object" && value !== null && (value as MfaChallenge).mfaRequired === true;

export interface BasicCredentials {
  username: string;
  password: string;
}

const LOGGED_OUT: Omit<AuthState, "mode"> = {
  authenticated: false,
  setupRequired: false,
  user: null,
  role: null,
  csrfToken: null,
  totpEnabled: false,
  recoveryCodesLeft: null,
  passkeyLogin: false,
};

// Basic credentials live in sessionStorage only (gone when the tab is closed).
const BASIC_USERNAME = "username";
const BASIC_PASSWORD = "password";

@Injectable({
  providedIn: "root",
})
export class LoginService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);

  readonly state$ = new BehaviorSubject<AuthState>({ mode: "unknown", ...LOGGED_OUT });

  readonly login$: Observable<boolean> = this.state$.pipe(
    map(state => state.authenticated),
    distinctUntilChanged()
  );

  get state(): AuthState {
    return this.state$.value;
  }

  /** Detects the auth mode of the server. Called once on app start and again on the login page. */
  init(): Observable<AuthState> {
    // older versions stored basic credentials in plain text in localStorage
    localStorage.removeItem(BASIC_USERNAME);
    localStorage.removeItem(BASIC_PASSWORD);

    return this.http.get<MeResponse>(LoginService.url("auth/me")).pipe(
      map(me => LoginService.fromMe(me)),
      catchError((err: HttpErrorResponse) => {
        if (err.status === 401) {
          return of(this.basicState());
        }
        if (err.status !== 404) {
          console.warn("Could not determine the authentication mode of WireMock", err);
        }
        return of<AuthState>({ mode: "none", ...LOGGED_OUT, authenticated: true });
      }),
      tap(state => this.state$.next(state))
    );
  }

  /** Logs in, or returns an {@link MfaChallenge} when the user has two-factor login. */
  login(username: string, password: string): Observable<AuthState | MfaChallenge> {
    if (this.state.mode === "basic") {
      sessionStorage.setItem(BASIC_USERNAME, username);
      sessionStorage.setItem(BASIC_PASSWORD, password);
      const state = this.basicState();
      this.state$.next(state);
      return of(state);
    }
    return this.http
      .post<MeResponse | MfaChallenge>(LoginService.url("auth/login"), { username, password })
      .pipe(map(answer => (isMfaChallenge(answer) ? answer : this.applyMe(answer))));
  }

  /** Second login step with a TOTP code or a recovery code. */
  loginSecondFactor(pendingToken: string, factor: SecondFactor): Observable<AuthState> {
    return this.http
      .post<MeResponse>(LoginService.url("auth/login/totp"), { pendingToken, ...factor })
      .pipe(map(me => this.applyMe(me)));
  }

  loginPasskey(assertion: PasskeyAssertion): Observable<AuthState> {
    return this.http
      .post<MeResponse>(LoginService.url("auth/login/passkey"), assertion)
      .pipe(map(me => this.applyMe(me)));
  }

  startTotpSetup(): Observable<TotpSetup> {
    return this.http.post<TotpSetup>(LoginService.url("auth/totp/setup"), {});
  }

  /** Confirms the setup; returns the recovery codes, which are only shown this once. */
  enableTotp(code: string): Observable<string[]> {
    return this.http
      .post<{ recoveryCodes: string[] }>(LoginService.url("auth/totp/enable"), { code })
      .pipe(map(r => r.recoveryCodes ?? []));
  }

  disableTotp(password: string): Observable<void> {
    return this.http.post<void>(LoginService.url("auth/totp/disable"), { password });
  }

  /** Drops the recovery codes for new ones, which are only shown this once. */
  renewRecoveryCodes(password: string): Observable<string[]> {
    return this.http
      .post<{ recoveryCodes: string[] }>(LoginService.url("auth/totp/recovery-codes"), { password })
      .pipe(map(r => r.recoveryCodes ?? []));
  }

  setup(token: string, username: string, password: string): Observable<AuthState> {
    return this.http
      .post<MeResponse>(LoginService.url("auth/setup"), { token, username, password })
      .pipe(map(me => this.applyMe(me)));
  }

  changePassword(currentPassword: string, newPassword: string): Observable<void> {
    return this.http.post<void>(LoginService.url("auth/password"), { currentPassword, newPassword });
  }

  logout() {
    if (this.state.mode === "session") {
      // navigate only after the server ended the session: the login page asks auth/me again
      this.http
        .post(LoginService.url("auth/logout"), null)
        .pipe(finalize(() => this.handleUnauthorized()))
        .subscribe({
          error: err => console.warn("Logout failed", err),
        });
      return;
    }
    this.handleUnauthorized();
  }

  /** Forgets the local login without asking the server, e.g. after a 401. */
  handleUnauthorized() {
    this.forgetBasicCredentials();
    const mode = this.state.mode;
    if (mode === "session" || mode === "basic") {
      this.state$.next({ mode, ...LOGGED_OUT });
    }
    this.router.navigate(["login"]);
  }

  basicCredentials(): BasicCredentials | null {
    const username = sessionStorage.getItem(BASIC_USERNAME);
    const password = sessionStorage.getItem(BASIC_PASSWORD);
    return username && password ? { username, password } : null;
  }

  isReadOnly(): boolean {
    return this.state.mode === "session" && this.state.authenticated && this.state.role === "READ_ONLY";
  }

  isAdmin(): boolean {
    return this.state.mode === "session" && this.state.authenticated && this.state.role === "ADMIN";
  }

  canLogout(): boolean {
    return (this.state.mode === "session" || this.state.mode === "basic") && this.state.authenticated;
  }

  private applyMe(me: MeResponse): AuthState {
    const state = LoginService.fromMe(me);
    this.state$.next(state);
    return state;
  }

  private basicState(): AuthState {
    const credentials = this.basicCredentials();
    return {
      mode: "basic",
      ...LOGGED_OUT,
      authenticated: credentials !== null,
      user: credentials?.username ?? null,
    };
  }

  private forgetBasicCredentials() {
    sessionStorage.removeItem(BASIC_USERNAME);
    sessionStorage.removeItem(BASIC_PASSWORD);
  }

  private static fromMe(me: MeResponse): AuthState {
    return {
      mode: "session",
      authenticated: me.authenticated === true,
      setupRequired: me.setupRequired === true,
      user: me.user ?? null,
      role: me.role ?? null,
      csrfToken: me.csrfToken ?? null,
      totpEnabled: me.totpEnabled === true,
      recoveryCodesLeft: me.recoveryCodesLeft ?? null,
      passkeyLogin: me.passkeyLogin === true,
    };
  }

  static url(path: string): string {
    return environment.url + path;
  }
}
