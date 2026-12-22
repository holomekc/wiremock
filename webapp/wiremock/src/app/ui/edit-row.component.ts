import { ChangeDetectionStrategy, Component, input, output } from "@angular/core";
import { FontAwesomeModule } from "@fortawesome/angular-fontawesome";

/** Label with fields. With removable it has a button that emits remove. */
@Component({
  selector: "wm-edit-row",
  imports: [FontAwesomeModule],
  template: `<span class="wmRowLabel">{{ label() }}</span>
    <div class="wmRowValue"><ng-content></ng-content></div>
    @if (removable()) {
      <button
        type="button"
        class="btn btn-ghost wmRemove"
        title="Remove"
        [attr.aria-label]="'Remove ' + label()"
        (click)="remove.emit()">
        <fa-icon icon="times"></fa-icon>
      </button>
    }`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EditRowComponent {
  readonly label = input.required<string>();
  readonly removable = input(false);
  readonly remove = output();
}
