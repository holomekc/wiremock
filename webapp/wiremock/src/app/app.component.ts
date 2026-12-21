import { Component, HostBinding, ChangeDetectionStrategy } from "@angular/core";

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
}
