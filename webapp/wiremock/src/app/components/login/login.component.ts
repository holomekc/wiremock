import { Component, inject, ChangeDetectionStrategy, OnInit } from "@angular/core";
import { FormsModule } from "@angular/forms";
import { Router } from "@angular/router";
import { AuthState, LoginService } from "../../services/login.service";
import { authErrorMessage } from "../../services/auth-errors";

@Component({
  selector: "wm-login",
  imports: [FormsModule],
  templateUrl: "./login.component.html",
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: "./login.component.scss",
})
export class LoginComponent implements OnInit {
  private readonly loginService = inject(LoginService);
  private readonly router = inject(Router);

  username: string = "";
  password: string = "";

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
      }
    });
  }

  login() {
    this.error = undefined;
    this.busy = true;
    this.loginService.login(this.username, this.password).subscribe({
      next: () => {
        this.busy = false;
        this.password = "";
        this.router.navigate(["mappings"]);
      },
      error: err => {
        this.busy = false;
        this.error = authErrorMessage(err, {
          401: "Invalid username or password",
          429: "Too many failed attempts. Please try again later.",
        });
      },
    });
  }
}
