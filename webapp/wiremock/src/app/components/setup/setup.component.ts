import { Component, inject, ChangeDetectionStrategy, OnInit } from "@angular/core";
import { Location } from "@angular/common";
import { FormsModule } from "@angular/forms";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { LoginService, PASSWORD_MIN_LENGTH } from "../../services/login.service";
import { authErrorMessage } from "../../services/auth-errors";
import { passwordProblem, usernameProblem } from "../../services/password-rules";
import { injectFocus } from "../login/focus";

/**
 * First start: WireMock logs a one-time link /__admin/webapp/setup#token=... to create the first admin user.
 * The token is in the fragment so it is never sent to a server or written to access logs.
 */
@Component({
  selector: "wm-setup",
  imports: [FormsModule, RouterLink],
  templateUrl: "./setup.component.html",
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: "../login/auth-form.scss",
  host: { class: "flex-fill" },
})
export class SetupComponent implements OnInit {
  private readonly loginService = inject(LoginService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly location = inject(Location);
  private readonly focus = injectFocus();

  readonly passwordMinLength = PASSWORD_MIN_LENGTH;

  token: string | null = null;
  username = "";
  password = "";
  passwordRepeat = "";

  error?: string;
  usersExist = false;
  busy = false;

  ngOnInit() {
    const mode = this.loginService.state.mode;
    if (mode === "none" || mode === "basic") {
      this.router.navigate(["mappings"]);
      return;
    }
    const fragment = this.route.snapshot.fragment;
    this.token = fragment ? new URLSearchParams(fragment).get("token") : null;
    if (this.token) {
      // keep the token out of the browser history
      this.location.replaceState("/setup");
      this.focus("#username");
    }
  }

  submit() {
    const wrongUsername = usernameProblem(this.username);
    this.error = wrongUsername ?? passwordProblem(this.password, this.passwordRepeat) ?? undefined;
    if (this.error) {
      this.focus(wrongUsername ? "#username" : "#password");
      return;
    }
    if (!this.token) {
      return;
    }
    this.busy = true;
    this.loginService.setup(this.token, this.username, this.password).subscribe({
      next: () => {
        this.busy = false;
        this.router.navigate(["mappings"]);
      },
      error: err => {
        this.busy = false;
        this.usersExist = err?.status === 409;
        this.error = authErrorMessage(err, {
          403: "The setup link is invalid or expired. Use the current link from the WireMock log.",
          409: "Users already exist. Please log in.",
        });
      },
    });
  }
}
