import { Component, inject, ChangeDetectionStrategy, OnInit } from "@angular/core";
import { DatePipe } from "@angular/common";
import { HttpErrorResponse } from "@angular/common/http";
import { FormsModule } from "@angular/forms";
import { NgbModal } from "@ng-bootstrap/ng-bootstrap";
import { switchMap } from "rxjs/operators";
import { LoginService } from "../../services/login.service";
import {
  deviceName,
  isPasskeyCancelled,
  Passkey,
  passkeyErrorMessage,
  PasskeyService,
} from "../../services/passkey.service";
import { authErrorMessage } from "../../services/auth-errors";
import { ConfirmDialogComponent } from "../../dialogs/confirm-dialog/confirm-dialog.component";
import { injectFocus } from "../login/focus";

/** Passkeys of the own user, also for read-only users. */
@Component({
  selector: "wm-passkeys",
  imports: [FormsModule, DatePipe],
  templateUrl: "./passkeys.component.html",
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: "../login/auth-form.scss",
})
export class PasskeysComponent implements OnInit {
  readonly loginService = inject(LoginService);
  private readonly passkeyService = inject(PasskeyService);
  private readonly modalService = inject(NgbModal);
  private readonly focus = injectFocus();

  readonly available = this.passkeyService.worksHere();

  /** missing until loaded */
  passkeys?: Passkey[];
  error?: string;

  adding = false;
  name = "";
  password = "";
  addError?: string;
  busy = false;

  ngOnInit() {
    this.load();
  }

  private load() {
    this.error = undefined;
    this.passkeyService.list().subscribe({
      next: passkeys => (this.passkeys = passkeys),
      error: err => (this.error = authErrorMessage(err)),
    });
  }

  openForm() {
    this.adding = true;
    this.name = deviceName(navigator.userAgent, navigator.maxTouchPoints);
    this.focus("#wmPasskeyName");
  }

  closeForm() {
    this.adding = false;
    this.password = "";
    this.addError = undefined;
    this.focus("#wmPasskeyAdd");
  }

  add() {
    this.addError = undefined;
    this.busy = true;
    this.passkeyService.add(this.name.trim(), this.password).subscribe({
      next: () => {
        this.busy = false;
        this.closeForm();
        this.load();
      },
      error: err => {
        this.busy = false;
        if (err instanceof HttpErrorResponse && err.status === 403) {
          this.password = "";
          this.focus("#wmPasskeyPassword");
        } else {
          this.focus("#wmPasskeySave");
        }
        if (!isPasskeyCancelled(err)) {
          this.addError = passkeyErrorMessage(err, "add");
        }
      },
    });
  }

  remove(passkey: Passkey) {
    ConfirmDialogComponent.open(this.modalService, {
      title: "Remove passkey",
      message: `Remove passkey ${passkey.name}? It no longer works for the login.`,
      confirmLabel: "Remove",
    })
      .pipe(switchMap(() => this.passkeyService.remove(passkey.id)))
      .subscribe({
        next: () => {
          this.load();
          this.focus("#wmPasskeyAdd");
        },
        error: err => (this.error = authErrorMessage(err)),
      });
  }
}
