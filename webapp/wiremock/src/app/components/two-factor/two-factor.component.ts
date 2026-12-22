import { Component, inject, ChangeDetectionStrategy } from "@angular/core";
import { NgTemplateOutlet } from "@angular/common";
import { FormsModule } from "@angular/forms";
import { LoginService, TotpSetup } from "../../services/login.service";
import { authErrorMessage } from "../../services/auth-errors";
import { UtilService } from "../../services/util.service";
import { injectFocus } from "../login/focus";
import { qrCode, qrPath } from "./qr-code";

/** White modules around the QR code, scanners need them */
const QR_BORDER = 4;

/** Few enough recovery codes left to warn. */
const FEW_RECOVERY_CODES = 3;

/** Optional two-factor login (TOTP) of the own user: set up, recovery codes, turn off. */
@Component({
  selector: "wm-two-factor",
  imports: [FormsModule, NgTemplateOutlet],
  templateUrl: "./two-factor.component.html",
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrls: ["../login/auth-form.scss", "./two-factor.component.scss"],
})
export class TwoFactorComponent {
  readonly loginService = inject(LoginService);
  private readonly focus = injectFocus();

  setup?: TotpSetup;
  qr?: { path: string; viewBox: string };
  code = "";

  /** plain recovery codes, shown only once */
  recoveryCodes?: string[];
  copied = false;

  /** What the password is asked for. */
  confirming?: "off" | "codes";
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
        this.qr = TwoFactorComponent.qrOf(setup.otpauthUri);
        this.code = "";
        this.copied = false;
        this.focus("#wmTotpCode");
      },
      error: err => this.fail(err),
    });
  }

  cancelSetup() {
    this.setup = undefined;
    this.code = "";
    this.error = undefined;
    this.focus("#wmTotpStart");
  }

  enable() {
    this.error = undefined;
    this.busy = true;
    this.loginService.enableTotp(this.code.replace(/\s/g, "")).subscribe({
      next: codes => {
        this.setup = undefined;
        this.code = "";
        this.showRecoveryCodes(codes);
      },
      error: err => {
        this.code = "";
        this.fail(err);
        this.focus("#wmTotpCode");
      },
    });
  }

  private showRecoveryCodes(codes: string[]) {
    this.busy = false;
    this.recoveryCodes = codes;
    this.copied = false;
    this.focus("#wmTotpCopyCodes");
    this.refresh();
  }

  finishRecoveryCodes() {
    this.recoveryCodes = undefined;
    this.copied = false;
    this.error = undefined;
    this.focus("#wmTotpOff");
  }

  copyRecoveryCodes() {
    this.copy((this.recoveryCodes ?? []).join("\n"));
  }

  copySecret() {
    this.copy(this.setup?.secret ?? "");
  }

  private copy(text: string) {
    this.copied = UtilService.copyToClipboard(text);
    this.error = this.copied ? undefined : "Copying failed, please select the text";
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

  confirm(what: "off" | "codes") {
    this.confirming = what;
    this.password = "";
    this.error = undefined;
    this.focus("#wmTotpPassword");
  }

  cancelConfirm() {
    const button = this.confirming === "codes" ? "#wmTotpNewCodes" : "#wmTotpOff";
    this.confirming = undefined;
    this.password = "";
    this.error = undefined;
    this.focus(button);
  }

  submitPassword() {
    this.error = undefined;
    this.busy = true;
    if (this.confirming === "codes") {
      this.loginService.renewRecoveryCodes(this.password).subscribe({
        next: codes => {
          this.passwordAccepted();
          this.showRecoveryCodes(codes);
        },
        error: err => this.passwordFailed(err),
      });
    } else {
      this.loginService.disableTotp(this.password).subscribe({
        next: () => {
          this.passwordAccepted();
          this.refresh();
          this.focus("#wmTotpStart");
        },
        error: err => this.passwordFailed(err),
      });
    }
  }

  private passwordAccepted() {
    this.busy = false;
    this.password = "";
    this.confirming = undefined;
  }

  private passwordFailed(err: unknown) {
    this.password = "";
    this.fail(err);
    this.focus("#wmTotpPassword");
  }

  private static qrOf(text: string): { path: string; viewBox: string } {
    const modules = qrCode(text);
    const size = modules.length + 2 * QR_BORDER;
    return { path: qrPath(modules), viewBox: `${-QR_BORDER} ${-QR_BORDER} ${size} ${size}` };
  }

  private refresh() {
    this.loginService.init().subscribe();
  }

  private fail(err: unknown) {
    this.busy = false;
    this.error = authErrorMessage(err, { 429: "Too many attempts. Please try again later." });
  }
}
