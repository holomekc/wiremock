import { Component, inject, ChangeDetectionStrategy, OnInit } from "@angular/core";
import { DatePipe } from "@angular/common";
import { FormsModule } from "@angular/forms";
import { Router } from "@angular/router";
import { FontAwesomeModule } from "@fortawesome/angular-fontawesome";
import { NgbDropdownModule, NgbModal } from "@ng-bootstrap/ng-bootstrap";
import { switchMap } from "rxjs/operators";
import { AdminUser, ApiToken, AuthAdminService, CreatedApiToken } from "../../services/auth-admin.service";
import { LoginService, PASSWORD_MIN_LENGTH, Role, ROLES } from "../../services/login.service";
import { Message, MessageService, MessageType } from "../message/message.service";
import { ConfirmDialogComponent } from "../../dialogs/confirm-dialog/confirm-dialog.component";
import { authErrorMessage } from "../../services/auth-errors";
import { passwordProblem, usernameProblem } from "../../services/password-rules";
import { UtilService } from "../../services/util.service";
import { WriteActionDirective } from "../../directives/write-action.directive";
import { BandComponent } from "../../ui/band.component";
import { injectFocus } from "../login/focus";

@Component({
  selector: "wm-users",
  imports: [FormsModule, FontAwesomeModule, NgbDropdownModule, DatePipe, BandComponent, WriteActionDirective],
  templateUrl: "./users.component.html",
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrls: ["../login/auth-form.scss", "./users.component.scss"],
  host: { class: "wmScroll" },
})
export class UsersComponent implements OnInit {
  private readonly authAdmin = inject(AuthAdminService);
  private readonly loginService = inject(LoginService);
  private readonly messageService = inject(MessageService);
  private readonly modalService = inject(NgbModal);
  private readonly router = inject(Router);
  private readonly focus = injectFocus();

  readonly roles = ROLES;
  readonly passwordMinLength = PASSWORD_MIN_LENGTH;

  users: AdminUser[] = [];
  tokens: ApiToken[] = [];

  addingUser = false;
  userError?: string;
  newUser = { username: "", password: "", role: "READ_ONLY" as Role };

  addingToken = false;
  tokenError?: string;
  newToken = { name: "", role: "READ_ONLY" as Role };

  /** username whose password is being set */
  passwordFor?: string;
  password = "";
  passwordError?: string;

  /** plain text token, shown only once directly after creation */
  createdToken?: CreatedApiToken;
  copied = false;

  get currentUser(): string | null {
    return this.loginService.state.user;
  }

  ngOnInit() {
    this.loadUsers();
    this.loadTokens();
  }

  roleLabel(role: Role): string {
    return role === "ADMIN" ? "Admin" : "Read-only";
  }

  loadUsers() {
    this.authAdmin.getUsers().subscribe({
      next: users => (this.users = users),
      error: err => this.showError(err),
    });
  }

  loadTokens() {
    this.authAdmin.getTokens().subscribe({
      next: tokens => (this.tokens = tokens),
      error: err => this.showError(err),
    });
  }

  openNewUser() {
    this.addingUser = true;
    this.focus("#wmNewUsername");
  }

  closeNewUser() {
    this.addingUser = false;
    this.userError = undefined;
    this.newUser = { username: "", password: "", role: "READ_ONLY" };
    this.focus("#wmAddUser");
  }

  createUser() {
    const { username, password, role } = this.newUser;
    const wrongUsername = usernameProblem(username);
    this.userError = wrongUsername ?? passwordProblem(password, password) ?? undefined;
    if (this.userError) {
      this.focus(wrongUsername ? "#wmNewUsername" : "#wmNewUserPassword");
      return;
    }
    this.authAdmin.createUser(username, password, role).subscribe({
      next: () => {
        this.info(`User ${username} created`);
        this.closeNewUser();
        this.loadUsers();
      },
      error: err => {
        this.userError = authErrorMessage(err, { 409: `User ${username} already exists` });
        this.focus("#wmNewUsername");
      },
    });
  }

  changeRole(user: AdminUser, role: Role) {
    // the select shows the new role already, so an error has to change it back
    user.role = role;
    this.authAdmin.updateUser(user.username, { role }).subscribe({
      next: () => {
        this.info(`${user.username} is now ${this.roleLabel(role)}`);
        if (user.username === this.currentUser) {
          this.reloadOwnRole();
          return;
        }
        this.loadUsers();
      },
      error: err => {
        this.showError(err, { 409: "The last admin cannot lose the admin role" });
        this.loadUsers();
      },
    });
  }

  /** Menu and pages depend on it; without the admin role this page is not allowed any more. */
  private reloadOwnRole() {
    this.loginService.init().subscribe(() => {
      if (this.loginService.isAdmin()) {
        this.loadUsers();
      } else {
        this.router.navigate(["mappings"]);
      }
    });
  }

