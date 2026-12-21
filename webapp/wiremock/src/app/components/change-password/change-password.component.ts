import { Component, inject, ChangeDetectionStrategy, HostBinding } from "@angular/core";
import { FormsModule } from "@angular/forms";
import { LoginService, PASSWORD_MIN_LENGTH } from "../../services/login.service";
import { authErrorMessage } from "../../services/auth-errors";
import { passwordProblem } from "../../services/password-rules";
import { TwoFactorComponent } from "../two-factor/two-factor.component";

@Component({
  selector: "wm-change-password",
  imports: [FormsModule, TwoFactorComponent],
  templateUrl: "./change-password.component.html",
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class ChangePasswordComponent {
  @HostBinding("class") classes = "wmHolyGrailScroll";

  readonly loginService = inject(LoginService);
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
      },
    });
  }
}
