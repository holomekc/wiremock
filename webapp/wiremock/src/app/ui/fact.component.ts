import { ChangeDetectionStrategy, Component, computed, input, signal } from "@angular/core";

const LONG = 200;

/** Read-only label and value. Without a value the content is shown. */
@Component({
  selector: "wm-fact",
  template: `<span class="wmRowLabel">{{ label() }}</span>
    <div class="wmRowValue">
      @if (value() !== undefined) {
        <div [class.wmClamp]="long() && !showAll()">{{ value() }}</div>
        @if (long()) {
          <button
            type="button"
            class="btn btn-ghost wmShowAll"
            [attr.aria-expanded]="showAll()"
            (click)="showAll.set(!showAll())">
            {{ showAll() ? "Show less" : "Show all" }}
          </button>
        }
      }
      <ng-content></ng-content>
    </div>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    "[class.wmGood]": 'tone() === "good"',
    "[class.wmBad]": 'tone() === "bad"',
  },
})
export class FactComponent {
  readonly label = input.required<string>();
  readonly value = input<string | number>();
  readonly tone = input<"good" | "bad">();

  protected readonly showAll = signal(false);
  protected readonly long = computed(() => String(this.value() ?? "").length > LONG);
}