  startSetPassword(user: AdminUser) {
    this.passwordFor = user.username;
    this.password = "";
    this.passwordError = undefined;
    this.focus("#wmUserPassword");
  }

  cancelSetPassword() {
    const index = this.users.findIndex(user => user.username === this.passwordFor);
    this.passwordFor = undefined;
    this.password = "";
    this.passwordError = undefined;
    this.focus(`#wmMore-${index}`);
  }

  savePassword() {
    const username = this.passwordFor;
    if (!username) {
      return;
    }
    this.passwordError = passwordProblem(this.password, this.password) ?? undefined;
    if (this.passwordError) {
      this.focus("#wmUserPassword");
      return;
    }
    this.authAdmin.updateUser(username, { password: this.password }).subscribe({
      next: () => {
        this.info(`Password of ${username} changed`);
        this.cancelSetPassword();
      },
      error: err => {
        this.passwordError = authErrorMessage(err);
        this.focus("#wmUserPassword");
      },
    });
  }

  deleteUser(user: AdminUser) {
    ConfirmDialogComponent.open(this.modalService, {
      title: "Delete user",
      message: `Delete user ${user.username}? Sessions of this user end immediately.`,
    })
      .pipe(switchMap(() => this.authAdmin.deleteUser(user.username)))
      .subscribe({
        next: () => {
          this.info(`User ${user.username} deleted`);
          this.loadUsers();
        },
        error: err => this.showError(err, { 409: "You cannot delete yourself or the last admin" }),
      });
  }

  resetTotp(user: AdminUser) {
    ConfirmDialogComponent.open(this.modalService, {
      title: "Reset two-factor login",
      message: `Turn off the two-factor login of ${user.username}, e.g. after a lost phone? The user can log in with the password alone and set it up again.`,
      confirmLabel: "Reset",
    })
      .pipe(switchMap(() => this.authAdmin.resetTotp(user.username)))
      .subscribe({
        next: () => {
          this.info(`Two-factor login of ${user.username} turned off`);
          this.loadUsers();
        },
        error: err => this.showError(err),
      });
  }

  removePasskeys(user: AdminUser) {
    ConfirmDialogComponent.open(this.modalService, {
      title: "Remove passkeys",
      message: `Remove all passkeys of ${user.username}, e.g. after a lost device? The user can still log in with the password and add new ones.`,
      confirmLabel: "Remove",
    })
      .pipe(switchMap(() => this.authAdmin.removePasskeys(user.username)))
      .subscribe({
        next: () => {
          this.info(`Passkeys of ${user.username} removed`);
          this.loadUsers();
        },
        error: err => this.showError(err),
      });
  }

  openNewToken() {
    this.addingToken = true;
    this.focus("#wmNewTokenName");
  }

  closeNewToken() {
    this.addingToken = false;
    this.tokenError = undefined;
    this.newToken = { name: "", role: "READ_ONLY" };
    this.focus("#wmAddToken");
  }

  createToken() {
    const { name, role } = this.newToken;
    this.tokenError = undefined;
    this.authAdmin.createToken(name, role).subscribe({
      next: token => {
        this.createdToken = token;
        this.copied = false;
        this.closeNewToken();
        this.focus("#wmCopyToken");
        this.loadTokens();
      },
      error: err => {
        this.tokenError = authErrorMessage(err);
        this.focus("#wmNewTokenName");
      },
    });
  }

  copyToken() {
    if (!this.createdToken) {
      return;
    }
    this.copied = UtilService.copyToClipboard(this.createdToken.token);
    if (!this.copied) {
      this.showError("Copying failed, please select the token");
    }
  }

  dismissToken() {
    this.createdToken = undefined;
    this.copied = false;
    this.focus("#wmAddToken");
  }

  revokeToken(token: ApiToken) {
    ConfirmDialogComponent.open(this.modalService, {
      title: "Revoke token",
      message: `Revoke token ${token.name}? Clients using it lose access immediately.`,
      confirmLabel: "Revoke",
    })
      .pipe(switchMap(() => this.authAdmin.deleteToken(token.id)))
      .subscribe({
        next: () => {
          this.info(`Token ${token.name} revoked`);
          this.loadTokens();
        },
        error: err => this.showError(err),
      });
  }

  private info(message: string) {
    this.messageService.setMessage(new Message(message, MessageType.INFO));
  }

  private showError(err: unknown, fallbacks: { [status: number]: string } = {}) {
    const message = typeof err === "string" ? err : authErrorMessage(err, fallbacks);
    this.messageService.setMessage(new Message(message, MessageType.ERROR));
  }
}
