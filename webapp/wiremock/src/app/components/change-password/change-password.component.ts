import { Component, inject, ChangeDetectionStrategy } from "@angular/core";
import { FormsModule } from "@angular/forms";
import { LoginService, PASSWORD_MIN_LENGTH } from "../../services/login.service";
import { authErrorMessage } from "../../services/auth-errors";
import { passwordProblem } from "../../services/password-rules";
import { BandComponent } from "../../ui/band.component";
import { injectFocus } from "../login/focus";
import { PasskeysComponent } from "../passkeys/passkeys.component";
import { TwoFactorComponent } from "../two-factor/two-factor.component";

@Component({
  selector: "wm-change-password",
  imports: [FormsModule, BandComponent, PasskeysComponent, TwoFactorComponent],
  templateUrl: "./change-password.component.html",
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: "../login/auth-form.scss",
  host: { class: "wmScroll" },
})
export class ChangePasswordComponent {
  readonly loginService = inject(LoginService);
  private readonly focus = injectFocus();
  readonly passwordMinLength = PASSWORD_MIN_LENGTH;

  currentPassword = "";
  newPassword = "";
  newPasswordRepeat = "";

  error?: string;
  success = false;
  busy = false;

  submit() {
    this.success = false;
    this.error = passwordProblem(this.newPassword, this.newPasswordRepeat) ?? undefined;
    if (this.error) {
      this.focus("#newPassword");
      return;
    }
    this.busy = true;
    this.loginService.changePassword(this.currentPassword, this.newPassword).subscribe({
      next: () => {
        this.busy = false;
        this.success = true;
        this.currentPassword = "";
        this.newPassword = "";
        this.newPasswordRepeat = "";
      },
      error: err => {
        this.busy = false;
        this.error = authErrorMessage(err, {
          401: "Current password is wrong.",
          403: "Current password is wrong.",
        });
        this.focus("#currentPassword");
      },
    });
  }
}
