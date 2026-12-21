import { Component, inject, ChangeDetectionStrategy } from "@angular/core";
import { FormsModule } from "@angular/forms";
import { LoginService, TotpSetup } from "../../services/login.service";
import { authErrorMessage } from "../../services/auth-errors";

/** Few enough recovery codes left to suggest setting two-factor login up again. */
const FEW_RECOVERY_CODES = 3;

/** Optional two-factor login (TOTP) of the own user: set up, recovery codes, turn off. */
@Component({
  selector: "wm-two-factor",
  imports: [FormsModule],
  templateUrl: "./two-factor.component.html",
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class TwoFactorComponent {
  readonly loginService = inject(LoginService);

  setup?: TotpSetup;
  code = "";

  /** plain recovery codes, shown only once directly after enabling */
  recoveryCodes?: string[];
  copied = false;

  password = "";

  error?: string;
  busy = false;

  get enabled(): boolean {
    return this.loginService.state.totpEnabled === true;
  }

  get recoveryCodesLeft(): number | null {
    return this.loginService.state.recoveryCodesLeft ?? null;
  }

  get fewRecoveryCodes(): boolean {
    const left = this.recoveryCodesLeft;
    return left !== null && left <= FEW_RECOVERY_CODES;
  }

  /** The secret in groups of four, easier to type. */
  get groupedSecret(): string {
    return (this.setup?.secret ?? "").replace(/(.{4})(?=.)/g, "$1 ");
  }

  startSetup() {
    this.error = undefined;
    this.busy = true;
    this.loginService.startTotpSetup().subscribe({
      next: setup => {
        this.busy = false;
        this.setup = setup;
        this.code = "";
      },
      error: err => this.fail(err),
    });
  }

  cancelSetup() {
    this.setup = undefined;
    this.code = "";
    this.error = undefined;
  }

  enable() {
    this.error = undefined;
    this.busy = true;
    this.loginService.enableTotp(this.code.replace(/\s/g, "")).subscribe({
      next: codes => {
        this.busy = false;
        this.setup = undefined;
        this.code = "";
        this.recoveryCodes = codes;
        this.copied = false;
        this.refresh();
      },
      error: err => {
        this.code = "";
        this.fail(err);
      },
    });
  }

  finishRecoveryCodes() {
    this.recoveryCodes = undefined;
    this.copied = false;
  }

  copyRecoveryCodes(): Promise<void> {
    return navigator.clipboard.writeText((this.recoveryCodes ?? []).join("\n")).then(
      () => {
        this.copied = true;
      },
      () => {
        this.error = "Copying failed. Please select and copy the codes manually.";
      }
    );
  }

  downloadRecoveryCodes() {
    const user = this.loginService.state.user ?? "";
    const content =
      `WireMock recovery codes for ${user}\n` +
      "Each code works once, instead of a code from the authenticator app.\n\n" +
      (this.recoveryCodes ?? []).join("\n") +
      "\n";
    const url = URL.createObjectURL(new Blob([content], { type: "text/plain" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "wiremock-recovery-codes.txt";
    link.click();
    URL.revokeObjectURL(url);
  }

  disable() {
    this.error = undefined;
    this.busy = true;
    this.loginService.disableTotp(this.password).subscribe({
      next: () => {
        this.busy = false;
        this.password = "";
        this.refresh();
      },
      error: err => {
        this.password = "";
        this.fail(err);
      },
    });
  }

  private refresh() {
    this.loginService.init().subscribe();
  }

  private fail(err: unknown) {
    this.busy = false;
    this.error = authErrorMessage(err, { 429: "Too many attempts. Please try again later." });
  }
}
