import { ChangeDetectionStrategy, Component, inject, input, output } from "@angular/core";
import { WriteActionDirective } from "../directives/write-action.directive";
import { LoginService } from "../services/login.service";

/** Below the scroll area. Only there while something changed. Ctrl+S or Cmd+S saves. */
@Component({
  selector: "wm-save-bar",
  imports: [WriteActionDirective],
  template: `@if (visible()) {
    <div class="wmSaveBar">
      <span role="status" [class.wmBad]="error()">{{ error() || "Unsaved changes" }}</span>
      <button type="button" class="btn btn-secondary" (click)="discard.emit()">Discard</button>
      <button type="button" class="btn btn-primary" wmWriteAction [disabled]="!!error()" (click)="save.emit()">
        Save
      </button>
    </div>
  }`,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { "(window:keydown)": "onKeydown($event)" },
})
export class SaveBarComponent {
  private readonly loginService = inject(LoginService);

  readonly visible = input.required<boolean>();
  /** Shown instead of "Unsaved changes". Nothing can be saved then. */
  readonly error = input<string>();
  readonly save = output();
  readonly discard = output();

  protected onKeydown(event: KeyboardEvent) {
    if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "s" || !this.visible()) {
      return;
    }
    // not the save dialog of the browser
    event.preventDefault();
    if (!this.error() && !this.loginService.isReadOnly()) {
      this.save.emit();
    }
  }
}
