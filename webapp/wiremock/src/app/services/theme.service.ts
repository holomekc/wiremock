import { Injectable } from "@angular/core";
import { BehaviorSubject } from "rxjs";
import { HighlightLoader } from "ngx-highlightjs";

export type Theme = "light" | "dark" | "auto";

@Injectable({
  providedIn: "root",
})
export class ThemeService {
  changes$ = new BehaviorSubject<Theme>("auto");

  private readonly systemDark = window.matchMedia("(prefers-color-scheme: dark)");

  constructor(private hljsLoader: HighlightLoader) {
    this.systemDark.addEventListener("change", () => {
      if (this.getStoredTheme() === "auto") {
        this.apply("auto");
      }
    });
  }

  private getStoredTheme(): Theme {
    const theme = localStorage.getItem("theme");
    if (theme) {
      return theme as Theme;
    } else {
      return "auto";
    }
  }

  private setStoredTheme(theme: Theme) {
    if (theme) {
      localStorage.setItem("theme", theme);
    } else {
      localStorage.removeItem("theme");
    }
  }

  private apply(theme: Theme) {
    const actualTheme = this.getPreferredResolvedTheme();
    document.documentElement.setAttribute("data-bs-theme", actualTheme);
    this.changes$.next(theme);

    if (actualTheme === "dark") {
      this.hljsLoader.setTheme("assets/highlightjs/styles/github-dark.css");
    } else {
      this.hljsLoader.setTheme("assets/highlightjs/styles/github.css");
    }
  }

  /** The theme that is really used, never auto. */
  public getPreferredResolvedTheme(): "light" | "dark" {
    const theme = this.getStoredTheme();
    return theme === "auto" ? (this.systemDark.matches ? "dark" : "light") : theme;
  }

  public getPreferredTheme(): Theme {
    return this.getStoredTheme();
  }

  public setTheme(theme: Theme) {
    this.setStoredTheme(theme);
    this.apply(theme);
  }
}
