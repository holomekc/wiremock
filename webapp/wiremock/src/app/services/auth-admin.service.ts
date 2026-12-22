import { inject, Injectable } from "@angular/core";
import { HttpClient } from "@angular/common/http";
import { map, Observable } from "rxjs";
import { LoginService, Role } from "./login.service";

export interface AdminUser {
  username: string;
  role: Role;
  totpEnabled?: boolean;
  /** number of passkeys, missing on older servers */
  passkeys?: number;
}

export interface ApiToken {
  id: string;
  name: string;
  role: Role;
  createdBy: string;
  createdAt: string;
  /** missing until the token is used */
  lastUsedAt?: string;
}

/** Only returned once, directly after creation. */
export interface CreatedApiToken extends ApiToken {
  token: string;
}

const userUrl = (username: string): string => LoginService.url("auth/users/" + encodeURIComponent(username));

/** User and API token management of the admin API (ADMIN only). */
@Injectable({
  providedIn: "root",
})
export class AuthAdminService {
  private readonly http = inject(HttpClient);

  getUsers(): Observable<AdminUser[]> {
    return this.http.get<{ users: AdminUser[] }>(LoginService.url("auth/users")).pipe(map(r => r.users ?? []));
  }

  createUser(username: string, password: string, role: Role): Observable<AdminUser> {
    return this.http.post<AdminUser>(LoginService.url("auth/users"), { username, password, role });
  }

  updateUser(username: string, change: { password?: string; role?: Role }): Observable<AdminUser> {
    return this.http.put<AdminUser>(userUrl(username), change);
  }

  deleteUser(username: string): Observable<void> {
    return this.http.delete<void>(userUrl(username));
  }

  /** Turns off the two-factor login of a user, e.g. after a lost phone. */
  resetTotp(username: string): Observable<void> {
    return this.http.delete<void>(userUrl(username) + "/totp");
  }

  /** Removes all passkeys of a user, e.g. after a lost device. */
  removePasskeys(username: string): Observable<void> {
    return this.http.delete<void>(userUrl(username) + "/passkeys");
  }

  getTokens(): Observable<ApiToken[]> {
    return this.http.get<{ tokens: ApiToken[] }>(LoginService.url("auth/tokens")).pipe(map(r => r.tokens ?? []));
  }

  createToken(name: string, role: Role): Observable<CreatedApiToken> {
    return this.http.post<CreatedApiToken>(LoginService.url("auth/tokens"), { name, role });
  }

  deleteToken(id: string): Observable<void> {
    return this.http.delete<void>(LoginService.url("auth/tokens/" + encodeURIComponent(id)));
  }
}
