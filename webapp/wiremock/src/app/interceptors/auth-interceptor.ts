import { HttpErrorResponse, HttpEvent, HttpHandler, HttpInterceptor, HttpRequest } from "@angular/common/http";
import { catchError, EMPTY, Observable, throwError } from "rxjs";
import { inject, Injectable } from "@angular/core";
import { LoginService } from "../services/login.service";
import { Message, MessageService, MessageType } from "../components/message/message.service";
import { environment } from "../../environments/environment";
import { isAllowedForReadOnly, isMutating } from "./read-only-requests";

export const CSRF_HEADER = "X-WireMock-Csrf";

// A 401 from these routes means "wrong input", not "session expired".
const NO_LOGOUT_ON_401 = [
  "auth/me",
  "auth/login",
  "auth/login/totp",
  "auth/login/passkey",
  "auth/login/passkey/options",
  "auth/setup",
  "auth/password",
  "auth/logout",
];

/**
 * Adds authentication to admin API requests (/__admin/...) depending on the auth mode of the server:
 * session cookie + CSRF header in session mode, Basic header in basic mode. Requests to the stub server
 * (e.g. the mapping test) are left untouched.
 */
@Injectable()
export class AuthInterceptor implements HttpInterceptor {
  private readonly loginService = inject(LoginService);
  private readonly messageService = inject(MessageService);

  intercept(request: HttpRequest<any>, next: HttpHandler): Observable<HttpEvent<any>> {
    if (!request.url.startsWith(environment.url)) {
      return next.handle(request);
    }
    const path = request.url.substring(environment.url.length);
    const state = this.loginService.state;

    let authReq = request;
    if (state.mode === "session") {
      if (this.loginService.isReadOnly() && !isAllowedForReadOnly(request.method, path)) {
        this.messageService.setMessage(
          new Message(`Not allowed for read-only users: ${request.method} ${path}`, MessageType.WARN)
        );
        return EMPTY;
      }
      authReq = request.clone({
        withCredentials: true,
        setHeaders: isMutating(request.method) && state.csrfToken ? { [CSRF_HEADER]: state.csrfToken } : {},
      });
    } else if (state.mode === "basic") {
      const credentials = this.loginService.basicCredentials();
      if (credentials) {
        authReq = request.clone({
          setHeaders: { Authorization: "Basic " + btoa(`${credentials.username}:${credentials.password}`) },
        });
      }
    }

    return next.handle(authReq).pipe(
      catchError((err: unknown) => {
        if (err instanceof HttpErrorResponse && err.status === 401 && !NO_LOGOUT_ON_401.includes(stripQuery(path))) {
          this.loginService.handleUnauthorized();
          return EMPTY;
        }
        return throwError(() => err);
      })
    );
  }
}

const stripQuery = (path: string): string => {
  return path.split(/[?#]/)[0];
};
