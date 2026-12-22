import { Component, HostBinding, ChangeDetectionStrategy, inject } from "@angular/core";
import { ThemeService } from "./services/theme.service";

@Component({
  selector: "wm-root",
  templateUrl: "./app.component.html",
  styleUrls: ["./app.component.scss"],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class AppComponent {
  @HostBinding("class") classes = "wmHolyGrailBody";

  title = "app";

  constructor() {
    const themeService = inject(ThemeService);
    themeService.setTheme(themeService.getPreferredTheme());
  }
}
