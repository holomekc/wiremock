import { ChangeDetectionStrategy, Component, input } from "@angular/core";

/** Few words in place of a list or detail, with an optional action as content. */
@Component({
  selector: "wm-empty",
  template: `<span>{{ text() }}</span
    ><ng-content></ng-content>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EmptyComponent {
  readonly text = input.required<string>();
}
