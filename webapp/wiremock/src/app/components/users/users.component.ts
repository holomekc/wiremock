import { Component, inject, ChangeDetectionStrategy, HostBinding, OnInit } from "@angular/core";
import { DatePipe } from "@angular/common";
import { FormsModule } from "@angular/forms";
import { FontAwesomeModule } from "@fortawesome/angular-fontawesome";
import { NgbModal } from "@ng-bootstrap/ng-bootstrap";
import { switchMap } from "rxjs/operators";
import { AdminUser, ApiToken, AuthAdminService, CreatedApiToken } from "../../services/auth-admin.service";
import { LoginService, PASSWORD_MIN_LENGTH, Role, ROLES, USERNAME_PATTERN } from "../../services/login.service";
import { Message, MessageService, MessageType } from "../message/message.service";
import { ConfirmDialogComponent } from "../../dialogs/confirm-dialog/confirm-dialog.component";
import { authErrorMessage } from "../../services/auth-errors";

@Component({
  selector: "wm-users",
  imports: [FormsModule, FontAwesomeModule, DatePipe],
  templateUrl: "./users.component.html",
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class UsersComponent implements OnInit {
  @HostBinding("class") classes = "wmHolyGrailScroll";

  private readonly authAdmin = inject(AuthAdminService);
  private readonly loginService = inject(LoginService);
  private readonly messageService = inject(MessageService);
  private readonly modalService = inject(NgbModal);

  readonly roles = ROLES;
  readonly usernamePattern = USERNAME_PATTERN;
  readonly passwordMinLength = PASSWORD_MIN_LENGTH;

  users: AdminUser[] = [];
  tokens: ApiToken[] = [];

  newUser = { username: "", password: "", role: "READ_ONLY" as Role };
  newToken = { name: "", role: "READ_ONLY" as Role };

  /** username whose password is being set */
  passwordFor?: string;
  password = "";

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

  createUser() {
    const { username, password, role } = this.newUser;
    if (password.length < PASSWORD_MIN_LENGTH) {
      this.showError(`The password needs at least ${PASSWORD_MIN_LENGTH} characters.`);
      return;
    }
    this.authAdmin.createUser(username, password, role).subscribe({
      next: () => {
        this.info(`User ${username} created`);
        this.newUser = { username: "", password: "", role: "READ_ONLY" };
        this.loadUsers();
      },
      error: err => this.showError(err, { 409: `User ${username} already exists` }),
    });
  }

  changeRole(user: AdminUser, role: Role) {
    this.authAdmin.updateUser(user.username, { role }).subscribe({
      next: () => {
        this.info(`${user.username} is now ${this.roleLabel(role)}`);
        this.loadUsers();
      },
      error: err => {
        this.showError(err, { 409: "The last admin cannot lose the admin role" });
        this.loadUsers();
      },
    });
  }

  startSetPassword(user: AdminUser) {
    this.passwordFor = user.username;
    this.password = "";
  }

  cancelSetPassword() {
    this.passwordFor = undefined;
    this.password = "";
  }

  savePassword() {
    const username = this.passwordFor;
    if (!username) {
      return;
    }
    if (this.password.length < PASSWORD_MIN_LENGTH) {
      this.showError(`The password needs at least ${PASSWORD_MIN_LENGTH} characters.`);
      return;
    }
    this.authAdmin.updateUser(username, { password: this.password }).subscribe({
      next: () => {
        this.info(`Password of ${username} changed`);
        this.cancelSetPassword();
      },
      error: err => this.showError(err),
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

  createToken() {
    const { name, role } = this.newToken;
    this.authAdmin.createToken(name, role).subscribe({
      next: token => {
        this.createdToken = token;
        this.copied = false;
        this.newToken = { name: "", role: "READ_ONLY" };
        this.loadTokens();
      },
      error: err => this.showError(err),
    });
  }

  copyToken() {
    if (!this.createdToken) {
      return;
    }
    navigator.clipboard.writeText(this.createdToken.token).then(
      () => (this.copied = true),
      () => this.showError("Copying failed. Please select and copy the token manually.")
    );
  }

  dismissToken() {
    this.createdToken = undefined;
    this.copied = false;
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
