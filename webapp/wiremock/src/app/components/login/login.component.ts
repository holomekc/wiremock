import { Component, inject, ChangeDetectionStrategy, OnInit } from "@angular/core";
import { FormsModule } from "@angular/forms";
import { Router } from "@angular/router";
import { HttpErrorResponse } from "@angular/common/http";
import { AuthState, isMfaChallenge, LoginService, SecondFactor } from "../../services/login.service";
import { authErrorMessage } from "../../services/auth-errors";
import { injectFocus } from "./focus";

@Component({
  selector: "wm-login",
  imports: [FormsModule],
  templateUrl: "./login.component.html",
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: "./auth-form.scss",
  host: { class: "flex-fill" },
})
export class LoginComponent implements OnInit {
  private readonly loginService = inject(LoginService);
  private readonly router = inject(Router);
  private readonly focus = injectFocus();

  username: string = "";
  password: string = "";

  /** set while the second factor is asked for (user with TOTP) */
  pendingToken?: string;
  code = "";
  recoveryCode = "";
  useRecoveryCode = false;

  state?: AuthState;
  error?: string;
  busy = false;

  readonly setupLink = `${window.location.origin}/__admin/webapp/setup#token=…`;

  ngOnInit() {
    // detect the mode again: the session may have expired or the server may have been restarted with other options
    this.loginService.init().subscribe(state => {
      this.state = state;
      if (state.authenticated) {
        this.router.navigate(["mappings"]);
        return;
      }
      this.focus("#username");
    });
  }

  login() {
    this.error = undefined;
    this.busy = true;
    this.loginService.login(this.username, this.password).subscribe({
      next: result => {
        this.busy = false;
        this.password = "";
        if (isMfaChallenge(result)) {
          this.pendingToken = result.pendingToken;
          this.focus("#totpCode");
          return;
        }
        this.router.navigate(["mappings"]);
      },
      error: err => {
        this.busy = false;
        this.error = authErrorMessage(err, {
          401: "Invalid username or password",
          429: "Too many failed attempts. Please try again later.",
        });
        this.focus("#password");
      },
    });
  }

  submitSecondFactor() {
    const pendingToken = this.pendingToken;
    if (!pendingToken) {
      return;
    }
    const factor: SecondFactor = this.useRecoveryCode
      ? { recoveryCode: this.recoveryCode.trim() }
      : { code: this.code.replace(/\s/g, "") };
    this.error = undefined;
    this.busy = true;
    this.loginService.loginSecondFactor(pendingToken, factor).subscribe({
      next: () => {
        this.busy = false;
        this.resetSecondFactor();
        this.router.navigate(["mappings"]);
      },
      error: err => {
        this.busy = false;
        this.code = "";
        this.recoveryCode = "";
        this.error = authErrorMessage(err, { 429: "Too many failed attempts. Please try again later." });
        if (LoginComponent.isExpired(err)) {
          this.resetSecondFactor();
          this.focus("#password");
        } else {
          this.focus(this.useRecoveryCode ? "#recoveryCode" : "#totpCode");
        }
      },
    });
  }

  toggleRecoveryCode() {
    this.useRecoveryCode = !this.useRecoveryCode;
    this.error = undefined;
    this.focus(this.useRecoveryCode ? "#recoveryCode" : "#totpCode");
  }

  cancelSecondFactor() {
    this.error = undefined;
    this.resetSecondFactor();
    this.focus("#password");
  }

  private resetSecondFactor() {
    this.pendingToken = undefined;
    this.code = "";
    this.recoveryCode = "";
    this.useRecoveryCode = false;
  }

  /** The pending login is gone (expired, out of attempts): the password has to be entered again. */
  private static isExpired(err: unknown): boolean {
    const title = err instanceof HttpErrorResponse ? err.error?.errors?.[0]?.title : undefined;
    return err instanceof HttpErrorResponse && err.status === 401 && /expired/i.test(title ?? "");
  }
}
