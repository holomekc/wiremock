import { inject } from "@angular/core";
import { CanActivateFn, Router } from "@angular/router";
import { LoginService } from "../services/login.service";

/** Main routes: login required in session and basic mode. The login page also shows the setup hint. */
export const authGuard: CanActivateFn = () => {
  const loginService = inject(LoginService);
  const { mode, authenticated } = loginService.state;
  if ((mode === "session" || mode === "basic") && !authenticated) {
    return inject(Router).createUrlTree(["/login"]);
  }
  return true;
};

/** User and token management: ADMIN in session mode only. */
export const adminGuard: CanActivateFn = () => {
  return inject(LoginService).isAdmin() || inject(Router).createUrlTree(["/mappings"]);
};

/** Own account (e.g. change password): any logged in user in session mode. */
export const sessionGuard: CanActivateFn = () => {
  const { mode, authenticated } = inject(LoginService).state;
  return (mode === "session" && authenticated) || inject(Router).createUrlTree(["/mappings"]);
};
